// Private account workspace. Never accept account/family identifiers from the caller.
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const string=(x,max)=>typeof x==='string'&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const one=(x,values)=>values.includes(x);
const gender=x=>one(x,['Girl','Boy','Unisex']);
const vote=x=>one(x,['dislike','maybe','like','love']);
const id=x=>string(x,180)&&/^(seed:.+|custom:[0-9a-f-]{36})$/u.test(x);
const date=x=>x===''||(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x);
export function validateState(x){
  if(!isObject(x)||!isObject(x.profile)||!isObject(x.filters)||!isObject(x.votes)||!Array.isArray(x.history)||!Array.isArray(x.custom)||!Array.isArray(x.shortlist))throw Error('Invalid workspace');
  const p=x.profile,f=x.filters;
  if(!['first','surname','nickname'].every(k=>string(p[k],60))||!one(p.role,['','Mum','Dad','Partner','Other'])||!one(p.babySex,['Unknown','Surprise','Girl','Boy','Mixed'])||!one(p.theme,['auto','pink','blue','green'])||!one(p.firstBaby,['','Yes','No'])||typeof p.onboarded!=='boolean'||!date(x.pregnancyDue))throw Error('Invalid profile');
  // New discovery preferences are optional in old saved workspaces.
  const popularity=f.popularity===undefined?'Any':f.popularity,syllables=f.syllables===undefined?'Any':f.syllables,sort=f.sort===undefined?'Catalogue':f.sort;
  if(!one(f.gender,['All','Girl','Boy','Unisex'])||!string(f.letter,1)||!one(f.length,['Any','Short','Medium','Long'])||!one(popularity,['Any','Top100','101-500','501-1000','1000+','Unranked'])||!one(syllables,['Any','1','2','3','4+'])||!one(sort,['Catalogue','Popular','Unusual','AZ']))throw Error('Invalid filters');
  const combinations=x.combinations===undefined?[]:x.combinations;
  if(!Array.isArray(combinations)||combinations.length>100||!combinations.every(c=>isObject(c)&&typeof c.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(c.id)&&string(c.first,60)&&c.first.trim()&&string(c.middle,120)&&string(c.surname,60))||new Set(combinations.map(c=>c.id)).size!==combinations.length)throw Error('Invalid name combinations');
  const votes=Object.entries(x.votes);
  if(votes.length>20000||x.history.length>30000||x.custom.length>1000||x.shortlist.length>20000)throw Error('Workspace limit reached');
  if(!votes.every(([k,v])=>id(k)&&vote(v))||!x.history.every(h=>isObject(h)&&id(h.id)&&(h.previous===null||vote(h.previous)))||!x.custom.every(n=>isObject(n)&&id(n.id)&&n.id.startsWith('custom:')&&string(n.name,60)&&n.name.trim()&&gender(n.gender))||!x.shortlist.every(id))throw Error('Invalid choices');
  if(new Set(x.custom.map(n=>n.id)).size!==x.custom.length||new Set(x.shortlist).size!==x.shortlist.length)throw Error('Duplicate names');
  return {profile:{first:p.first,surname:p.surname,role:p.role,babySex:p.babySex,nickname:p.nickname,theme:p.theme,firstBaby:p.firstBaby,onboarded:p.onboarded},pregnancyDue:x.pregnancyDue,filters:{gender:f.gender,letter:f.letter,length:f.length,popularity,syllables,sort},combinations:combinations.map(c=>({id:c.id,first:c.first,middle:c.middle,surname:c.surname})),votes:Object.fromEntries(votes),history:x.history.map(h=>({id:h.id,previous:h.previous})),custom:x.custom.map(n=>({id:n.id,name:n.name,gender:n.gender})),shortlist:[...x.shortlist]};
}
export async function readBody(request){
  const limit=1000000;
  if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))throw Error('Expected JSON');
  if(Number(request.headers.get('Content-Length')||0)>limit||!request.body)throw Error('Invalid size');
  const reader=request.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Too large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}
  catch(e){try{await reader.cancel()}catch{}throw e}
}
export async function getWorkspace(db,userId){
  const row=await db.prepare('SELECT revision, state_json FROM account_workspaces WHERE user_id = ?').bind(userId).first();
  return row?{revision:row.revision,data:validateState(JSON.parse(row.state_json))}:{revision:0,data:null};
}
export async function putWorkspace(db,userId,revision,data){
  if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER-1)throw Error('Invalid revision');
  const canonical=validateState(data), body=JSON.stringify(canonical);
  if(new TextEncoder().encode(body).byteLength>950000)throw Error('Workspace too large');
  // First write may only insert; subsequent writes may only update the same revision.
  // One SQL statement makes compare-and-swap atomic even across devices.
  let row;
  if(revision===0)row=await db.prepare('INSERT INTO account_workspaces(user_id,revision,state_json) VALUES (?,1,?) ON CONFLICT(user_id) DO NOTHING RETURNING revision').bind(userId,body).first();
  else row=await db.prepare('UPDATE account_workspaces SET state_json=?, revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND revision=? RETURNING revision').bind(body,userId,revision).first();
  return row?{revision:row.revision}:null;
}

