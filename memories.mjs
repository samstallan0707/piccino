// Expanded memories. Keep original D1 rows and original R2 photo keys intact.
import {activePartnerScope as scope,activePartnerScopeArgs as scopeArgs} from './partner.mjs';
import {readBody} from './workspace.mjs';
import {memoryRequest as legacyRequest,MemoryError,isJpeg,PHOTO_LIMIT} from './memories-legacy.mjs';
export {MemoryError,isJpeg,PHOTO_LIMIT};
const fail=(status,message)=>{throw new MemoryError(status,message)};
const TOTAL_LIMIT=200*1024*1024,ENTRY_LIMIT=200,MAX_PHOTOS=5,UPLOAD_LIMIT=12*1024*1024;
const categories=['scan','bump','milestone','other','journal','letter'];
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const safeText=(v,max,lines=false)=>typeof v==='string'&&v.length<=max&&!(lines?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v?Date.parse(v+'T00:00:00Z')/86400000:null;
const objectKey=(id,photo='primary')=>photo==='primary'?'memories/'+id+'.jpg':'memories/'+id+'/'+photo+'.jpg';
const visible=`(m.owner_id=? OR (m.deleted_at IS NULL AND m.family_id IN (SELECT family_id FROM (${scope}))))`;
const visibleArgs=id=>[id,...scopeArgs(id)];
const join='memories m LEFT JOIN memory_content c ON c.memory_id=m.id';
const projection='m.*,COALESCE(c.kind,\'memory\') AS kind,COALESCE(c.story,\'\') AS story,COALESCE(c.extra_photos,\'[]\') AS extra_photos,COALESCE(c.extra_bytes,0) AS extra_bytes';
const quotaSQL=`SELECT COALESCE(sum(m.photo_bytes+COALESCE(c.extra_bytes,0)),0) FROM ${join} WHERE m.owner_id=?`;
const privateHeaders={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
async function contentReady(db){try{await db.prepare('SELECT 1 FROM memory_content LIMIT 1').bind().first();return true}catch(e){if(/no such table.*memory_content/i.test(String(e)))return false;throw e}}
function fields(body,previous){
  const story=body?.story===undefined?(previous?.story||''):body.story;
  if(!body||!safeText(body.title,80)||!body.title.trim()||!safeText(body.caption,600,true)||!safeText(story,8000,true)||!categories.includes(body.category)||!['private','shared'].includes(body.visibility)||day(body.date)===null||day(body.date)<day('1900-01-01')||day(body.date)>Math.floor(Date.now()/86400000)+1)fail(400,'Check the title, date, category, story and privacy setting.');
  if(body.visibility==='shared'&&!validId(body.connectionId))fail(400,'Choose your current partner connection to share.');
  const kind=['journal','letter'].includes(body.category)?body.category:'memory';
  if(kind!=='memory'&&!story.trim())fail(400,'Write something in your journal or letter before saving.');
  return {title:body.title.trim(),caption:body.caption.trim(),story:story.trim(),category:kind==='memory'?body.category:'other',kind,date:body.date,family:body.visibility==='shared'?body.connectionId:null};
}
async function familyFor(db,id){return db.prepare(`SELECT q.family_id,b.due_date FROM (${scope}) q JOIN baby_profiles b ON b.id=q.baby_id AND b.family_id=q.family_id`).bind(...scopeArgs(id)).first()}
async function pregnancyWeek(db,id,family,date){
  let due=family?.due_date;
  if(!family){const row=await db.prepare("SELECT json_extract(state_json,'$.pregnancyDue') AS due FROM account_workspaces WHERE user_id=?").bind(id).first();due=row?.due}
  const d=day(due),t=day(date);if(d===null||t===null)return null;
  const week=Math.floor((280-(d-t))/7);return week>=0&&week<=42?week:null;
}
function extras(row){
  const photos=JSON.parse(row.extra_photos||'[]');
  if(!Array.isArray(photos)||photos.length>MAX_PHOTOS||photos.some(p=>!validId(p.id)||!Number.isSafeInteger(p.bytes)||p.bytes<8||p.bytes>PHOTO_LIMIT)||new Set(photos.map(p=>p.id)).size!==photos.length||photos.reduce((n,p)=>n+p.bytes,0)!==(row.extra_bytes||0)||photos.length+Number(row.photo_bytes>0)>MAX_PHOTOS)throw Error('Invalid stored photo manifest');
  return photos;
}
function photoIds(row){return [...(row.photo_bytes>0?['primary']:[]),...extras(row).map(p=>p.id)]}
function item(row,id,activeFamilyId=null,detail=false){
  const photos=photoIds(row),story=row.story||'';
  return {id:row.id,title:row.title,caption:row.caption,category:row.kind&&row.kind!=='memory'?row.kind:row.category,date:row.memory_date,week:row.pregnancy_week,hasPhoto:photos.length>0,photoCount:photos.length,coverPhoto:photos[0]||null,storyPreview:story.length>180?story.slice(0,180)+'…':story,...(detail?{story,photos}:{}),visibility:row.family_id?'shared':'private',owned:row.owner_id===id,sharedWithCurrent:!!activeFamilyId&&row.family_id===activeFamilyId,revision:row.revision,pendingRemoval:!!row.deleted_at,createdAt:row.created_at,updatedAt:row.updated_at};
}
async function list(db,id){
  const active=await familyFor(db,id);
  // Keep long private stories out of timeline responses.
  const rows=await db.prepare(`SELECT m.*,COALESCE(c.kind,'memory') AS kind,substr(COALESCE(c.story,''),1,181) AS story,COALESCE(c.extra_photos,'[]') AS extra_photos,COALESCE(c.extra_bytes,0) AS extra_bytes FROM ${join} WHERE ${visible} ORDER BY m.memory_date DESC,m.created_at DESC,m.id DESC LIMIT 400`).bind(...visibleArgs(id)).all();
  return {extended:true,connectionId:active?.family_id||null,entries:rows.results.map(row=>item(row,id,active?.family_id))};
}
async function owned(db,id,key){
  const row=await db.prepare(`SELECT ${projection} FROM ${join} WHERE m.id=? AND m.owner_id=?`).bind(key,id).first();
  if(!row)fail(404,'Memory not found.');return row;
}
async function accessible(db,id,key){
  const row=await db.prepare(`SELECT ${projection} FROM ${join} WHERE m.id=? AND m.deleted_at IS NULL AND ${visible}`).bind(key,...visibleArgs(id)).first();
  if(!row)fail(404,'Memory not found.');return row;
}
async function boundedForm(request){
  const max=UPLOAD_LIMIT+65536;
  if(!request.body||Number(request.headers.get('Content-Length')||0)>max)fail(413,'Choose up to 5 photos, up to 12 MB in total.');
  const reader=request.body.getReader(),parts=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)fail(413,'Choose up to 5 photos, up to 12 MB in total.');parts.push(value)}}
  catch(e){try{await reader.cancel()}catch{}throw e}
  try{return await new Response(new Blob(parts),{headers:{'Content-Type':request.headers.get('Content-Type')}}).formData()}catch{fail(400,'Invalid upload.')}
}
async function parseUpload(request){
  const form=await boundedForm(request);let body;
  try{body=JSON.parse(form.get('metadata'))}catch{fail(400,'Invalid memory details.')}
  const files=form.getAll('photo');
  if(files.length>MAX_PHOTOS)fail(400,'Choose no more than 5 photos.');
  let size=0;const photos=[];
  for(const file of files){
    if(typeof file==='string'||file.type!=='image/jpeg'||file.size<8||file.size>PHOTO_LIMIT)fail(400,'Choose JPEG photos of up to 5 MB each.');
    size+=file.size;if(size>UPLOAD_LIMIT)fail(413,'Choose photos totalling 12 MB or less.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!isJpeg(bytes))fail(400,'A photo could not be recognised.');
    photos.push({id:crypto.randomUUID(),bytes});
  }
  return {body,photos,size};
}
const photoMetadata=photos=>photos.map(p=>({id:p.id,bytes:p.bytes.length}));
async function cleanup(bucket,keys){for(const key of keys)try{await bucket.delete(key)}catch{}}
async function uploadPhotos(bucket,key,photos){
  const keys=[];
  try{for(const photo of photos){const k=objectKey(key,photo.id);keys.push(k);await bucket.put(k,photo.bytes,{httpMetadata:{contentType:'image/jpeg',cacheControl:'private, no-store'}})}return keys}
  catch(e){await cleanup(bucket,keys);throw e}
}
async function rollbackUnreferenced(db,bucket,id,key,keys){
  if(!keys.length)return;
  try{
    const row=await db.prepare(`SELECT ${projection} FROM ${join} WHERE m.id=? AND m.owner_id=?`).bind(key,id).first();
    const referenced=new Set(row?photoIds(row).map(photo=>objectKey(key,photo)):[]);
    await cleanup(bucket,keys.filter(k=>!referenced.has(k)));
  }catch{/* Storage stays private; an ambiguous database result must not delete a committed photo. */}
}
async function resultEntry(db,id,key){
  const row=await owned(db,id,key),family=await familyFor(db,id);
  return {entry:item(row,id,family?.family_id,true)};
}
async function create(db,bucket,id,body,photos,size){
  const f=fields(body),family=await familyFor(db,id),week=await pregnancyWeek(db,id,family,f.date);
  if(f.family&&f.family!==family?.family_id)fail(403,'Your partner connection has changed.');
  const quota=await db.prepare(`SELECT (SELECT count(*) FROM memories WHERE owner_id=?) AS n,(${quotaSQL}) AS bytes`).bind(id,id).first();
  if(quota.n>=ENTRY_LIMIT||quota.bytes+size>TOTAL_LIMIT)fail(409,'Your preview memory limit has been reached.');
  const key=crypto.randomUUID(),primary=photos[0];if(primary)primary.id='primary';
  const extra=photos.slice(1),manifest=photoMetadata(extra),extraBytes=manifest.reduce((n,p)=>n+p.bytes,0);
  const keys=await uploadPhotos(bucket,key,photos);
  let committed=false;
  try{
    const writes=await db.batch([
      db.prepare(`INSERT INTO memories(id,owner_id,family_id,title,caption,category,memory_date,pregnancy_week,photo_bytes)
        SELECT ?,?,?,?,?,?,?,?,? WHERE (? IS NULL OR ? IN (SELECT family_id FROM (${scope})))
        AND (SELECT count(*) FROM memories WHERE owner_id=?)<? AND (${quotaSQL})+?<=? RETURNING id`).bind(key,id,f.family,f.title,f.caption,f.category,f.date,week,primary?.bytes.length||0,f.family,f.family,...scopeArgs(id),id,ENTRY_LIMIT,id,size,TOTAL_LIMIT),
      db.prepare(`INSERT INTO memory_content(memory_id,kind,story,extra_photos,extra_bytes,write_token)
        SELECT id,?,?,?,?,? FROM memories WHERE id=? AND owner_id=?`).bind(f.kind,f.story,JSON.stringify(manifest),extraBytes,crypto.randomUUID(),key,id)
    ]);
    if(!writes[0].results?.length)fail(409,'Your connection or memory limit changed. Please try again.');
    committed=true;
  }catch(e){if(!committed)await rollbackUnreferenced(db,bucket,id,key,keys);throw e}
  return resultEntry(db,id,key);
}
async function edit(db,bucket,id,body,photos=[],size=0){
  if(!validId(body.id)||!Number.isSafeInteger(body.revision)||body.revision<1)fail(400,'Invalid memory or revision.');
  const previous=await owned(db,id,body.id);
  if(previous.deleted_at||previous.revision!==body.revision)fail(409,'Memory changed. Reopen it and try again.');
  const f=fields(body,previous),family=await familyFor(db,id);
  if(f.family&&f.family!==family?.family_id)fail(403,'Your partner connection has changed.');
  if(photoIds(previous).length+photos.length>MAX_PHOTOS)fail(400,'A memory can contain up to 5 photos.');
  const quota=await db.prepare(`SELECT (${quotaSQL}) AS bytes`).bind(id).first();
  if(quota.bytes+size>TOTAL_LIMIT)fail(409,'Your preview memory limit has been reached.');
  const week=previous.memory_date===f.date?previous.pregnancy_week:await pregnancyWeek(db,id,family,f.date);
  const manifest=[...extras(previous),...photoMetadata(photos)],extraBytes=manifest.reduce((n,p)=>n+p.bytes,0),writeToken=crypto.randomUUID();
  // New attachments always have unique object IDs, including on a text-only old entry.
  const keys=await uploadPhotos(bucket,body.id,photos);
  let committed=false;
  try{
    const writes=await db.batch([
      db.prepare(`INSERT INTO memory_content(memory_id,kind,story,extra_photos,extra_bytes,write_token)
        SELECT m.id,?,?,?,?,? FROM memories m WHERE m.id=? AND m.owner_id=? AND m.revision=? AND m.deleted_at IS NULL
        AND (? IS NULL OR ? IN (SELECT family_id FROM (${scope}))) AND (${quotaSQL})+?<=?
        ON CONFLICT(memory_id) DO UPDATE SET kind=excluded.kind,story=excluded.story,extra_photos=excluded.extra_photos,extra_bytes=excluded.extra_bytes,write_token=excluded.write_token`).bind(f.kind,f.story,JSON.stringify(manifest),extraBytes,writeToken,body.id,id,body.revision,f.family,f.family,...scopeArgs(id),id,size,TOTAL_LIMIT),
      db.prepare(`UPDATE memories SET family_id=?,title=?,caption=?,category=?,memory_date=?,pregnancy_week=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND owner_id=? AND revision=? AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM memory_content WHERE memory_id=? AND write_token=?) RETURNING id`).bind(f.family,f.title,f.caption,f.category,f.date,week,body.id,id,body.revision,body.id,writeToken)
    ]);
    if(!writes[1].results?.length)fail(409,'Memory, quota or partner connection changed. Refresh and try again.');
    committed=true;
  }catch(e){if(!committed)await rollbackUnreferenced(db,bucket,id,body.id,keys);throw e}
  return resultEntry(db,id,body.id);
}
async function remove(db,bucket,id,key){
  await owned(db,id,key);
  await db.prepare('UPDATE memories SET deleted_at=COALESCE(deleted_at,CURRENT_TIMESTAMP) WHERE id=? AND owner_id=?').bind(key,id).run();
  // Read after tombstoning: no concurrent edit can append another photo now.
  const row=await owned(db,id,key);
  try{
    for(const photo of photoIds(row))await bucket.delete(objectKey(key,photo));
    await db.prepare('DELETE FROM memories WHERE id=? AND owner_id=? AND deleted_at IS NOT NULL').bind(key,id).run();
    return {removed:true};
  }catch{return {removed:false,pending:true}}
}
export async function memoryRequest(db,bucket,id,request){
  if(!bucket||typeof bucket.get!=='function'||typeof bucket.put!=='function'||typeof bucket.delete!=='function')fail(503,'Private memory storage is not configured yet.');
  if(!await contentReady(db)){
    // Old single-photo workflow stays operational until the additive migration.
    const result=await legacyRequest(db,bucket,id,request);
    return result?.entries?{...result,extended:false}:result;
  }
  if((request.headers.get('Content-Type')||'').toLowerCase().startsWith('multipart/form-data;')){
    const {body,photos,size}=await parseUpload(request);
    return body?.action==='edit'?edit(db,bucket,id,body,photos,size):create(db,bucket,id,body,photos,size);
  }
  let body;try{body=await readBody(request)}catch{fail(400,'Invalid memory request.')}
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Invalid memory request.');
  if(body.action==='list')return list(db,id);
  if(!validId(body.id))fail(400,'Invalid memory ID.');
  if(body.action==='detail'){
    const family=await familyFor(db,id),row=await accessible(db,id,body.id);
    return {entry:item(row,id,family?.family_id,true)};
  }
  if(body.action==='edit')return edit(db,bucket,id,body);
  if(body.action==='remove')return remove(db,bucket,id,body.id);
  if(body.action==='photo'){
    const photo=body.photoId===undefined?'primary':body.photoId;
    if(photo!=='primary'&&!validId(photo))fail(400,'Invalid photo ID.');
    if(!photoIds(await accessible(db,id,body.id)).includes(photo))fail(404,'Photo not found.');
    const obj=await bucket.get(objectKey(body.id,photo));
    if(!obj)fail(404,'Photo not found.');
    if(!photoIds(await accessible(db,id,body.id)).includes(photo))fail(404,'Photo not found.');
    return new Response(obj.body,{headers:{...privateHeaders,'Content-Type':'image/jpeg','Content-Disposition':'inline; filename="memory.jpg"','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  fail(400,'Invalid memory request.');
}
