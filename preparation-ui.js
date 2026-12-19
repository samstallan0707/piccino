'use strict';
// Sensitive checklist data is in memory only. The API is authenticated and
// never cached by the service worker.
const PREP_TYPES={
  hospital:{title:'Hospital bag',symbol:'▣',sections:['Mum','Baby','Partner'],description:'Pack for all three of you.'},
  shopping:{title:'Baby shopping',symbol:'▤',sections:['Clothing','Sleeping','Feeding','Bathing','Travel','Changing','Other'],description:'Keep track of what you need and buy.'},
  nursery:{title:'Nursery preparation',symbol:'⌂',sections:[''],description:'Make a little space for baby.'},
  tasks:{title:'Things to do',symbol:'✓',sections:[''],description:'Organise your next steps together.'},
  custom:{title:'Custom checklist',symbol:'☆',sections:[''],description:'Make a list of your own.'}
};
let prepStore=null,prepSummary=null,prepError='',prepLoading=false,prepBusy=false,prepEpoch=0,prepFilter='all',prepLastList=null;
const prepRoute=page=>['prepare','prep-list','prep-new','prep-settings','prep-item'].includes(page);
const prepParams=()=>new URLSearchParams(location.hash.split('?')[1]||'');
const prepListID=()=>prepParams().get('list');
const prepCurrentList=()=>prepStore?.lists.find(l=>l.id===prepListID())||null;
function resetPreparation(){prepEpoch++;prepStore=null;prepSummary=null;prepError='';prepLoading=false;prepBusy=false;prepFilter='all';prepLastList=null}
function prepActive(epoch,g,identity){return epoch===prepEpoch&&activeCloud(g,identity)}
function prepConnection(){return prepStore?.connectionId&&linked()&&prepStore.connectionId===partnerState.connectionId?prepStore.connectionId:null}
function prepStats(items){return {total:items.length,done:items.filter(i=>i.done).length}}
function prepPct(s){return s.total?Math.round(s.done/s.total*100):0}
function prepProgress(s){const pc=prepPct(s);return '<div class="prep-progress" role="progressbar" aria-label="Checklist progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pc+'"><span style="width:'+pc+'%"></span></div><p class="sub">'+s.done+' of '+s.total+' complete · '+pc+'%</p>'}
function prepHomeContent(){
  return '<a href="#prepare" class="prep-home-link"><span class="prep-home-icon" aria-hidden="true">✓</span><div class="prep-home-copy"><span class="preg-kicker">PREPARING FOR BABY</span><h2>Getting ready for baby</h2><p class="sub">'+(prepSummary?.total?prepSummary.done+' of '+prepSummary.total+' preparations complete':prepError?'Preparation is temporarily unavailable.':'Hospital bag, baby shopping & shared tasks')+'</p></div><span class="preg-chevron" aria-hidden="true">›</span></a>'+
    (prepSummary?.total?'<div class="prep-progress" role="progressbar" aria-label="Preparation checklist progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+prepPct(prepSummary)+'"><span style="width:'+prepPct(prepSummary)+'%"></span></div>':'');
}
function prepHome(){return '<section id="prep-home" class="panel stack prep-home">'+prepHomeContent()+'</section>'}
function prepPrivacy(l){return l.sharedWithCurrent?'Shared with partner':l.visibility==='shared'?'Only you · previous connection':'Private · only you'}
function prepTile(l){
  const type=PREP_TYPES[l.kind]||PREP_TYPES.custom,s=prepStats(l.items);
  return '<a class="prep-tile prep-'+esc(l.kind)+'" href="#prep-list?list='+esc(l.id)+'"><span class="prep-symbol" aria-hidden="true">'+type.symbol+'</span><h3>'+esc(l.title)+'</h3><small>'+esc(prepPrivacy(l))+'</small>'+prepProgress(s)+'</a>';
}
function prepView(){
  const heading=title('Getting ready for baby','Organise the little things together.');
  if(!cloudReady())return '<div class="stack">'+heading+'<section class="panel stack"><p>Sign in to keep your checklists and share them with your partner.</p><a class="primary" href="#account">Sign in</a></section></div>';
  if(prepError)return '<div class="stack">'+heading+'<section class="panel stack"><h2>Preparation unavailable</h2><p role="status">'+esc(prepError)+'</p><button class="primary" data-prep-action="retry">Try again</button></section></div>';
  if(!prepStore)return '<div class="stack">'+heading+'<p class="panel" role="status">Opening your checklists…</p></div>';
  const lists=prepStore.lists,s=prepStats(lists.flatMap(l=>l.items));
  const tiles=Object.entries(PREP_TYPES).filter(([k])=>k!=='custom').map(([k,type])=>{
    const same=lists.filter(l=>l.kind===k);
    return same.length?same.map(prepTile).join(''):'<a class="prep-tile prep-'+k+'" href="#prep-new?kind='+k+'"><span class="prep-symbol" aria-hidden="true">'+type.symbol+'</span><h3>'+esc(type.title)+'</h3><small>'+esc(type.description)+'</small><b class="prep-start-label">Set up checklist →</b></a>';
  }).join('')+lists.filter(l=>l.kind==='custom').map(prepTile).join('');
  return '<div class="stack">'+heading+'<section class="panel stack"><div class="row between"><h2>Your progress</h2><strong>'+prepPct(s)+'%</strong></div>'+prepProgress(s)+'<small class="sub">Progress reflects your checklists, not medical readiness.</small></section><div class="prep-tiles">'+tiles+'</div><a class="primary" href="#prep-new?kind=custom">＋ Create your own checklist</a><a class="secondary" href="#prep-new">Add another starter checklist</a><p class="sub">Choose suggested items or start blank. Share a checklist with your connected partner, or keep it private. Use test information only.</p></div>';
}
const prepMoney=p=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(p/100);
function prepBudget(items){
  const est=items.reduce((n,i)=>n+(i.estimate??0)*i.quantity,0),actual=items.filter(i=>i.done).reduce((n,i)=>n+(i.actual??0)*i.quantity,0),missing=items.filter(i=>i.estimate===null).length,unpriced=items.filter(i=>i.done&&i.actual===null).length;
  return '<section class="panel stack prep-budget"><h3>Shopping costs</h3><div class="prep-budget-values"><div><small>Estimated total</small><strong>'+prepMoney(est)+'</strong></div><div><small>Recorded spend</small><strong>'+prepMoney(actual)+'</strong></div></div><p class="sub">Per-unit prices × quantity. Spend includes purchased items with recorded prices.'+(missing?' '+missing+' item'+(missing===1?' has':'s have')+' no estimate.':'')+(unpriced?' '+unpriced+' purchased item'+(unpriced===1?' has':'s have')+' no actual price.':'')+'</p></section>';
}
function prepSafeURL(v){try{const u=new URL(v);return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password?u.href:''}catch{return ''}}
const prepAssignee=a=>({none:'Unassigned',me:'Assigned to you',partner:'Assigned to your partner',both:'Assigned to both of you'}[a]||'Unassigned');
function prepItemCard(l,i){
  const shop=l.kind==='shopping',url=prepSafeURL(i.url),meta=[i.assignee!=='none'?prepAssignee(i.assignee):'',i.due?'Due '+dateLabel(i.due):''].filter(Boolean);
  return '<article class="prep-item panel'+(i.done?' prep-completed':'')+'"><button type="button" class="prep-check" aria-label="'+esc((i.done?'Mark incomplete: ':'Mark complete: ')+i.title)+'" aria-pressed="'+i.done+'" data-prep-action="toggle" data-item-id="'+esc(i.id)+'" '+(prepBusy?'disabled':'')+'>'+(i.done?'✓':'')+'</button><div class="prep-item-copy"><b>'+esc(i.title)+'</b>'+
    (shop?'<p class="sub">Qty '+i.quantity+(i.estimate!==null?' · Est. '+prepMoney(i.estimate*i.quantity):'')+(i.actual!==null?' · Actual '+prepMoney(i.actual*i.quantity):'')+'</p>':'')+
    (meta.length?'<p class="sub">'+esc(meta.join(' · '))+'</p>':'')+(i.notes?'<p class="prep-notes">'+esc(i.notes)+'</p>':'')+
    '<div class="prep-item-links">'+(url?'<a class="inline-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Product link ↗</a>':'')+(i.due?'<a class="inline-link" href="#calendar?date='+esc(i.due)+'">View date</a>':'')+'<a class="inline-link" href="#prep-item?list='+esc(l.id)+'&amp;item='+esc(i.id)+'">Edit</a></div></div></article>';
}
function prepUnavailable(heading){return '<div class="stack">'+title(heading,'')+'<p role="status">'+esc(prepError||(!prepStore?'Opening your checklists…':'This checklist or item is no longer available.'))+'</p><a class="secondary" href="#prepare">Back to preparation</a></div>'}
function prepListView(){
  const l=prepCurrentList();if(!cloudReady()||!l||prepError)return prepUnavailable('Your checklist');
  const t=PREP_TYPES[l.kind],s=prepStats(l.items),sections=t.sections;
  const filter=prepFilter==='all'||sections.includes(prepFilter)?prepFilter:'all';
  const visible=filter==='all'?l.items:l.items.filter(i=>i.section===filter);
  const grouped=(sections.length>1?sections.filter(k=>filter==='all'||filter===k):['']).map(section=>{
    const rows=visible.filter(i=>i.section===section);
    return (sections.length>1?'<section class="row between"><h2>'+esc(section)+'</h2><small class="sub">'+rows.filter(i=>i.done).length+'/'+rows.length+'</small></section>':'')+
      (rows.length?rows.map(i=>prepItemCard(l,i)).join(''):'<p class="sub">No items in '+(section?esc(section):'this list')+' yet.</p>');
  }).join('');
  return '<div class="stack">'+title(esc(l.title),esc(prepPrivacy(l)))+'<section class="panel stack">'+prepProgress(s)+'<div class="row between"><a class="inline-link" href="#prep-settings?list='+esc(l.id)+'">Checklist settings</a><small class="sub">'+(l.kind==='shopping'?'Purchased':'Completed')+': '+s.done+'</small></div></section>'+
    (l.kind==='shopping'?prepBudget(l.items):'')+
    '<a class="primary" href="#prep-item?list='+esc(l.id)+(filter!=='all'?'&amp;section='+encodeURIComponent(filter):'')+'">＋ Add '+(l.kind==='shopping'?'an item':'a task')+'</a>'+
    (sections.length>1?'<div class="prep-filters" aria-label="Checklist categories">'+['all',...sections].map(k=>'<button type="button" class="memory-filter" data-prep-filter="'+esc(k)+'" aria-pressed="'+(k===filter)+'">'+esc(k==='all'?'All':k)+'</button>').join('')+'</div>':'')+grouped+'<a class="secondary" href="#prepare">All checklists</a></div>';
}
function prepPrivacyFields(connection,visibility='private'){
  return '<fieldset class="memory-privacy"><legend>Who can see this checklist?</legend><label><input type="radio" name="visibility" value="private" '+(visibility==='private'?'checked':'')+'> <span><b>Only me</b><small>Keep this checklist private.</small></span></label>'+
    (connection?'<label><input type="radio" name="visibility" value="shared" '+(visibility==='shared'?'checked':'')+'> <span><b>Me and my partner</b><small>Both of you can add, edit and complete tasks.</small></span></label>':'<p class="sub">Connect a partner to share checklists.</p>')+'</fieldset>';
}
function prepNewView(settings=false){
  if(!cloudReady()||!prepStore||prepError)return prepUnavailable(settings?'Checklist settings':'New checklist');
  const l=settings?prepCurrentList():null;if(settings&&!l)return prepUnavailable('Checklist settings');
  const requested=prepParams().get('kind'),kind=l?.kind||(Object.hasOwn(PREP_TYPES,requested)?requested:'hospital'),connection=prepConnection();
  if(l?.sharedWithCurrent&&!connection)return '<div class="stack">'+title('Checklist settings','')+'<p>Checking your partner connection. Reopen settings once connected.</p><a class="secondary" href="#prepare">All checklists</a></div>';
  return '<div class="stack">'+title(settings?'Checklist settings':'Create a checklist','Make it work for you.')+'<form id="prep-list-form" class="panel stack" data-list-id="'+esc(l?.id||'')+'" data-list-revision="'+esc(l?.revision||'')+'" data-connection="'+esc(connection||'')+'">'+
    (settings?'<p class="sub">'+esc(PREP_TYPES[kind].title)+'</p>':'<label class="field">Checklist type<select name="kind">'+Object.entries(PREP_TYPES).map(([k,v])=>opt(k,v.title,kind)).join('')+'</select></label>')+
    '<label class="field">Checklist name<input name="title" maxlength="80" required value="'+esc(l?.title||(kind==='custom'?'':PREP_TYPES[kind].title))+'" placeholder="My checklist"></label>'+
    (!settings?'<label class="prep-suggestion"><input type="checkbox" name="suggestions" '+(kind==='custom'?'disabled':'checked')+'> <span>Start with suggested items (you can change or remove them)</span></label>':'')+
    (settings&&!l.owned?'<input type="hidden" name="visibility" value="shared"><p class="sub">Shared checklist · only its creator can change sharing or remove the entire checklist.</p>':prepPrivacyFields(connection,l?.sharedWithCurrent?'shared':'private'))+
    (settings&&l.visibility==='shared'&&!l.sharedWithCurrent?'<p class="sub">This belongs to a previous connection. Choosing to share will explicitly share every item with your current partner.</p>':'')+
    '<p id="prep-save-status" class="sub" role="status">Use test information only.</p><button class="primary" type="submit" '+(prepBusy?'disabled':'')+'>'+(settings?'Save changes':'Create checklist')+'</button></form>'+
    (settings&&l.owned?'<button class="secondary memory-delete" data-prep-action="remove-list">Remove entire checklist</button>':'')+'<a class="secondary" href="'+(l?'#prep-list?list='+esc(l.id):'#prepare')+'">Back</a></div>';
}
function prepPriceValue(v){return v===null||v===undefined?'':(v/100).toFixed(2)}
function prepItemView(){
  const l=prepCurrentList();if(!cloudReady()||!l||prepError)return prepUnavailable('Checklist item');
  const key=prepParams().get('item'),i=key?l.items.find(x=>x.id===key):null;
  if(key&&!i)return prepUnavailable('Checklist item');
  const t=PREP_TYPES[l.kind],section=prepParams().get('section'),shop=l.kind==='shopping';
  const assignees=[['none','Unassigned'],['me','Me'],...(l.sharedWithCurrent&&prepConnection()?[['partner','My partner'],['both','Both of us']]:[])];
  if(l.sharedWithCurrent&&!prepConnection())return prepUnavailable('Checking your partner connection');
  return '<div class="stack">'+title(i?'Edit '+(shop?'item':'task'):'Add '+(shop?'an item':'a task'),esc(l.title))+'<form id="prep-item-form" class="panel stack" data-list-id="'+esc(l.id)+'" data-list-revision="'+l.revision+'" data-item-id="'+esc(i?.id||'')+'" data-revision="'+esc(i?.revision||'')+'" data-shopping="'+shop+'">'+
    '<label class="field">Name<input name="title" maxlength="100" required value="'+esc(i?.title||'')+'" placeholder="'+(shop?'E.g. Sleepsuits':'E.g. Pack hospital bag')+'"></label>'+
    (t.sections.length>1?'<label class="field">Category<select name="section">'+t.sections.map(k=>opt(k,k,i?.section||(t.sections.includes(section)?section:t.sections[0]))).join('')+'</select></label>':'<input type="hidden" name="section" value="">')+
    (shop?'<label class="field">Quantity<input name="quantity" type="number" min="1" max="99" step="1" required value="'+(i?.quantity||1)+'"></label><div class="prep-price-fields"><label class="field">Est. price per item (£)<input name="estimate" type="number" min="0" max="100000" step="0.01" value="'+prepPriceValue(i?.estimate)+'"></label><label class="field">Actual price per item (£)<input name="actual" type="number" min="0" max="100000" step="0.01" value="'+prepPriceValue(i?.actual)+'"></label></div><label class="field">Product link (optional)<input type="url" name="url" maxlength="500" value="'+esc(i?.url||'')+'" placeholder="https://"></label>':'')+
    '<label class="field">Assigned to<select name="assignee">'+assignees.map(([k,v])=>opt(k,v,i?.assignee||'none')).join('')+'</select></label><label class="field">Due date (optional)<input type="date" min="1900-01-01" max="2100-12-31" name="due" value="'+esc(i?.due||'')+'"></label>'+
    '<label class="field">Notes (optional)<textarea name="notes" maxlength="1000" rows="4">'+esc(i?.notes||'')+'</textarea></label><label class="prep-suggestion"><input type="checkbox" name="done" '+(i?.done?'checked':'')+'> '+(shop?'Purchased':'Completed')+'</label>'+
    '<p id="prep-save-status" role="status" class="sub">Use test information only.</p><button class="primary" type="submit" '+(prepBusy?'disabled':'')+'>'+(i?'Save changes':'Add to checklist')+'</button></form>'+
    (i?'<button class="secondary memory-delete" data-prep-action="remove-item" data-item-id="'+esc(i.id)+'">Remove item</button>':'')+'<a class="secondary" href="#prep-list?list='+esc(l.id)+'">Back to checklist</a></div>';
}
function prepBeforeRender(page){
  if(!prepRoute(page)){prepStore=null;prepLastList=null;prepFilter='all';return}
  const key=prepListID();if(key!==prepLastList){prepLastList=key;prepFilter='all'}
}
function prepAfterRender(page){
  if(!cloudReady()||prepError||!(page==='home'||prepRoute(page)))return;
  void refreshPreparation();
}
function prepUpdateHome(){const el=document.querySelector('#prep-home');if(el)el.innerHTML=prepHomeContent()}
async function refreshPreparation(force=false){
  if(!cloudReady()||prepBusy||prepLoading||!(route()==='home'||prepRoute(route()))||document.hidden&&!force)return;
  const summaryOnly=route()==='home',epoch=prepEpoch,g=cloudGeneration,identity=cloudIdentity;prepLoading=true;
  try{
    const data=await window.PiccinoAuth.request(identity,{action:summaryOnly?'summary':'list'},'preparation');
    if(!prepActive(epoch,g,identity)||prepBusy)return;
    if(summaryOnly){
      if(!Number.isSafeInteger(data?.total)||!Number.isSafeInteger(data?.done)||data.done>data.total)throw Error('Invalid summary');
      prepSummary=data;prepError='';if(route()==='home')prepUpdateHome();
    }else if(prepRoute(route())){
      if(!data||!Array.isArray(data.lists))throw Error('Invalid checklists');
      const first=!prepStore,changed=first||!!prepError||JSON.stringify(prepStore)!==JSON.stringify(data);
      prepStore=data;prepSummary=prepStats(data.lists.flatMap(l=>l.items));prepError='';
      const form=document.querySelector('#prep-list-form,#prep-item-form'),key=prepListID(),l=prepCurrentList(),item=prepParams().get('item');
      // Loss of shared access takes precedence over retaining an open draft.
      if((key&&!l)||(item&&!l?.items.some(i=>i.id===item))||changed&&(!form||first))render();
    }else if(route()==='home'){prepSummary=prepStats(data.lists.flatMap(l=>l.items));prepUpdateHome()}
  }catch(e){
    if(!prepActive(epoch,g,identity)||prepBusy)return;
    const changed=!prepError;prepStore=null;prepSummary=null;prepError=e.status===503?'Preparation is not ready. Check the database migration.':'Unable to load checklists securely. Try again.';
    if(route()==='home')prepUpdateHome();else if(prepRoute(route())&&changed)render();
  }finally{
    if(prepActive(epoch,g,identity)){prepLoading=false;
      if(!prepBusy&&!prepError&&summaryOnly&&prepRoute(route())&&!prepStore)void refreshPreparation();
    }
  }
}
function prepPoll(){if(route()==='home'||prepRoute(route()))void refreshPreparation()}
window.addEventListener('focus',prepPoll);window.addEventListener('online',prepPoll);document.addEventListener('visibilitychange',()=>{if(!document.hidden)prepPoll()});setInterval(prepPoll,15000);
function prepToPence(v){if(v==='')return null;if(!/^\d+(?:\.\d{1,2})?$/.test(v))throw Error('Enter a price in pounds and pence.');const [a,b='']=v.split('.');const p=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(p)||p>10000000)throw Error('Price is outside the supported range.');return p}
async function prepMutation(data,{form=null,success='',destination=null}={}){
  if(!cloudReady()||prepBusy)return;
  const epoch=prepEpoch,g=cloudGeneration,identity=cloudIdentity,hash=location.hash;
  const status=form?.querySelector('#prep-save-status'),button=form?.querySelector('button[type="submit"]');
  prepBusy=true;if(button)button.disabled=true;if(status)status.textContent='Saving securely…';
  try{
    const result=await window.PiccinoAuth.request(identity,data,'preparation');
    if(!prepActive(epoch,g,identity))return;
    if(!result||!(result.ok||result.id))throw Error('Save not confirmed');
    if(form)form.dataset.dirty='false';
    prepEpoch++;prepBusy=false;prepLoading=false;prepStore=null;prepError='';prepSummary=null;
    if(success)toast(success);
    const target=typeof destination==='function'?destination(result):destination;
    if(target&&location.hash===hash)go(target);else if(prepRoute(route())||route()==='home')render();
  }catch(e){
    if(!prepActive(epoch,g,identity))return;
    const message=e.detail||'Could not save. Please try again.';
    if(status)status.textContent=message;else toast(message);
    if([403,404,409].includes(e.status)){
      prepBusy=false;
      if(!form){prepStore=null;prepError='';render()}
      else if(e.status===403||e.status===404){prepStore=null;prepError='';render()}
    }
  }finally{if(prepActive(epoch,g,identity))prepBusy=false;if(button)button.disabled=false}
}
function prepSaveForm(form){
  if(!cloudReady()||prepBusy)return;
  const fd=new FormData(form),get=k=>String(fd.get(k)||''),l=prepCurrentList();
  if(form.id==='prep-list-form'){
    const edit=!!form.dataset.listId,data={action:edit?'edit-list':'create-list',title:get('title'),visibility:get('visibility'),connectionId:form.dataset.connection};
    if(edit)Object.assign(data,{listId:form.dataset.listId,listRevision:Number(form.dataset.listRevision)});else Object.assign(data,{kind:get('kind'),suggestions:!!fd.get('suggestions')});
    void prepMutation(data,{form,success:edit?'Checklist updated.':'Checklist created.',destination:r=>'prep-list?list='+encodeURIComponent(edit?data.listId:r.id)});return;
  }
  if(!l)return;
  try{
    const shop=form.dataset.shopping==='true',edit=!!form.dataset.itemId;
    const data={action:edit?'edit-item':'create-item',listId:form.dataset.listId,listRevision:Number(form.dataset.listRevision),title:get('title'),section:get('section'),done:!!fd.get('done'),quantity:shop?Number(get('quantity')):1,estimate:shop?prepToPence(get('estimate')):null,actual:shop?prepToPence(get('actual')):null,url:shop?get('url').trim():'',notes:get('notes'),due:get('due'),assignee:get('assignee')};
    if(edit)Object.assign(data,{id:form.dataset.itemId,revision:Number(form.dataset.revision)});
    void prepMutation(data,{form,success:'Item saved.',destination:'prep-list?list='+encodeURIComponent(data.listId)});
  }catch(e){form.querySelector('#prep-save-status').textContent=e.message}
}
document.addEventListener('submit',e=>{if(['prep-list-form','prep-item-form'].includes(e.target.id)){e.preventDefault();prepSaveForm(e.target)}});
document.addEventListener('input',e=>{if(['prep-list-form','prep-item-form'].includes(e.target.form?.id))e.target.form.dataset.dirty='true'});
document.addEventListener('change',e=>{
  if(e.target.form?.id==='prep-list-form'&&e.target.name==='kind'){
    const type=PREP_TYPES[e.target.value];if(!type)return;
    const f=e.target.form;f.querySelector('[name="title"]').value=e.target.value==='custom'?'':type.title;
    const s=f.querySelector('[name="suggestions"]');s.disabled=e.target.value==='custom';s.checked=!s.disabled;
    f.dataset.dirty='true';
  }
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-prep-action],[data-prep-filter]');if(!b)return;e.preventDefault();
  if(b.dataset.prepFilter){prepFilter=b.dataset.prepFilter;render();return}
  if(b.dataset.prepAction==='retry'){prepError='';prepStore=null;render();return}
  const l=prepCurrentList();if(!l||prepBusy)return;
  const data={listId:l.id,listRevision:l.revision};
  if(b.dataset.prepAction==='remove-list'){
    if(!l.owned||!confirm('Remove this entire checklist and all its items for everyone who can see it?'))return;
    void prepMutation({...data,action:'remove-list',items:l.items.map(i=>({id:i.id,revision:i.revision}))},{success:'Checklist removed.',destination:'prepare'});return;
  }
  const i=l.items.find(x=>x.id===b.dataset.itemId);if(!i)return;
  Object.assign(data,{id:i.id,revision:i.revision});
  if(b.dataset.prepAction==='toggle'){b.disabled=true;void prepMutation({...data,action:'toggle-item',done:!i.done}).finally(()=>{b.disabled=false})}
  if(b.dataset.prepAction==='remove-item'&&confirm('Remove this item from the checklist?'))void prepMutation({...data,action:'remove-item'},{success:'Item removed.',destination:'prep-list?list='+encodeURIComponent(l.id)});
});
