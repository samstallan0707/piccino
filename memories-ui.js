'use strict';
// Full stories and media URLs are in-memory only. Every photo download and
// detail read uses the signed-in identity and server-side permission checks.
const MEMORY_CATEGORIES={scan:'Scan photos',bump:'Bump diary',milestone:'First moments',journal:'Pregnancy journal',letter:'Letters to baby',other:'Other memories'};
const MEMORY_ICONS={scan:'▧',bump:'◉',milestone:'✦',journal:'✎',letter:'♡',other:'♡'};
const MEMORY_PAGE=12;
let memoryStore=null,memoryLoading=false,memoryError='',memoryEpoch=0,memoryBusy=false,memoryFilter='all',memoryTrimester='all',memoryWeek='all',memoryLimit=MEMORY_PAGE,photoEpoch=0;
let memoryDetail=null,detailError='',detailRequest=null,detailEpoch=0,detailTarget=null;
const memoryPhotoUrls=new Map();
function clearMemoryPhotos(){photoEpoch++;for(const url of memoryPhotoUrls.values())URL.revokeObjectURL(url);memoryPhotoUrls.clear()}
function clearMemoryDetail(){detailEpoch++;memoryDetail=null;detailError='';detailRequest=null;detailTarget=null}
function resetMemories(){
  memoryEpoch++;memoryStore=null;memoryLoading=false;memoryError='';memoryBusy=false;memoryFilter='all';memoryTrimester='all';memoryWeek='all';memoryLimit=MEMORY_PAGE;clearMemoryPhotos();clearMemoryDetail();
}
function memoryActive(epoch,g,identity){return epoch===memoryEpoch&&activeCloud(g,identity)}
function memoryParams(){return new URLSearchParams(location.hash.split('?')[1]||'')}
function memoryID(){return memoryParams().get('memory')}
function memoryEditRoute(id){return '#memory-edit?memory='+encodeURIComponent(id)}
function memoryDetailRoute(id){return '#memory-detail?memory='+encodeURIComponent(id)}
function extendedMemories(){return memoryStore?.extended===true}
function categoryOptions(){return Object.entries(MEMORY_CATEGORIES).filter(([k])=>extendedMemories()||!['journal','letter'].includes(k))}
function memoryNotice(){
  return '<section class="panel stack"><h3>Private by design</h3><p class="sub">Memories are visible only to you, or to you and your connected partner when you choose to share. This is a test release: use test photos and information only. Family Circle access is not enabled yet.</p></section>';
}
function memoryTrimesterFor(week){return !Number.isInteger(week)?'unknown':week<13?'1':week<28?'2':'3'}
function filteredMemories(){
  return (memoryStore?.entries||[]).filter(m=>(memoryFilter==='all'||m.category===memoryFilter)&&(memoryTrimester==='all'||memoryTrimesterFor(m.week)===memoryTrimester)&&(memoryWeek==='all'||(memoryWeek==='unknown'?!Number.isInteger(m.week):m.week===Number(memoryWeek))));
}
function memoryFilterControls(){
  return '<div class="memory-filters" aria-label="Filter memories by category">'+[['all','All memories'],...categoryOptions()].map(([key,label])=>'<button type="button" class="memory-filter" data-memory-filter="'+key+'" aria-pressed="'+(memoryFilter===key)+'">'+esc(label)+'</button>').join('')+'</div>'+
    '<div class="memory-date-filters"><label class="field">Trimester<select id="memory-trimester">'+[['all','All trimesters'],['1','First trimester'],['2','Second trimester'],['3','Third trimester'],['unknown','No pregnancy week']].map(([k,v])=>opt(k,v,memoryTrimester)).join('')+'</select></label><label class="field">Pregnancy week<select id="memory-week">'+[['all','All weeks'],...Array.from({length:43},(_,i)=>[String(i),'Week '+i]),['unknown','No pregnancy week']].map(([k,v])=>opt(k,v,memoryWeek)).join('')+'</select></label></div>'+
    (memoryFilter!=='all'||memoryTrimester!=='all'||memoryWeek!=='all'?'<button class="memory-clear-filter inline-link" data-memory-action="clear-filters">Clear filters</button>':'');
}
function memoryTimelineView(){
  const heading=title('Our memories','Little moments. Lifelong memories.');
  if(!cloudReady())return '<div class="stack">'+heading+'<section class="memory-hero panel stack"><span class="memory-art" aria-hidden="true">♡</span><h2>Your story starts here</h2><p>Keep scan photos, bump pictures and special moments in your private timeline.</p><a class="primary" href="#account">Sign in to add memories</a></section>'+memoryNotice()+'</div>';
  if(memoryError)return '<div class="stack">'+heading+'<section class="panel stack"><h2>Memories unavailable</h2><p role="status">'+esc(memoryError)+'</p><button class="primary" data-memory-action="retry">Try again</button></section>'+memoryNotice()+'</div>';
  if(!memoryStore)return '<div class="stack">'+heading+'<div class="panel" role="status">Opening your private timeline…</div></div>';
  const all=memoryStore.entries,filtered=filteredMemories(),shown=filtered.slice(memoryLimit-MEMORY_PAGE,memoryLimit);
  return '<div class="stack">'+heading+'<a class="primary memory-add" href="#memory-add">＋ Add a memory</a>'+
    (extendedMemories()?'<div class="memory-create-options"><a class="tile memory-create-option" href="#memory-add?category=journal"><span class="symbol" aria-hidden="true">✎</span><b>Write in your journal</b><small>Thoughts and feelings</small></a><a class="tile memory-create-option" href="#memory-add?category=letter"><span class="symbol" aria-hidden="true">♡</span><b>Write a letter to baby</b><small>Words to keep forever</small></a></div>':'')+
    memoryFilterControls()+
    (shown.length?'<div class="memory-timeline" aria-label="Pregnancy memories">'+shown.map(memoryCard).join('')+'</div>':'<section class="memory-hero panel stack"><span class="memory-art" aria-hidden="true">♡</span><h2>'+(all.length?'No matching memories':'Your story starts here')+'</h2><p>'+(all.length?'Choose another filter or add a special moment.':'Add a scan photo, a bump picture or a little milestone to start your timeline.')+'</p><a class="secondary" href="#memory-add">Add a memory</a></section>')+
    (memoryLimit>MEMORY_PAGE||filtered.length>memoryLimit?'<div class="row between">'+(memoryLimit>MEMORY_PAGE?'<button class="secondary" data-memory-action="newer">← Newer memories</button>':'<span></span>')+(filtered.length>memoryLimit?'<button class="secondary" data-memory-action="more">Older memories →</button>':'')+'</div>':'')+memoryNotice()+'</div>';
}
function memoryPrivacyLabel(m){return !m.owned?'Added by your partner · Shared':m.sharedWithCurrent?'Shared with partner':m.visibility==='shared'?'Only you · previous connection':'Private · only you'}
function memoryDateLabel(m){return dateLabel(m.date)+(Number.isInteger(m.week)?' · Week '+m.week:'')}
function memoryPhotoMarkup(m,photo,detail=false,index=0){
  return '<div class="memory-photo-wrap'+(detail?' memory-detail-photo':'')+'"><img class="memory-photo" data-memory-photo="'+esc(m.id)+'" data-photo-id="'+esc(photo)+'" alt="'+esc(m.title+(detail?' · Photo '+(index+1):''))+'" decoding="async"></div>';
}
function memoryCard(m){
  if(m.pendingRemoval)return '<article class="panel stack"><h3>'+esc(m.title)+'</h3><p class="sub">Hidden from the timeline. Photo removal is pending.</p><button class="secondary" data-memory-action="remove" data-memory-id="'+esc(m.id)+'">Retry removal</button></article>';
  const cover=m.coverPhoto||(m.hasPhoto?'primary':null),count=m.photoCount??Number(m.hasPhoto);
  const description=m.caption||m.storyPreview||'';
  return '<article class="memory-card panel stack"><div class="memory-card-meta"><span class="memory-category">'+esc(MEMORY_ICONS[m.category]||'♡')+' '+esc(MEMORY_CATEGORIES[m.category]||'Memory')+'</span><span class="sub">'+esc(memoryDateLabel(m))+'</span></div>'+
    (cover?'<a class="memory-cover" href="'+esc(memoryDetailRoute(m.id))+'" aria-label="Open '+esc(m.title)+'">'+memoryPhotoMarkup(m,cover)+(count>1?'<span class="memory-photo-count">▧ '+count+' photos</span>':'')+'</a>':'')+
    '<div class="stack memory-card-copy"><h2><a href="'+esc(memoryDetailRoute(m.id))+'">'+esc(m.title)+'</a></h2>'+(description?'<p class="memory-caption memory-preview-text">'+esc(description)+'</p>':'')+'<div class="row between"><small class="sub">'+esc(memoryPrivacyLabel(m))+'</small><a class="inline-link" href="'+esc(memoryDetailRoute(m.id))+'">Open memory →</a></div>'+(m.owned?'<a class="inline-link memory-edit-link" href="'+esc(memoryEditRoute(m.id))+'">Edit</a>':'')+'</div></article>';
}
function memoryEntryForScreen(){
  if(extendedMemories())return memoryDetail?.id===memoryID()?memoryDetail:null;
  return memoryStore?.entries.find(x=>x.id===memoryID()&&!x.pendingRemoval)||null;
}
function memoryDetailView(){
  if(!cloudReady())return '<div class="stack">'+title('Your memories','Sign in to continue.')+'<a class="primary" href="#account">Sign in</a></div>';
  if(memoryError||detailError)return '<div class="stack">'+title('Memory unavailable',esc(detailError||memoryError))+'<button class="secondary" data-memory-action="retry-detail">Try again</button><a class="primary" href="#memories">Back to memories</a></div>';
  const m=memoryEntryForScreen();
  if(!memoryStore||extendedMemories()&&!m)return '<div class="stack">'+title('Opening memory…','')+'<p role="status">Loading your private memory.</p><a class="secondary" href="#memories">Back to memories</a></div>';
  if(!m)return '<div class="stack">'+title('Memory unavailable','This memory is no longer accessible.')+'<a class="primary" href="#memories">Back to memories</a></div>';
  const photos=m.photos||(m.hasPhoto?['primary']:[]);
  return '<div class="stack memory-detail">'+title(esc(m.title),'')+'<div class="row between"><span class="memory-category">'+esc(MEMORY_ICONS[m.category]||'♡')+' '+esc(MEMORY_CATEGORIES[m.category]||'Memory')+'</span><span class="sub">'+esc(memoryDateLabel(m))+'</span></div><p class="sub">'+esc(memoryPrivacyLabel(m))+'</p>'+
    (photos.length?'<section class="stack memory-gallery" aria-label="Memory photos">'+photos.map((p,i)=>memoryPhotoMarkup(m,p,true,i)).join('')+'</section>':'')+
    (m.caption?'<section class="panel"><p class="memory-caption">'+esc(m.caption)+'</p></section>':'')+
    (m.story?'<section class="panel memory-story '+(m.category==='letter'?'memory-letter':'')+'"><h3>'+esc(m.category==='letter'?'Your letter':m.category==='journal'?'Journal entry':'The story')+'</h3><p class="memory-caption">'+esc(m.story)+'</p></section>':'')+
    (m.owned?'<a class="primary" href="'+esc(memoryEditRoute(m.id))+'">Edit memory'+(extendedMemories()&&photos.length<5?' or add photos':'')+'</a>':'')+'<a class="secondary" href="#memories">Back to memories</a></div>';
}
function memoryFormView(edit=false){
  if(!cloudReady())return '<div class="stack">'+title('Your memories','Sign in to continue.')+'<a class="primary" href="#account">Sign in</a></div>';
  if(!memoryStore||edit&&extendedMemories()&&memoryDetail?.id!==memoryID()){
    return '<div class="stack">'+title(edit?'Edit memory':'Add a memory','')+'<p role="status">'+esc(detailError||memoryError||'Opening your memory…')+'</p><a class="secondary" href="#memories">Back to memories</a></div>';
  }
  const m=edit?memoryEntryForScreen():null;
  if(edit&&(!m||!m.owned||m.pendingRemoval))return '<div class="stack">'+title('Memory unavailable','You can only edit your own memories.')+'<a class="secondary" href="#memories">Back to memories</a></div>';
  const extended=extendedMemories(),requested=memoryParams().get('category'),category=m?.category||(categoryOptions().some(([k])=>k===requested)?requested:'milestone');
  const connection=linked()?partnerState.connectionId:null,visibility=m?.sharedWithCurrent&&connection?'shared':'private';
  const photoCount=m?.photoCount??Number(!!m?.hasPhoto),remaining=extended?5-photoCount:edit?0:1;
  const formTitle=edit?'Edit memory':category==='journal'?'Write in your journal':category==='letter'?'Write a letter to baby':'Add a memory';
  return '<div class="stack">'+title(formTitle,edit?'Keep your little moments up to date.':'Capture a little moment to remember.')+'<form id="memory-form" class="panel stack" data-memory-id="'+esc(m?.id||'')+'" data-revision="'+esc(m?.revision||'')+'" data-connection="'+esc(connection||'')+'" data-remaining="'+remaining+'" data-extended="'+extended+'">'+
    '<label class="field">Category<select name="category">'+categoryOptions().map(([key,label])=>opt(key,label,category)).join('')+'</select></label>'+
    '<label class="field">Title<input name="title" maxlength="80" required placeholder="'+esc(category==='letter'?'To our little one':category==='journal'?'A little moment today':'Our first scan')+'" value="'+esc(m?.title||'')+'"></label>'+
    '<label class="field">Date<input name="date" type="date" required max="'+localDateString()+'" value="'+esc(m?.date||localDateString())+'"></label>'+
    (extended?'<label class="field"><span id="memory-story-label">'+esc(category==='letter'?'Your letter':category==='journal'?'Journal entry':'Your story (optional)')+'</span><textarea name="story" maxlength="8000" rows="'+(['journal','letter'].includes(category)?10:5)+'" placeholder="'+esc(category==='letter'?'Dear little one…':category==='journal'?'How are you feeling today?':'Tell the story behind this memory…')+'" '+(['journal','letter'].includes(category)?'required':'')+'>'+esc(m?.story||'')+'</textarea><span class="sub">Up to 8,000 characters.</span></label>':'')+
    '<label class="field">Caption (optional)<textarea name="caption" maxlength="600" rows="3" placeholder="A short note for the timeline">'+esc(m?.caption||'')+'</textarea></label>'+
    (remaining>0?'<label class="field memory-photo-field">'+(edit?'Add photos (optional)':extended?'Photos (optional)':'Photo (optional)')+'<input name="photo" id="memory-photo-input" type="file" accept="image/*" '+(extended?'multiple':'')+'><span class="sub">'+(extended?'Choose up to '+remaining+' photo'+(remaining===1?'':'s')+'. Images are optimised for private storage.':'Choose an image; Piccino optimises it for private storage.')+'</span></label>':'')+
    (photoCount?'<p class="sub">'+photoCount+' existing photo'+(photoCount===1?'':'s')+' will be kept.</p>':'')+
    '<fieldset class="memory-privacy"><legend>Who can see this memory?</legend><label><input type="radio" name="visibility" value="private" '+(visibility==='private'?'checked':'')+'> <span><b>Only me</b><small>Keep this memory private.</small></span></label>'+
    (connection?'<label><input type="radio" name="visibility" value="shared" '+(visibility==='shared'?'checked':'')+'> <span><b>Me and my partner</b><small>Share with your current connected partner.</small></span></label>':'<p class="sub">Connect a partner to share memories.</p>')+'</fieldset>'+
    '<p id="memory-save-status" class="sub" role="status">Use test information only.</p><button class="primary" type="submit" '+(memoryBusy?'disabled':'')+'>'+(edit?'Save changes':'Save memory')+'</button></form>'+
    (edit?'<button class="secondary memory-delete" data-memory-action="remove" data-memory-id="'+esc(m.id)+'">Remove memory</button>':'')+'<a class="secondary" href="#memories">Back to memories</a></div>';
}
async function refreshMemories(force=false){
  if(!cloudReady()||memoryLoading||memoryBusy||!['memories','memory-edit','memory-add','memory-detail'].includes(route())||document.hidden&&!force)return;
  const epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity;memoryLoading=true;
  try{
    const data=await window.PiccinoAuth.request(identity,{action:'list'},'memories');
    if(!memoryActive(epoch,g,identity))return;
    if(!data||!Array.isArray(data.entries))throw Error('Invalid timeline');
    const changed=memoryError||JSON.stringify(memoryStore)!==JSON.stringify(data),first=!memoryStore;
    memoryError='';memoryStore=data;
    const count=filteredMemories().length;memoryLimit=Math.min(memoryLimit,Math.max(1,Math.ceil(count/MEMORY_PAGE))*MEMORY_PAGE);
    if(changed&&(['memories'].includes(route())||route()==='memory-detail'&&!extendedMemories())||first&&['memory-edit','memory-add','memory-detail'].includes(route()))render();
  }catch(e){
    if(!memoryActive(epoch,g,identity))return;
    memoryStore=null;clearMemoryPhotos();clearMemoryDetail();memoryError=e.status===503?'Private memories are not ready. Check the database migration and private storage setup.':'Unable to load your memories securely. Check your connection and try again.';
    if(['memories','memory-detail'].includes(route())||['memory-edit','memory-add'].includes(route())&&!document.querySelector('#memory-form'))render();
  }finally{if(memoryActive(epoch,g,identity))memoryLoading=false}
}
async function refreshMemoryDetail(force=false){
  const key=memoryID();
  if(!cloudReady()||!extendedMemories()||!['memory-detail','memory-edit'].includes(route())||!key||memoryBusy||document.hidden&&!force||detailRequest?.id===key)return;
  const epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity,stamp=++detailEpoch;
  detailRequest={id:key,stamp};
  try{
    const data=await window.PiccinoAuth.request(identity,{action:'detail',id:key},'memories');
    if(!memoryActive(epoch,g,identity)||stamp!==detailEpoch||memoryID()!==key||!['memory-detail','memory-edit'].includes(route()))return;
    if(!data?.entry||data.entry.id!==key)throw Error('Invalid memory');
    const changed=detailError||JSON.stringify(memoryDetail)!==JSON.stringify(data.entry);
    detailError='';memoryDetail=data.entry;
    if(changed&&(route()==='memory-detail'||!document.querySelector('#memory-form')))render();
  }catch(e){
    if(memoryActive(epoch,g,identity)&&stamp===detailEpoch&&memoryID()===key&&['memory-detail','memory-edit'].includes(route())){
      memoryDetail=null;detailError=e.status===404?'This memory is no longer accessible.':'Unable to open this memory securely. Try again.';clearMemoryPhotos();render();
    }
  }finally{if(detailRequest?.stamp===stamp)detailRequest=null}
}
async function loadMemoryPhotos(){
  const stamp=++photoEpoch,epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity;
  const images=[...(main.querySelectorAll?.('[data-memory-photo]')||[])],cacheKey=img=>img.dataset.memoryPhoto+':'+(img.dataset.photoId||'primary'),visible=new Set(images.map(cacheKey));
  for(const [key,url] of memoryPhotoUrls)if(!visible.has(key)){URL.revokeObjectURL(url);memoryPhotoUrls.delete(key)}
  for(const img of images){
    if(stamp!==photoEpoch||!memoryActive(epoch,g,identity)||!['memories','memory-detail'].includes(route()))return;
    const key=cacheKey(img);
    if(memoryPhotoUrls.has(key)){img.src=memoryPhotoUrls.get(key);continue}
    try{
      const blob=await window.PiccinoAuth.request(identity,{action:'photo',id:img.dataset.memoryPhoto,photoId:img.dataset.photoId||'primary'},'memories');
      if(stamp!==photoEpoch||!memoryActive(epoch,g,identity)||!['memories','memory-detail'].includes(route()))return;
      if(blob.type!=='image/jpeg'||!blob.size)throw Error('Invalid photo');
      const url=URL.createObjectURL(blob);memoryPhotoUrls.set(key,url);img.src=url;
    }catch{if(stamp===photoEpoch&&memoryActive(epoch,g,identity)){img.alt='Photo unavailable';img.classList.add('photo-unavailable')}}
  }
}
function memoryBeforeRender(page){
  if(['memory-detail','memory-edit'].includes(page)){const key=memoryID();if(detailTarget!==key){clearMemoryDetail();detailTarget=key}}
  else if(detailTarget!==null)clearMemoryDetail();
}
function memoryAfterRender(page){
  if(!['memories','memory-detail'].includes(page)||page==='memory-detail'&&!memoryEntryForScreen())clearMemoryPhotos();
  if(!['memory-detail','memory-edit'].includes(page))clearMemoryDetail();
  if(!cloudReady())return;
  if(['memories','memory-edit','memory-add','memory-detail'].includes(page)&&!memoryStore&&!memoryError)void refreshMemories();
  if(['memory-detail','memory-edit'].includes(page)&&extendedMemories()&&memoryDetail?.id!==memoryID()&&!detailError)void refreshMemoryDetail();
  if((page==='memories'&&memoryStore)||(page==='memory-detail'&&memoryEntryForScreen()))void loadMemoryPhotos();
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
  const data={title:String(fd.get('title')||''),date:String(fd.get('date')||''),category:String(fd.get('category')||''),caption:String(fd.get('caption')||''),story:String(fd.get('story')||''),visibility:String(fd.get('visibility')||'private'),connectionId:form.dataset.connection};
  const files=fd.getAll('photo').filter(f=>f&&f.size>0),remaining=Number(form.dataset.remaining);
  if(files.length>remaining){status.textContent='Choose no more than '+remaining+' additional photos.';return}
  if(['journal','letter'].includes(data.category)&&!data.story.trim()){status.textContent='Write your entry before saving.';return}
  memoryBusy=true;btn.disabled=true;status.textContent='Saving your memory securely…';
  try{
    if(form.dataset.memoryId)Object.assign(data,{action:'edit',id:form.dataset.memoryId,revision:Number(form.dataset.revision)});
    let result;
    if(form.dataset.memoryId&&!files.length)result=await window.PiccinoAuth.request(identity,data,'memories');
    else{
      const upload=new FormData();upload.append('metadata',JSON.stringify(data));
      let total=0;
      for(let i=0;i<files.length;i++){
        status.textContent='Preparing photo '+(i+1)+' of '+files.length+'…';
        const photo=await optimiseMemoryPhoto(files[i]);
        if(!memoryActive(epoch,g,identity))return;
        if(photo){total+=photo.size;if(total>12*1024*1024)throw Error('Optimised photos exceed 12 MB. Choose fewer photos for this upload.');upload.append('photo',photo,'memory.jpg')}
      }
      status.textContent='Saving your memory securely…';
      result=await window.PiccinoAuth.request(identity,upload,'memories');
    }
    if(!memoryActive(epoch,g,identity))return;
    memoryStore=null;memoryError='';memoryBusy=false;clearMemoryDetail();form.dataset.dirty='false';toast('Memory saved.');
    if(['memory-add','memory-edit'].includes(route()))go(form.dataset.extended==='true'&&result?.entry?.id?'memory-detail?memory='+encodeURIComponent(result.entry.id):'memories');else if(route()==='memories')render();
  }catch(e){if(memoryActive(epoch,g,identity))status.textContent=e.detail||e.message||'Could not save your memory. Please try again.'}
  finally{if(memoryActive(epoch,g,identity)){memoryBusy=false;btn.disabled=false}}
}
async function removeMemory(id){
  if(!cloudReady()||memoryBusy||!confirm('Remove this memory and all its photos? This cannot be undone.'))return;
  const epoch=memoryEpoch,g=cloudGeneration,identity=cloudIdentity;memoryBusy=true;
  try{
    const result=await window.PiccinoAuth.request(identity,{action:'remove',id},'memories');
    if(!memoryActive(epoch,g,identity))return;
    memoryStore=null;memoryError='';memoryBusy=false;clearMemoryPhotos();clearMemoryDetail();toast(result.removed?'Memory removed.':'Memory hidden. Retry photo removal from the timeline.');go('memories');
  }catch(e){if(memoryActive(epoch,g,identity))toast(e.detail||'Could not remove memory.')}
  finally{if(memoryActive(epoch,g,identity))memoryBusy=false}
}
document.addEventListener('input',e=>{if(e.target.form?.id==='memory-form')e.target.form.dataset.dirty='true'});
document.addEventListener('change',e=>{
  if(e.target.id==='memory-trimester'||e.target.id==='memory-week'){
    if(e.target.id==='memory-trimester'){memoryTrimester=e.target.value;if(memoryTrimester!=='all')memoryWeek='all'}
    else{memoryWeek=e.target.value;if(memoryWeek!=='all')memoryTrimester=memoryTrimesterFor(memoryWeek==='unknown'?null:Number(memoryWeek))}
    memoryLimit=MEMORY_PAGE;render();return;
  }
  if(e.target.form?.id==='memory-form'&&e.target.name==='category'){
    const field=e.target.form.querySelector('[name="story"]'),label=e.target.form.querySelector('#memory-story-label');
    if(field&&label){const kind=e.target.value;label.textContent=kind==='letter'?'Your letter':kind==='journal'?'Journal entry':'Your story (optional)';field.required=['letter','journal'].includes(kind);field.rows=field.required?10:5}
  }
});
document.addEventListener('submit',e=>{if(e.target.id==='memory-form'){e.preventDefault();void saveMemoryForm(e.target)}});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-memory-action],[data-memory-filter]');if(!b)return;e.preventDefault();
  if(b.dataset.memoryFilter){memoryFilter=b.dataset.memoryFilter;memoryLimit=MEMORY_PAGE;render();return}
  if(b.dataset.memoryAction==='clear-filters'){memoryFilter=memoryTrimester=memoryWeek='all';memoryLimit=MEMORY_PAGE;render()}
  if(b.dataset.memoryAction==='more'||b.dataset.memoryAction==='newer'){memoryLimit=Math.max(MEMORY_PAGE,memoryLimit+(b.dataset.memoryAction==='more'?MEMORY_PAGE:-MEMORY_PAGE));render();window.scrollTo(0,0)}
  if(b.dataset.memoryAction==='retry'){memoryError='';memoryStore=null;render()}
  if(b.dataset.memoryAction==='retry-detail'){detailError='';memoryError='';clearMemoryDetail();render()}
  if(b.dataset.memoryAction==='remove')void removeMemory(b.dataset.memoryId);
});
function pollMemoryView(){
  if(route()==='memories')void refreshMemories();
  if(route()==='memory-detail'){if(extendedMemories())void refreshMemoryDetail();else void refreshMemories()}
}
window.addEventListener('focus',pollMemoryView);
window.addEventListener('online',pollMemoryView);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollMemoryView()});
setInterval(pollMemoryView,15000);
