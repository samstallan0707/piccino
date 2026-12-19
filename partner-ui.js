// An incoming link contains a bearer code in its fragment (not a URL query).
// Keep it only in this tab through Clerk's full-document return and scrub the
// fragment before loading the auth SDK. Server verification is still required.
const incomingInviteKey='piccino.pending-invitation.v1';
let incomingInvite=null;
function pendingPartnerInviteCode(){
  if(!incomingInvite){try{incomingInvite=JSON.parse(sessionStorage.getItem(incomingInviteKey)||'null')}catch{}}
  if(incomingInvite&&typeof incomingInvite.code==='string'&&/^[a-f0-9]{64}$/.test(incomingInvite.code)&&Number.isFinite(incomingInvite.until)&&incomingInvite.until>Date.now()&&incomingInvite.until<=Date.now()+48*3600000)return incomingInvite.code;
  if(incomingInvite)clearIncomingPartnerInvite();
  return '';
}
function clearIncomingPartnerInvite(){
  incomingInvite=null;
  try{sessionStorage.removeItem(incomingInviteKey)}catch{}
}
function captureIncomingPartnerInvite(){
  const match=location.hash.match(/^#invite=([a-f0-9]{64})$/i);
  if(!match)return false;
  incomingInvite={code:match[1].toLowerCase(),until:Date.now()+48*3600000};
  try{sessionStorage.setItem(incomingInviteKey,JSON.stringify(incomingInvite))}catch{}
  window.history.replaceState(window.history.state,'','#partner');
  return true;
}
function partnerInviteLink(code){return 'https://piccino.co.uk/#invite='+code}
function inviteDeliveryMessage(status){
  return ({submitted:'Invitation submitted to our email service. Inbox delivery is not confirmed yet. Your partner can also use the link below.',not_configured:'The email service has not been configured yet. Your invitation is ready; share the link or code privately.',unavailable:'Email delivery is not ready right now. Your invitation is ready; share the link or code privately.',rate_limited:'Email sending is temporarily limited. Your invitation is ready; share the link privately instead.',failed:'We could not confirm email submission. Your invitation is still valid; share the link privately or replace it later.',manual:'Your invitation is ready to share privately.'})[status]||'Your invitation is ready to share privately.';
}
// Family data is a separate server-authorised projection, never saved into the private workspace.
function linked(){return partnerState?.connected===true}
function babyDetails(){return linked()?partnerState.baby:{nickname:state.profile.nickname,surname:state.profile.surname,babySex:state.profile.babySex,firstBaby:state.profile.firstBaby,pregnancyDue:state.pregnancyDue}}
function partnerLabel(){return linked()?'Partner connected':partnerState?.invitation?'Invitation pending':'Connect your partner'}
function partnerLink(){return '<a class="secondary" href="#partner">'+partnerLabel()+' →</a>'}
function matchName(m){return seedById.get('seed:'+m.key)?.name||m.name}
function matchGender(m){return seedById.get('seed:'+m.key)?.gender||m.gender}
function visibleMatches(){return (partnerState?.matches||[]).filter(m=>!matchGender(m)||allowedGender(matchGender(m)))}
// The server keeps read receipts independently for each parent. The open
// new-matches screen keeps its own visit snapshot, even after receipt sync.
let newMatchVisit=null,renderedMatchKeys=new Set();
function definiteMatch(m){return ['like','love'].includes(m.you)&&['like','love'].includes(m.partner)}
function unseenMatches(){
  if(!cloudReady()||!linked()||partnerUnavailable||!Array.isArray(partnerState.newMatchKeys))return [];
  const keys=new Set(partnerState.newMatchKeys);
  return visibleMatches().filter(m=>definiteMatch(m)&&keys.has(m.key));
}
function matchListRow(m){return '<div class="listitem"><div class="details"><b>'+esc(matchName(m))+'</b><div class="sub">You: '+esc(labels[m.you])+' · Partner: '+esc(labels[m.partner])+'</div></div>'+shareButton(matchName(m),matchGender(m))+'</div>'}
function newMatchesView(){
  if(!linked())return '<div class="stack">'+title('Your new matches','Connect your partner to discover matches.')+partnerLink()+'<a class="secondary" href="#matches">See all matches</a></div>';
  if(!newMatchVisit||newMatchVisit.connection!==partnerState.connectionId)newMatchVisit={connection:partnerState.connectionId,keys:new Set()};
  for(const m of unseenMatches())newMatchVisit.keys.add(m.key);
  const rows=visibleMatches().filter(m=>definiteMatch(m)&&newMatchVisit.keys.has(m.key));
  renderedMatchKeys=new Set(rows.map(m=>m.key));
  return '<div class="stack">'+title('Your new matches','Names you and your partner both like or love.')+
    (rows.length?'<section class="new-match-heading"><span aria-hidden="true">♥</span><h2>'+rows.length+' new match'+(rows.length===1?'':'es')+'!</h2></section><section class="stack" aria-label="New matches">'+rows.map(matchListRow).join('')+'</section>':'<div class="panel empty">'+(Array.isArray(partnerState.newMatchKeys)?'You’re all caught up!':'New match alerts are not available yet.')+'</div>')+
    '<a class="primary" href="#matches">See all matches</a><a class="secondary" href="#home">Back to home</a></div>';
}
async function acknowledgeViewedMatches(){
  // Called only after a match screen is rendered, never for the home tile.
  if(!cloudReady()||!linked()||partnerBusy||document.hidden||!['new-matches','matches'].includes(route()))return;
  const keys=unseenMatches().filter(m=>renderedMatchKeys.has(m.key)).slice(0,1000).map(m=>m.key);
  if(!keys.length)return;
  const identity=cloudIdentity,g=cloudGeneration,connectionId=partnerState.connectionId;
  partnerBusy=true;let saved=false;
  try{
    const result=await window.PiccinoAuth.request(identity,{action:'matches-seen',connectionId,keys},'partner');
    if(!activeCloud(g,identity))return;
    if(!result.connected||result.connectionId!==connectionId||!Array.isArray(result.newMatchKeys))throw Error('Invalid receipt response');
    // Only clear the badge after the service confirms the read receipts.
    applyPartner(result);
    saved=keys.every(k=>!result.newMatchKeys.includes(k));
  }catch(e){
    if(activeCloud(g,identity)&&e.status===403){resetMemories();resetCalendar();resetPreparation();partnerState=null;newMatchVisit=null;render()}
    // If offline, keep the unread badge and retry at the next refresh.
  }finally{
    if(activeCloud(g,identity)){partnerBusy=false;if(saved)void acknowledgeViewedMatches()}
  }
}

function shareButton(name,gender){return linked()&&['Girl','Boy','Unisex'].includes(gender)?'<button type="button" class="secondary" data-partner-action="shortlist-add" data-name="'+esc(name)+'" data-gender="'+esc(gender)+'">Share ☆</button>':''}
function sharedBabyFields(b){const max=new Date((civilDay(localDateString())+280)*PREG_DAY).toISOString().slice(0,10);return '<label class="field">Baby nickname<input name="nickname" maxlength="60" value="'+esc(b.nickname)+'"></label><label class="field">Baby’s surname<input name="surname" maxlength="60" value="'+esc(b.surname)+'"></label><label class="field">Baby’s sex<select name="babySex">'+sexes.map(x=>opt(x,x,b.babySex)).join('')+'</select></label><label class="field">Estimated due date<input name="pregnancyDue" type="date" max="'+max+'" value="'+esc(b.pregnancyDue)+'"></label><label class="field">First baby?<select name="firstBaby">'+['','Yes','No'].map(x=>opt(x,x||'Prefer not to say',b.firstBaby)).join('')+'</select></label>'}
function partnerView(){
  const intro='<p class="sub">One partner per account in this test release. Only matched ratings, shared baby details and the shared shortlist are visible to both parents. Your unmatched votes and personal shortlist stay private.</p>';
  if(!cloudReady())return '<div class="stack">'+title('Partner connection','Two accounts, one journey.')+'<a class="primary" href="#account">Sign in to connect</a>'+intro+'</div>';
  const incoming=pendingPartnerInviteCode();
  if(incoming&&!linked())return '<div class="stack">'+title('Join your partner','Every little beginning is better together.')+'<section class="panel stack"><h2>You’re invited ♡</h2><p>Connect your account to share baby details, mutual name matches and a shared shortlist. Your private choices remain yours.</p><p class="sub">Make sure you are signed in with the email address that received the invitation.</p><form id="partner-accept" class="stack"><input type="hidden" name="code" value="'+esc(incoming)+'"><button class="primary">Accept invitation</button></form><button class="secondary" data-partner-action="dismiss-incoming">Not now</button><button class="secondary" data-cloud-action="signout">Sign out and reopen your invitation with a different account</button></section>'+intro+'</div>';
  if(linked())return '<div class="stack">'+title('Our baby','You and your partner are connected.')+(incoming?'<div class="notice">You are already connected to a partner. Disconnect only if you intend to end that connection.<button class="secondary" data-partner-action="dismiss-incoming">Dismiss invitation</button></div>':'')+'<section class="panel stack"><h2>Shared baby profile</h2><p class="sub">Both parents can edit these details. Your previous private baby details are retained separately.</p><form id="partner-baby" class="stack" data-connection="'+esc(partnerState.connectionId)+'" data-revision="'+partnerState.babyRevision+'">'+sharedBabyFields(partnerState.baby)+'<button class="primary">Update shared baby profile</button></form></section><a class="primary" href="#matches">View our matches</a><a class="secondary" href="#shared-shortlist">Our shared shortlist</a>'+intro+'<button class="secondary" data-partner-action="disconnect">Disconnect partner</button><a class="secondary" href="#profile">Back to profile</a></div>';
  const pending=partnerState?.invitation;
  return '<div class="stack">'+title('Partner connection','Invite your partner to share your baby’s journey.')+(partnerUnavailable?'<div class="notice">Partner service unavailable. Check your connection or ask the app administrator to complete the database migration.</div>':'')+'<section class="panel stack"><h2>Invite your partner</h2><p>Enter the email address your partner will verify with Piccino. We’ll email them an invitation to join. It expires after 48 hours.</p>'+(pending?'<p class="sub">Pending invitation to '+esc(pending.email)+' · expires '+esc(pending.expiresAt)+' UTC</p><button class="secondary" data-partner-action="revoke">Revoke invitation</button>':'')+(partnerCode?'<div class="notice" role="status">'+esc(inviteDeliveryMessage(partnerDeliveryStatus))+'</div><label class="field">Invitation link<input id="partner-link" readonly value="'+esc(partnerInviteLink(partnerCode))+'"></label><button class="secondary" data-partner-action="copy-link">Copy invitation link</button><label class="field">Invitation code<input id="partner-code" readonly value="'+esc(partnerCode)+'"></label><button class="secondary" data-partner-action="copy">Copy invitation code</button>':'')+'<form id="partner-invite" class="stack"><label class="field">Partner’s email<input type="email" name="email" maxlength="254" required></label><button class="primary">'+(pending?'Replace and email invitation':'Send email invitation')+'</button></form></section><section class="panel stack"><h2>Already invited?</h2><p class="sub">Sign in with the invited verified email. The inviter’s saved baby profile becomes the shared profile; your existing private profile and names are kept.</p><form id="partner-accept" class="stack"><label class="field">Invitation code<input name="code" maxlength="64" autocomplete="off" spellcheck="false" required></label><button class="primary">Accept invitation</button></form></section>'+intro+'<a class="secondary" href="#profile">Back to profile</a></div>';
}
function sharedShortlist(){
  if(!linked())return '<div class="stack">'+title('Shared shortlist','Connect your partner to share favourite names.')+partnerLink()+'</div>';
  const rows=partnerState.shortlist||[],visible=rows.filter(n=>allowedGender(n.gender));
  return '<div class="stack">'+title('Our shared shortlist','Both parents can add or remove names.')+(visible.length?visible.map(n=>'<div class="listitem"><div class="details"><b>'+esc(n.name)+'</b><div class="sub">'+esc(n.gender)+'</div></div><button data-partner-action="shortlist-remove" data-key="'+esc(n.key)+'" aria-label="Remove shared name">×</button></div>').join(''):'<div class="panel empty">No shared names visible yet.</div>')+(rows.length>visible.length?'<p class="sub">'+(rows.length-visible.length)+' name(s) hidden by the shared baby sex filter.</p>':'')+'<form id="partner-shortlist-add" class="panel stack"><h3>Add a shared name</h3><label class="field">Name<input name="name" maxlength="60" required></label><label class="field">Gender<select name="gender">'+['Girl','Boy','Unisex'].map(g=>'<option>'+g+'</option>').join('')+'</select></label><button class="primary">Add to our shortlist</button></form><a class="secondary" href="#matches">View matches</a><a class="secondary" href="#shortlist">My private shortlist</a></div>';
}
function partnerMatches(){
  if(!linked())return '<div class="stack">'+title('Your matches','Find names you both love.')+partnerLink()+'<p class="sub">Your own votes remain private. Only mutual positive or maybe ratings are shown when linked.</p><a class="secondary" href="#shortlist">My shortlist</a></div>';
  const matches=visibleMatches();
  renderedMatchKeys=new Set(matches.filter(definiteMatch).map(m=>m.key));
  return '<div class="stack">'+title('Your matches','Find names you both love.')+[['love','♥','Mutual loves'],['match','♡','Matches'],['potential','?','Potential matches']].map(([k,s,t])=>{const rows=matches.filter(m=>m.category===k);return '<section class="panel stack"><h3>'+s+' '+t+' · '+rows.length+'</h3>'+(rows.length?rows.map(matchListRow).join(''):'<p class="sub">No names in this category yet.</p>')+'</section>'}).join('')+'<a class="primary" href="#shared-shortlist">Our shared shortlist</a><p class="sub">Matches update automatically while you are connected.</p></div>';
}
function partnerSafeRender(){const active=document.activeElement;return !document.querySelector('#partner-baby[data-dirty="true"],#partner-invite[data-dirty="true"],#partner-accept[data-dirty="true"],#partner-shortlist-add[data-dirty="true"],#memory-form[data-dirty="true"],#calendar-form[data-dirty="true"],#prep-list-form[data-dirty="true"],#prep-item-form[data-dirty="true"]')&&!(main.contains(active)&&/^(INPUT|SELECT|TEXTAREA)$/.test(active?.tagName))&&!document.querySelector('.namecard.dragging,.namecard.leaving')}
function applyPartner(res,force=false){
  if(!res||typeof res.connected!=='boolean'||res.connected&&(!res.connectionId||!res.baby||!Number.isSafeInteger(res.babyRevision)||!Array.isArray(res.matches)||!Array.isArray(res.shortlist)))throw Error('Invalid partner response');
  const previous=partnerState,changed=partnerUnavailable||JSON.stringify(previous)!==JSON.stringify(res);
  const membershipChanged=previous?.connectionId!==res.connectionId;
  if(membershipChanged){newMatchVisit=null;renderedMatchKeys=new Set();resetMemories();resetCalendar();resetPreparation();}
  partnerState=res;partnerUnavailable=false;
  if(!res.invitation||membershipChanged||JSON.stringify(previous?.invitation)!==JSON.stringify(res.invitation)){partnerCode='';partnerDeliveryStatus=null;}
  normaliseGenderFilter();applyTheme();
  if(cloudReady()&&(force||membershipChanged||(changed||['matches','new-matches'].includes(route())&&unseenMatches().some(m=>!renderedMatchKeys.has(m.key)))&&partnerSafeRender()&&['home','profile','partner','pregnancy','matches','new-matches','shortlist','shared-shortlist','names','discover','search','history','compare','filters','name-detail','name-builder','onboarding','calendar','calendar-add','calendar-edit','prepare','prep-list','prep-new','prep-settings','prep-item'].includes(route())))render();
}
async function refreshPartner(force=false){
  if(!cloudReady()||partnerBusy||document.hidden&&!force)return;
  if(!force&&!partnerSafeRender())return;
  const id=cloudIdentity,g=cloudGeneration;partnerBusy=true;
  try{const res=await window.PiccinoAuth.request(id,{action:'read'},'partner');if(activeCloud(g,id)){if(!force&&!partnerSafeRender()&&partnerState?.connectionId===res.connectionId)return;applyPartner(res,force)}}
  catch(e){if(activeCloud(g,id)){const changed=!partnerUnavailable;partnerUnavailable=true;if(e.status===403){resetMemories();resetCalendar();resetPreparation();partnerState=null;partnerCode='';partnerDeliveryStatus=null;normaliseGenderFilter();applyTheme();render()}else if(changed&&['partner','home','new-matches'].includes(route())&&partnerSafeRender())render()}}
  finally{if(activeCloud(g,id)){partnerBusy=false;void acknowledgeViewedMatches()}}
}
async function mutatePartner(action,extra={}){
  if(!cloudReady()||partnerBusy){toast('Please wait for the current connection check.');return}
  const id=cloudIdentity,g=cloudGeneration;
  partnerBusy=true;
  try{
    if(['invite','accept'].includes(action)){
      if(cloudBusy){toast('Finish saving your profile before continuing.');return}
      if(cloudDirty)await flushCloud();
      if(!activeCloud(g,id))return;
      if(cloudDirty||!cloudReady()){toast('Save your private profile before linking.');return}
    }
    const result=await window.PiccinoAuth.request(id,{action,...(linked()?{connectionId:partnerState.connectionId}:{}),...extra},'partner');
    if(!activeCloud(g,id))return;
    if(action==='invite'){if(typeof result.code!=='string'||!/^[a-f0-9]{64}$/.test(result.code)||typeof result.expiresAt!=='string')throw Error('Invalid invitation response');applyPartner({connected:false,invitation:{email:extra.email.trim().toLowerCase(),expiresAt:result.expiresAt}});partnerCode=result.code;partnerDeliveryStatus=result.emailStatus;render();toast(result.emailStatus==='submitted'?'Invitation submitted by email.':'Invitation created — check delivery status.')}
    else if(action==='revoke'){partnerCode='';applyPartner({connected:false,invitation:null},true);toast('Invitation revoked.')}
    else{if(action==='accept')clearIncomingPartnerInvite();applyPartner(result,true);toast(action==='accept'?'Partner connected.':action==='disconnect'?'Partner disconnected.':action==='baby'?'Shared baby profile updated.':action==='shortlist-add'?'Added to shared shortlist.':'Removed from shared shortlist.')}
  }catch(e){if(activeCloud(g,id)){toast(e.status===503?'Partner service unavailable.':e.detail||'Could not complete the partner request.');if(e.status===409||e.status===403){partnerBusy=false;await refreshPartner(true)}}}
  finally{if(activeCloud(g,id)){partnerBusy=false;void acknowledgeViewedMatches()}}
}
document.addEventListener('input',e=>{const f=e.target.form;if(f&&['partner-baby','partner-invite','partner-accept','partner-shortlist-add'].includes(f.id))f.dataset.dirty='true'});
document.addEventListener('submit',e=>{
  const f=e.target;if(!['partner-invite','partner-accept','partner-baby','partner-shortlist-add'].includes(f.id))return;
  e.preventDefault();const d=Object.fromEntries(new FormData(f));
  if(f.id==='partner-invite'){if(partnerState?.invitation&&!confirm('Replace the previous invitation? Its code will stop working.'))return;mutatePartner('invite',{email:d.email.trim(),deliver:'email'})}
  else if(f.id==='partner-accept'){if(confirm('Link your account to this parent? Their saved baby profile becomes shared. Both parents’ private choices are retained.'))mutatePartner('accept',{code:d.code.trim()})}
  else if(f.id==='partner-baby'){if(d.pregnancyDue&&!pregnancyInfo(d.pregnancyDue)){toast('Enter a valid due date.');return}mutatePartner('baby',{connectionId:f.dataset.connection,revision:Number(f.dataset.revision),baby:d})}
  else mutatePartner('shortlist-add',{name:d.name,gender:d.gender});
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-partner-action]');if(!b)return;e.preventDefault();const a=b.dataset.partnerAction;
  if(a==='dismiss-incoming'){clearIncomingPartnerInvite();go(linked()?'partner':'home',{root:true});return}
  if(a==='copy'||a==='copy-link'){const isLink=a==='copy-link';try{if(partnerCode)await navigator.clipboard.writeText(isLink?partnerInviteLink(partnerCode):partnerCode);toast(isLink?'Invitation link copied.':'Invitation code copied.')}catch{document.querySelector(isLink?'#partner-link':'#partner-code')?.select();toast('Select and copy the invitation.')}return}
  if(a==='disconnect'){if(confirm('Disconnect both accounts? Shared baby details and the shared shortlist will be archived and no longer accessible to either parent. Your original private profile and choices are retained.'))mutatePartner(a)}
  else if(a==='revoke'){if(confirm('Revoke this invitation?'))mutatePartner(a)}
  else if(a==='shortlist-add')mutatePartner(a,{name:b.dataset.name,gender:b.dataset.gender});
  else if(a==='shortlist-remove')mutatePartner(a,{key:b.dataset.key});
});
window.addEventListener('focus',()=>refreshPartner());
window.addEventListener('online',()=>refreshPartner());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPartner()});
setInterval(()=>refreshPartner(),12000);

