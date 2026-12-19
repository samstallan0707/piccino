import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {calendarRequest} from '../calendar.mjs';
import {partnerRequest} from '../partner.mjs';

const FAMILY='00000000-0000-4000-8000-000000000001',BABY='00000000-0000-4000-8000-000000000002',
OTHER='00000000-0000-4000-8000-000000000003',OTHER_BABY='00000000-0000-4000-8000-000000000004';
function fixture(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
  for(const file of readdirSync(new URL('../migrations/',import.meta.url)).sort())if(file.endsWith('.sql'))sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const id of ['sam','daisy','stranger','other'])sqlite.prepare('INSERT INTO users(id,auth_issuer,auth_subject) VALUES(?,?,?)').run(id,'test',id);
  sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(FAMILY,BABY,'sam','daisy');
  const db={prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {first:async()=>stmt.get(...args)||null,run:async()=>stmt.run(...args),all:async()=>({results:stmt.all(...args)})}}}}};
  const request=(id,body)=>calendarRequest(db,id,body);
  const fields={title:'Our scan',category:'scan',date:'2027-01-12',time:'09:30',location:'Test clinic',notes:'Synthetic notes',visibility:'private'};
  return {sqlite,db,request,fields,create:(id,overrides={})=>request(id,{action:'create',...fields,...overrides}),list:async id=>(await request(id,{action:'list'})).events};
}
test('private by explicit choice; only current partner receives shared events, no owner or family ID leaks',async()=>{
  const f=fixture(),{event:p}=await f.create('sam'),{event:s}=await f.create('sam',{visibility:'shared',connectionId:FAMILY,title:'Shared scan'});
  assert.equal(p.owned,true);assert.equal(s.sharedWithCurrent,true);
  assert.deepEqual((await f.list('sam')).map(e=>e.title).sort(),['Our scan','Shared scan']);
  const rows=await f.list('daisy');assert.equal(rows.length,1);assert.equal(rows[0].id,s.id);assert.equal(rows[0].owned,false);assert.equal(rows[0].notes,'Synthetic notes');
  assert.deepEqual(await f.list('stranger'),[]);
  assert.ok(!('owner_id' in rows[0])&&!('family_id' in rows[0]));
  await assert.rejects(f.request('daisy',{action:'edit',id:s.id,revision:1,...f.fields}),e=>e.status===404);
  await assert.rejects(f.request('stranger',{action:'remove',id:s.id,revision:1}),e=>e.status===404);
  await assert.rejects(f.request('daisy',{action:'remove',id:s.id,revision:1}),e=>e.status===404);
  const {event:d}=await f.create('daisy',{visibility:'shared',connectionId:FAMILY,title:'Midwife visit',category:'midwife'});
  assert.ok((await f.list('sam')).some(e=>e.id===d.id&&!e.owned));
});
test('editing reschedules and unshares, rejects stale revision, removes only owned event',async()=>{
  const f=fixture(),{event:e}=await f.create('sam',{visibility:'shared',connectionId:FAMILY});
  const {event:updated}=await f.request('sam',{action:'edit',id:e.id,revision:1,...f.fields,date:'2027-02-03',time:'',visibility:'private'});
  assert.equal(updated.revision,2);assert.equal(updated.date,'2027-02-03');assert.equal(updated.time,'');assert.deepEqual(await f.list('daisy'),[]);
  await assert.rejects(f.request('sam',{action:'edit',id:e.id,revision:1,...f.fields}),e=>e.status===409);
  await assert.rejects(f.request('sam',{action:'remove',id:e.id,revision:1}),e=>e.status===409);
  assert.deepEqual(await f.request('sam',{action:'remove',id:e.id,revision:2}),{removed:true});
  assert.deepEqual(await f.list('sam'),[]);
});
test('disconnection and relinking isolate old events; owners retain their events',async()=>{
  const f=fixture(),{event:e}=await f.create('sam',{visibility:'shared',connectionId:FAMILY});
  await partnerRequest(f.db,'sam',{action:'disconnect',connectionId:FAMILY},()=>{});
  assert.deepEqual(await f.list('daisy'),[]);
  const owner=(await f.list('sam'))[0];assert.equal(owner.id,e.id);assert.equal(owner.sharedWithCurrent,false);
  await assert.rejects(f.create('sam',{visibility:'shared',connectionId:FAMILY}),e=>e.status===403);
  f.sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(OTHER,OTHER_BABY,'sam','other');
  assert.deepEqual(await f.list('other'),[]);
  await f.request('sam',{action:'edit',id:e.id,revision:1,...f.fields,visibility:'shared',connectionId:OTHER});
  assert.equal((await f.list('other'))[0].id,e.id);assert.deepEqual(await f.list('daisy'),[]);
});
test('race: connection closes after preflight but before atomic write',async()=>{
  const f=fixture();const prepare=f.db.prepare;let intercepted=false;
  f.db.prepare=sql=>{if(!intercepted&&sql.includes('INSERT INTO calendar_events')){intercepted=true;f.sqlite.prepare('UPDATE partner_connections SET closed_at=CURRENT_TIMESTAMP WHERE family_id=?').run(FAMILY)}return prepare(sql)};
  await assert.rejects(f.create('sam',{visibility:'shared',connectionId:FAMILY}),e=>e.status===409);
  assert.deepEqual(await f.list('sam'),[]);
});
test('strict dates/times, bounded fields, fake family IDs, quota and sorted dates',async()=>{
  const f=fixture();
  for(const overrides of [{date:'2027-02-29'},{date:'2101-01-01'},{time:'24:00'},{time:'9:00'},{notes:'x'.repeat(1501)},{title:''},{title:'x\n'},{category:'unknown'},{visibility:'public'},{visibility:'shared',connectionId:'not-a-uuid'}])await assert.rejects(f.create('sam',overrides),e=>e.status===400);
  await assert.rejects(f.create('sam',{visibility:'shared',connectionId:OTHER}),e=>e.status===403);
  await f.create('sam',{date:'2028-02-29',time:'23:59'});
  await f.create('sam',{date:'2027-01-01',time:'08:00'});
  assert.deepEqual((await f.list('sam')).map(e=>e.date),['2027-01-01','2028-02-29']);
  const insert=f.sqlite.prepare("INSERT INTO calendar_events(id,owner_id,title,category,event_date) VALUES(?, 'sam','Test','other','2027-01-01')");
  for(let i=0;i<198;i++)insert.run('quota-'+i);
  await assert.rejects(f.create('sam'),e=>e.status===409);
  assert.equal((await f.list('sam')).length,200);
});
test('migration is idempotent and leaves old cloud data and original memories untouched',()=>{
  const f=fixture();
  const id='00000000-0000-4000-8000-000000000099';
  f.sqlite.prepare("INSERT INTO memories(id,owner_id,family_id,title,category,memory_date,photo_bytes) VALUES(?, 'sam',?, 'Existing scan','scan','2026-01-01',88)").run(id,FAMILY);
  const before=f.sqlite.prepare('SELECT * FROM memories').all(),partner=f.sqlite.prepare('SELECT * FROM partner_connections').all();
  f.sqlite.exec(readFileSync(new URL('../migrations/0009_calendar_events.sql',import.meta.url),'utf8'));
  assert.deepEqual(f.sqlite.prepare('SELECT * FROM memories').all(),before);
  assert.deepEqual(f.sqlite.prepare('SELECT * FROM partner_connections').all(),partner);
});
