import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {partnerRequest} from '../partner.mjs';
import {createInviteMailer,invitationEmail} from '../invite-email.mjs';

const code='a'.repeat(64);
const files=['0001_initial.sql','0002_family_permissions.sql','0003_account_workspaces.sql','0004_partner_connections.sql','0005_invite_email_limits.sql'];
function fixture(applyLimits=true){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  for(const file of applyLimits?files:files.slice(0,-1))sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  const owner='owner-test',receiver='partner-test',to='partner@example.test';
  for(const id of [owner,receiver,'unrelated'])sqlite.prepare('INSERT INTO users(id,auth_issuer,auth_subject) VALUES (?, ?, ?)').run(id,'test',id);
  const workspace=JSON.stringify({profile:{onboarded:true,nickname:'Private baby nickname',first:'Private first',babySex:'Unknown'},votes:{'seed:amelia':'love'}});
  sqlite.prepare('INSERT INTO account_workspaces(user_id,revision,state_json) VALUES (?,1,?)').run(owner,workspace);
  const db={prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {first:async()=>stmt.get(...args)||null,run:async()=>stmt.run(...args)}}}}};
  const verified=address=>async()=>({emailAddresses:[{emailAddress:address,verification:{status:'verified'}}]});
  const ownUser=verified('owner@example.test');
  const partnerUser=verified(to);
  const sends=[];
  const sendFetch=async(url,options)=>{sends.push({url,options,payload:JSON.parse(options.body)});return {ok:true,json:async()=>({id:'mock-provider-message'})}};
  const mailer=createInviteMailer({DB:db,RESEND_API_KEY:'re_mock'},sendFetch);
  const invite=(deliver='email',send=mailer)=>partnerRequest(db,owner,{action:'invite',email:to,deliver},ownUser,send);
  return {sqlite,db,owner,receiver,to,workspace,ownUser,partnerUser,verified,sends,mailer,invite};
}
test('invitation template uses branded colours, HTTPS fragment link, fallback code, and rejects malformed codes',()=>{
  const message=invitationEmail(code);
  assert.match(message.subject,/Piccino/);
  assert.match(message.html,/#42674e/);
  assert.match(message.html,/Join your partner/);
  assert.ok(message.html.includes('https://piccino.co.uk/#invite='+code));
  assert.ok(message.text.includes(code));
  assert.throws(()=>invitationEmail('javascript:alert(1)'),/Invalid invitation/);
});
test('successful email invitation is persisted as a digest, not cleartext; no private profile sent',async()=>{
  const a=fixture();
  const result=await a.invite();
  assert.equal(result.emailStatus,'submitted');
  assert.equal(a.sends.length,1);
  const sent=a.sends[0];
  assert.equal(sent.url,'https://api.resend.com/emails');
  assert.deepEqual(sent.payload.to,[a.to]);
  assert.match(sent.payload.from,/hello@updates\.piccino\.co\.uk/);
  assert.ok(sent.payload.text.includes(result.code));
  assert.doesNotMatch(JSON.stringify(sent.payload),/Private baby nickname|Private first|amelia|re_mock/);
  const row=a.sqlite.prepare('SELECT token_hash,invited_email FROM partner_invites').get();
  assert.notEqual(row.token_hash,result.code);
  assert.equal(row.invited_email,a.to);
  assert.equal(sent.options.headers['Idempotency-Key'],'piccino-invite/'+row.token_hash);
  assert.equal(a.sqlite.prepare('SELECT state_json FROM account_workspaces WHERE user_id=?').get(a.owner).state_json,a.workspace);
  // No disclosure of the hash or code in an ordinary authenticated read.
  const view=await partnerRequest(a.db,a.owner,{action:'read'},a.ownUser);
  assert.ok(!JSON.stringify(view).includes(result.code)&&!JSON.stringify(view).includes(row.token_hash));
  // Revoke invalidates the link; rate limits persist even though invite was removed.
  await partnerRequest(a.db,a.owner,{action:'revoke'},a.ownUser);
  await assert.rejects(partnerRequest(a.db,a.receiver,{action:'accept',code:result.code},a.partnerUser),e=>e.status===403);
  const replacement=await a.invite();
  assert.equal(replacement.emailStatus,'rate_limited');
  assert.equal(a.sends.length,1);
  await assert.rejects(partnerRequest(a.db,'unrelated',{action:'accept',code:replacement.code},a.verified('other@example.test')),e=>e.status===403);
  const accepted=await partnerRequest(a.db,a.receiver,{action:'accept',code:replacement.code},a.partnerUser);
  assert.equal(accepted.connected,true);
  assert.equal(accepted.baby.nickname,'Private baby nickname');
  assert.equal(a.sqlite.prepare('SELECT count(*) AS n FROM family_members').get().n,2);
  assert.equal(a.sqlite.prepare('SELECT count(*) AS n FROM partner_invites').get().n,0);
  await assert.rejects(partnerRequest(a.db,a.receiver,{action:'accept',code:replacement.code},a.partnerUser),e=>e.status===403);
});
test('missing configuration, missing quota table, or provider failure still yields a usable manual invitation; never claims sent',async()=>{
  const a=fixture(false);
  const config=createInviteMailer({DB:a.db},()=>{throw Error('must not send')});
  const first=await a.invite('email',config);
  assert.equal(first.emailStatus,'not_configured');
  const second=await a.invite();
  assert.equal(second.emailStatus,'unavailable');
  assert.equal(a.sends.length,0);
  const b=fixture();
  const fail=createInviteMailer({DB:b.db,RESEND_API_KEY:'re_mock'},async()=>({ok:false}));
  const failed=await b.invite('email',fail);
  assert.equal(failed.emailStatus,'failed');
  assert.match(failed.code,/^[a-f0-9]{64}$/);
  const manual=await b.invite('manual',()=>{throw Error('must not send')});
  assert.equal(manual.emailStatus,'manual');
});
test('unverified senders, self-invites and accounts without a completed profile cannot send',async()=>{
  const a=fixture();const body={action:'invite',email:a.to,deliver:'email'};
  await assert.rejects(partnerRequest(a.db,a.owner,body,async()=>({emailAddresses:[]}),a.mailer),e=>e.status===403);
  await assert.rejects(partnerRequest(a.db,a.owner,{...body,email:'owner@example.test'},a.ownUser,a.mailer),e=>e.status===400);
  await assert.rejects(partnerRequest(a.db,a.receiver,body,a.verified('other@example.test'),a.mailer),e=>e.status===409);
  assert.equal(a.sends.length,0);
});
test('daily quota remains after revocation and limits the preview globally',async()=>{
  const a=fixture();
  for(let i=0;i<5;i++){
    const res=await a.invite();
    assert.equal(res.emailStatus,'submitted');
    a.sqlite.exec("UPDATE partner_email_limits SET last_attempt_at=datetime('now','-61 seconds')");
    await partnerRequest(a.db,a.owner,{action:'revoke'},a.ownUser);
  }
  assert.equal((await a.invite()).emailStatus,'rate_limited');
  assert.equal(a.sends.length,5);
  a.sqlite.exec("UPDATE partner_email_limits SET attempts=1 WHERE scope LIKE 'sender:%'; UPDATE partner_email_limits SET attempts=80 WHERE scope='global'");
  assert.equal((await a.invite()).emailStatus,'rate_limited');
  assert.equal(a.sends.length,5);
});
