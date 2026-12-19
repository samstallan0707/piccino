// Calendar events are separate from account workspaces and existing memories.
// All access and mutations use the authenticated internal user ID.
import {activePartnerScope as scope,activePartnerScopeArgs as scopeArgs} from './partner.mjs';
export class CalendarError extends Error {constructor(status,message){super(message);this.status=status}}
const fail=(status,message)=>{throw new CalendarError(status,message)};
const categories=['scan','midwife','consultant','test','class','milestone','other'];
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1900-01-01'&&v<='2100-12-31'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const validTime=v=>typeof v==='string'&&(v===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(v));
const safeText=(v,max,lines=false)=>typeof v==='string'&&v.length<=max&&!(lines?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(v);
const EVENT_LIMIT=200;
function fields(body){
  if(!safeText(body.title,100)||!body.title.trim()||!categories.includes(body.category)||!validDate(body.date)||!validTime(body.time)||!safeText(body.location,160)||!safeText(body.notes,1500,true)||!['private','shared'].includes(body.visibility))fail(400,'Check the title, date, time and event details.');
  if(body.visibility==='shared'&&!validId(body.connectionId))fail(400,'Choose your current partner connection to share.');
  return [body.title.trim(),body.category,body.date,body.time,body.location.trim(),body.notes.trim(),body.visibility==='shared'?body.connectionId:null];
}
const visibilitySQL=`(owner_id=? OR family_id IN (SELECT family_id FROM (${scope})))`;
async function activeFamily(db,id){return (await db.prepare(`SELECT family_id FROM (${scope})`).bind(...scopeArgs(id)).first())?.family_id||null}
function item(r,id,family){return {id:r.id,title:r.title,category:r.category,date:r.event_date,time:r.event_time,location:r.location,notes:r.notes,visibility:r.family_id?'shared':'private',owned:r.owner_id===id,sharedWithCurrent:!!family&&r.family_id===family,revision:r.revision}}
async function list(db,id){
  // Each row is independently permission scoped; the connection ID is only
  // returned to support explicit sharing with that exact current connection.
  const family=await activeFamily(db,id);
  const rows=await db.prepare(`SELECT * FROM calendar_events WHERE ${visibilitySQL} ORDER BY event_date,event_time,id LIMIT 400`).bind(id,...scopeArgs(id)).all();
  return {connectionId:family,events:rows.results.map(r=>item(r,id,family))};
}
async function checkFamily(db,id,family){if(family&&family!==await activeFamily(db,id))fail(403,'Your partner connection has changed.')}
async function owned(db,id,key){const row=await db.prepare('SELECT * FROM calendar_events WHERE id=? AND owner_id=?').bind(key,id).first();if(!row)fail(404,'Event not found.');return row}
export async function calendarRequest(db,id,body){
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Invalid calendar request.');
  if(body.action==='list')return list(db,id);
  if(body.action==='create'){
    const f=fields(body),family=f[6];await checkFamily(db,id,family);
    const key=crypto.randomUUID();
    const row=await db.prepare(`INSERT INTO calendar_events(id,owner_id,title,category,event_date,event_time,location,notes,family_id)
      SELECT ?,?,?,?,?,?,?,?,? WHERE (? IS NULL OR ? IN (SELECT family_id FROM (${scope})))
      AND (SELECT count(*) FROM calendar_events WHERE owner_id=?)<? RETURNING *`).bind(key,id,...f,family,family,...scopeArgs(id),id,EVENT_LIMIT).first();
    if(!row)fail(409,'Your connection or calendar limit changed. Please refresh and try again.');
    return {event:item(row,id,await activeFamily(db,id))};
  }
  if(!['edit','remove'].includes(body.action)||!validId(body.id)||!Number.isSafeInteger(body.revision)||body.revision<1)fail(400,'Invalid calendar request.');
  const previous=await owned(db,id,body.id);
  if(previous.revision!==body.revision)fail(409,'This event has changed. Reopen it and try again.');
  if(body.action==='remove'){
    const removed=await db.prepare('DELETE FROM calendar_events WHERE id=? AND owner_id=? AND revision=? RETURNING id').bind(body.id,id,body.revision).first();
    if(!removed)fail(409,'This event has changed. Reopen it and try again.');
    return {removed:true};
  }
  const f=fields(body),family=f[6];await checkFamily(db,id,family);
  const row=await db.prepare(`UPDATE calendar_events SET title=?,category=?,event_date=?,event_time=?,location=?,notes=?,family_id=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND owner_id=? AND revision=? AND (? IS NULL OR ? IN (SELECT family_id FROM (${scope}))) RETURNING *`).bind(...f,body.id,id,body.revision,family,family,...scopeArgs(id)).first();
  if(!row)fail(409,'Your event or partner connection changed. Reopen it and try again.');
  return {event:item(row,id,await activeFamily(db,id))};
}
