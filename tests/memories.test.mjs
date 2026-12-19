import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {memoryRequest,PHOTO_LIMIT} from '../memories.mjs';
import {partnerRequest} from '../partner.mjs';

const FAMILY='00000000-0000-4000-8000-000000000001',BABY='00000000-0000-4000-8000-000000000002';
const OTHER='00000000-0000-4000-8000-000000000003',OTHER_BABY='00000000-0000-4000-8000-000000000004';
const JPEG=Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKgAFFf/2Q==','base64'));
function fixture(migrate=true){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  const files=['0001_initial.sql','0002_family_permissions.sql','0003_account_workspaces.sql','0004_partner_connections.sql','0005_invite_email_limits.sql','0006_match_read_receipts.sql','0007_memories.sql'];
  for(const file of files.slice(0,migrate?7:6))sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const id of ['sam','daisy','other','stranger'])sqlite.prepare('INSERT INTO users(id,auth_issuer,auth_subject) VALUES(?,?,?)').run(id,'test',id);
  const workspace=JSON.stringify({profile:{onboarded:true,nickname:'Test baby',babySex:'Unknown'},pregnancyDue:'2027-04-01',votes:{'seed:amelia':'love'}});
  sqlite.prepare('INSERT INTO account_workspaces(user_id,revision,state_json) VALUES(?,1,?)').run('sam',workspace);
  sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(FAMILY,BABY,'sam','daisy');
  const db={prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {first:async()=>stmt.get(...args)||null,run:async()=>stmt.run(...args),all:async()=>({results:stmt.all(...args)})}}}}};
  const objects=new Map();let failDelete=false;
  const bucket={get:async key=>objects.has(key)?{body:new Blob([objects.get(key)])}:null,put:async(key,bytes)=>objects.set(key,new Uint8Array(bytes)),delete:async key=>{if(failDelete)throw Error('simulated R2 failure');objects.delete(key)}};
  const json=(id,body)=>memoryRequest(db,bucket,id,new Request('https://piccino.test/api/memories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
  const add=(id,overrides={},photo=JPEG)=>{const form=new FormData();form.append('metadata',JSON.stringify({title:'First scan',date:'2026-11-01',caption:'Test only',category:'scan',visibility:'private',...overrides}));if(photo!==null)form.append('photo',new Blob([photo],{type:'image/jpeg'}),'test.jpg');return memoryRequest(db,bucket,id,new Request('https://piccino.test/api/memories',{method:'POST',body:form}))};
  const list=async id=>(await json(id,{action:'list'})).entries;
  return {sqlite,db,bucket,objects,json,add,list,workspace,failDelete:v=>failDelete=v};
}
test('private photo and metadata are visible only to their uploader; no public storage data appears in lists',async()=>{
  const f=fixture(),{entry}=await f.add('sam');
  assert.equal(entry.owned,true);assert.equal(entry.hasPhoto,true);assert.equal(entry.visibility,'private');assert.equal(entry.week,18);
  assert.equal(f.objects.size,1);
  assert.equal((await f.list('sam')).length,1);
  assert.deepEqual(await f.list('daisy'),[]);assert.deepEqual(await f.list('stranger'),[]);
  for(const id of ['daisy','stranger'])await assert.rejects(f.json(id,{action:'photo',id:entry.id}),e=>e.status===404);
  const response=await f.json('sam',{action:'photo',id:entry.id});
  assert.equal(response.headers.get('content-type'),'image/jpeg');assert.match(response.headers.get('cache-control'),/no-store/);
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),JPEG);
  assert.doesNotMatch(JSON.stringify(await f.list('sam')),/memories\/|\.jpg|owner_id|family_id|https:/);
  assert.equal(f.sqlite.prepare('SELECT state_json FROM account_workspaces WHERE user_id=?').get('sam').state_json,f.workspace);
});
test('shared photos are accessible to both parents, not outsiders; only uploader can edit or remove',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{visibility:'shared',connectionId:FAMILY});
  const daisy=(await f.list('daisy'))[0];assert.equal(daisy.id,m.id);assert.equal(daisy.owned,false);assert.equal(daisy.sharedWithCurrent,true);
  assert.equal((await f.json('daisy',{action:'photo',id:m.id})).status,200);
  assert.deepEqual(await f.list('other'),[]);
  await assert.rejects(f.json('other',{action:'photo',id:m.id}),e=>e.status===404);
  await assert.rejects(f.json('daisy',{action:'remove',id:m.id}),e=>e.status===404);
  await assert.rejects(f.json('daisy',{action:'edit',id:m.id}),e=>e.status===404);
  await f.json('sam',{action:'edit',id:m.id,revision:m.revision,title:'Changed',caption:'',date:m.date,category:'scan',visibility:'private'});
  assert.deepEqual(await f.list('daisy'),[]);
  await assert.rejects(f.json('daisy',{action:'photo',id:m.id}),e=>e.status===404);
  await assert.rejects(f.json('sam',{action:'edit',id:m.id,revision:m.revision,title:'Old version',caption:'',date:m.date,category:'scan',visibility:'private'}),e=>e.status===409);
});
test('disconnection and relinking never expose archived shared memories to a new partner',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{visibility:'shared',connectionId:FAMILY});
  await partnerRequest(f.db,'sam',{action:'disconnect',connectionId:FAMILY},()=>{});
  assert.deepEqual(await f.list('daisy'),[]);
  await assert.rejects(f.json('daisy',{action:'photo',id:m.id}),e=>e.status===404);
  assert.equal((await f.list('sam'))[0].id,m.id);
  await assert.rejects(f.add('sam',{visibility:'shared',connectionId:FAMILY}),e=>e.status===403);
  f.sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(OTHER,OTHER_BABY,'sam','other');
  assert.deepEqual(await f.list('other'),[]);
  assert.equal((await f.list('sam'))[0].sharedWithCurrent,false);
  await assert.rejects(f.json('other',{action:'photo',id:m.id}),e=>e.status===404);
});
test('photo deletion hides the memory immediately and retries failed R2 removal',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{visibility:'shared',connectionId:FAMILY});
  f.failDelete(true);
  assert.deepEqual(await f.json('sam',{action:'remove',id:m.id}),{removed:false,pending:true});
  assert.equal((await f.list('sam'))[0].pendingRemoval,true);assert.deepEqual(await f.list('daisy'),[]);
  await assert.rejects(f.json('sam',{action:'photo',id:m.id}),e=>e.status===404);
  f.failDelete(false);
  assert.deepEqual(await f.json('sam',{action:'remove',id:m.id}),{removed:true});
  assert.deepEqual(await f.list('sam'),[]);assert.equal(f.objects.size,0);
});
test('text-only entries, category fields, bounded photo uploads and stale connection checks',async()=>{
  const f=fixture(),{entry:m}=await f.add('daisy',{title:'Little milestone',category:'milestone'},null);
  assert.equal(m.hasPhoto,false);assert.equal(f.objects.size,0);
  await assert.rejects(f.add('sam',{title:'',category:'scan'}),e=>e.status===400);
  await assert.rejects(f.add('sam',{date:'2026-02-30'}),e=>e.status===400);
  await assert.rejects(f.add('sam',{visibility:'shared',connectionId:OTHER}),e=>e.status===403);
  await assert.rejects(f.add('sam',{},new TextEncoder().encode('<svg>x</svg>')),e=>e.status===400);
  await assert.rejects(f.add('sam',{},new Uint8Array(PHOTO_LIMIT+40000)),e=>e.status===413);
  assert.equal(f.objects.size,0);
});
test('missing storage or migration cannot affect account or partner reads',async()=>{
  const f=fixture(false);
  const req=new Request('https://piccino.test/api/memories',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"list"}'});
  await assert.rejects(memoryRequest(f.db,null,'sam',req),e=>e.status===503);
  await assert.rejects(f.add('sam'),/no such table: memories/);
  assert.equal(f.objects.size,0);
  const partner=await partnerRequest(f.db,'sam',{action:'read'},()=>{});
  assert.equal(partner.connected,true);assert.equal(partner.baby.nickname,'Test baby');
});
test('a connection closed during the upload prevents the shared record and rolls back its image',async()=>{
  const f=fixture(),put=f.bucket.put;
  f.bucket.put=async(...args)=>{await put(...args);await partnerRequest(f.db,'sam',{action:'disconnect',connectionId:FAMILY},()=>{})};
  await assert.rejects(f.add('sam',{visibility:'shared',connectionId:FAMILY}),e=>e.status===409);
  assert.equal(f.objects.size,0);assert.deepEqual(await f.list('sam'),[]);
});
test('photo access is rechecked if the connection closes during R2 retrieval',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{visibility:'shared',connectionId:FAMILY});
  const get=f.bucket.get;f.bucket.get=async key=>{const obj=await get(key);await partnerRequest(f.db,'sam',{action:'disconnect',connectionId:FAMILY},()=>{});return obj};
  await assert.rejects(f.json('daisy',{action:'photo',id:m.id}),e=>e.status===404);
});
