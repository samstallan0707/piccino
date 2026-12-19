// Partner-only API. Identity comes exclusively from the authenticated worker.
export class PartnerError extends Error {constructor(status,message){super(message);this.status=status}}
const bad=(message='Invalid partner request')=>{throw new PartnerError(400,message)};
const denied=()=>{throw new PartnerError(403,'Partner access is unavailable')};
const conflict=(message='Shared information changed. Refresh and try again.')=>{throw new PartnerError(409,message)};
const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);
const email=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?v.trim().toLowerCase():null;
const gender=v=>['Girl','Boy','Unisex'].includes(v);
const key=v=>v.trim().normalize('NFC').toLowerCase();
const date=v=>v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const ratings=['dislike','maybe','like','love'];
export function classify(a,b){
  if(!ratings.includes(a)||!ratings.includes(b)||a==='dislike'||b==='dislike')return null;
  if(a==='love'&&b==='love')return 'love';
  if(a==='maybe'||b==='maybe')return 'potential';
  return 'match';
}
function choices(raw){
  const out=new Map();if(!raw)return out;
  const data=JSON.parse(raw),custom=new Map((data.custom||[]).map(n=>[n.id,n]));
  // Canonical name keys match independently created custom names; catalogue choice wins over duplicate custom choice.
  for(const [id,vote] of Object.entries(data.votes||{})){
    if(!ratings.includes(vote))continue;
    const seed=id.startsWith('seed:'),n=seed?{name:id.slice(5)}:custom.get(id);
    if(!n||!text(n.name,180)||!n.name.trim())continue;
    const k=key(n.name);
    if(!out.has(k)||seed&&!out.get(k).seed)out.set(k,{name:n.name,vote,seed,gender:n.gender||null});
  }
  return out;
}
export function matchesFor(a,b){
  const left=choices(a),right=choices(b),result=[];
  for(const [k,l] of left){
    const r=right.get(k);if(!r)continue;
    const category=classify(l.vote,r.vote);
    if(category)result.push({key:k,name:l.seed?r.seed?k:r.name:l.name,category,you:l.vote,partner:r.vote,gender:l.gender||r.gender||null});
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name,'en-GB'));
}
// Every read and mutation requires an active connection AND the correct parent memberships.
const access=`c.closed_at IS NULL AND ((c.owner_id=? AND m.access_role='owner') OR (c.partner_id=? AND m.access_role='parent')) AND EXISTS(SELECT 1 FROM family_members o WHERE o.family_id=c.family_id AND o.user_id=c.owner_id AND o.access_role='owner') AND EXISTS(SELECT 1 FROM family_members p WHERE p.family_id=c.family_id AND p.user_id=c.partner_id AND p.access_role='parent')`;
const scope=`SELECT c.family_id,c.baby_id FROM partner_connections c JOIN family_members m ON m.family_id=c.family_id AND m.user_id=? WHERE ${access}`;
const scopeArgs=id=>[id,id,id];
export {scope as activePartnerScope,scopeArgs as activePartnerScopeArgs};
const confirmedMatch=m=>m.category==='match'||m.category==='love';
async function unreadMatchKeys(db,id,connection,matches){
  // Receipt data is scoped to the authenticated parent, never the other parent.
  // An unapplied additive migration must not take the existing matching service down.
  try{
    const row=await db.prepare(`SELECT COALESCE(json_group_array(name_key),'[]') AS seen_json
      FROM match_read_receipts WHERE family_id=? AND user_id=? AND family_id IN (SELECT family_id FROM (${scope}))`).bind(connection,id,...scopeArgs(id)).first();
    const seen=new Set(JSON.parse(row.seen_json));
    return matches.filter(m=>confirmedMatch(m)&&!seen.has(m.key)).map(m=>m.key);
  }catch(e){if(/no such table.*match_read_receipts/i.test(String(e)))return null;throw e}
}

async function snapshot(db,id){
  const row=await db.prepare(`SELECT c.family_id,c.baby_revision,b.nickname,b.surname,b.sex,b.due_date,b.first_baby,
      own.state_json AS own_json,other.state_json AS other_json,
      (SELECT COALESCE(json_group_array(json_object('key',s.name_key,'name',s.display_name,'gender',s.gender)),'[]') FROM shared_shortlist s WHERE s.family_id=c.family_id AND s.baby_id=c.baby_id) AS shortlist_json
    FROM partner_connections c
    JOIN family_members m ON m.family_id=c.family_id AND m.user_id=?
    JOIN baby_profiles b ON b.family_id=c.family_id AND b.id=c.baby_id
    LEFT JOIN account_workspaces own ON own.user_id=m.user_id
    LEFT JOIN account_workspaces other ON other.user_id=CASE WHEN c.owner_id=m.user_id THEN c.partner_id ELSE c.owner_id END
    WHERE ${access}`).bind(...scopeArgs(id)).first();
  if(!row){
    const invite=await db.prepare("SELECT invited_email,expires_at FROM partner_invites WHERE inviter_id=? AND expires_at>CURRENT_TIMESTAMP").bind(id).first();
    return {connected:false,invitation:invite?{email:invite.invited_email,expiresAt:invite.expires_at}:null};
  }
  const matches=matchesFor(row.own_json,row.other_json);
  return {connected:true,connectionId:row.family_id,babyRevision:row.baby_revision,baby:{nickname:row.nickname,surname:row.surname,babySex:row.sex,pregnancyDue:row.due_date||'',firstBaby:row.first_baby},matches, newMatchKeys:await unreadMatchKeys(db,id,row.family_id,matches),shortlist:JSON.parse(row.shortlist_json).sort((a,b)=>a.name.localeCompare(b.name,'en-GB'))};
}
async function digest(token){const buffer=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return [...new Uint8Array(buffer)].map(b=>b.toString(16).padStart(2,'0')).join('')}
function newToken(){return [...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function verifiedEmails(getUser){
  const u=await getUser();
  if(u.banned||u.locked)denied();
  return (u.emailAddresses||[]).filter(a=>a.verification?.status==='verified').map(a=>email(a.emailAddress)).filter(Boolean);
}
export async function partnerRequest(db,id,body,getUser,sendInvite){
  if(!body||typeof body!=='object'||Array.isArray(body))bad();
  const action=body.action;
  if(action==='read')return snapshot(db,id);
  if(action==='invite'){
    const to=email(body.email);if(!to)bad('Enter a valid email address.');
    const verified=await verifiedEmails(getUser);if(!verified.length)denied();if(verified.includes(to))bad('Invite a different account.');
    const token=newToken(),hash=await digest(token);
    // No active or other family membership may create a new partner invitation.
    const result=await db.prepare(`INSERT INTO partner_invites(inviter_id,invited_email,token_hash,expires_at)
      SELECT ?,?,?,datetime('now','+48 hours') WHERE NOT EXISTS(SELECT 1 FROM family_members WHERE user_id=?) AND NOT EXISTS(SELECT 1 FROM partner_connections WHERE closed_at IS NULL AND (owner_id=? OR partner_id=?))
      AND EXISTS(SELECT 1 FROM account_workspaces WHERE user_id=? AND json_extract(state_json,'$.profile.onboarded')=1)
      ON CONFLICT(inviter_id) DO UPDATE SET invited_email=excluded.invited_email,token_hash=excluded.token_hash,expires_at=excluded.expires_at
      RETURNING expires_at`).bind(id,to,hash,id,id,id,id).first();
    if(!result)conflict('Complete and save your profile before inviting, or disconnect your existing partner.');
    // Only the explicit email action sends mail, using the verified and
    // persisted invitation's server-derived address/token, never client links.
    let emailStatus='manual';
    if(body.deliver==='email'){
      try{emailStatus=sendInvite?await sendInvite({inviterId:id,to,code:token,hash}):'not_configured'}catch{emailStatus='failed'}
    }
    return {code:token,expiresAt:result.expires_at,emailStatus};
  }
  if(action==='revoke'){
    await db.prepare('DELETE FROM partner_invites WHERE inviter_id=?').bind(id).run();return {ok:true};
  }
  if(action==='accept'){
    const token=typeof body.code==='string'?body.code.trim().toLowerCase():'';
    if(!/^[a-f0-9]{64}$/.test(token))bad('Enter the full invitation code.');
    const hash=await digest(token),verified=await verifiedEmails(getUser);
    if(!verified.length)denied();
    // The email lookup reveals nothing to the caller. Recheck it in the atomic consume statement.
    const invite=await db.prepare('SELECT invited_email FROM partner_invites WHERE token_hash=? AND expires_at>CURRENT_TIMESTAMP').bind(hash).first();
    if(!invite||!verified.includes(invite.invited_email))throw new PartnerError(403,'Invitation invalid, expired, or not addressed to your verified email.');
    const familyId=crypto.randomUUID(),babyId=crypto.randomUUID();
    const result=await db.prepare(`INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id)
      SELECT ?,?,i.inviter_id,? FROM partner_invites i WHERE i.token_hash=? AND i.invited_email=? AND i.expires_at>CURRENT_TIMESTAMP AND i.inviter_id<>?
      AND NOT EXISTS(SELECT 1 FROM family_members WHERE user_id IN (i.inviter_id,?))
      AND NOT EXISTS(SELECT 1 FROM partner_connections WHERE closed_at IS NULL AND (owner_id IN (i.inviter_id,?) OR partner_id IN (i.inviter_id,?)))
      RETURNING family_id`).bind(familyId,babyId,id,hash,invite.invited_email,id,id,id,id).first();
    if(!result)conflict('Invitation no longer available or an account is already linked.');
    return snapshot(db,id);
  }
  // Explicit connection ID makes stale screens unable to mutate a later relationship.
  if(!text(body.connectionId,80)||!body.connectionId)bad();
  const connection=body.connectionId;
  if(action==='matches-seen'){
    if(!Array.isArray(body.keys)||body.keys.length<1||body.keys.length>1000||!body.keys.every(k=>text(k,180)&&k.length>0))bad('Invalid match receipts.');
    const current=await snapshot(db,id);
    if(!current.connected||current.connectionId!==connection)denied();
    if(current.newMatchKeys===null)throw new PartnerError(503,'New match alerts are not available yet.');
    // Only currently confirmed matches can be acknowledged. No user-supplied
    // identity, family scope, potential vote, or unmatched name is written.
    const allowed=new Set(current.matches.filter(confirmedMatch).map(m=>m.key));
    const keys=[...new Set(body.keys)].filter(k=>allowed.has(k));
    if(keys.length)await db.prepare(`INSERT INTO match_read_receipts(family_id,user_id,name_key)
      SELECT a.family_id,?,j.value FROM (${scope}) a CROSS JOIN json_each(?) j WHERE a.family_id=?
      ON CONFLICT(family_id,user_id,name_key) DO NOTHING`).bind(id,...scopeArgs(id),JSON.stringify(keys),connection).run();
    const updated=await snapshot(db,id);
    if(!updated.connected||updated.connectionId!==connection)denied();
    return updated;
  }
  if(action==='disconnect'){
    const row=await db.prepare(`UPDATE partner_connections SET closed_at=CURRENT_TIMESTAMP WHERE family_id=? AND family_id IN (SELECT family_id FROM (${scope})) RETURNING family_id`).bind(connection,...scopeArgs(id)).first();
    if(!row)denied();return {connected:false,invitation:null};
  }
  if(action==='baby'){
    const b=body.baby;
    if(!b||!text(b.nickname,60)||!text(b.surname,60)||!['Unknown','Surprise','Girl','Boy','Mixed'].includes(b.babySex)||!['','Yes','No'].includes(b.firstBaby)||!date(b.pregnancyDue)||!Number.isSafeInteger(body.revision)||body.revision<1)bad('Invalid baby profile.');
    const row=await db.prepare(`UPDATE baby_profiles SET nickname=?,surname=?,sex=?,due_date=?,first_baby=?,updated_at=CURRENT_TIMESTAMP
      WHERE family_id=? AND (family_id,id) IN (${scope}) AND EXISTS(SELECT 1 FROM partner_connections c WHERE c.family_id=baby_profiles.family_id AND c.baby_revision=?)
      RETURNING id`).bind(b.nickname.trim(),b.surname.trim(),b.babySex,b.pregnancyDue||null,b.firstBaby,connection,...scopeArgs(id),body.revision).first();
    if(!row)conflict();return snapshot(db,id);
  }
  if(action==='shortlist-add'){
    const name=typeof body.name==='string'?body.name.trim():'';
    if(!name||!text(name,60)||!gender(body.gender))bad('Invalid shortlist name.');
    const row=await db.prepare(`INSERT INTO shared_shortlist(family_id,baby_id,name_key,display_name,gender)
      SELECT family_id,baby_id,?,?,? FROM (${scope}) WHERE family_id=?
      ON CONFLICT(baby_id,name_key) DO UPDATE SET name_key=excluded.name_key RETURNING name_key`).bind(key(name),name,body.gender,...scopeArgs(id),connection).first();
    if(!row)denied();return snapshot(db,id);
  }
  if(action==='shortlist-remove'){
    if(!text(body.key,180)||!body.key)bad();
    const row=await db.prepare(`DELETE FROM shared_shortlist WHERE family_id=? AND name_key=? AND (family_id,baby_id) IN (${scope}) RETURNING name_key`).bind(connection,body.key,...scopeArgs(id)).first();
    if(!row)conflict();return snapshot(db,id);
  }
  bad();
}

