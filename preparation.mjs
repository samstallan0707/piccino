import {activePartnerScope as scope,activePartnerScopeArgs as scopeArgs} from './partner.mjs';
export class PreparationError extends Error {constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new PreparationError(status,message)};
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const revision=v=>Number.isSafeInteger(v)&&v>=1&&v<Number.MAX_SAFE_INTEGER-1;
const safeText=(v,max,lines=false)=>typeof v==='string'&&v.length<=max&&!(lines?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(v);
const date=v=>v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1900-01-01'&&v<='2100-12-31'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const cash=v=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=10000000;
const https=v=>{if(v==='')return true;if(!safeText(v,500))return false;try{const u=new URL(v);return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password}catch{return false}};
const TEMPLATE={
  hospital:{title:'Hospital bag',sections:['Mum','Baby','Partner'],rows:[
    ['Mum','Comfortable clothing'],['Mum','Toiletries'],['Mum','Slippers'],['Mum','Phone charger'],['Mum','Maternity notes'],
    ['Baby','Bodysuits'],['Baby','Sleepsuits'],['Baby','Nappies'],['Baby','Going-home outfit'],['Baby','Blanket'],
    ['Partner','Change of clothes'],['Partner','Snacks'],['Partner','Phone charger'],['Partner','Water bottle']
  ]},
  shopping:{title:'Baby shopping',sections:['Clothing','Sleeping','Feeding','Bathing','Travel','Changing','Other'],rows:[
    ['Clothing','Bodysuits'],['Clothing','Sleepsuits'],['Clothing','Socks'],['Sleeping','Cot or crib'],['Sleeping','Suitable mattress'],['Sleeping','Fitted sheets'],
    ['Feeding','Feeding supplies'],['Feeding','Muslins'],['Bathing','Baby towels'],['Bathing','Bathing supplies'],['Travel','Car seat'],['Travel','Pushchair'],
    ['Changing','Nappies'],['Changing','Changing mat'],['Changing','Changing bag'],['Other','Laundry supplies']
  ]},
  nursery:{title:'Nursery preparation',sections:[''],rows:[['','Plan the nursery layout'],['','Prepare furniture'],['','Organise baby clothes'],['','Set up storage'],['','Prepare changing area'],['','Wash bedding']]},
  tasks:{title:'Things to do',sections:[''],rows:[['','Prepare hospital bags'],['','Wash baby clothes'],['','Plan travel to hospital'],['','Organise support for when baby arrives']]},
  custom:{title:'Custom checklist',sections:[''],rows:[]}
};
const kindValid=k=>Object.hasOwn(TEMPLATE,k);
const LIST_LIMIT=12,ITEM_LIMIT=60;
const access=(alias='l')=>`(${alias}.owner_id=? OR ${alias}.family_id IN (SELECT family_id FROM (${scope})))`;
const accessArgs=id=>[id,...scopeArgs(id)];
const activeFamily=async(db,id)=>(await db.prepare(`SELECT family_id FROM (${scope})`).bind(...scopeArgs(id)).first())?.family_id||null;
async function accessible(db,id,key){const row=await db.prepare(`SELECT l.* FROM preparation_lists l WHERE l.id=? AND ${access()}`).bind(key,...accessArgs(id)).first();if(!row)fail(404,'Checklist not found.');return row}
async function targetFamily(db,id,body){if(body.visibility==='private')return null;if(body.visibility!=='shared'||!validId(body.connectionId))fail(400,'Choose your current partner connection.');if(await activeFamily(db,id)!==body.connectionId)fail(403,'Your partner connection has changed.');return body.connectionId}
function publicList(l,id,family){return {id:l.id,title:l.title,kind:l.kind,owned:l.owner_id===id,visibility:l.family_id?'shared':'private',sharedWithCurrent:!!family&&l.family_id===family,revision:l.revision,items:[]}}
function publicItem(r,l,id,family){
  const current=!!family&&l.family_id===family,owned=l.owner_id===id;
  let assignee=r.assignee;
  if(!current||r.assignment_epoch!==l.share_epoch){if(assignee==='partner')assignee='none';else if(assignee==='both')assignee='owner'}
  if(assignee==='owner')assignee=owned?'me':'partner';else if(assignee==='partner')assignee=owned?'partner':'me';
  return {id:r.item_id,title:r.item_title,section:r.section,done:!!r.done,quantity:r.quantity,estimate:r.estimate_pence,actual:r.actual_pence,url:r.product_url,notes:r.notes,due:r.due_date,assignee,revision:r.item_revision};
}
async function list(db,id){
  const family=await activeFamily(db,id);
  const rows=(await db.prepare(`SELECT l.*,i.id AS item_id,i.title AS item_title,i.section,i.done,i.quantity,i.estimate_pence,i.actual_pence,i.product_url,i.notes,i.due_date,i.assignee,i.assignment_epoch,i.revision AS item_revision
    FROM preparation_lists l LEFT JOIN preparation_items i ON i.list_id=l.id WHERE ${access()} ORDER BY l.kind,l.title,l.id,i.rowid`).bind(...accessArgs(id)).all()).results;
  const lists=new Map();
  for(const row of rows){if(!lists.has(row.id))lists.set(row.id,publicList(row,id,family));if(row.item_id)lists.get(row.id).items.push(publicItem(row,row,id,family))}
  return {connectionId:family,lists:[...lists.values()]};
}
async function summary(db,id){
  const r=await db.prepare(`SELECT COUNT(i.id) AS total,COALESCE(SUM(i.done),0) AS done FROM preparation_lists l LEFT JOIN preparation_items i ON i.list_id=l.id WHERE ${access()}`).bind(...accessArgs(id)).first();
  return {total:r.total,done:r.done};
}
function listTitle(v){if(!safeText(v,80)||!v.trim())fail(400,'Enter a checklist name.');return v.trim()}
async function createList(db,id,body){
  if(!kindValid(body.kind)||typeof body.suggestions!=='boolean')fail(400,'Choose a checklist type.');
  const title=listTitle(body.title),family=await targetFamily(db,id,body),key=crypto.randomUUID();
  const insert=db.prepare(`INSERT INTO preparation_lists(id,owner_id,family_id,kind,title)
    SELECT ?,?,?,?,? WHERE (? IS NULL OR ? IN (SELECT family_id FROM (${scope})))
    AND (SELECT COUNT(*) FROM preparation_lists WHERE owner_id=?)<?
    ON CONFLICT DO NOTHING RETURNING id`).bind(key,id,family,body.kind,title,family,family,...scopeArgs(id),id,LIST_LIMIT);
  const seeds=body.suggestions?TEMPLATE[body.kind].rows:[];
  const statements=[insert,...seeds.map(([section,title])=>db.prepare('INSERT INTO preparation_items(id,list_id,title,section) SELECT ?,id,?,? FROM preparation_lists WHERE id=? AND owner_id=?').bind(crypto.randomUUID(),title,section,key,id))];
  const results=await db.batch(statements);
  if(!results[0]?.results?.length)fail(409,'This starter checklist already exists, your connection changed, or your checklist limit was reached.');
  return {id:key};
}
function itemFields(body,l,id,active){
  if(!safeText(body.title,100)||!body.title.trim()||!TEMPLATE[l.kind].sections.includes(body.section)||typeof body.done!=='boolean'||!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>99||!cash(body.estimate)||!cash(body.actual)||!https(body.url)||!safeText(body.notes,1000,true)||!date(body.due)||!['none','me','partner','both'].includes(body.assignee))fail(400,'Check the task details, quantity, costs and product link.');
  const shopping=l.kind==='shopping', shared=!!active&&l.family_id===active;
  if(!shopping&&(body.quantity!==1||body.estimate!==null||body.actual!==null||body.url!==''))fail(400,'Shopping details are available for shopping lists only.');
  if(!shared&&['partner','both'].includes(body.assignee))fail(400,'Share with a connected partner before assigning this task to them.');
  const own=l.owner_id===id;
  const a=body.assignee==='me'?(own?'owner':'partner'):body.assignee==='partner'?(own?'partner':'owner'):body.assignee;
  return [body.title.trim(),body.section,Number(body.done),body.quantity,body.estimate,body.actual,body.url,body.notes.trim(),body.due,a,l.share_epoch];
}
const listMatch=(alias='l')=>`${alias}.id=? AND ${alias}.revision=? AND ${access(alias)}`;
const lmArgs=(l,id)=>[l.id,l.revision,...accessArgs(id)];
function changed(){fail(409,'This checklist or item has changed. Refresh and try again.')}
export async function preparationRequest(db,id,body){
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Invalid preparation request.');
  if(body.action==='list')return list(db,id);
  if(body.action==='summary')return summary(db,id);
  if(body.action==='create-list')return createList(db,id,body);
  if(!validId(body.listId)||!revision(body.listRevision))fail(400,'Invalid checklist or revision.');
  const l=await accessible(db,id,body.listId);
  if(l.revision!==body.listRevision)changed();
  if(body.action==='edit-list'){
    const title=listTitle(body.title);
    // Only the creator decides who can see a checklist. The other current
    // parent may rename it, but cannot move it to their own private scope.
    const family=l.owner_id===id?await targetFamily(db,id,body):l.family_id;
    if(l.owner_id!==id&&body.visibility!=='shared')fail(403,'Only the creator can change sharing.');
    const candidate=await db.prepare(`SELECT id FROM preparation_lists WHERE kind=? AND id<>? AND (?<>'custom') AND ((? IS NULL AND family_id IS NULL AND owner_id=?) OR (family_id=?))`).bind(l.kind,l.id,l.kind,family,l.owner_id,family).first();
    if(candidate)fail(409,'A checklist of this type already exists in that space.');
    let row;
    try{row=await db.prepare(`UPDATE preparation_lists AS l SET title=?,family_id=?,share_epoch=share_epoch+CASE WHEN family_id IS NOT ? THEN 1 ELSE 0 END,revision=revision+1
      WHERE ${listMatch()} AND (? IS NULL OR ? IN (SELECT family_id FROM (${scope}))) RETURNING id`).bind(title,family,family,...lmArgs(l,id),family,family,...scopeArgs(id)).first()}
    catch(e){if(/unique constraint/i.test(String(e)))fail(409,'A checklist of this type already exists.');throw e}
    if(!row)changed();return {ok:true};
  }
  if(body.action==='remove-list'){
    if(l.owner_id!==id)fail(403,'Only the checklist creator can remove the entire list.');
    if(!Array.isArray(body.items)||body.items.length>ITEM_LIMIT||body.items.some(i=>!i||!validId(i.id)||!revision(i.revision))||new Set(body.items.map(i=>i.id)).size!==body.items.length)fail(400,'Invalid checklist snapshot.');
    // Do not silently delete an item a partner added or changed since the
    // creator saw the list.
    const snap=JSON.stringify(body.items);
    const row=await db.prepare(`DELETE FROM preparation_lists WHERE id=? AND owner_id=? AND revision=?
      AND (SELECT COUNT(*) FROM preparation_items WHERE list_id=?)=?
      AND NOT EXISTS(SELECT 1 FROM preparation_items i WHERE i.list_id=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE json_extract(j.value,'$.id')=i.id AND json_extract(j.value,'$.revision')=i.revision)) RETURNING id`).bind(l.id,id,l.revision,l.id,body.items.length,l.id,snap).first();
    if(!row)changed();return {ok:true};
  }
  if(body.action==='create-item'){
    const fields=itemFields(body,l,id,await activeFamily(db,id)),key=crypto.randomUUID();
    const row=await db.prepare(`INSERT INTO preparation_items(id,list_id,title,section,done,quantity,estimate_pence,actual_pence,product_url,notes,due_date,assignee,assignment_epoch)
      SELECT ?,l.id,?,?,?,?,?,?,?,?,?,?,? FROM preparation_lists l WHERE ${listMatch()}
      AND (SELECT COUNT(*) FROM preparation_items WHERE list_id=l.id)<? RETURNING id`).bind(key,...fields,...lmArgs(l,id),ITEM_LIMIT).first();
    if(!row)changed();return {id:key};
  }
  if(!['edit-item','toggle-item','remove-item'].includes(body.action)||!validId(body.id)||!revision(body.revision))fail(400,'Invalid checklist item.');
  const itemScope=`id=? AND list_id=? AND revision=? AND EXISTS(SELECT 1 FROM preparation_lists l WHERE ${listMatch()})`;
  const args=[body.id,l.id,body.revision,...lmArgs(l,id)];
  let row;
  if(body.action==='remove-item')row=await db.prepare(`DELETE FROM preparation_items WHERE ${itemScope} RETURNING id`).bind(...args).first();
  else if(body.action==='toggle-item'){
    if(typeof body.done!=='boolean')fail(400,'Invalid completion status.');
    row=await db.prepare(`UPDATE preparation_items SET done=?,revision=revision+1 WHERE ${itemScope} RETURNING id`).bind(Number(body.done),...args).first();
  }else{
    const fields=itemFields(body,l,id,await activeFamily(db,id));
    row=await db.prepare(`UPDATE preparation_items SET title=?,section=?,done=?,quantity=?,estimate_pence=?,actual_pence=?,product_url=?,notes=?,due_date=?,assignee=?,assignment_epoch=?,revision=revision+1 WHERE ${itemScope} RETURNING id`).bind(...fields,...args).first();
  }
  if(!row)changed();return {ok:true};
}
