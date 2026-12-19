'use strict';
// Media URLs are in-memory only, never localStorage, the service worker or a
// public R2 URL. Every download uses the signed-in identity and server access.
const MEMORY_CATEGORIES={scan:'Scan photos',bump:'Bump diary',milestone:'First moments',other:'Other memories'};
const MEMORY_ICONS={scan:'▧',bump:'◉',milestone:'✦',other:'♡'};
const MEMORY_PAGE=12;
let memoryStore=null,memoryLoading=false,memoryError='',memoryEpoch=0,memoryBusy=false,memoryFilter='all',memoryLimit=MEMORY_PAGE,photoEpoch=0;
const memoryPhotoUrls=new Map();
function clearMemoryPhotos(){
  photoEpoch++;
  for(const url of memoryPhotoUrls.values())URL.revokeObjectURL(url);
  memoryPhotoUrls.clear();
}
function resetMemories(){
  memoryEpoch++;memoryStore=null;memoryLoading=false;memoryError='';memoryBusy=false;memoryFilter='all';memoryLimit=MEMORY_PAGE;clearMemoryPhotos();
}
function memoryActive(epoch,g,identity){return epoch===memoryEpoch&&activeCloud(g,identity)}
function memoryID(){return new URLSearchParams(location.hash.split('?')[1]||'').get('memory')}
function memoryEditRoute(id){return '#memory-edit?memory='+encodeURIComponent(id)}
function memoryNotice(){
  return '<section class="panel stack"><h3>Private by design</h3><p class="sub">Memories are visible only to you, or to you and your connected partner when you choose to share. This is a test release: use test photos and information only. Family Circle access is not enabled yet.</p></section>';
}
function memoryTimelineView(){
  const heading=title('Our memories','Little moments. Lifelong memories.');
  if(!cloudReady())return '<div class="stack">'+heading+'<section class="memory-hero panel stack"><span class="memory-art" aria-hidden="true">♡</span><h2>Your story starts here</h2><p>Keep scan photos, bump pictures and special moments in your private timeline.</p><a class="primary" href="#account">Sign in to add memories</a></section>'+memoryNotice()+'</div>';
  if(memoryError)return '<div class="stack">'+heading+'<section class="panel stack"><h2>Memories unavailable</h2><p role="status">'+esc(memoryError)+'</p><button class="primary" data-memory-action="retry">Try again</button></section>'+memoryNotice()+'</div>';
  if(!memoryStore)return '<div class="stack">'+heading+'<div class="panel" role="status">Opening your private timeline…</div></div>';
  const all=memoryStore.entries,filtered=all.filter(m=>memoryFilter==='all'||m.category===memoryFilter);
  const shown=filtered.slice(memoryLimit-MEMORY_PAGE,memoryLimit);
  return '<div class="stack">'+heading+'<a class="primary memory-add" href="#memory-add">＋ Add a memory</a><div class="memory-filters" aria-label="Filter memories">'+[['all','All memories'],...Object.entries(MEMORY_CATEGORIES)].map(([key,label])=>'<button type="button" class="memory-filter" data-memory-filter="'+key+'" aria-pressed="'+(memoryFilter===key)+'">'+esc(label)+'</button>').join('')+'</div>'+
    (shown.length?'<div class="memory-timeline" aria-label="Pregnancy memories">'+shown.map(memoryCard).join('')+'</div>':'<section class="memory-hero panel stack"><span class="memory-art" aria-hidden="true">♡</span><h2>'+(all.length?'No memories in this category':'Your story starts here')+'</h2><p>'+(all.length?'Choose another category or add a special moment.':'Add a scan photo, a bump picture or a little milestone to start your timeline.')+'</p><a class="secondary" href="#memory-add">Add a memory</a></section>')+
    (memoryLimit>MEMORY_PAGE||filtered.length>memoryLimit?'<div class="row between">'+(memoryLimit>MEMORY_PAGE?'<button class="secondary" data-memory-action="newer">← Newer memories</button>':'<span></span>')+(filtered.length>memoryLimit?'<button class="secondary" data-memory-action="more">Older memories →</button>':'')+'</div>':'')+memoryNotice()+'</div>';
}
function memoryCard(m){
  const label=m.sharedWithCurrent?'Shared with partner':m.visibility==='shared'?'Only you · previous connection':'Private · only you';
  const date=dateLabel(m.date),week=Number.isInteger(m.week)?' · Week '+m.week:'';
  if(m.pendingRemoval)return '<article class="panel stack"><h3>'+esc(m.title)+'</h3><p class="sub">Hidden from the timeline. Photo removal is pending.</p><button class="secondary" data-memory-action="remove" data-memory-id="'+esc(m.id)+'">Retry removal</button></article>';
  return '<article class="memory-card panel stack"><div class="memory-card-meta"><span class="memory-category">'+esc(MEMORY_ICONS[m.category])+' '+esc(MEMORY_CATEGORIES[m.category])+'</span><span class="sub">'+esc(date+week)+'</span></div>'+
    (m.hasPhoto?'<div class="memory-photo-wrap"><img class="memory-photo" data-memory-photo="'+esc(m.id)+'" alt="'+esc(m.title)+'" decoding="async"></div>':'')+
    '<div class="stack memory-card-copy"><h2>'+esc(m.title)+'</h2>'+(m.caption?'<p class="memory-caption">'+esc(m.caption)+'</p>':'')+'<div class="row between"><small class="sub">'+esc(m.owned?label:'Added by your partner · Shared')+'</small>'+(m.owned?'<a class="inline-link" href="'+esc(memoryEditRoute(m.id))+'">Edit</a>':'')+'</div></div></article>';
}
function memoryFormView(edit=false){
  if(!cloudReady())return '<div class="stack">'+title('Your memories','Sign in to continue.')+'<a class="primary" href="#account">Sign in</a></div>';
  if(edit&&!memoryStore)return '<div class="stack">'+title('Edit memory','')+'<p role="status">'+esc(memoryError||'Opening your memory…')+'</p><a class="secondary" href="#memories">Back to memories</a></div>';
  const m=edit?memoryStore?.entries.find(x=>x.id===memoryID()&&x.owned&&!x.pendingRemoval):null;
  if(edit&&!m)return '<div class="stack">'+title('Memory unavailable','You can only edit your own memories.')+'<a class="secondary" href="#memories">Back to memories</a></div>';
  const connection=linked()?partnerState.connectionId:null;
  const visibility=m?.sharedWithCurrent&&connection?'shared':'private';
  return '<div class="stack">'+title(edit?'Edit memory':'Add a memory',edit?'Keep your little moments up to date.':'Capture a little moment to remember.')+'<form id="memory-form" class="panel stack" data-memory-id="'+esc(m?.id||'')+'" data-revision="'+esc(m?.revision||'')+'" data-connection="'+esc(connection||'')+'">'+
    (!edit?'<label class="field memory-photo-field">Photo (optional)<input name="photo" id="memory-photo-input" type="file" accept="image/*"><span class="sub">Choose an image; Piccino optimises it for private storage.</span></label>':'')+
    '<label class="field">Title<input name="title" maxlength="80" required placeholder="Our first scan" value="'+esc(m?.title||'')+'"></label>'+
    '<label class="field">Date<input name="date" type="date" required max="'+localDateString()+'" value="'+esc(m?.date||localDateString())+'"></label>'+
    '<label class="field">Category<select name="category">'+Object.entries(MEMORY_CATEGORIES).map(([key,label])=>opt(key,label,m?.category||'milestone')).join('')+'</select></label>'+
    '<label class="field">Caption<textarea name="caption" maxlength="600" rows="4" placeholder="What made this moment special?">'+esc(m?.caption||'')+'</textarea></label>'+
    '<fieldset class="memory-privacy"><legend>Who can see this memory?</legend><label><input type="radio" name="visibility" value="private" '+(visibility==='private'?'checked':'')+'> <span><b>Only me</b><small>Keep this memory private.</small></span></label>'+
    (connection?'<label><input type="radio" name="visibility" value="shared" '+(visibility==='shared'?'checked':'')+'> <span><b>Me and my partner</b><small>Share with your current connected partner.</small></span></label>':'<p class="sub">Connect a partner to share memories.</p>')+'</fieldset>'+
    '<p id="memory-save-status" class="sub" role="status">Use test information only. Photos and captions are saved to your account.</p><button class="primary" type="submit" '+(memoryBusy?'disabled':'')+'>'+(edit?'Save changes':'Save memory')+'</button></form>'+
    (edit?'<button class="secondary memory-delete" data-memory-action="remove" data-memory-id="'+esc(m.id)+'">Remove memory</button>':'')+'<a class="secondary" href="#memories">Back to memories</a></div>';
}
async function refreshMemories(force=false){
  if(!cloudReady()||memoryLoading||memoryBusy||!['memories','memory-edit'].includes(route())||document.hidden&&!force)return;
  const epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity;memoryLoading=true;
  try{
    const data=await window.PiccinoAuth.request(identity,{action:'list'},'memories');
    if(!memoryActive(epoch,g,identity))return;
    if(!data||!Array.isArray(data.entries))throw Error('Invalid timeline');
    const changed=memoryError||JSON.stringify(memoryStore)!==JSON.stringify(data);
    memoryError='';memoryStore=data;
    const count=data.entries.filter(m=>memoryFilter==='all'||m.category===memoryFilter).length;
    memoryLimit=Math.min(memoryLimit,Math.max(1,Math.ceil(count/MEMORY_PAGE))*MEMORY_PAGE);
    const allowed=new Set(data.entries.filter(m=>m.hasPhoto&&!m.pendingRemoval).map(m=>m.id));
    for(const [key,url] of memoryPhotoUrls)if(!allowed.has(key)){URL.revokeObjectURL(url);memoryPhotoUrls.delete(key)}
    if(changed&&route()==='memories'||route()==='memory-edit'&&!document.querySelector('#memory-form'))render();
  }catch(e){
    if(!memoryActive(epoch,g,identity))return;
    memoryStore=null;clearMemoryPhotos();memoryError=e.status===503?'Private memories are not ready. Check the database migration and private storage setup.':'Unable to load your memories securely. Check your connection and try again.';
    if(route()==='memories'||route()==='memory-edit'&&!document.querySelector('#memory-form'))render();
  }finally{if(memoryActive(epoch,g,identity))memoryLoading=false}
}
async function loadMemoryPhotos(){
  const stamp=++photoEpoch,epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity;
  const images=[...(main.querySelectorAll?.('[data-memory-photo]')||[])],visible=new Set(images.map(img=>img.dataset.memoryPhoto));
  for(const [key,url] of memoryPhotoUrls)if(!visible.has(key)){URL.revokeObjectURL(url);memoryPhotoUrls.delete(key)}
  for(const img of images){
    if(stamp!==photoEpoch||!memoryActive(epoch,g,identity)||route()!=='memories')return;
    const key=img.dataset.memoryPhoto;
    if(memoryPhotoUrls.has(key)){img.src=memoryPhotoUrls.get(key);continue}
    try{
      const blob=await window.PiccinoAuth.request(identity,{action:'photo',id:key},'memories');
      if(stamp!==photoEpoch||!memoryActive(epoch,g,identity)||route()!=='memories')return;
      if(blob.type!=='image/jpeg'||!blob.size)throw Error('Invalid photo');
      const url=URL.createObjectURL(blob);memoryPhotoUrls.set(key,url);img.src=url;
    }catch{if(stamp===photoEpoch&&memoryActive(epoch,g,identity)){img.alt='Photo unavailable';img.classList.add('photo-unavailable')}}
  }
}
function memoryAfterRender(page){
  if(page!=='memories'){clearMemoryPhotos()}
  if(!cloudReady())return;
  if(['memories','memory-edit'].includes(page)&&!memoryStore&&!memoryError)void refreshMemories();
  if(page==='memories'&&memoryStore)void loadMemoryPhotos();
}
async function optimiseMemoryPhoto(file){
  if(!file||!file.size)return null;
  if(file.size>25*1024*1024)throw Error('Choose a photo smaller than 25 MB.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000)throw Error('Choose a smaller photo.');
    const scale=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
    if(!jpeg||jpeg.size>5*1024*1024)throw Error('Could not optimise this photo. Choose a smaller JPEG.');
    return jpeg;
  }catch(e){throw Error(e.message||'This photo format is not supported. Try a JPEG or PNG.')}
  finally{URL.revokeObjectURL(url)}
}
async function saveMemoryForm(form){
  if(!cloudReady()||memoryBusy)return;
  const epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity,fd=new FormData(form),status=form.querySelector('#memory-save-status'),btn=form.querySelector('button[type="submit"]');
  const data={title:String(fd.get('title')||''),date:String(fd.get('date')||''),category:String(fd.get('category')||''),caption:String(fd.get('caption')||''),visibility:String(fd.get('visibility')||'private'),connectionId:form.dataset.connection};
  memoryBusy=true;btn.disabled=true;status.textContent='Saving your memory securely…';
  try{
    if(form.dataset.memoryId)await window.PiccinoAuth.request(identity,{action:'edit',id:form.dataset.memoryId,revision:Number(form.dataset.revision),...data},'memories');
    else{
      const upload=new FormData();upload.append('metadata',JSON.stringify(data));
      const photo=await optimiseMemoryPhoto(fd.get('photo'));
      if(!memoryActive(epoch,g,identity))return;
      if(photo)upload.append('photo',photo,'memory.jpg');
      await window.PiccinoAuth.request(identity,upload,'memories');
    }
    if(!memoryActive(epoch,g,identity))return;
    memoryStore=null;memoryError='';memoryBusy=false;form.dataset.dirty='false';toast('Memory saved.');if(['memory-add','memory-edit'].includes(route()))go('memories');else if(route()==='memories')render();
  }catch(e){if(memoryActive(epoch,g,identity))status.textContent=e.detail||e.message||'Could not save your memory. Please try again.'}
  finally{if(memoryActive(epoch,g,identity)){memoryBusy=false;btn.disabled=false}}
}
async function removeMemory(id){
  if(!cloudReady()||memoryBusy||!confirm('Remove this memory and its photo? This cannot be undone.'))return;
  const epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity;memoryBusy=true;
  try{
    const result=await window.PiccinoAuth.request(identity,{action:'remove',id},'memories');
    if(!memoryActive(epoch,g,identity))return;
    memoryStore=null;memoryError='';memoryBusy=false;clearMemoryPhotos();toast(result.removed?'Memory removed.':'Memory hidden. Retry photo removal from the timeline.');go('memories');
  }catch(e){if(memoryActive(epoch,g,identity))toast(e.detail||'Could not remove memory.')}
  finally{if(memoryActive(epoch,g,identity))memoryBusy=false}
}
document.addEventListener('input',e=>{if(e.target.form?.id==='memory-form')e.target.form.dataset.dirty='true'});
document.addEventListener('submit',e=>{if(e.target.id==='memory-form'){e.preventDefault();void saveMemoryForm(e.target)}});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-memory-action],[data-memory-filter]');if(!b)return;e.preventDefault();
  if(b.dataset.memoryFilter){memoryFilter=b.dataset.memoryFilter;memoryLimit=MEMORY_PAGE;render();return}
  if(b.dataset.memoryAction==='more'||b.dataset.memoryAction==='newer'){memoryLimit=Math.max(MEMORY_PAGE,memoryLimit+(b.dataset.memoryAction==='more'?MEMORY_PAGE:-MEMORY_PAGE));render();window.scrollTo(0,0)}
  if(b.dataset.memoryAction==='retry'){memoryError='';memoryStore=null;render()}
  if(b.dataset.memoryAction==='remove')void removeMemory(b.dataset.memoryId);
});
window.addEventListener('focus',()=>{if(route()==='memories')void refreshMemories()});
window.addEventListener('online',()=>{if(route()==='memories')void refreshMemories()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&route()==='memories')void refreshMemories()});
setInterval(()=>{if(route()==='memories')void refreshMemories()},15000);
