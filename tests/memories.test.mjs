import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {memoryRequest,PHOTO_LIMIT} from '../memories.mjs';
import {partnerRequest} from '../partner.mjs';

const FAMILY='00000000-0000-4000-8000-000000000001',BABY='00000000-0000-4000-8000-000000000002';
const OTHER='00000000-0000-4000-8000-000000000003',OTHER_BABY='00000000-0000-4000-8000-000000000004';
const JPEG=Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKgAFFf/2Q==','base64'));
function fixture(migrate=true,extended=true){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON');
  const files=['0001_initial.sql','0002_family_permissions.sql','0003_account_workspaces.sql','0004_partner_connections.sql','0005_invite_email_limits.sql','0006_match_read_receipts.sql','0007_memories.sql','0008_memory_content.sql'];
  for(const file of files.slice(0,migrate?(extended?8:7):6))sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const id of ['sam','daisy','other','stranger'])sqlite.prepare('INSERT INTO users(id,auth_issuer,auth_subject) VALUES(?,?,?)').run(id,'test',id);
  const workspace=JSON.stringify({profile:{onboarded:true,nickname:'Test baby',babySex:'Unknown'},pregnancyDue:'2027-04-01',votes:{'seed:amelia':'love'}});
  sqlite.prepare('INSERT INTO account_workspaces(user_id,revision,state_json) VALUES(?,1,?)').run('sam',workspace);
  sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(FAMILY,BABY,'sam','daisy');
  const db={prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {first:async()=>stmt.get(...args)||null,run:async()=>stmt.run(...args),all:async()=>({results:stmt.all(...args)}),execute:()=>({results:stmt.all(...args)})}}}},async batch(statements){sqlite.exec('BEGIN');try{const results=statements.map(s=>s.execute());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};
  const objects=new Map();let failDelete=false;
  const bucket={get:async key=>objects.has(key)?{body:new Blob([objects.get(key)])}:null,put:async(key,bytes)=>objects.set(key,new Uint8Array(bytes)),delete:async key=>{if(failDelete)throw Error('simulated R2 failure');objects.delete(key)}};
  const json=(id,body)=>memoryRequest(db,bucket,id,new Request('https://piccino.test/api/memories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
  const add=(id,overrides={},photo=JPEG)=>{const form=new FormData();form.append('metadata',JSON.stringify({title:'First scan',date:'2026-11-01',caption:'Test only',category:'scan',visibility:'private',...overrides}));for(const image of photo===null?[]:Array.isArray(photo)?photo:[photo])form.append('photo',new Blob([image],{type:'image/jpeg'}),'test.jpg');return memoryRequest(db,bucket,id,new Request('https://piccino.test/api/memories',{method:'POST',body:form}))};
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
  await assert.rejects(f.json('daisy',{action:'edit',id:m.id,revision:m.revision}),e=>e.status===404);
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
  await assert.rejects(f.add('sam',{},new Uint8Array(PHOTO_LIMIT+40000)),e=>[400,413].includes(e.status));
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

test('additive upgrade retains legacy image keys and old photo entries',async()=>{
  const f=fixture(true,false),{entry:old}=await f.add('sam',{visibility:'shared',connectionId:FAMILY});
  assert.equal((await f.json('sam',{action:'list'})).extended,false);
  assert.ok(f.objects.has('memories/'+old.id+'.jpg'));
  await assert.rejects(f.add('sam',{story:'A new story'},[JPEG,JPEG]),e=>e.status===503);
  const sql=readFileSync(new URL('../migrations/0008_memory_content.sql',import.meta.url),'utf8');f.sqlite.exec(sql);f.sqlite.exec(sql);
  const migrated=(await f.json('daisy',{action:'detail',id:old.id})).entry;
  assert.equal(migrated.title,old.title);assert.equal(migrated.photoCount,1);assert.deepEqual(migrated.photos,['primary']);assert.equal(migrated.story,'');
  assert.deepEqual(new Uint8Array(await (await f.json('daisy',{action:'photo',id:old.id})).arrayBuffer()),JPEG);
  assert.equal(f.objects.size,1);
});
test('journals and letters have full private stories; list returns only a preview',async()=>{
  const f=fixture(),story='Dear little one, '+('we cannot wait to meet you.\n'.repeat(100));
  const {entry:letter}=await f.add('sam',{category:'letter',story,title:'A letter to baby'},null);
  assert.equal(letter.category,'letter');assert.equal(letter.story,story.trim());assert.equal(letter.photoCount,0);
  const list=(await f.list('sam'))[0];assert.equal(list.story,undefined);assert.equal(list.storyPreview.length,181);
  await assert.rejects(f.json('daisy',{action:'detail',id:letter.id}),e=>e.status===404);
  await assert.rejects(f.add('sam',{category:'journal',story:'   '},null),e=>e.status===400);
  await assert.rejects(f.add('sam',{category:'journal',story:'a'.repeat(8001)},null),e=>e.status===400);
  const {entry:j}=await f.add('daisy',{category:'journal',story:'A beautiful day.',visibility:'shared',connectionId:FAMILY},null);
  assert.equal((await f.json('sam',{action:'detail',id:j.id})).entry.story,'A beautiful day.');
  await assert.rejects(f.json('other',{action:'detail',id:j.id}),e=>e.status===404);
});
test('a memory can contain five photos, including additions to an existing memory; every photo is authorised',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{visibility:'shared',connectionId:FAMILY},[JPEG,JPEG,JPEG]);
  assert.equal(m.photoCount,3);assert.equal(m.photos[0],'primary');assert.equal(new Set(m.photos).size,3);
  assert.equal(f.objects.size,3);
  for(const photoId of m.photos){
    const response=await f.json('daisy',{action:'photo',id:m.id,photoId});
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),JPEG);
    await assert.rejects(f.json('stranger',{action:'photo',id:m.id,photoId}),e=>e.status===404);
  }
  const update={action:'edit',id:m.id,revision:m.revision,title:'Our scan update',visibility:'shared',connectionId:FAMILY};
  const {entry:updated}=await f.add('sam',update,[JPEG,JPEG]);
  assert.equal(updated.photoCount,5);assert.deepEqual(updated.photos.slice(0,3),m.photos);assert.equal(updated.revision,2);assert.equal(f.objects.size,5);
  await assert.rejects(f.add('sam',{...update,revision:2},[JPEG]),e=>e.status===400);
  await assert.rejects(f.add('sam',update,[JPEG]),e=>e.status===409);
  await assert.rejects(f.json('daisy',{action:'photo',id:m.id,photoId:'../private'}),e=>e.status===400);
  await f.json('sam',{action:'edit',id:m.id,revision:2,title:'Private now',caption:'',date:m.date,category:'scan',visibility:'private'});
  for(const photoId of updated.photos)await assert.rejects(f.json('daisy',{action:'photo',id:m.id,photoId}),e=>e.status===404);
  await assert.rejects(f.json('daisy',{action:'detail',id:m.id}),e=>e.status===404);
  await f.json('sam',{action:'remove',id:m.id});assert.equal(f.objects.size,0);assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM memory_content').get().n,0);
});
test('adding photos to a text-only entry uses a unique cover and counts against quota',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{category:'journal',story:'A private day'},null);
  const {entry:updated}=await f.add('sam',{action:'edit',id:m.id,revision:m.revision,category:'journal',story:'Updated entry'},[JPEG,JPEG]);
  assert.equal(updated.photoCount,2);assert.notEqual(updated.coverPhoto,'primary');assert.equal(updated.story,'Updated entry');
  assert.equal(f.sqlite.prepare('SELECT photo_bytes FROM memories WHERE id=?').get(m.id).photo_bytes,0);
  assert.equal(f.sqlite.prepare('SELECT extra_bytes FROM memory_content WHERE memory_id=?').get(m.id).extra_bytes,JPEG.length*2);
  assert.equal((await f.json('sam',{action:'photo',id:m.id,photoId:updated.coverPhoto})).status,200);
  await assert.rejects(f.json('sam',{action:'photo',id:m.id}),e=>e.status===404);
});
test('a race during attachment upload cannot overwrite the current entry or leave new photos referenced',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam');
  const put=f.bucket.put;let ran=false;
  f.bucket.put=async(...args)=>{await put(...args);if(!ran){ran=true;await f.json('sam',{action:'edit',id:m.id,revision:1,title:'Newer edit',caption:'',category:'scan',date:m.date,visibility:'private'})}};
  await assert.rejects(f.add('sam',{action:'edit',id:m.id,revision:1,title:'Stale edit'},[JPEG,JPEG]),e=>e.status===409);
  assert.equal(f.objects.size,1);
  const current=(await f.json('sam',{action:'detail',id:m.id})).entry;
  assert.equal(current.title,'Newer edit');assert.deepEqual(current.photos,['primary']);
});
test('rejects photo count and total request size before any upload',async()=>{
  const f=fixture();
  await assert.rejects(f.add('sam',{},Array(6).fill(JPEG)),e=>e.status===400);
  const big=new Uint8Array(5*1024*1024);big.set([255,216,255]);big.set([255,217],big.length-2);
  await assert.rejects(f.add('sam',{},[big,big,big]),e=>e.status===413);
  assert.equal(f.objects.size,0);
});
test('partial multi-photo upload fails atomically and removes already uploaded objects',async()=>{
  const f=fixture(),put=f.bucket.put;let calls=0;
  f.bucket.put=async(...args)=>{if(++calls===2)throw Error('R2 unavailable');return put(...args)};
  await assert.rejects(f.add('sam',{},[JPEG,JPEG,JPEG]),/R2 unavailable/);
  assert.deepEqual(await f.list('sam'),[]);assert.equal(f.objects.size,0);
});
test('private metadata and all photos remain hidden during partial multi-photo removal',async()=>{
  const f=fixture(),{entry:m}=await f.add('sam',{visibility:'shared',connectionId:FAMILY},[JPEG,JPEG,JPEG]);
  const del=f.bucket.delete;let calls=0;
  f.bucket.delete=async key=>{if(++calls===2)throw Error('Temporary R2 issue');return del(key)};
  assert.deepEqual(await f.json('sam',{action:'remove',id:m.id}),{removed:false,pending:true});
  assert.equal((await f.list('sam'))[0].pendingRemoval,true);assert.deepEqual(await f.list('daisy'),[]);
  for(const photoId of m.photos)await assert.rejects(f.json('sam',{action:'photo',id:m.id,photoId}),e=>e.status===404);
  f.bucket.delete=del;assert.deepEqual(await f.json('sam',{action:'remove',id:m.id}),{removed:true});assert.equal(f.objects.size,0);
});
