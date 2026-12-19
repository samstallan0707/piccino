import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {preparationRequest} from '../preparation.mjs';
import {partnerRequest} from '../partner.mjs';

const FAMILY='00000000-0000-4000-8000-000000000001',BABY='00000000-0000-4000-8000-000000000002',
OTHER='00000000-0000-4000-8000-000000000003',OTHER_BABY='00000000-0000-4000-8000-000000000004';
function fixture(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
  for(const file of readdirSync(new URL('../migrations/',import.meta.url)).sort())if(file.endsWith('.sql'))sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const id of ['sam','daisy','stranger','other'])sqlite.prepare('INSERT INTO users(id,auth_issuer,auth_subject) VALUES(?,?,?)').run(id,'test',id);
  sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(FAMILY,BABY,'sam','daisy');
  const db={prepare(sql){return {bind(...args){const stmt=sqlite.prepare(sql);return {first:async()=>stmt.get(...args)||null,run:async()=>stmt.run(...args),all:async()=>({results:stmt.all(...args)}),execute:()=>({results:stmt.all(...args)})}}}},async batch(statements){sqlite.exec('BEGIN');try{const results=statements.map(s=>s.execute());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};
  const request=(id,body)=>preparationRequest(db,id,body);
  const list=async id=>(await request(id,{action:'list'})).lists;
  const create=async (id,overrides={})=>{const {id:key}=await request(id,{action:'create-list',kind:'hospital',title:'Hospital bag',suggestions:true,visibility:'private',...overrides});return (await list(id)).find(l=>l.id===key)};
  const fields={title:'My item',section:'',done:false,quantity:1,estimate:null,actual:null,url:'',notes:'Test notes',due:'',assignee:'none'};
  const add=async (id,l,overrides={})=>{const {id:key}=await request(id,{action:'create-item',listId:l.id,listRevision:l.revision,...fields,...overrides});return (await list(id)).find(x=>x.id===l.id).items.find(i=>i.id===key)};
  return {sqlite,db,request,list,create,fields,add};
}
const itemArgs=(l,i)=>({listId:l.id,listRevision:l.revision,id:i.id,revision:i.revision});
const shared={visibility:'shared',connectionId:FAMILY};
test('starter templates are optional, atomic and never duplicated in the same family or private scope',async()=>{
  const f=fixture(),l=await f.create('sam',shared);
  assert.equal(l.items.length,14);assert.deepEqual([...new Set(l.items.map(i=>i.section))],['Mum','Baby','Partner']);
  assert.equal(l.sharedWithCurrent,true);
  const partner=(await f.list('daisy'))[0];assert.equal(partner.id,l.id);assert.equal(partner.owned,false);
  await assert.rejects(f.create('daisy',shared),e=>e.status===409);
  // Same template is allowed in a separate private space.
  const privateList=await f.create('daisy',{suggestions:false});assert.equal(privateList.items.length,0);
  await assert.rejects(f.create('daisy'),e=>e.status===409);
  assert.equal((await f.list('sam')).length,1);assert.equal((await f.list('daisy')).length,2);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM preparation_items').get().n,14);
  assert.deepEqual(await f.list('stranger'),[]);
});
test('shared tasks can be created, edited, assigned, completed and removed by either parent; perspective is correct',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'tasks',title:'Things to do',suggestions:false,...shared});
  const task=await f.add('daisy',l,{assignee:'me',due:'2027-01-20'});
  assert.equal(task.assignee,'me');
  const samList=(await f.list('sam'))[0],samTask=samList.items[0];
  assert.equal(samTask.assignee,'partner');assert.equal(samTask.due,'2027-01-20');assert.equal(samTask.notes,'Test notes');
  await f.request('sam',{action:'edit-item',...itemArgs(samList,samTask),...f.fields,title:'Updated by Sam',assignee:'both'});
  const current=(await f.list('daisy'))[0].items[0];assert.equal(current.assignee,'both');assert.equal(current.title,'Updated by Sam');
  await assert.rejects(f.request('daisy',{action:'toggle-item',...itemArgs(l,task),done:true}),e=>e.status===409);
  await f.request('daisy',{action:'toggle-item',...itemArgs(l,current),done:true});
  assert.deepEqual(await f.request('sam',{action:'summary'}),{total:1,done:1});
  assert.deepEqual(await f.request('daisy',{action:'summary'}),{total:1,done:1});
  assert.deepEqual(await f.request('stranger',{action:'summary'}),{total:0,done:0});
  await f.request('daisy',{action:'remove-item',...itemArgs(l,(await f.list('daisy'))[0].items[0])});
  assert.equal((await f.list('sam'))[0].items.length,0);
});
test('unshared tasks and list mutations cannot be accessed by linked partners or unrelated accounts',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'custom',title:'Private',suggestions:false}),i=await f.add('sam',l);
  for(const id of ['daisy','stranger']){
    assert.deepEqual(await f.list(id),[]);
    for(const action of ['toggle-item','remove-item','edit-item','create-item','edit-list','remove-list'])await assert.rejects(f.request(id,{action,...itemArgs(l,i),...f.fields}),e=>e.status===404);
  }
  await assert.rejects(f.add('sam',l,{assignee:'both'}),e=>e.status===400);
  await assert.rejects(f.create('sam',{...shared,connectionId:OTHER}),e=>e.status===403);
  assert.doesNotMatch(JSON.stringify(await f.list('sam')),/owner_id|family_id|assignment_epoch/);
});
test('only creator changes sharing or deletes lists, partner can rename; stale deletion snapshot protects new tasks',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'tasks',title:'Tasks',suggestions:false,...shared});
  await assert.rejects(f.request('daisy',{action:'edit-list',listId:l.id,listRevision:l.revision,title:'Private',visibility:'private'}),e=>e.status===403);
  await assert.rejects(f.request('daisy',{action:'remove-list',listId:l.id,listRevision:l.revision,items:[]}),e=>e.status===403);
  await f.request('daisy',{action:'edit-list',listId:l.id,listRevision:l.revision,title:'Our tasks',visibility:'shared'});
  const updated=(await f.list('sam'))[0];assert.equal(updated.title,'Our tasks');
  const i=await f.add('daisy',updated);
  await assert.rejects(f.request('sam',{action:'remove-list',listId:l.id,listRevision:updated.revision,items:[]}),e=>e.status===409);
  await f.request('sam',{action:'remove-list',listId:l.id,listRevision:updated.revision,items:[{id:i.id,revision:i.revision}]});
  assert.deepEqual(await f.list('sam'),[]);assert.deepEqual(await f.list('daisy'),[]);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM preparation_items').get().n,0);
});
test('unsharing, disconnection and new connections do not leak previous checklists or assignments',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'tasks',title:'Tasks',suggestions:false,...shared});
  await f.add('sam',l,{assignee:'partner'});
  await f.add('sam',l,{assignee:'both'});
  await f.request('sam',{action:'edit-list',listId:l.id,listRevision:l.revision,title:'Private tasks',visibility:'private'});
  assert.deepEqual(await f.list('daisy'),[]);
  let current=(await f.list('sam'))[0];assert.deepEqual(current.items.map(i=>i.assignee),['none','me']);
  await f.request('sam',{action:'edit-list',listId:l.id,listRevision:current.revision,title:'Shared tasks',...shared});
  current=(await f.list('sam'))[0];assert.deepEqual(current.items.map(i=>i.assignee),['none','me']);
  await f.request('sam',{action:'edit-item',...itemArgs(current,current.items[0]),...f.fields,assignee:'partner'});
  await partnerRequest(f.db,'sam',{action:'disconnect',connectionId:FAMILY},()=>{});
  assert.deepEqual(await f.list('daisy'),[]);assert.deepEqual((await f.list('sam'))[0].items.map(i=>i.assignee),['none','me']);
  f.sqlite.prepare('INSERT INTO partner_connections(family_id,baby_id,owner_id,partner_id) VALUES(?,?,?,?)').run(OTHER,OTHER_BABY,'sam','other');
  assert.deepEqual(await f.list('other'),[]);
  current=(await f.list('sam'))[0];await f.request('sam',{action:'edit-list',listId:l.id,listRevision:current.revision,title:'Shared again',visibility:'shared',connectionId:OTHER});
  assert.deepEqual((await f.list('other'))[0].items.map(i=>i.assignee),['none','partner']);
});
test('atomic access check stops a partner write racing with disconnection',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'tasks',title:'Shared',suggestions:false,...shared}),i=await f.add('sam',l);
  const orig=f.db.prepare;let closed=false;
  f.db.prepare=sql=>{if(!closed&&sql.includes('UPDATE preparation_items SET done=')){closed=true;f.sqlite.prepare('UPDATE partner_connections SET closed_at=CURRENT_TIMESTAMP WHERE family_id=?').run(FAMILY)}return orig(sql)};
  await assert.rejects(f.request('daisy',{action:'toggle-item',...itemArgs(l,i),done:true}),e=>e.status===409);
  assert.equal((await f.list('sam'))[0].items[0].done,false);assert.deepEqual(await f.list('daisy'),[]);
});
test('shopping fields preserve exact pence, quantities, HTTPS product URLs and bounded values',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'shopping',title:'Shopping',suggestions:false});
  const i=await f.add('sam',l,{section:'Clothing',quantity:3,estimate:199,actual:150,url:'https://example.com/product',done:true});
  assert.equal(i.quantity,3);assert.equal(i.estimate,199);assert.equal(i.actual,150);assert.equal(i.url,'https://example.com/product');
  for(const fields of [{quantity:0},{quantity:1.2},{quantity:100},{estimate:-1},{actual:1.1},{notes:'x'.repeat(1001)},{url:'javascript:alert(1)'},{url:'http://example.com'},{url:'https://u:p@example.com'},{due:'2027-02-29'},{section:'Mum'},{title:''},{done:'yes'}])await assert.rejects(f.add('sam',l,{section:'Clothing',...fields}),e=>e.status===400);
  const other=await f.create('sam',{kind:'custom',title:'Other',suggestions:false});
  await assert.rejects(f.add('sam',other,{estimate:1}),e=>e.status===400);
  await assert.rejects(f.request('sam',{action:'toggle-item',...itemArgs(other,i),done:true}),e=>e.status===409);
});
test('checklist and item limits are enforced; applying migration again preserves existing app data',async()=>{
  const f=fixture(),l=await f.create('sam',{kind:'custom',title:'Custom',suggestions:false});
  const q=f.sqlite.prepare("INSERT INTO preparation_items(id,list_id,title) VALUES(?,?,'Test')");
  for(let n=0;n<60;n++)q.run('q'+n,l.id);
  await assert.rejects(f.add('sam',l),e=>e.status===409);
  for(let n=0;n<11;n++)await f.create('sam',{kind:'custom',title:'List '+n,suggestions:false});
  await assert.rejects(f.create('sam',{kind:'custom',title:'Too many',suggestions:false}),e=>e.status===409);
  const before=f.sqlite.prepare('SELECT * FROM partner_connections').all(), lists=(await f.list('sam')).length;
  f.sqlite.exec(readFileSync(new URL('../migrations/0010_preparation.sql',import.meta.url),'utf8'));
  assert.equal((await f.list('sam')).length,lists);assert.deepEqual(f.sqlite.prepare('SELECT * FROM partner_connections').all(),before);
});
