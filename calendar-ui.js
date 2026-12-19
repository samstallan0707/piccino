'use strict';
// Event details exist only in memory. No account appointments in browser
// storage or the service-worker cache.
const CALENDAR_CATEGORIES={scan:'Scan',midwife:'Midwife appointment',consultant:'Consultant appointment',test:'Blood test / screening',class:'Antenatal class',milestone:'Milestone',other:'Other'};
let calendarStore=null,calendarError='',calendarLoading=false,calendarBusy=false,calendarEpoch=0;
let calendarMonth=null,calendarSelected=null,calendarMode='month';
function resetCalendar(){
  calendarEpoch++;calendarStore=null;calendarError='';calendarLoading=false;calendarBusy=false;calendarMonth=null;calendarSelected=null;calendarMode='month';calendarLastHash=null;
}
const calendarRoute=page=>['calendar','calendar-add','calendar-edit'].includes(page);
function calendarActive(epoch,g,identity){return epoch===calendarEpoch&&activeCloud(g,identity)}
function calendarParams(){return new URLSearchParams(location.hash.split('?')[1]||'')}
function calendarDateValid(v){return typeof v==='string'&&v>='1900-01-01'&&v<='2100-12-31'&&civilDay(v)!==null}
function calendarMonthText(month){return new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'))}
function calendarShortDate(date){return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))}
function calendarMonthDays(month){
  const [y,m]=month.split('-').map(Number);
  const start=new Date(Date.UTC(y,m-1,1)),offset=(start.getUTCDay()+6)%7,n=new Date(Date.UTC(y,m,0)).getUTCDate();
  return {offset,dates:Array.from({length:n},(_,i)=>month+'-'+String(i+1).padStart(2,'0'))};
}
function calendarChangeMonth(delta){
  const [y,m]=(calendarMonth||localDateString().slice(0,7)).split('-').map(Number);
  const next=new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);
  if(next<'1900-01'||next>'2100-12')return;
  calendarMonth=next;calendarSelected=null;calendarMode='month';render();
}
function calendarUpcoming(today=localDateString()){
  return (calendarStore?.events||[]).filter(e=>e.date>=today);
}
function calendarHomeContent(){
  const upcoming=calendarUpcoming().slice(0,3);
  return '<a class="calendar-home-link row between" href="#calendar"><div><span class="preg-kicker">YOUR CALENDAR</span><h2>Upcoming appointments</h2></div><span class="preg-chevron" aria-hidden="true">›</span></a>'+
    (upcoming.length?'<div class="calendar-home-events">'+upcoming.map(e=>'<a class="calendar-home-event" href="#calendar?date='+esc(e.date)+'"><span class="calendar-date-pill">'+esc(calendarShortDate(e.date))+'</span><span><b>'+esc(e.title)+'</b><small>'+esc((e.time?e.time+' · ':'')+CALENDAR_CATEGORIES[e.category])+'</small></span><span aria-hidden="true">›</span></a>').join('')+'</div>':
      '<p class="sub">'+(calendarError?'Calendar is temporarily unavailable.':calendarStore?'No upcoming dates yet.':cloudReady()?'Plan your next little milestone.':'Sign in for a shared calendar.')+'</p>')+
    '<a class="inline-link calendar-open" href="#calendar">Open calendar →</a>';
}
function calendarHome(){return '<section id="calendar-home" class="panel stack calendar-home">'+calendarHomeContent()+'</section>'}
function calendarPrivacy(e){return !e.owned?'Added by your partner · Shared':e.sharedWithCurrent?'Shared with partner':e.visibility==='shared'?'Only you · previous connection':'Private · only you'}
function calendarEventCard(e){
  return '<article class="panel stack calendar-event"><div class="row between"><span class="memory-category">'+esc(CALENDAR_CATEGORIES[e.category]||'Event')+'</span><span class="sub">'+esc(e.time||'All day / no time set')+'</span></div><h3>'+esc(e.title)+'</h3><p class="sub">'+esc(dateLabel(e.date))+'</p>'+
    (e.location?'<p class="calendar-location">Location: '+esc(e.location)+'</p>':'')+
    (e.notes?'<p class="calendar-notes">'+esc(e.notes)+'</p>':'')+
    '<div class="row between"><small class="sub">'+esc(calendarPrivacy(e))+'</small>'+(e.owned?'<a class="inline-link" href="#calendar-edit?event='+esc(e.id)+'">Edit</a>':'')+'</div></article>';
}
function calendarGrid(month){
  const {offset,dates}=calendarMonthDays(month),today=localDateString(),due=babyDetails().pregnancyDue,counts=new Map();
  for(const e of calendarStore.events)if(e.date.startsWith(month+'-'))counts.set(e.date,(counts.get(e.date)||0)+1);
  return '<section class="panel stack calendar-month"><div class="row between"><button class="secondary calendar-arrow" data-calendar-action="prev" aria-label="Previous month" '+(month==='1900-01'?'disabled':'')+'>‹</button><h2>'+esc(calendarMonthText(month))+'</h2><button class="secondary calendar-arrow" data-calendar-action="next" aria-label="Next month" '+(month==='2100-12'?'disabled':'')+'>›</button></div>'+
    '<div class="calendar-grid">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>'<span class="calendar-weekday">'+d+'</span>').join('')+Array.from({length:offset},()=>'<span aria-hidden="true"></span>').join('')+
    dates.map(d=>{const count=counts.get(d)||0,isDue=d===due;return '<button type="button" class="calendar-day'+(d===today?' calendar-today':'')+(isDue?' calendar-due':'')+'" data-calendar-date="'+d+'" aria-pressed="'+(d===calendarSelected)+'" aria-label="'+esc(dateLabel(d)+(count?', '+count+' event'+(count===1?'':'s'):'')+(isDue?', estimated due date':''))+'"><span>'+Number(d.slice(-2))+'</span><span class="calendar-markers" aria-hidden="true">'+(count?'<span class="calendar-dot"></span>':'')+(isDue?'<span class="calendar-heart">♥</span>':'')+'</span></button>'}).join('')+'</div>'+
    '<div class="row between"><small class="sub"><span class="calendar-dot"></span> Event · ♥ Estimated due date</small><button class="inline-link" data-calendar-action="today">Today</button></div></section>';
}
function calendarView(){
  const heading=title('Our calendar','Appointments, scans and little milestones.');
  if(!cloudReady())return '<div class="stack">'+heading+'<section class="panel stack"><p>Sign in to save dates privately and share them with your partner.</p><a class="primary" href="#account">Sign in</a></section></div>';
  if(calendarError)return '<div class="stack">'+heading+'<section class="panel stack"><h2>Calendar unavailable</h2><p role="status">'+esc(calendarError)+'</p><button class="primary" data-calendar-action="retry">Try again</button></section></div>';
  if(!calendarStore)return '<div class="stack">'+heading+'<section class="panel" role="status">Opening your calendar…</section></div>';
  if(!calendarMonth)calendarMonth=localDateString().slice(0,7);
  const month=calendarMonth,selected=calendarSelected,due=babyDetails().pregnancyDue;
  const rows=calendarMode==='upcoming'?calendarUpcoming():calendarStore.events.filter(e=>selected?e.date===selected:e.date.startsWith(month+'-'));
  const showDue=calendarDateValid(due)&&(calendarMode==='upcoming'?due>=localDateString():selected?due===selected:due.startsWith(month+'-'));
  const addDate=calendarMode==='month'?(selected||(month===localDateString().slice(0,7)?localDateString():month+'-01')):localDateString();
  return '<div class="stack">'+heading+'<a class="primary" href="#calendar-add?date='+esc(addDate)+'">＋ Add an event</a>'+
    '<div class="calendar-tabs"><button class="secondary" data-calendar-action="month" aria-pressed="'+(calendarMode==='month')+'">Month</button><button class="secondary" data-calendar-action="upcoming" aria-pressed="'+(calendarMode==='upcoming')+'">Upcoming</button></div>'+
    (calendarMode==='month'?calendarGrid(month):'')+
    '<div class="row between"><h2>'+esc(calendarMode==='upcoming'?'Upcoming events':selected?dateLabel(selected):'This month')+'</h2>'+(selected&&calendarMode==='month'?'<button class="inline-link" data-calendar-action="whole-month">Show month</button>':'')+'</div>'+
    (showDue?'<section class="panel calendar-due-event"><span aria-hidden="true">♡</span><div><h3>Estimated due date</h3><p class="sub">'+esc(dateLabel(due))+' · From your baby profile</p></div><a class="inline-link" href="#pregnancy">View journey</a></section>':'')+
    (rows.length?rows.map(calendarEventCard).join(''):'<section class="panel stack"><p class="sub">No '+(calendarMode==='upcoming'?'upcoming events':'events for this '+(selected?'day':'month'))+'.</p><a class="inline-link" href="#calendar-add?date='+esc(addDate)+'">Add a date</a></section>')+
    '<p class="sub">Events are private unless you explicitly share them with your connected partner. Times are shown as entered, not converted between time zones. Use test information only.</p></div>';
}
function calendarFormView(edit=false){
  const heading=title(edit?'Edit event':'Add an event','Keep important dates together.');
  if(!cloudReady())return '<div class="stack">'+heading+'<a class="primary" href="#account">Sign in</a></div>';
  if(calendarError||!calendarStore)return '<div class="stack">'+heading+'<p role="status">'+esc(calendarError||'Opening your calendar…')+'</p><a class="secondary" href="#calendar">Back to calendar</a></div>';
  const e=edit?calendarStore.events.find(e=>e.id===calendarParams().get('event')&&e.owned):null;
  if(edit&&!e)return '<div class="stack">'+heading+'<p>This event is no longer available to edit.</p><a class="secondary" href="#calendar">Back to calendar</a></div>';
  const date=calendarParams().get('date'),connection=calendarStore.connectionId&&linked()&&calendarStore.connectionId===partnerState.connectionId?calendarStore.connectionId:null,visibility=e?.sharedWithCurrent&&connection?'shared':'private';
  // Do not silently unshare when the connection's status is unresolved.
  if(e?.sharedWithCurrent&&!connection)return '<div class="stack">'+heading+'<p>Checking your partner connection. Reopen this event once connected.</p><a class="secondary" href="#calendar">Back to calendar</a></div>';
  return '<div class="stack">'+heading+'<form id="calendar-form" class="panel stack" data-event-id="'+esc(e?.id||'')+'" data-revision="'+esc(e?.revision||'')+'" data-connection="'+esc(connection||'')+'">'+
    '<label class="field">Event type<select name="category">'+Object.entries(CALENDAR_CATEGORIES).map(([k,v])=>opt(k,v,e?.category||'scan')).join('')+'</select></label>'+
    '<label class="field">Title<input name="title" maxlength="100" required value="'+esc(e?.title||'')+'" placeholder="Our next scan"></label>'+
    '<label class="field">Date<input name="date" type="date" min="1900-01-01" max="2100-12-31" required value="'+esc(e?.date||(calendarDateValid(date)?date:localDateString()))+'"></label>'+
    '<label class="field">Time (optional)<input type="time" name="time" value="'+esc(e?.time||'')+'"><small class="sub">Leave blank if you do not have a time yet.</small></label>'+
    '<label class="field">Location (optional)<input name="location" maxlength="160" value="'+esc(e?.location||'')+'" placeholder="Clinic or meeting place"></label>'+
    '<label class="field">Notes (optional)<textarea name="notes" maxlength="1500" rows="4" placeholder="Anything to remember">'+esc(e?.notes||'')+'</textarea></label>'+
    '<fieldset class="memory-privacy"><legend>Who can see this event?</legend><label><input type="radio" name="visibility" value="private" '+(visibility==='private'?'checked':'')+'> <span><b>Only me</b><small>Keep this event private.</small></span></label>'+
    (connection?'<label><input type="radio" name="visibility" value="shared" '+(visibility==='shared'?'checked':'')+'> <span><b>Me and my partner</b><small>Both of you can see this event.</small></span></label>':'<p class="sub">Connect a partner to share events.</p>')+'</fieldset>'+
    '<p role="status" id="calendar-save-status" class="sub">Use test information only.</p><button class="primary" type="submit" '+(calendarBusy?'disabled':'')+'>'+(edit?'Save changes':'Save event')+'</button></form>'+
    (edit?'<button class="secondary memory-delete" data-calendar-action="remove" data-event-id="'+esc(e.id)+'" data-event-revision="'+e.revision+'">Remove event</button>':'')+'<a class="secondary" href="#calendar">Back to calendar</a></div>';
}
function calendarRefreshDisplay(first,changed){
  if(route()==='home'){const el=document.querySelector('#calendar-home');if(el)el.innerHTML=calendarHomeContent();return}
  if(route()==='calendar'&&changed||['calendar-add','calendar-edit'].includes(route())&&(first||!document.querySelector('#calendar-form')))render();
}
async function refreshCalendar(force=false){
  if(!cloudReady()||calendarLoading||calendarBusy||!(route()==='home'||calendarRoute(route()))||document.hidden&&!force)return;
  const epoch=calendarEpoch,g=cloudGeneration,identity=cloudIdentity;calendarLoading=true;
  try{
    const data=await window.PiccinoAuth.request(identity,{action:'list'},'calendar');
    if(!calendarActive(epoch,g,identity)||calendarBusy)return;
    if(!data||!Array.isArray(data.events))throw Error('Invalid calendar');
    const first=!calendarStore,changed=!!calendarError||JSON.stringify(data)!==JSON.stringify(calendarStore);
    calendarStore=data;calendarError='';calendarRefreshDisplay(first,changed);
  }catch(e){
    if(!calendarActive(epoch,g,identity)||calendarBusy)return;
    const changed=!!calendarStore||!calendarError;
    calendarStore=null;calendarError=e.status===503?'Calendar is not ready yet. Please check the database migration.':'Unable to load your calendar securely. Try again.';
    calendarRefreshDisplay(false,changed);
  }finally{if(calendarActive(epoch,g,identity))calendarLoading=false}
}
function calendarAfterRender(page){
  if(!cloudReady()||!calendarRoute(page)&&page!=='home')return;
  if(!calendarError)void refreshCalendar();
}
function calendarBeforeRender(page){
  if(page!=='calendar')return;
  const requested=calendarParams().get('date');
  // Use a deep-linked date only once per hash: month arrows remain usable.
  if(location.hash!==calendarLastHash&&calendarDateValid(requested)){calendarMonth=requested.slice(0,7);calendarSelected=requested;calendarMode='month'}
  calendarLastHash=location.hash;
}
let calendarLastHash=null;
function calendarNavigation(page){if(page!=='calendar')calendarLastHash=null;calendarBeforeRender(page)}
async function saveCalendarForm(form){
  if(!cloudReady()||calendarBusy)return;
  const epoch=calendarEpoch,g=cloudGeneration,identity=cloudIdentity,fd=new FormData(form),status=form.querySelector('#calendar-save-status'),btn=form.querySelector('button[type="submit"]');
  const data={action:form.dataset.eventId?'edit':'create',title:String(fd.get('title')||''),category:String(fd.get('category')||''),date:String(fd.get('date')||''),time:String(fd.get('time')||''),location:String(fd.get('location')||''),notes:String(fd.get('notes')||''),visibility:String(fd.get('visibility')||'private'),connectionId:form.dataset.connection};
  if(form.dataset.eventId)Object.assign(data,{id:form.dataset.eventId,revision:Number(form.dataset.revision)});
  calendarBusy=true;btn.disabled=true;status.textContent='Saving your event securely…';
  try{
    const result=await window.PiccinoAuth.request(identity,data,'calendar');
    if(!calendarActive(epoch,g,identity))return;
    if(!result?.event)throw Error('Event could not be confirmed.');
    calendarEpoch++;calendarLoading=false;calendarStore=null;calendarError='';calendarBusy=false;form.dataset.dirty='false';
    toast('Event saved.');
    if(['calendar-add','calendar-edit'].includes(route()))go('calendar?date='+encodeURIComponent(result.event.date));else if(route()==='calendar'||route()==='home')render();
  }catch(e){if(calendarActive(epoch,g,identity))status.textContent=e.detail||'Could not save your event. Please try again.'}
  finally{if(calendarActive(epoch,g,identity)){calendarBusy=false;btn.disabled=false}}
}
async function removeCalendarEvent(id,revision){
  if(!cloudReady()||calendarBusy||!confirm('Remove this event from your calendar?'))return;
  const epoch=calendarEpoch,g=cloudGeneration,identity=cloudIdentity;calendarBusy=true;
  try{
    const res=await window.PiccinoAuth.request(identity,{action:'remove',id,revision},'calendar');
    if(!calendarActive(epoch,g,identity))return;
    if(!res?.removed)throw Error('Removal was not confirmed');
    calendarEpoch++;calendarLoading=false;calendarStore=null;calendarError='';calendarBusy=false;toast('Event removed.');if(calendarRoute(route()))go('calendar');else if(route()==='home')render();
  }catch(e){if(calendarActive(epoch,g,identity))toast(e.detail||'Could not remove event.')}
  finally{if(calendarActive(epoch,g,identity))calendarBusy=false}
}
document.addEventListener('input',e=>{if(e.target.form?.id==='calendar-form')e.target.form.dataset.dirty='true'});
document.addEventListener('submit',e=>{if(e.target.id==='calendar-form'){e.preventDefault();void saveCalendarForm(e.target)}});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-calendar-action],[data-calendar-date]');if(!b)return;e.preventDefault();
  if(b.dataset.calendarDate){calendarSelected=b.dataset.calendarDate;calendarMode='month';render();return}
  switch(b.dataset.calendarAction){
    case 'prev':calendarChangeMonth(-1);break;
    case 'next':calendarChangeMonth(1);break;
    case 'today':calendarMonth=localDateString().slice(0,7);calendarSelected=localDateString();calendarMode='month';render();break;
    case 'whole-month':calendarSelected=null;render();break;
    case 'month':calendarMode='month';calendarSelected=null;render();break;
    case 'upcoming':calendarMode='upcoming';calendarSelected=null;render();break;
    case 'retry':calendarError='';calendarStore=null;render();break;
    case 'remove':void removeCalendarEvent(b.dataset.eventId,Number(b.dataset.eventRevision));break;
  }
});
function pollCalendar(){if(route()==='home'||calendarRoute(route()))void refreshCalendar()}
window.addEventListener('focus',pollCalendar);
window.addEventListener('online',pollCalendar);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollCalendar()});
setInterval(pollCalendar,15000);
