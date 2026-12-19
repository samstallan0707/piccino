'use strict';
const KEY='piccino.preview.v1';
const starterNames=[['Amelia','Girl'],['Oliver','Boy'],['Isla','Girl'],['Theo','Boy'],['Freddie','Boy'],['Florence','Girl'],['Arthur','Boy'],['Henry','Boy'],['Olivia','Girl'],['Noah','Boy'],['Ava','Girl'],['Leo','Boy'],['Ivy','Girl'],['Oscar','Boy'],['Grace','Girl'],['George','Boy'],['Lily','Girl'],['Archie','Boy'],['Mia','Girl'],['Alfie','Boy'],['Sofia','Girl'],['Jude','Boy'],['Ella','Girl'],['Finn','Boy'],['Poppy','Girl'],['Hugo','Boy'],['Rosie','Girl'],['Louis','Boy'],['Alice','Girl'],['Edward','Boy'],['Evelyn','Girl'],['Felix','Boy'],['Matilda','Girl'],['Teddy','Boy'],['Daisy','Girl'],['Jasper','Boy'],['Willow','Girl'],['Rowan','Unisex'],['Robin','Unisex'],['Alex','Unisex'],['Charlie','Unisex'],['Riley','Unisex'],['Avery','Unisex'],['Ellis','Unisex'],['Morgan','Unisex'],['Harper','Unisex'],['Sage','Unisex'],['Quinn','Unisex'],['Finley','Unisex'],['Jamie','Unisex']].map(([name,gender])=>({id:'seed:'+name.toLowerCase(),name,gender}));
const catalogueRows=Array.isArray(window.PICCINO_NAMES)?window.PICCINO_NAMES:[];
const seed=catalogueRows.length?catalogueRows.map(([name,gender,boyRank,girlRank])=>({id:'seed:'+name.normalize('NFC').toLowerCase(),name,gender,boyRank,girlRank})):starterNames;
const seedById=new Map(seed.map(n=>[n.id,n]));
const defaults=()=>({votes:{},history:[],custom:[],shortlist:[],profile:{first:'',surname:'',role:'',babySex:'Unknown',nickname:'',theme:'auto',firstBaby:'',onboarded:false},pregnancyDue:'',filters:{...DEFAULT_NAME_FILTERS},combinations:[]});
let state=defaults(), storageOK=true;
let partnerState=null,partnerBusy=false,partnerUnavailable=false,partnerCode='',partnerDeliveryStatus=null;
try{const raw=localStorage.getItem(KEY);if(raw){const parsed=JSON.parse(raw);state={...defaults(),...parsed,profile:{...defaults().profile,...parsed.profile},filters:{...defaults().filters,...parsed.filters}}}}catch(e){storageOK=false}
const sexes=['Unknown','Surprise','Girl','Boy','Mixed'];
const themes=['auto','pink','blue','green'];
const roleOptions=['','Mum','Dad','Partner','Other'];
function normaliseProfile(){const p=state.profile={...defaults().profile,...state.profile};if(!sexes.includes(p.babySex))p.babySex='Unknown';if(!themes.includes(p.theme))p.theme='auto';if(!roleOptions.includes(p.role))p.role='';for(const k of ['first','surname','nickname'])p[k]=typeof p[k]==='string'?p[k].slice(0,60):'';if(!['','Yes','No'].includes(p.firstBaby))p.firstBaby='';p.onboarded=p.onboarded===true;state.filters=sanitiseNameFilters(state.filters);if(!Array.isArray(state.combinations))state.combinations=[];normaliseGenderFilter()}
function allowedGender(g){const sex=babyDetails().babySex;return !['Girl','Boy'].includes(sex)||g===sex||g==='Unisex'}
function genderOptions(){return ['All','Girl','Boy','Unisex'].filter(g=>g==='All'||allowedGender(g))}
function normaliseGenderFilter(){if(!genderOptions().includes(state.filters.gender))state.filters.gender='All'}
function effectiveTheme(){const p=state.profile;return p.theme!=='auto'?p.theme:babyDetails().babySex==='Girl'?'pink':babyDetails().babySex==='Boy'?'blue':'green'}
function applyTheme(){document.documentElement.dataset.theme=effectiveTheme();const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content={pink:'#fff2f6',blue:'#eff6ff',green:'#f1f7ef'}[effectiveTheme()]}
normaliseProfile();
const main=document.querySelector('#main'), nav=document.querySelector('#nav');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nameKey=n=>n.normalize('NFC').toLowerCase();
const all=()=>{const customKeys=new Set(state.custom.map(n=>nameKey(n.name)));return [...seed.filter(n=>!customKeys.has(nameKey(n.name))||Object.hasOwn(state.votes,n.id)||state.shortlist.includes(n.id)),...state.custom.filter(n=>!seedById.has('seed:'+nameKey(n.name))||(!Object.hasOwn(state.votes,'seed:'+nameKey(n.name))&&!state.shortlist.includes('seed:'+nameKey(n.name)))||Object.hasOwn(state.votes,n.id)||state.shortlist.includes(n.id))]};
const get=id=>seedById.get(id)||state.custom.find(n=>n.id===id);
function rankText(n){const a=[];if(n.boyRank!=null)a.push('Boys #'+n.boyRank);if(n.girlRank!=null)a.push('Girls #'+n.girlRank);return a.length?'England & Wales 2024 · '+a.join(' · '):''}
const labels={dislike:'Dislike',maybe:'Maybe',like:'Like',love:'Love'};
const symbols={dislike:'×',maybe:'?',like:'♡',love:'♥'};
const rainbow='<svg class="rainbow" viewBox="0 0 160 84" aria-hidden="true"><g fill="none" stroke-width="12" stroke-linecap="round"><path d="M10 76a70 70 0 0 1 140 0" stroke="#f27f6b"/><path d="M24 76a56 56 0 0 1 112 0" stroke="#ffd6a5"/><path d="M38 76a42 42 0 0 1 84 0" stroke="#ffe9e1"/><path d="M52 76a28 28 0 0 1 56 0" stroke="#a8d5c2"/></g></svg>';
const bunny='<svg viewBox="0 0 150 175" aria-hidden="true"><ellipse cx="76" cy="150" rx="69" ry="24" fill="#cce3cc"/><g fill="#fff4e8" stroke="#d6a58f" stroke-width="2"><ellipse cx="60" cy="44" rx="15" ry="38" transform="rotate(-25 60 44)"/><ellipse cx="102" cy="43" rx="15" ry="38" transform="rotate(25 102 43)"/><ellipse cx="79" cy="125" rx="44" ry="37"/><circle cx="79" cy="84" r="43"/></g><g fill="#f6b5a4"><ellipse cx="54" cy="90" rx="8" ry="5"/><ellipse cx="105" cy="90" rx="8" ry="5"/></g><g fill="none" stroke="#79544b" stroke-width="3" stroke-linecap="round"><path d="M52 80q6-7 12 0M94 80q6-7 12 0M75 94q4 5 8 0"/></g><path d="M79 148C28 116 59 92 79 114C99 92 130 116 79 148Z" fill="#f27f6b"/></svg>';
let timer;function toast(s){const t=document.querySelector('#toast');t.textContent=s;t.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>t.classList.remove('show'),2800)}
function save(){if(cloudReady())return scheduleCloudSave();if(cloudPhase!=='guest'||!guestEnabled)return false;try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;return true}catch(e){storageOK=false;toast('Could not save on this device. Visit Home → Temporary preview tools to export your data.');return false}}
const notice=()=>cloudReady()?'<div class="notice">Private test account · unmatched votes and personal shortlist are private. Partner sharing is limited to your shared baby, matches and shared shortlist.</div>':'<div class="notice">Local preview: '+(storageOK?'saved on this browser only':'local saving unavailable')+'. <a href="#account" class="inline-link">Sign in for cloud sync</a>'+(route()==='home'?' · <a href="#preview-tools" class="inline-link">Temporary preview tools</a>':'')+'</div>';
const title=(a,b)=>'<h1>'+a+'</h1><p class="sub">'+b+'</p>';
const pages=[['home','⌂','Home'],['names','♡','Names'],['pregnancy','◉','Journey'],['memories','▧','Memories'],['profile','♙','Profile']];
function route(){return location.hash.slice(1).split('?')[0]||'home'}
let navigation;
const backParents={prepare:'home','prep-list':'prepare','prep-new':'prepare','prep-settings':'prepare','prep-item':'prepare',calendar:'home','calendar-add':'calendar','calendar-edit':'calendar',names:'home',pregnancy:'home',memories:'home','memory-add':'memories','memory-edit':'memories','memory-detail':'memories',profile:'home',discover:'names',matches:'names','new-matches':'home',shortlist:'names','shared-shortlist':'names',search:'names',history:'names',filters:'discover',compare:'names','name-detail':'search','name-builder':'names',partner:'profile',family:'memories',account:'profile','preview-tools':'home',onboarding:'welcome'};
function go(p,options){if(options?.root||route()!==p)navigation.navigate(p,options);else render()}
function updateBackButton(){
  const ready=cloudReady()||(cloudPhase==='guest'&&guestEnabled);
  const p=route()==='home'&&!state.profile.onboarded?'welcome':route();
  const button=document.getElementById('app-back');
  // Keep the existing step-by-step onboarding back control; never show a
  // history button while sign-in, account loading or import is blocking access.
  button.hidden=!ready||p==='onboarding'||(!navigation.canBack()&&!Object.hasOwn(backParents,p));
}
function backScreen(){
  if(document.getElementById('app-back').hidden)return;
  if(document.querySelector('#partner-baby[data-dirty="true"],#partner-invite[data-dirty="true"],#partner-accept[data-dirty="true"],#partner-shortlist-add[data-dirty="true"],#memory-form[data-dirty="true"],#calendar-form[data-dirty="true"],#prep-list-form[data-dirty="true"],#prep-item-form[data-dirty="true"]')&&!confirm('Leave this screen without saving your changes?'))return;
  navigation.back(Object.hasOwn(backParents,route())?backParents[route()]:undefined);
}
function filtered(){const sex=discoverySex();return sortNameCatalogue(all().filter(n=>allowedGender(n.gender)&&meetsNameFilters(n,state.filters,sex)),state.filters.sort,sex)}
function current(){return filtered().find(n=>!Object.hasOwn(state.votes,n.id))}
function item(n,extra='',position=null){if(!n)return '';return '<div class="listitem">'+(position===null?'':'<span class="shortlist-position" aria-label="Shortlist position '+position+'">'+position+'</span>')+'<div class="details"><a class="name-link" href="'+esc(nameRoute(n.id))+'"><b>'+esc(n.name)+'</b></a><div class="sub">'+esc(n.gender)+(state.votes[n.id]?' · '+labels[state.votes[n.id]]:'')+'</div>'+(route()==='search'&&rankText(n)?'<div class="sub">'+esc(rankText(n))+'</div>':'')+'</div>'+extra+'</div>'}


// Approximate educational size comparisons, not measurements of an individual baby.
// Reference: https://www.nhs.uk/best-start-in-life/pregnancy/week-by-week-guide-to-pregnancy/
const PREG_SIZES=[
[4,'Poppy seed',0.2],[5,'Sesame seed',0.2],[6,'Lentil',0.6],[7,'Blueberry',1],[8,'Raspberry',1.6],[9,'Cherry',2.2],[10,'Strawberry',3],[11,'Fig',4.1],[12,'Lime',5.4],[13,'Peach',7.4],[14,'Kiwi',8.5],[15,'Apple',10.1],[16,'Avocado',11.6],[17,'Pomegranate',12],[18,'Bell pepper',14.2],[19,'Mango',15.3],[20,'Banana',25.6],[21,'Carrot',26.7],[22,'Sweet potato',27.8],[23,'Large mango',28.9],[24,'Corn on the cob',30],[25,'Courgette',34.6],[26,'Cucumber',35.6],[27,'Cauliflower',36.6],[28,'Aubergine',37.6],[29,'Butternut squash',38.6],[30,'Cabbage',39.9],[31,'Coconut',41.1],[32,'Celery bunch',42.4],[33,'Pineapple',43.7],[34,'Cantaloupe',45],[35,'Honeydew melon',46.2],[36,'Papaya',47.4],[37,'Swiss chard',48.6],[38,'Rhubarb stalk',49.8],[39,'Small watermelon',50.7],[40,'Watermelon',51.2],[41,'Watermelon',null]
].map(([week,food,cm])=>({week,food,cm}));
// Original transparent food art: the same atlas is used at both scales.
function pregnancyArt(week){
  let sheet='final',cell=10,rows=4; // small sprout before week 4 / no date
  if(week>=4&&week<=12){sheet='early';cell=week-4;rows=3}
  else if(week>=13&&week<=21){sheet='middle';cell=week-13;rows=3}
  else if(week>=22&&week<=30){sheet='later';cell=week-22;rows=3}
  else if(week>=31&&week<=41){cell=Math.min(40,week)-31}
  const x=(cell%3)*50,y=Math.floor(cell/3)*100/(rows-1);
  return '<span class="preg-illustration preg-art-'+sheet+'" style="--food-x:'+x+'%;--food-y:'+y+'%" aria-hidden="true"></span>';
}
const PREG_DAY=86400000;
function civilDay(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const ms=Date.parse(v+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===v?ms/PREG_DAY:null}
function localDateString(n=new Date()){return String(n.getFullYear()).padStart(4,'0')+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0')}
function pregnancyInfo(due,today=localDateString()){const d=civilDay(due),t=civilDay(today);if(d===null||t===null)return null;const remaining=d-t,elapsed=280-remaining;if(elapsed<0)return null;return {remaining,elapsed,week:Math.floor(elapsed/7),days:elapsed%7,progress:Math.min(100,Math.round(elapsed/280*100)),trimester:elapsed<91?1:elapsed<196?2:3}}
function dateLabel(v){const day=civilDay(v);return day===null?'':new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day*PREG_DAY))}
function countdownLabel(i){return i.remaining>0?i.remaining+' days to go':i.remaining===0?'Estimated due date is today':Math.abs(i.remaining)+' days past estimated due date'}
let browsedPregWeek=null;
function pregWeek(i){return Math.min(41,Math.max(0,i.week))}
function pregHome(){const i=pregnancyInfo(babyDetails().pregnancyDue);return '<a class="preg-home panel" href="#pregnancy"><span class="preg-home-art" aria-hidden="true">'+pregnancyArt(i?pregWeek(i):0)+'</span><div class="preg-home-copy"><span class="preg-kicker">YOUR PREGNANCY</span><h2>'+(i&&i.week<=42?i.week+' weeks + '+i.days+' days':i?'Your pregnancy tracker':'Watch your little one grow')+'</h2><p class="sub">'+(i?countdownLabel(i):'Add your due date to follow your baby’s weekly size.')+'</p></div><span class="preg-chevron" aria-hidden="true">›</span></a>'}
function pregnancy(){
const i=pregnancyInfo(babyDetails().pregnancyDue), week=browsedPregWeek??(i?pregWeek(i):4),data=PREG_SIZES.find(x=>x.week===week);
const max=new Date((civilDay(localDateString())+280)*PREG_DAY).toISOString().slice(0,10);
const nhs='https://www.nhs.uk/best-start-in-life/pregnancy/week-by-week-guide-to-pregnancy/';
const url=week>=4&&week<=41?nhs+(week<=12?'1st':week<=27?'2nd':'3rd')+'-trimester/week-'+week+'/':nhs;
const dateInput=linked()?'<section class="panel stack"><p class="sub">This due date is shared with your partner.</p><a class="secondary" href="#partner">Edit shared baby profile</a></section>':'<section class="panel stack"><label class="field" for="preg-due">Estimated due date<input id="preg-due" type="date" max="'+max+'" value="'+esc(civilDay(state.pregnancyDue)!==null?state.pregnancyDue:'')+'"></label><p class="sub" id="preg-status" role="status">Use the date given by your midwife or dating scan. '+(cloudReady()?'Changes sync automatically to your account.':storageOK?'Changes save automatically on this device.':'Local saving is unavailable.')+'</p>'+(state.pregnancyDue?'<button class="preg-clear" data-action="preg-clear">Remove due date</button>':'')+'</section>';
let body;
if(!i)body='<section class="preg-banner stack">'+pregnancyArt(0)+'<h2>Every little week matters</h2><p>Enter your due date to see how far along you are and follow your little one’s growth.</p></section>'+dateInput;
else if(i.week>42)body='<section class="preg-banner stack"><h2>'+countdownLabel(i)+'</h2><p>This tracker does not estimate growth beyond 42 weeks. You can update or remove the due date below.</p></section>'+dateInput;
else {
body='<section class="preg-banner stack"><span class="preg-kicker">YOUR PREGNANCY TODAY</span><h2>'+i.week+' weeks + '+i.days+' days</h2><p>'+countdownLabel(i)+'</p><div class="preg-progress" role="progressbar" aria-label="Progress to estimated due date" aria-valuenow="'+i.progress+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+i.progress+'%"></span></div><div class="row between"><small>Trimester '+i.trimester+'</small><small>'+i.progress+'% to due date</small></div></section><div class="panel row between"><div><span class="sub">Estimated due date</span><h3>'+dateLabel(babyDetails().pregnancyDue)+'</h3></div><span aria-hidden="true">♡</span></div>';
body+='<section class="panel stack"><div class="row between"><button class="secondary preg-arrow" data-action="preg-prev" aria-label="Previous week" '+(week<=0?'disabled':'')+'>‹</button><label class="field preg-week-select"><span class="preg-kicker">BABY SIZE GUIDE</span><select id="preg-week" aria-label="Choose pregnancy week">'+Array.from({length:42},(_,n)=>'<option value="'+n+'" '+(n===week?'selected':'')+'>Week '+n+'</option>').join('')+'</select></label><button class="secondary preg-arrow" data-action="preg-next" aria-label="Next week" '+(week>=41?'disabled':'')+'>›</button></div><div class="preg-size stack">'+(data?pregnancyArt(week)+'<p class="sub">Around the size of a</p><h2>'+data.food+'</h2>'+(data.cm!==null?'<div class="preg-length"><strong>'+(data.cm<1?(data.cm*10).toFixed(0)+' mm':data.cm+' cm')+'</strong><small>Approximate length · '+(week<20?'head to bottom (where applicable)':'head to heel')+'</small></div>':''):pregnancyArt(0)+'<h2>Very early days</h2><p class="sub">Size comparisons begin at week 4. Pregnancy dating starts before conception.</p>')+'</div>'+(week!==pregWeek(i)?'<button class="secondary" data-action="preg-today">Back to my current week</button>':'<p class="sub" style="text-align:center">'+(i.week>41?'Last available size guide':'You are viewing your current week')+'</p>')+'<p class="sub">Illustrative comparisons and typical lengths only. Babies grow at different rates. The measurement method changes at week 20.</p><a class="preg-source" href="'+url+'" target="_blank" rel="noopener noreferrer">Read the NHS week-by-week guide ↗</a></section>'+dateInput;
}
return '<div class="stack">'+title('Pregnancy tracker','From little beginnings to big milestones.')+body+'<a class="secondary" href="#calendar">Our calendar & appointments →</a><a class="secondary" href="#prepare">Getting ready for baby →</a><p class="sub">For general information only, not a measurement of your baby or medical advice. Speak to your midwife or maternity team with concerns. Due dates are estimates.</p><a class="secondary" href="#home">Back to home</a></div>';
}

function home(){
 const count=unseenMatches().length;
 const reviewed=Object.keys(state.votes).filter(id=>allowedGender(get(id)?.gender)).length;
 const fav=Object.entries(state.votes).filter(([id,v])=>allowedGender(get(id)?.gender)&&v==='love').length;
 return '<div class="stack">'+title('Hello'+(state.profile.first?', '+esc(state.profile.first):'')+' ♡',babyDetails().nickname?'Your journey with '+esc(babyDetails().nickname)+'.':'Every little beginning. Every little memory.')+(count?'<a class="new-match-home" href="#new-matches"><span class="new-match-heart" aria-hidden="true">♥</span><div><h2>You have '+count+' new match'+(count===1?'':'es')+'!</h2><p>See your new matches</p></div><span class="new-match-chevron" aria-hidden="true">›</span></a>':'')+pregHome()+calendarHome()+prepHome()+'<section class="hero"><div class="copy stack"><span class="preg-kicker">BABY NAMES</span><h2>Find a name you both love</h2><p class="sub">'+nameScopeText()+'</p><a class="primary" href="#discover">Start swiping →</a></div>'+bunny+'</section><div class="panel stats"><div><strong>'+reviewed+'</strong><small>Reviewed</small></div><div><strong>'+(linked()?visibleMatches().filter(m=>m.category!=='potential').length:'—')+'</strong><small>Matches</small></div><div><strong>'+fav+'</strong><small>Loves</small></div></div><div class="tiles">'+(count?'<a class="tile new-match-tile" href="#new-matches"><span class="symbol" aria-hidden="true">♥</span><b>See your new matches</b><small>'+count+' unread match'+(count===1?'':'es')+'</small></a>':tile('names','♡','Baby names','Matches & shortlists'))+tile('pregnancy','◉','Your journey','Follow every little week')+tile('memories','▧','Our memories','Make moments last')+tile('family','♧','Family Circle','Private sharing · planned')+'</div>'+partnerLink()+notice()+'</div>';
}
function tile(url,icon,heading,caption){return '<a class="tile" href="#'+url+'"><span class="symbol" aria-hidden="true">'+icon+'</span><b>'+heading+'</b><small>'+caption+'</small></a>'}
function nameScopeText(){return babyDetails().babySex==='Girl'?'Girl and unisex names':babyDetails().babySex==='Boy'?'Boy and unisex names':'Girl, boy and unisex names'}
function names(){return '<div class="stack">'+title('Baby names','Discover the names you both love.')+'<section class="panel stack"><span class="preg-kicker">YOUR NAME CATALOGUE</span><h2>'+nameScopeText()+'</h2><p class="sub">Based on your baby profile. Your previous choices are preserved.</p><a class="primary" href="#discover">Start swiping →</a><a class="inline-link" href="#'+(linked()?'partner':'profile')+'">Edit baby profile</a></section><div class="tiles">'+tile('matches','♡','Matches','Partner matching')+tile('shortlist','☆','My shortlist','Your private favourites')+(linked()?tile('shared-shortlist','☆','Our shortlist','Shared favourites'):'')+tile('search','⌕','Search names','Explore the catalogue')+tile('name-builder','✎','Full name builder','Try full name combinations')+tile('history','↶','Your choices','Review and amend')+'</div><a class="secondary" href="#compare">Compare names</a><a class="secondary" href="#filters">Name filters</a>'+notice()+'</div>'}
function memories(){return memoryTimelineView()}
function family(){return '<div class="stack">'+title('Family Circle','Your private family photo space.')+'<section class="panel stack"><h2>Share the little moments</h2><p>Invite your family, share photos and videos, and keep your memories in one place.</p><p class="sub">Coming after secure cloud accounts. No family invites, uploads or storage purchases are available in this preview.</p></section><a class="secondary" href="#memories">Back to memories</a></div>'}
function discover(){const eligible=filtered(),n=eligible.find(x=>!Object.hasOwn(state.votes,x.id));return '<div class="stack"><div class="row between"><h1>Discover names</h1><a class="secondary" href="#filters">Filters</a></div><div class="row between"><span class="sub">'+Object.keys(state.votes).filter(id=>allowedGender(get(id)?.gender)).length+' reviewed · '+eligible.filter(x=>!Object.hasOwn(state.votes,x.id)).length+' remaining</span><small class="muted">'+(cloudReady()?'Cloud account':storageOK?'Local save':'Not saved')+'</small></div><p class="sub">'+esc(activeFiltersLabel())+'</p>'+(n?'<div class="swipe-stage"><section id="namecard" class="namecard"><div class="swipe-label" aria-hidden="true"></div><span class="chip">'+esc(n.gender)+' name</span><h2>'+esc(n.name)+'</h2>'+rainbow+(babyDetails().surname?'<hr><span class="sub">With your surname</span><h3>'+esc(n.name+' '+babyDetails().surname)+'</h3>':'')+(rankText(n)?'<p class="sub">'+esc(rankText(n))+'</p>':'')+'<p class="sub">Swipe or choose below</p></section></div><div class="actions">'+Object.keys(labels).map(v=>'<button class="vote" data-vote="'+v+'"><span class="bubble">'+symbols[v]+'</span>'+labels[v]+'</button>').join('')+'</div><a class="secondary detail-link" href="'+esc(nameRoute(n.id))+'">Name details &amp; popularity →</a>':'<div class="panel empty"><h2>All caught up!</h2><p>Change your filters or review your previous choices.</p><a href="#filters">Change filters</a></div>')+'<button class="undo" data-action="undo" '+(!state.history.some(h=>get(h.id)&&allowedGender(get(h.id).gender))?'disabled':'')+'>↶ Undo last choice</button>'+notice()+'</div>'}
function vote(id,v,refresh=true){if(!get(id)||!allowedGender(get(id).gender)||!labels[v])return;state.history.push({id,previous:state.votes[id]??null});state.votes[id]=v;save();if(refresh)render()}
function matches(){return partnerMatches()}
function hiddenNotice(ids){const count=ids.filter(id=>get(id)&&!allowedGender(get(id).gender)).length;return count?'<p class="sub">'+count+' previously saved or reviewed name'+(count===1?' is':'s are')+' hidden by your baby’s sex. Change it in <a class="inline-link" href="#profile">Profile</a> to see them again.</p>':''}
function shortlist(){
 const visible=state.shortlist.map((id,i)=>({id,i,n:get(id)})).filter(x=>x.n&&allowedGender(x.n.gender));
 return '<div class="stack">'+title('My private shortlist','Rank your personal favourites. Nothing is shared automatically.')+(linked()?'<a class="secondary" href="#shared-shortlist">Our shared shortlist →</a>':'')+(visible.length?visible.map(({id,i,n},pos)=>item(n,shareButton(n.name,n.gender)+'<button data-action="up" data-index="'+i+'" aria-label="Move '+esc(n.name)+' up" '+(pos===0?'disabled':'')+'>↑</button><button data-action="down" data-index="'+i+'" aria-label="Move '+esc(n.name)+' down" '+(pos===visible.length-1?'disabled':'')+'>↓</button><button data-action="remove" data-index="'+i+'" aria-label="Remove '+esc(n.name)+'">×</button>',pos+1)).join(''):'<div class="panel empty">No shortlisted names visible yet. Add one from search or your choices.</div>')+hiddenNotice(state.shortlist)+'<a class="primary" href="#search">+ Add a name</a><a class="secondary" href="#name-builder">Try full name combinations</a><a class="secondary" href="#compare">Compare names</a></div>'
}
function search(){return '<div class="stack">'+title('Search names',seed.length.toLocaleString('en-GB')+' catalogue names · or add your own.')+'<div class="panel stack"><input id="query" type="search" placeholder="Search baby names" aria-label="Search baby names" value="'+esc(searchDraft)+'"><div class="row between"><p class="sub">'+esc(activeFiltersLabel())+'</p><a class="secondary" href="#filters?from=search">Filters</a></div></div><div id="results" class="stack"></div><form id="custom" class="panel stack"><h3>Add a custom name</h3><label class="field">Name<input name="name" maxlength="60" required></label><label class="field">Gender<select name="gender">'+genderOptions().filter(x=>x!=='All').map(x=>'<option>'+x+'</option>').join('')+'</select></label><button class="primary">Add name</button></form></div>'}
function searchResults(){
 const q=foldName(searchDraft.trim()),hits=filtered().filter(n=>foldName(n.name).includes(q));
 if(q)hits.sort((a,b)=>Number(foldName(b.name)===q)-Number(foldName(a.name)===q)||Number(foldName(b.name).startsWith(q))-Number(foldName(a.name).startsWith(q)));
 const count=Math.min(searchLimit,hits.length);
 document.querySelector('#results').innerHTML='<p class="sub">'+hits.length.toLocaleString('en-GB')+' results'+(hits.length>count?' · showing '+count:'')+'</p>'+(hits.slice(0,count).map(n=>item(n,addNameButton(n))).join('')||'<div class="panel empty">No names found. Try changing your search or filters.</div>')+(hits.length>count&&count<500?'<button class="secondary" data-action="search-more">Show more names</button>':hits.length>count?'<p class="sub">Narrow your search to see more relevant names.</p>':'')
}
// Keep the route name 'history', but never declare a global function named history: it shadows window.history.
function choiceHistory(){return '<div class="stack">'+title('Your choices','Change a rating or add names to your shortlist.')+(Object.entries(state.votes).reverse().filter(([id])=>allowedGender(get(id)?.gender)).map(([id,v])=>{const n=get(id);return item(n,'<select aria-label="Change rating for '+esc(n?.name)+'" data-change="'+esc(id)+'" style="width:100px">'+Object.entries(labels).map(([k,l])=>'<option value="'+k+'" '+(v===k?'selected':'')+'>'+l+'</option>').join('')+'</select><button data-action="add" data-id="'+esc(id)+'" '+(state.shortlist.includes(id)?'disabled':'')+'>☆</button>')}).join('')||'<div class="panel empty">No names reviewed yet.</div>')+hiddenNotice(Object.keys(state.votes))+'</div>'}
function filters(){return discoveryFilterForm()}
const opt=(v,label,current)=>'<option value="'+esc(v)+'" '+(v===current?'selected':'')+'>'+esc(label)+'</option>';
function personalFields(){const p=state.profile;return '<label class="field">Your first name<input name="first" maxlength="60" autocomplete="given-name" value="'+esc(p.first)+'"></label>'+(linked()?'':'<label class="field">Baby’s surname (optional)<input name="surname" maxlength="60" autocomplete="family-name" value="'+esc(p.surname)+'"></label>')+'<label class="field">Your role<select name="role">'+roleOptions.map(x=>opt(x,x||'Prefer not to say',p.role)).join('')+'</select></label>'}
function babyFields(){if(linked()){const b=babyDetails();return '<p class="sub">Shared with your partner: '+esc(b.nickname||'Baby')+' · '+esc(b.babySex)+' · '+esc(b.pregnancyDue||'No due date')+'</p><a class="secondary" href="#partner">Edit shared baby profile</a>'}const p=state.profile;const max=new Date((civilDay(localDateString())+280)*PREG_DAY).toISOString().slice(0,10);return '<label class="field">Estimated due date (optional)<input name="due" type="date" max="'+max+'" value="'+esc(state.pregnancyDue)+'"></label><label class="field">Baby’s sex<select name="babySex">'+sexes.map(x=>opt(x,({Unknown:'Not known yet',Surprise:'Keeping it a surprise',Girl:'Girl',Boy:'Boy',Mixed:'Mixed-sex multiples'})[x],p.babySex)).join('')+'</select></label><p class="sub">If you choose Girl or Boy, Piccino will show that sex and unisex names. Your old votes are kept.</p><label class="field">Baby nickname (optional)<input name="nickname" maxlength="60" placeholder="e.g. Little Bean" value="'+esc(p.nickname)+'"></label><label class="field">Is this your first baby?<select name="firstBaby">'+['','Yes','No'].map(x=>opt(x,x||'Prefer not to say',p.firstBaby)).join('')+'</select></label>'}
function themeFields(){const p=state.profile;return '<fieldset class="theme-field"><legend>Colour scheme</legend><div class="theme-grid">'+themes.map(t=>'<label class="theme-choice"><input type="radio" name="theme" value="'+t+'" '+(p.theme===t?'checked':'')+'><span class="theme-swatch swatch-'+t+'" aria-hidden="true"></span><b>'+({auto:'Automatic',pink:'Pink',blue:'Blue',green:'Green'})[t]+'</b></label>').join('')+'</div></fieldset><p class="sub">Automatic follows your baby’s sex; green when unknown or a surprise. Your chosen colour never changes name filtering.</p>'}
let onboardingStep=0;
function welcome(){return '<div class="stack welcome"><div class="welcome-art" aria-hidden="true"><span class="brand-mark brand-mark--welcome"></span></div>'+title('Every little beginning.','A little space for your biggest adventure.')+'<section class="panel stack"><h2>Make Piccino yours</h2><p>Discover names, follow your pregnancy and prepare a home for your favourite memories.</p><p class="sub">'+(cloudReady()?'Your details and choices sync to your private test account.':'Local preview: everything stays in this browser.')+' Use test information only.</p><button class="primary" data-action="onboard-start">Get started →</button>'+(cloudReady()?'':'<a class="secondary" href="#account">Create an account / Sign in</a>')+'<button class="secondary" data-action="onboard-skip">Explore for now</button></section></div>'}
function onboarding(){const steps=[['About you','Tell us a little about yourself.',personalFields()],['About your baby','Personalise your pregnancy and names.',babyFields()],['Make it yours','Choose your favourite colours.',themeFields()]];const [h,d,fields]=steps[onboardingStep];return '<div class="stack"><div class="row between"><span class="preg-kicker">STEP '+(onboardingStep+1)+' OF 3</span><button class="secondary" data-action="onboard-skip">Skip setup</button></div><div class="preg-progress"><span style="width:'+((onboardingStep+1)/3*100)+'%"></span></div>'+title(h,d)+'<form id="onboarding" class="panel stack">'+fields+'<button class="primary">'+(onboardingStep===2?'Let’s get started':'Continue →')+'</button></form>'+(onboardingStep?'<button class="secondary" data-action="onboard-back">← Back</button>':'<a class="secondary" href="#welcome">← Back</a>')+'<p class="sub">Optional details · '+(cloudReady()?'private cloud test account':'local preview only')+'.</p></div>'}
function profile(){const p=state.profile;return '<div class="stack">'+title('Your Piccino','Your little world, your way.')+'<section class="profile-head panel row"><span class="profile-avatar" aria-hidden="true">'+esc((p.first.trim()[0]||'♡').toUpperCase())+'</span><div><h2>'+esc(p.first||'Your profile')+'</h2><p class="sub">'+esc(p.role||'Your pregnancy journey')+'</p></div></section><form id="profile" class="stack"><section class="panel stack"><h3>Personal information</h3>'+personalFields()+'</section><section class="panel stack"><h3>Baby information</h3>'+babyFields()+'</section><section class="panel stack"><h3>Appearance</h3>'+themeFields()+'</section><p class="sub" id="profile-save-status" role="status">'+(cloudReady()?'Changes sync automatically to your account.':storageOK?'Changes save automatically on this device.':'Local saving is unavailable.')+'</p></form><section class="panel stack"><h3>Account</h3><p class="sub">'+(cloudReady()?'Signed in to your private test account.':'Sign in to synchronise your profile and choices.')+'</p><a class="primary" href="#account">'+(cloudReady()?'Manage account':'Create an account / Sign in')+'</a></section><section class="panel stack"><h3>Partner connection</h3><p class="sub">'+(linked()?'You are sharing a baby profile with your partner.':'Invite your partner to find names you both love.')+'</p>'+partnerLink()+'</section><section class="panel stack"><h3>Privacy & security</h3><p class="sub">'+(cloudReady()?'Private votes stay in your account. Only mutual matches and shared baby details/shortlist are visible to your linked parent. Family Circle and account deletion are not yet implemented.':'This local preview stores details in this browser only.')+'</p></section><a class="secondary" href="#welcome">Review onboarding</a><p class="sub">Piccino v0.0.16 · Partner preview</p></div>'}
function saveProfileFields(form){const d=Object.fromEntries(new FormData(form));if('due' in d&&d.due&&!pregnancyInfo(d.due))return false;const p=state.profile;for(const k of ['first','surname','nickname'])if(k in d)p[k]=String(d[k]).trim().slice(0,60);if(roleOptions.includes(d.role))p.role=d.role;if(sexes.includes(d.babySex))p.babySex=d.babySex;if(themes.includes(d.theme))p.theme=d.theme;if(['','Yes','No'].includes(d.firstBaby))p.firstBaby=d.firstBaby;if('due' in d){state.pregnancyDue=d.due;browsedPregWeek=null}normaliseGenderFilter();applyTheme();return save()}

function previewTools(){return '<div class="stack">'+title('Preview tools','Temporary tools for early testing only.')+'<div class="panel stack"><p>Cloud recovery is not connected yet. If you need to clear this browser or move to another device during testing, you can export your current local data first.</p><button class="secondary" data-action="export">Export local backup</button><label class="field">Restore backup<input type="file" id="restore" accept=".json,application/json"></label></div><a class="secondary" href="#home">Back to home</a></div>'}
function saveProfile(form){const ok=saveProfileFields(form);const status=form.querySelector('#profile-save-status');if(status)status.textContent=ok?(cloudReady()?'Changes queued for automatic cloud sync.':'Changes saved automatically on this device.'):'Check the due date or device storage; changes could not be saved.';return ok}
function compare(){return '<div class="stack">'+title('Compare names','See your choices side by side.')+'<div class="compare">'+[0,1].map(i=>'<div class="panel stack"><input id="cmpq'+i+'" type="search" aria-label="Search name '+(i+1)+'" placeholder="Search name"><select id="cmp'+i+'" aria-label="Choose name '+(i+1)+'"></select><div id="info'+i+'"></div></div>').join('')+'</div><p class="sub">Compare England and Wales popularity ranks in selected years; lower rank means more popular.</p></div>'}
function compareOptions(i,initial=false){const q=foldName(document.querySelector('#cmpq'+i).value.trim()),sel=document.querySelector('#cmp'+i),previous=sel.value;let list=all().filter(n=>allowedGender(n.gender)&&foldName(n.name).includes(q));if(q)list.sort((a,b)=>Number(foldName(b.name)===q)-Number(foldName(a.name)===q)||Number(foldName(b.name).startsWith(q))-Number(foldName(a.name).startsWith(q)));else{const ids=new Set(state.shortlist);list.sort((a,b)=>Number(ids.has(b.id))-Number(ids.has(a.id)))}list=list.slice(0,60);sel.innerHTML=list.map(n=>'<option value="'+esc(n.id)+'">'+esc(n.name)+'</option>').join('');if(list.some(n=>n.id===previous))sel.value=previous;else if(initial&&i===1&&list.length>1)sel.selectedIndex=1;compareUpdate(i)}
function compareUpdate(i){const n=get(document.querySelector('#cmp'+i).value);document.querySelector('#info'+i).innerHTML=n?'<h2>'+esc(n.name)+'</h2><p class="sub">'+esc(n.gender)+' · '+esc(nameMeta(n))+'</p><p>Your choice: '+(labels[state.votes[n.id]]||'Not reviewed')+'</p>'+'<div class="compare-history">'+popularityTable(n)+'</div><a class="inline-link" href="'+esc(nameRoute(n.id))+'">Name details →</a>':'<p class="sub">No matching names.</p>'}
const views={home,prepare:prepView,'prep-list':prepListView,'prep-new':()=>prepNewView(false),'prep-settings':()=>prepNewView(true),'prep-item':prepItemView,calendar:calendarView,'calendar-add':()=>calendarFormView(false),'calendar-edit':()=>calendarFormView(true),names,discover,matches,'new-matches':newMatchesView,shortlist,search,history:choiceHistory,filters,profile,compare,pregnancy,memories,'memory-add':()=>memoryFormView(false),'memory-edit':()=>memoryFormView(true),'memory-detail':memoryDetailView,family,welcome,onboarding,'name-detail':nameDetail,'name-builder':builderPage,partner:partnerView,'shared-shortlist':sharedShortlist,'preview-tools':previewTools};
const SWIPE_THRESHOLD=60;
function swipeDirection(x,y){return Math.abs(x)>=Math.abs(y)?(x<0?'dislike':'like'):(y<0?'love':'maybe')}
function setupSwipe(card){
  const badge=card.querySelector('.swipe-label'), buttons=[...main.querySelectorAll('[data-vote]')];
  const nameId=current()?.id;
  let drag=null, busy=false;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function preview(v,strength=1){
    if(v){card.dataset.direction=v;badge.textContent=symbols[v]+' '+labels[v];badge.style.opacity=String(strength)}
    else{delete card.dataset.direction;badge.style.opacity='0'}
    buttons.forEach(b=>b.classList.toggle('swipe-active',b.dataset.vote===v));
  }
  function move(x,y){card.style.transform='translate3d('+x+'px,'+y+'px,0) rotate('+Math.max(-15,Math.min(15,x/18))+'deg)'}
  function reset(){drag=null;card.classList.remove('dragging');card.style.transform='';preview(null)}
  function finish(v){
    if(busy||!nameId||!labels[v]||current()?.id!==nameId)return;
    busy=true;drag=null;card.classList.remove('dragging');card.classList.add('leaving');
    preview(v);buttons.forEach(b=>b.disabled=true);
    const undo=main.querySelector('[data-action="undo"]');if(undo)undo.disabled=true;
    const distance=Math.max(window.innerWidth,window.innerHeight)+card.offsetHeight;
    const offsets={dislike:[-distance,0],like:[distance,0],maybe:[0,distance],love:[0,-distance]};
    const [x,y]=offsets[v];
    // Save immediately on release, not after the animation.
    vote(nameId,v,false);
    if(reduced){if(card.isConnected&&route()==='discover')render();return}
    requestAnimationFrame(()=>{if(card.isConnected){move(x,y);card.style.opacity='0'}});
    let complete=false;
    const next=()=>{if(complete)return;complete=true;if(card.isConnected&&route()==='discover')render()};
    card.addEventListener('transitionend',e=>{if(e.target===card&&e.propertyName==='transform')next()});
    setTimeout(next,300);
  }
  card.addEventListener('pointerdown',e=>{
    if(busy||drag||!e.isPrimary||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};card.classList.add('dragging');
    card.setPointerCapture(e.pointerId);
  });
  card.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId||busy)return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y,m=Math.max(Math.abs(x),Math.abs(y));
    move(x,y);preview(m<10?null:swipeDirection(x,y),Math.min(1,Math.max(.25,m/SWIPE_THRESHOLD)));
  });
  card.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId||busy)return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(Math.max(Math.abs(x),Math.abs(y))>=SWIPE_THRESHOLD)finish(swipeDirection(x,y));else reset();
  });
  card.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId)reset()});
  card.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)reset()});
  buttons.forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();if(!drag)finish(b.dataset.vote)}));
}
function render(){prepBeforeRender(route());calendarNavigation(route());memoryBeforeRender(route());renderedMatchKeys=new Set();if(route()!=='new-matches')newMatchVisit=null;applyTheme();updateBackButton();if(!cloudReady()&&!(cloudPhase==='guest'&&guestEnabled)||route()==='account'||cloudReady()&&route()==='preview-tools'){memoryAfterRender('account');main.innerHTML=cloudAccountView();nav.hidden=!cloudReady()&&!(cloudPhase==='guest'&&guestEnabled);updateCloudStatus(cloudStatus);nav.innerHTML=nav.hidden?'':pages.map(([k,s,t])=>'<a href="#'+k+'"><span aria-hidden="true">'+s+'</span>'+t+'</a>').join('');return}const p=route()==='home'&&!state.profile.onboarded?'welcome':route();const active=['discover','matches','new-matches','shortlist','shared-shortlist','search','history','filters','compare','name-detail','name-builder'].includes(p)?'names':p==='partner'?'profile':(calendarRoute(p)||prepRoute(p))?'pregnancy':['family','memory-add','memory-edit','memory-detail'].includes(p)?'memories':p;main.innerHTML=(views[p]||home)();nav.hidden=['welcome','onboarding'].includes(p);nav.innerHTML=pages.map(([k,s,t])=>'<a href="#'+k+'" '+(active===k?'aria-current="page"':'')+'><span aria-hidden="true">'+s+'</span>'+t+'</a>').join('');updateCloudStatus(cloudStatus);if(p==='search')searchResults();if(p==='compare'){compareOptions(0,true);compareOptions(1,true)}if(p==='discover'){const card=document.querySelector('#namecard');if(card)setupSwipe(card)}if(['matches','new-matches'].includes(p))void acknowledgeViewedMatches();memoryAfterRender(p);calendarAfterRender(p);prepAfterRender(p)}
main.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.detailVote){if(route()==='name-detail'&&b.dataset.id===routeName())vote(b.dataset.id,b.dataset.detailVote);return}if(b.dataset.vote){const n=current();if(n)vote(n.id,b.dataset.vote);return}const a=b.dataset.action;
if(a==='search-more'){searchLimit=Math.min(500,searchLimit+50);searchResults();return}
if(a==='reset-filters'){state.filters={...DEFAULT_NAME_FILTERS};save();render();return}
if(a==='clear-builder'){builderDraft={first:'',middle:'',surname:babyDetails().surname||''};builderContext=routeName();render();return}
if(a==='load-combination'||a==='remove-combination'){const c=state.combinations.find(x=>x.id===b.dataset.id);if(!c)return;if(a==='load-combination'){builderDraft={first:c.first,middle:c.middle,surname:c.surname};builderContext=routeName();render()}else if(confirm('Remove this private name combination?')){state.combinations=state.combinations.filter(x=>x.id!==c.id);save();render()}return}
if(a==='onboard-start'){onboardingStep=0;go('onboarding');return}if(a==='onboard-back'){onboardingStep=Math.max(0,onboardingStep-1);render();return}if(a==='onboard-skip'){state.profile.onboarded=true;if(save()){if(cloudReady())postSignInRoute();else go('home',{root:true})}else{state.profile.onboarded=false;toast('Could not save setup on this device.')}return}if(['preg-prev','preg-next','preg-today','preg-clear'].includes(a)){const i=pregnancyInfo(babyDetails().pregnancyDue);if(a==='preg-clear'){if(linked())return;if(confirm('Remove your pregnancy due date? Your baby name choices will not be affected.')){state.pregnancyDue='';browsedPregWeek=null;save();render()}return}if(!i)return;const w=browsedPregWeek??pregWeek(i);browsedPregWeek=a==='preg-today'?null:Math.max(0,Math.min(41,w+(a==='preg-next'?1:-1)));render();return}if(a==='undo'){let i=state.history.length-1;while(i>=0&&(!get(state.history[i].id)||!allowedGender(get(state.history[i].id).gender)))i--;const h=i>=0?state.history.splice(i,1)[0]:null;if(h){if(h.previous===null)delete state.votes[h.id];else state.votes[h.id]=h.previous;save();render()}}if(a==='add'){if(get(b.dataset.id)&&allowedGender(get(b.dataset.id).gender)&&!state.shortlist.includes(b.dataset.id)){state.shortlist.push(b.dataset.id);save();if(route()==='search')searchResults();else render();toast('Added to shortlist')}}if(a==='remove'){state.shortlist.splice(Number(b.dataset.index),1);save();render()}if(a==='up'||a==='down'){const i=Number(b.dataset.index),step=a==='up'?-1:1;let j=i+step;while(j>=0&&j<state.shortlist.length&&(!get(state.shortlist[j])||!allowedGender(get(state.shortlist[j]).gender)))j+=step;if(i>=0&&i<state.shortlist.length&&j>=0&&j<state.shortlist.length){[state.shortlist[j],state.shortlist[i]]=[state.shortlist[i],state.shortlist[j]];save();render()}}if(a==='export'){const url=URL.createObjectURL(new Blob([JSON.stringify({format:'piccino-preview-v1',state},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='piccino-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}});
main.addEventListener('input',e=>{if(e.target.id==='query'){searchDraft=e.target.value;searchLimit=50;searchResults()}if(e.target.form?.id==='name-builder-form'&&e.target.tagName==='INPUT')updateBuilder(e.target.form);if(/^cmpq[01]$/.test(e.target.id))compareOptions(Number(e.target.id.slice(-1)));if(e.target.form?.id==='profile'&&e.target.type==='text')saveProfile(e.target.form)});
main.addEventListener('change',async e=>{if(e.target.dataset.builderPick){const n=get(e.target.value),form=e.target.form;if(n&&allowedGender(n.gender)){form.elements[e.target.dataset.builderPick].value=n.name;updateBuilder(form)}e.target.value='';return}if(e.target.form?.id==='profile'){saveProfile(e.target.form);return}if(e.target.form?.id==='onboarding'&&e.target.name==='theme'){const t=e.target.value;if(themes.includes(t)){state.profile.theme=t;applyTheme()}return}if(e.target.id==='preg-due'){if(linked())return;const due=e.target.value;if(!due){e.target.value=state.pregnancyDue||'';return}if(!pregnancyInfo(due)){document.querySelector('#preg-status').textContent='Please enter a valid due date within the next 40 weeks.';return}state.pregnancyDue=due;browsedPregWeek=null;save();render();return}if(e.target.id==='preg-week'){browsedPregWeek=Number(e.target.value);render();return}if(e.target.dataset.change)vote(e.target.dataset.change,e.target.value);if(/^cmp[01]$/.test(e.target.id))compareUpdate(Number(e.target.id.slice(-1)));if(e.target.id==='restore'&&e.target.files[0]&&cloudPhase==='guest'&&guestEnabled){const generation=cloudGeneration;try{const b=JSON.parse(await e.target.files[0].text());if(generation!==cloudGeneration||cloudPhase!=='guest'||!guestEnabled)return;const s=b.state;if(b.format!=='piccino-preview-v1'||!s||!Array.isArray(s.custom)||!Array.isArray(s.shortlist)||!Array.isArray(s.history)||!s.votes||!s.profile||!s.filters||s.combinations!==undefined&&(!Array.isArray(s.combinations)||s.combinations.length>100||!s.combinations.every(c=>c&&typeof c.id==='string'&&/^[0-9a-f-]{36}$/.test(c.id)&&typeof c.first==='string'&&c.first.trim()&&c.first.length<=60&&typeof c.middle==='string'&&c.middle.length<=120&&typeof c.surname==='string'&&c.surname.length<=60)))throw Error('format');if(!s.custom.every(n=>typeof n.id==='string'&&typeof n.name==='string'&&['Girl','Boy','Unisex'].includes(n.gender))||!Object.values(s.votes).every(v=>Object.hasOwn(labels,v))||!['All','Girl','Boy','Unisex'].includes(s.filters.gender)||typeof s.filters.letter!=='string'||!['Any','Short','Medium','Long'].includes(s.filters.length)||!s.history.every(h=>h&&typeof h.id==='string'&&(h.previous===null||Object.hasOwn(labels,h.previous))))throw Error('invalid');if(confirm('Replace this browser’s existing Piccino data with this backup?')){state={...defaults(),...s,profile:{...defaults().profile,...s.profile},filters:{...defaults().filters,...s.filters}};normaliseProfile();save();render();toast('Backup restored')}}catch(e){toast('This backup could not be restored.')}}});
main.addEventListener('submit',e=>{e.preventDefault();const f=e.target,d=Object.fromEntries(new FormData(f));if(f.id==='name-builder-form'){saveCombination(f);return}if(f.id==='profile'){saveProfile(f);return}if(f.id==='onboarding'){if(!saveProfileFields(f)){toast('Check your details or browser storage.');return}if(onboardingStep<2){onboardingStep++;render();window.scrollTo(0,0)}else{state.profile.onboarded=true;if(save()){if(cloudReady())postSignInRoute();else go('home',{root:true})}else{state.profile.onboarded=false;toast('Could not finish setup on this device.')}}return}if(f.id==='filters'){state.filters=sanitiseNameFilters(d);normaliseGenderFilter();searchLimit=50;save();go(d.from==='search'?'search':'discover');return}if(f.id==='custom'){const name=d.name.trim();if(!name||!allowedGender(d.gender)||!['Girl','Boy','Unisex'].includes(d.gender))return;const existing=all().find(n=>n.name.toLowerCase()===name.toLowerCase()&&n.gender===d.gender);if(existing){toast('This name is already in the catalogue');return}const n={id:'custom:'+crypto.randomUUID(),name,gender:d.gender};state.custom.push(n);state.shortlist.push(n.id);save();f.reset();searchResults();toast('Custom name added to shortlist')}});
// In-memory cloud state. Guest data is never uploaded without an explicit choice.
let cloudPhase='loading',cloudIdentity=null,guestEnabled=false,cloudRevision=0,cloudDirty=false,cloudEpoch=0,cloudBusy=false,cloudConflict=false,cloudTimer=null,cloudGeneration=0,cloudStatus='Connecting securely…',migrationRaw=null,importRaw=null;
const cloudReady=()=>cloudPhase==='ready';
function updateCloudStatus(message){
  cloudStatus=message;
  const el=document.getElementById('sync-banner');
  if(!el)return;
  el.hidden=!cloudReady();
  if(!cloudReady()){el.replaceChildren();return}
  el.innerHTML='<span role="status">'+esc(message)+'</span>'+(cloudConflict?'<button class="secondary" data-cloud-action="resolve">Review conflict</button>':cloudDirty&&!cloudBusy?'<button class="secondary" data-cloud-action="retry">Retry sync</button>':'');
}
function getGuestRaw(){try{return localStorage.getItem(KEY)}catch{return null}}
function guestState(raw=getGuestRaw()){
  try{if(raw){const x=JSON.parse(raw);return {...defaults(),...x,profile:{...defaults().profile,...x.profile},filters:{...defaults().filters,...x.filters}}}}catch{}
  return defaults();
}
function hasGuestData(raw){try{const x=guestState(raw),p=x.profile;return !!(p.first||p.surname||p.role||p.nickname||p.babySex!=='Unknown'||p.firstBaby||p.theme!=='auto'||x.pregnancyDue||Object.keys(x.votes).length||x.shortlist.length||x.custom.length||x.combinations.length)}catch{return false}}
function clearCloudContext(){
  navigation.reset();resetDiscoveryUI();
  clearTimeout(cloudTimer);cloudGeneration++;cloudIdentity=null;cloudRevision=0;cloudDirty=false;cloudEpoch=0;cloudBusy=false;cloudConflict=false;migrationRaw=null;importRaw=null;
  state=defaults();resetMemories();resetCalendar();resetPreparation();partnerState=null;newMatchVisit=null;renderedMatchKeys=new Set();partnerBusy=false;partnerUnavailable=false;partnerCode='';partnerDeliveryStatus=null;browsedPregWeek=null;onboardingStep=0;
}
function activeCloud(g,identity){return g===cloudGeneration&&window.PiccinoAuth.same(identity)}
function adoptCloud(data){state=data?{...defaults(),...data,profile:{...defaults().profile,...data.profile},filters:{...defaults().filters,...data.filters}}:defaults();normaliseProfile();browsedPregWeek=null}
// Onboarding completion is the saved flag; optional profile fields may be blank.
function postSignInRoute(){go(!state.profile.onboarded?'onboarding':pendingPartnerInviteCode()?'partner':'home',{root:true})}
async function changeSession(identity){
  if(identity&&cloudIdentity?.sessionId===identity.sessionId&&cloudIdentity?.userId===identity.userId)return;
  if(!identity&&cloudPhase==='guest'&&!cloudIdentity)return;
  const interactiveSignIn=cloudPhase==='guest'||!!cloudIdentity;
  if(!identity&&cloudIdentity)clearIncomingPartnerInvite();
  clearCloudContext();guestEnabled=false;
  if(!identity){cloudPhase='guest';render();return}
  cloudIdentity=identity;cloudPhase='connecting';render();
  const generation=cloudGeneration;
  try{
    const res=await window.PiccinoAuth.request(identity,{action:'read'});
    if(!activeCloud(generation,identity))return;
    if(!Number.isSafeInteger(res.revision)||res.revision<0||(res.revision===0)!==(res.data===null))throw Error('Invalid cloud response');
    cloudRevision=res.revision;adoptCloud(res.data);
    const raw=getGuestRaw();
    if(res.revision===0&&raw&&hasGuestData(raw)){importRaw=raw;cloudPhase='import'}
    else {
      // Resolve partner access before showing editable personal baby fields on a new session.
      try{const family=await window.PiccinoAuth.request(identity,{action:'read'},'partner');if(!activeCloud(generation,identity))return;applyPartner(family)}
      catch{if(!activeCloud(generation,identity))return;partnerUnavailable=true}
      cloudPhase='ready';
    }
    cloudStatus=res.revision?'Saved to your account':'Connected — ready to save';
    if(cloudReady()&&(interactiveSignIn||!state.profile.onboarded||pendingPartnerInviteCode()||['home','account','welcome','onboarding'].includes(route())))postSignInRoute();
    else render();
  }catch{
    if(!activeCloud(generation,identity))return;
    cloudPhase='failed';render();
  }
}
function scheduleCloudSave(){
  if(!cloudReady()||!window.PiccinoAuth.same(cloudIdentity))return false;
  cloudDirty=true;cloudEpoch++;
  updateCloudStatus(cloudConflict?'Changes conflict with another device.':'Changes waiting to sync…');
  clearTimeout(cloudTimer);
  if(!cloudConflict)cloudTimer=setTimeout(()=>flushCloud(),450);
  return true;
}
async function flushCloud(){
  if(!cloudReady()||cloudBusy||cloudConflict||!cloudDirty)return !cloudDirty;
  clearTimeout(cloudTimer);
  const identity=cloudIdentity,generation=cloudGeneration,epoch=cloudEpoch,revision=cloudRevision;
  const data=JSON.parse(JSON.stringify(state));
  cloudBusy=true;updateCloudStatus('Saving securely…');
  try{
    const res=await window.PiccinoAuth.request(identity,{action:'write',revision,data});
    if(!activeCloud(generation,identity))return false;
    if(res.revision!==revision+1)throw Error('Invalid revision');
    cloudRevision=res.revision;cloudDirty=cloudEpoch!==epoch;
    if(migrationRaw!==null){
      // Do not clear guest data unless the server acknowledged the import and the source has not changed.
      try{if(localStorage.getItem(KEY)===migrationRaw)localStorage.removeItem(KEY)}catch{}
      migrationRaw=null;
    }
    updateCloudStatus(cloudDirty?'Changes waiting to sync…':'Saved to your account');
    if(!cloudDirty)refreshPartner();
    return !cloudDirty;
  }catch(e){
    if(!activeCloud(generation,identity))return false;
    cloudConflict=e.status===409;
    updateCloudStatus(cloudConflict?'Another device has newer changes. Your edits are not overwritten.':e.status===400?'Cloud rejected these changes. Your edits are still on this screen.':'Not synced — keep this page open and retry.');
    return false;
  }finally{
    if(activeCloud(generation,identity)){
      cloudBusy=false;
      updateCloudStatus(cloudStatus);
      if(cloudDirty&&!cloudConflict&&cloudEpoch!==epoch)cloudTimer=setTimeout(()=>flushCloud(),450);
    }
  }
}
async function refreshCloud(resolve=false){
  if(!cloudReady()||cloudBusy||(!resolve&&(cloudDirty||cloudConflict||document.hidden||!partnerSafeRender()||main.contains(document.activeElement)&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)||document.querySelector('.namecard.dragging,.namecard.leaving'))))return;
  if(resolve&&!confirm('Load the latest cloud version? Unsynced changes on this screen will be discarded.'))return;
  const identity=cloudIdentity,generation=cloudGeneration,epoch=cloudEpoch;
  cloudBusy=true;
  try{
    const res=await window.PiccinoAuth.request(identity,{action:'read'});
    if(!activeCloud(generation,identity))return;
    if(cloudEpoch!==epoch){updateCloudStatus('New edits are waiting to sync…');return}if(!resolve&&(!partnerSafeRender()||main.contains(document.activeElement)&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)||document.querySelector('.namecard.dragging,.namecard.leaving')))return;
    if(!Number.isSafeInteger(res.revision)||res.revision<cloudRevision||(res.revision===0)!==(res.data===null))throw Error('Invalid revision');
    if(resolve||res.revision>cloudRevision){
      cloudRevision=res.revision;cloudDirty=false;cloudConflict=false;migrationRaw=null;adoptCloud(res.data);render();
    }
    updateCloudStatus('Saved to your account');
  }catch{if(activeCloud(generation,identity))updateCloudStatus(cloudConflict?'Conflict remains — try again when connected.':'Unable to check cloud updates.')}
  finally{if(activeCloud(generation,identity)){cloudBusy=false;updateCloudStatus(cloudStatus);if(cloudDirty&&!cloudConflict)cloudTimer=setTimeout(()=>flushCloud(),450)}}
}
function cloudAccountView(){
  const intro='<p class="sub">Development mode. Use test information only. Your private cloud choices stay in your account; partner sharing is opt-in. Family Circle is not enabled yet.</p>';
  if(cloudPhase==='loading'||cloudPhase==='connecting')return '<div class="stack">'+title('Your Piccino','Connecting securely…')+'<section class="panel stack"><p role="status">Opening your account.</p>'+intro+'</section></div>';
  if(cloudPhase==='failed')return '<div class="stack">'+title('Your account','Cloud connection unavailable')+'<section class="panel stack"><p>Your account could not be loaded. Nothing has been overwritten.</p><button class="primary" data-cloud-action="reload">Try again</button><button class="secondary" data-cloud-action="signout">Sign out</button>'+intro+'</section></div>';
  if(cloudPhase==='import')return '<div class="stack">'+title('Welcome to your account','Bring your existing choices with you?')+'<section class="panel stack"><p>This browser has local preview data. Importing moves those details and choices into this new account only. Make sure they belong to you.</p><p class="sub">Your local copy is removed only after the cloud confirms the import. Existing cloud data is never replaced by an automatic import.</p><button class="primary" data-cloud-action="import">Import my local data</button><button class="secondary" data-cloud-action="skip-import">Start with a blank profile</button>'+intro+'</section></div>';
  if(cloudReady())return '<div class="stack">'+title('Your account','Manage your Piccino sign-in.')+'<section class="panel stack"><h2>Signed in</h2><p class="sub">Changes to your profile and baby names sync automatically while connected.</p><button class="primary" data-cloud-action="manage">Manage account details</button><a class="secondary" href="#profile">Edit Piccino profile</a><button class="secondary" data-cloud-action="signout">Sign out</button>'+intro+'</section></div>';
  const available=window.PiccinoAuth?.available();
  const inviteIntro=pendingPartnerInviteCode()?'<div class="notice"><strong>You’re invited to Piccino ♡</strong><p>Sign in or create an account using the email that received your invitation. Then you can choose to connect with your partner.</p><button class="secondary" data-partner-action="dismiss-incoming">Dismiss invitation</button></div>':'';
  return '<div class="stack welcome"><div class="welcome-art" aria-hidden="true"><span class="brand-mark brand-mark--welcome"></span></div>'+title('Every little beginning.','Your pregnancy journey, wherever you go.')+'<section class="panel stack">'+inviteIntro+(available?'<button class="primary" data-cloud-action="signup">Create an account</button><button class="secondary" data-cloud-action="signin">Sign in</button>':'<p>Secure sign-in is unavailable right now.</p><button class="secondary" data-cloud-action="reload">Retry connection</button>')+'<button class="secondary" data-cloud-action="guest">Explore local preview</button>'+intro+'</section></div>';
}
async function cloudAction(action){
  try{
    if(action==='reload'){location.reload();return}
    if(action==='signin'||action==='signup'){if(window.PiccinoAuth.available())window.PiccinoAuth[action==='signin'?'signIn':'signUp']();return}
    if(action==='guest'&&cloudPhase==='guest'){guestEnabled=true;state=guestState();normaliseProfile();go('home',{root:true});return}
    if(action==='manage'&&cloudReady()){window.PiccinoAuth.manage();return}
    if(action==='retry'){await flushCloud();return}
    if(action==='resolve'){await refreshCloud(true);return}
    if((action==='import'||action==='skip-import')&&cloudPhase==='import'){
      if(action==='import'&&!confirm('Import this browser’s local profile and choices into your signed-in test account?'))return;
      const raw=importRaw;if(action==='import'&&getGuestRaw()!==raw){importRaw=getGuestRaw();toast('Local data changed in another tab. Review your import choice again.');render();return}importRaw=null;cloudPhase='ready';
      if(action==='import'){state=guestState(raw);normaliseProfile();migrationRaw=raw;postSignInRoute();scheduleCloudSave();await flushCloud();refreshPartner(true)}
      else{adoptCloud(null);postSignInRoute();refreshPartner(true)}
      return;
    }
    if(action==='signout'&&cloudIdentity){
      if(cloudBusy||partnerBusy||memoryBusy||calendarBusy||prepBusy){toast('Please finish the current sync before signing out.');return}
      if(cloudDirty&&!cloudConflict)await flushCloud();
      if(cloudDirty&&!confirm('Your latest changes are not synced. Sign out and discard these unsaved changes?'))return;
      clearIncomingPartnerInvite();await window.PiccinoAuth.signOut();return;
    }
  }catch{toast('That action could not be completed. Please try again.')}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-cloud-action]');if(b){e.preventDefault();cloudAction(b.dataset.cloudAction)}});
window.addEventListener('online',()=>{if(cloudDirty&&!cloudConflict)flushCloud();else refreshCloud()});
window.addEventListener('focus',()=>refreshCloud());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCloud()});
window.addEventListener('beforeunload',e=>{if(cloudReady()&&cloudDirty){e.preventDefault();e.returnValue=''}});
setInterval(()=>{if(cloudDirty&&!cloudConflict&&!cloudBusy&&navigator.onLine&&document.visibilityState==='visible')flushCloud();else refreshCloud()},30000);
function startCloud(){if(!window.PiccinoAuth){cloudPhase='guest';render();return}window.PiccinoAuth.init(changeSession).catch(()=>{clearCloudContext();cloudPhase='guest';render()})}

captureIncomingPartnerInvite();
navigation=createPiccinoNavigation({history:window.history,location:window.location,onChange:()=>{
  browsedPregWeek=null;render();window.scrollTo(0,0);refreshPartner();pollMemoryView();
}});
document.getElementById('app-back').addEventListener('click',backScreen);
document.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#"]');
  if(!link||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||link.target||link.hasAttribute('download'))return;
  const page=link.getAttribute('href').slice(1);
  const destination=page.split('?')[0];
  if(destination!=='account'&&!Object.hasOwn(views,destination))return;
  e.preventDefault();
  go(page);
});
function syncScreen(){
  if(captureIncomingPartnerInvite()){
    guestEnabled=false;
    if(cloudReady())postSignInRoute();
    else navigation.reset('partner');
  }else navigation.sync();
}
window.addEventListener('popstate',syncScreen);
window.addEventListener('hashchange',syncScreen);
render();startCloud();if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
