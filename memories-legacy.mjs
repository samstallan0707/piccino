// Private memory API. The authenticated worker supplies the caller identity.
import {activePartnerScope as scope,activePartnerScopeArgs as scopeArgs} from './partner.mjs';
import {readBody} from './workspace.mjs';
export class MemoryError extends Error {constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new MemoryError(status,message)};
export const PHOTO_LIMIT=5*1024*1024;
const TOTAL_LIMIT=200*1024*1024, ENTRY_LIMIT=200;
const categories=['scan','bump','milestone','other'];
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const safeText=(v,max,lines=false)=>typeof v==='string'&&v.length<=max&&!(lines?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v?Date.parse(v+'T00:00:00Z')/86400000:null;
const privateHeaders={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const objectKey=id=>'memories/'+id+'.jpg';
const visible=`(m.owner_id=? OR (m.deleted_at IS NULL AND m.family_id IN (SELECT family_id FROM (${scope}))))`;
const visibleArgs=id=>[id,...scopeArgs(id)];
const projection='m.id,m.owner_id,m.family_id,m.title,m.caption,m.category,m.memory_date,m.pregnancy_week,m.photo_bytes,m.revision,m.created_at,m.updated_at,m.deleted_at';
function fields(body){
  if(!body||!safeText(body.title,80)||!body.title.trim()||!safeText(body.caption,600,true)||!categories.includes(body.category)||!['private','shared'].includes(body.visibility)||day(body.date)===null||day(body.date)<day('1900-01-01')||day(body.date)>Math.floor(Date.now()/86400000)+1)fail(400,'Check the title, date, category and privacy setting.');
  if(body.visibility==='shared'&&!validId(body.connectionId))fail(400,'Choose your current partner connection to share.');
  return {title:body.title.trim(),caption:body.caption.trim(),category:body.category,date:body.date,family:body.visibility==='shared'?body.connectionId:null};
}
async function familyFor(db,id){
  return db.prepare(`SELECT q.family_id,b.due_date FROM (${scope}) q JOIN baby_profiles b ON b.id=q.baby_id AND b.family_id=q.family_id`).bind(...scopeArgs(id)).first();
}
async function pregnancyWeek(db,id,family,date){
  let due=family?.due_date;
  if(!family){const row=await db.prepare("SELECT json_extract(state_json,'$.pregnancyDue') AS due FROM account_workspaces WHERE user_id=?").bind(id).first();due=row?.due}
  const d=day(due),t=day(date);
  if(d===null||t===null)return null;
  const week=Math.floor((280-(d-t))/7);
  return week>=0&&week<=42?week:null;
}
function item(row,id,activeFamilyId=null){
  return {id:row.id,title:row.title,caption:row.caption,category:row.category,date:row.memory_date,week:row.pregnancy_week,hasPhoto:row.photo_bytes>0,visibility:row.family_id?'shared':'private',owned:row.owner_id===id,sharedWithCurrent:!!activeFamilyId&&row.family_id===activeFamilyId,revision:row.revision,pendingRemoval:!!row.deleted_at,createdAt:row.created_at,updatedAt:row.updated_at};
}
async function list(db,id){
  const active=await familyFor(db,id);
  const rows=await db.prepare(`SELECT ${projection} FROM memories m WHERE ${visible} ORDER BY m.memory_date DESC,m.created_at DESC,m.id DESC LIMIT 400`).bind(...visibleArgs(id)).all();
  return {connectionId:active?.family_id||null,entries:rows.results.map(row=>item(row,id,active?.family_id))};
}
async function owned(db,id,key){
  const row=await db.prepare(`SELECT ${projection} FROM memories m WHERE m.id=? AND m.owner_id=?`).bind(key,id).first();
  if(!row)fail(404,'Memory not found.');
  return row;
}
async function accessible(db,id,key){
  const row=await db.prepare(`SELECT ${projection} FROM memories m WHERE m.id=? AND m.deleted_at IS NULL AND ${visible}`).bind(key,...visibleArgs(id)).first();
  if(!row)fail(404,'Memory not found.');
  return row;
}
async function boundedForm(request){
  const max=PHOTO_LIMIT+32768;
  if(!request.body||Number(request.headers.get('Content-Length')||0)>max)fail(413,'Photo is too large.');
  const reader=request.body.getReader(),parts=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)fail(413,'Photo is too large.');parts.push(value)}}
  catch(e){try{await reader.cancel()}catch{}throw e}
  try{return await new Response(new Blob(parts),{headers:{'Content-Type':request.headers.get('Content-Type')}}).formData()}catch{fail(400,'Invalid upload.')}
}
export function isJpeg(bytes){
  return bytes.length>=8&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
}
async function create(db,bucket,id,request){
  const form=await boundedForm(request);let data;
  try{data=JSON.parse(form.get('metadata'))}catch{fail(400,'Invalid memory details.')}
  if(form.getAll('photo').length>1||data?.story||data?.action==='edit')fail(503,'Apply the memory content migration to use the new memory features.');
  const f=fields(data),family=await familyFor(db,id);
  if(f.family&&f.family!==family?.family_id)fail(403,'Your partner connection has changed.');
  const week=await pregnancyWeek(db,id,family,f.date);
  const file=form.get('photo');let bytes=null;
  if(file!==null){
    if(typeof file==='string'||file.type!=='image/jpeg'||file.size<8||file.size>PHOTO_LIMIT)fail(400,'Choose a JPEG photo up to 5 MB.');
    bytes=new Uint8Array(await file.arrayBuffer());
    if(!isJpeg(bytes))fail(400,'This photo could not be recognised.');
  }
  // Check the table and quota before writing any image; the INSERT also checks
  // quota and active family atomically, to handle concurrent uploads.
  const quota=await db.prepare('SELECT count(*) AS n,COALESCE(sum(photo_bytes),0) AS bytes FROM memories WHERE owner_id=?').bind(id).first();
  if(quota.n>=ENTRY_LIMIT||quota.bytes+(bytes?.length||0)>TOTAL_LIMIT)fail(409,'Your preview memory limit has been reached.');
  const key=crypto.randomUUID();
  if(bytes)await bucket.put(objectKey(key),bytes,{httpMetadata:{contentType:'image/jpeg',cacheControl:'private, no-store'}});
  let row;
  try{
    row=await db.prepare(`INSERT INTO memories(id,owner_id,family_id,title,caption,category,memory_date,pregnancy_week,photo_bytes)
      SELECT ?,?,?,?,?,?,?,?,? WHERE (? IS NULL OR ? IN (SELECT family_id FROM (${scope})))
      AND (SELECT count(*) FROM memories WHERE owner_id=?)<?
      AND (SELECT COALESCE(sum(photo_bytes),0) FROM memories WHERE owner_id=?)+?<=?
      RETURNING *`).bind(key,id,f.family,f.title,f.caption,f.category,f.date,week,bytes?.length||0,f.family,f.family,...scopeArgs(id),id,ENTRY_LIMIT,id,bytes?.length||0,TOTAL_LIMIT).first();
    if(!row)fail(409,'Your connection or memory limit changed. Please try again.');
  }catch(e){
    // No publicly reachable object is created. Best-effort rollback if D1 rejects it.
    if(bytes)try{await bucket.delete(objectKey(key))}catch{}
    throw e;
  }
  return {entry:item(row,id)};
}
async function edit(db,id,body){
  if(body.story)fail(503,'Apply the memory content migration to save long stories.');
  const previous=await owned(db,id,body.id);
  if(!Number.isSafeInteger(body.revision)||body.revision<1)fail(400,'Invalid memory revision.');
  if(previous.deleted_at)fail(409,'This memory is being removed.');
  const f=fields(body),family=await familyFor(db,id);
  if(f.family&&f.family!==family?.family_id)fail(403,'Your partner connection has changed.');
  const week=previous.memory_date===f.date?previous.pregnancy_week:await pregnancyWeek(db,id,family,f.date);
  const row=await db.prepare(`UPDATE memories SET family_id=?,title=?,caption=?,category=?,memory_date=?,pregnancy_week=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND owner_id=? AND revision=? AND deleted_at IS NULL AND (? IS NULL OR ? IN (SELECT family_id FROM (${scope}))) RETURNING *`).bind(f.family,f.title,f.caption,f.category,f.date,week,body.id,id,body.revision,f.family,f.family,...scopeArgs(id)).first();
  if(!row)fail(409,'Memory or partner connection changed. Refresh and try again.');
  return {entry:item(row,id)};
}
async function remove(db,bucket,id,key){
  const row=await owned(db,id,key);
  await db.prepare('UPDATE memories SET deleted_at=COALESCE(deleted_at,CURRENT_TIMESTAMP) WHERE id=? AND owner_id=?').bind(key,id).run();
  // It is now invisible to the partner and cannot be downloaded. If storage
  // removal fails, the owner can retry from the pending-removal card.
  try{
    if(row.photo_bytes)await bucket.delete(objectKey(key));
    await db.prepare('DELETE FROM memories WHERE id=? AND owner_id=? AND deleted_at IS NOT NULL').bind(key,id).run();
    return {removed:true};
  }catch{return {removed:false,pending:true}}
}
export async function memoryRequest(db,bucket,id,request){
  if(!bucket||typeof bucket.get!=='function'||typeof bucket.put!=='function'||typeof bucket.delete!=='function')fail(503,'Private memory storage is not configured yet.');
  if((request.headers.get('Content-Type')||'').toLowerCase().startsWith('multipart/form-data;'))return create(db,bucket,id,request);
  let body;
  try{body=await readBody(request)}catch{fail(400,'Invalid memory request.')}
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Invalid memory request.');
  if(body.action==='list')return list(db,id);
  if(!validId(body.id))fail(400,'Invalid memory ID.');
  if(body.action==='edit')return edit(db,id,body);
  if(body.action==='remove')return remove(db,bucket,id,body.id);
  if(body.action==='photo'){
    const row=await accessible(db,id,body.id);
    if(!row.photo_bytes)fail(404,'Photo not found.');
    const obj=await bucket.get(objectKey(body.id));
    if(!obj)fail(404,'Photo not found.');
    // Recheck access after asynchronous object retrieval, including revocation.
    await accessible(db,id,body.id);
    return new Response(obj.body,{headers:{...privateHeaders,'Content-Type':'image/jpeg','Content-Disposition':'inline; filename="memory.jpg"','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  fail(400,'Invalid memory request.');
}
