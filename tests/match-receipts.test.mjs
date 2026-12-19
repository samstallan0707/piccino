import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {partnerRequest} from '../partner.mjs';

function fixture(migrate=true){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  const files=['0001_initial.sql','0002_family_permissions.sql','0003_account_workspaces.sql','0004_partner_connections.sql','0005_invite_email_limits.sql','0006_match_read_receipts.sql'];
  const apply=()=>sqlite.exec(readFileSync(new URL('../migrations/'+files.at(-1),import.meta.url),'utf8'));
  for(const file of files.slice(0,migrate?6:5))sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const id of ['sam','daisy','stranger'])sqlite.prepare('INSERT INTO users(id,auth_issuer,auth_subject) VALUES(?,?,?)').run(id,'test',id);
  const setVotes=(id,votes)=>sqlite.prepare('INSERT INTO account_workspaces(user_id,revision,state_json) VALUES(?,1,?) ON CONFLICT(user_id) DO UPDATE SET state_json=excluded.state_json,revision=revision+1').run(id,JSON.stringify({profile:{onboarded:true,babySex:'Unknown'},votes:Object.fromEntries(Object.entries(votes).map(([k,v])=>['seed:'+k,v]))}));
  const a={ruby:'like',scarlett:'love',daisy:'like',jasmine:'love',potential:'maybe',declined:'dislike',solo:'love'};
  const b={ruby:'like',scarlett:'love',daisy:'love',jasmine:'like',potential:'love',declined:'love'};
  setVotes('sam',a);setVotes('daisy',b);
  sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run('family1','baby1','sam','daisy');
  const db={prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {first:async()=>stmt.get(...args)||null,run:async()=>stmt.run(...args)}}}}};
  const request=(id,body)=>partnerRequest(db,id,body,async()=>{throw Error('Not required')});
  const read=id=>request(id,{action:'read'});
  const seen=(id,keys,connectionId='family1')=>request(id,{action:'matches-seen',connectionId,keys});
  return {sqlite,request,read,seen,apply,setVotes,a,b};
}
test('all four definite combinations are initially new, and potential matches remain in the full list only',async()=>{
  const f=fixture(),a=await f.read('sam');
  assert.deepEqual(a.newMatchKeys,['daisy','jasmine','ruby','scarlett']);
  assert.equal(a.matches.find(m=>m.key==='potential').category,'potential');
  assert.ok(!a.matches.some(m=>['solo','declined'].includes(m.key)));
  assert.deepEqual((await f.read('daisy')).newMatchKeys,a.newMatchKeys);
});
test('seen names never reappear when new matches form; receipts are private, durable, and idempotent',async()=>{
  const f=fixture();
  const old=(await f.read('sam')).newMatchKeys;
  const before=f.sqlite.prepare('SELECT state_json,revision FROM account_workspaces WHERE user_id=?').get('sam');
  assert.deepEqual((await f.seen('sam',old)).newMatchKeys,[]);
  await f.seen('sam',old);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM match_read_receipts').get().n,4);
  assert.deepEqual(f.sqlite.prepare('SELECT state_json,revision FROM account_workspaces WHERE user_id=?').get('sam'),before);
  assert.deepEqual((await f.read('daisy')).newMatchKeys,old);
  f.setVotes('sam',{...f.a,sophia:'love',elodie:'like'});
  f.setVotes('daisy',{...f.b,sophia:'like',elodie:'love'});
  const update=await f.read('sam');
  assert.deepEqual(update.newMatchKeys,['elodie','sophia']);
  assert.deepEqual(update.matches.map(m=>m.key),['daisy','elodie','jasmine','potential','ruby','scarlett','sophia']);
  await f.seen('sam',['elodie','sophia']);
  assert.deepEqual((await f.read('sam')).newMatchKeys,[]);
  assert.equal((await f.read('daisy')).newMatchKeys.length,6);
});
test('potential-to-positive creates a new alert; acknowledged names stay read through rating changes',async()=>{
  const f=fixture();await f.seen('sam',(await f.read('sam')).newMatchKeys);
  f.setVotes('sam',{...f.a,potential:'like',ruby:'love'});
  assert.deepEqual((await f.read('sam')).newMatchKeys,['potential']);
  await f.seen('sam',['potential']);
  f.setVotes('sam',{...f.a,potential:'dislike'});f.setVotes('sam',{...f.a,potential:'love'});
  assert.deepEqual((await f.read('sam')).newMatchKeys,[]);
});
test('cannot acknowledge someone else, an inactive family, or names which are not positive matches',async()=>{
  const f=fixture();
  await assert.rejects(f.seen('stranger',['ruby']),e=>e.status===403);
  await assert.rejects(f.seen('sam',['ruby'],'other-family'),e=>e.status===403);
  await f.seen('sam',['solo','declined','potential','made-up']);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM match_read_receipts').get().n,0);
  await f.request('sam',{action:'disconnect',connectionId:'family1'});
  await assert.rejects(f.seen('sam',['ruby']),e=>e.status===403);
  assert.equal((await f.read('daisy')).connected,false);
});
test('old database without migration keeps family matches operational; applying migration is additive',async()=>{
  const f=fixture(false),before=await f.read('sam');
  assert.equal(before.newMatchKeys,null);assert.equal(before.matches.length,5);
  await assert.rejects(f.seen('sam',['ruby']),e=>e.status===503);
  f.apply();f.apply();
  assert.deepEqual((await f.read('sam')).matches,before.matches);
  assert.equal((await f.read('sam')).newMatchKeys.length,4);
});
