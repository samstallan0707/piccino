import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const sources=['name-tools.js','discovery-ui.js','memories-ui.js','calendar-ui.js','preparation-ui.js','partner-ui.js','navigation.js','app.js'].map(name=>({name,source:readFileSync(new URL('../'+name,import.meta.url),'utf8')}));
function mockApp(onboarded=true,brandNew=false,{initialHash="#account",sessionData=new Map(),partnerApi=null,memoryApi=null,calendarApi=null,prepApi=null}={}){
  let index=0;
  const entries=[{hash:initialHash,state:null}];
  const location={get hash(){return entries[index].hash},get href(){return 'https://piccino.test/'+entries[index].hash}};
  const hash=url=>url?.includes('#')?'#'+url.split('#').slice(1).join('#'):location.hash;
  const windowListeners={};
  const fire=type=>windowListeners[type]?.forEach(fn=>fn());
  const history={
    get state(){return entries[index].state},
    pushState(state,_title,url){const h=hash(url);entries.splice(index+1,Infinity,{hash:h,state});index++},
    replaceState(state,_title,url){entries[index]={hash:hash(url),state}},
    back(){if(index>0){index--;fire('popstate');fire('hashchange')}}
  };
  const element=()=>({innerHTML:'',hidden:false,events:{},addEventListener(type,fn){this.events[type]=fn},contains:()=>false,replaceChildren(){this.innerHTML=''},classList:{add(){},remove(){}}});
  const main=element(),nav=element(),back=element(),sync=element(),toast=element(),results=element();
  const documentListeners={};
  const document={documentElement:{dataset:{}},hidden:false,visibilityState:'visible',
    querySelector:s=>({'#main':main,'#nav':nav,'#toast':toast,'#results':results}[s]||null),
    getElementById:id=>({'app-back':back,'sync-banner':sync}[id]||null),
    addEventListener(type,fn){(documentListeners[type]??=[]).push(fn)}};
  const identity={userId:'u',sessionId:'s'};
  const window={history,location,document,PICCINO_NAMES:[],scrollTo(){},
    addEventListener(type,fn){(windowListeners[type]??=[]).push(fn)},
    PiccinoAuth:{init:async()=>{},same:()=>true,available:()=>true,
      request:async(_id,body,kind)=>kind==='partner'?(partnerApi?partnerApi(body):{connected:false,invitation:null}):kind==='preparation'?(prepApi?prepApi(body):body.action==='summary'?{total:0,done:0}:{connectionId:null,lists:[]}):kind==='calendar'?(calendarApi?calendarApi(body):{connectionId:null,events:[]}):kind==='memories'?(memoryApi?memoryApi(body):{connectionId:null,entries:[]}):brandNew?{revision:0,data:null}:{revision:1,data:{profile:{first:'Sam',onboarded},votes:{'seed:amelia':'love'},history:[]}}}};
  const sandbox={...window,navigator:{},sessionStorage:{getItem:k=>sessionData.get(k)||null,setItem:(k,v)=>sessionData.set(k,v),removeItem:k=>sessionData.delete(k)},URL,URLSearchParams,FormData:class{constructor(f){this.f=f}[Symbol.iterator](){return Object.entries(this.f.values||{})[Symbol.iterator]()}},localStorage:{getItem:()=>null},crypto:{randomUUID},
    console,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,confirm:()=>true};
  // Classic browser scripts share a single global object. Mocking window separately
  // hides collisions with native properties such as window.history.
  sandbox.window=sandbox;
  const ctx=vm.createContext(sandbox);
  for(const {name,source} of sources)vm.runInContext(source,ctx,{filename:name});
  const run=code=>vm.runInContext(code,ctx);
  assert.equal(run('window===globalThis'),true);
  assert.equal(run('typeof window.history.replaceState'), 'function');
  return {main,nav,back,results,location,history,run,async signIn(){ctx.testIdentity=identity;await run('changeSession(testIdentity)')},clickBack(){back.events.click()},link(page){
    const link={target:'',hasAttribute:()=>false,getAttribute:()=> '#'+page};
    const event={target:{closest:s=>s==='a[href^="#"]'?link:null},button:0,preventDefault(){this.defaultPrevented=true}};
    documentListeners.click.forEach(fn=>fn(event));assert.equal(event.defaultPrevented,true)
  }};
}
test('completed account redirects Home and real app Back follows screen links',async()=>{
  const a=mockApp();await a.signIn();assert.equal(a.location.hash,'#home');assert.equal(a.back.hidden,true);
  a.link('names');a.link('discover');a.link('filters');
  assert.equal(a.back.hidden,false);assert.match(a.main.innerHTML,/Filter names/);
  a.clickBack();assert.equal(a.location.hash,'#discover');assert.match(a.main.innerHTML,/Discover names/);
  a.history.back();assert.equal(a.location.hash,'#names');
  a.link('history');assert.match(a.main.innerHTML,/Amelia/);
  a.clickBack();a.clickBack();assert.equal(a.location.hash,'#home');assert.equal(a.back.hidden,true);
  assert.equal(a.run("state.votes['seed:amelia']"),'love');
});
test('incomplete account still enters onboarding; setup retains its existing step Back',async()=>{
  const a=mockApp(false);await a.signIn();assert.equal(a.location.hash,'#onboarding');assert.equal(a.back.hidden,true);assert.match(a.main.innerHTML,/STEP 1 OF 3/);assert.match(a.main.innerHTML,/← Back/);
});
test('signing out hides the button and private screens cannot reappear through Back',async()=>{
  const a=mockApp();await a.signIn();a.link('profile');a.link('partner');
  await a.run('changeSession(null)');assert.equal(a.back.hidden,true);
  a.history.back();assert.equal(a.back.hidden,true);assert.doesNotMatch(a.main.innerHTML,/Hello, Sam|Your Piccino.*Personal information/);
  assert.equal(a.run('Object.keys(state.votes).length'),0);
});

test('details and builder routes keep browser history and private saved choices',async()=>{
  const a=mockApp();await a.signIn();a.link('names');a.link('name-detail?name=seed%3Aamelia');
  assert.match(a.main.innerHTML,/Meaning &amp; origin/);assert.match(a.main.innerHTML,/Amalia/);
  a.link('name-builder?name=seed%3Aamelia');assert.match(a.main.innerHTML,/value="Amelia"/);
  a.run("saveCombination({values:{first:'Amelia',middle:'Rose',surname:'Test'}})");
  assert.match(a.main.innerHTML,/Amelia Rose Test/);assert.equal(a.run('state.combinations.length'),1);
  assert.equal(a.run("state.votes['seed:amelia']"),'love');
  a.clickBack();assert.equal(a.location.hash,'#name-detail?name=seed%3Aamelia');
  a.clickBack();assert.equal(a.location.hash,'#names');
  await a.run('changeSession(null)');assert.equal(a.run('state.combinations.length'),0);assert.equal(a.run('builderDraft'),null);
});
test('search uses selected filters and its text survives visiting a name detail',async()=>{
  const a=mockApp();await a.signIn();a.link('search');
  a.run("searchDraft='amel';searchResults()");assert.match(a.results.innerHTML,/Amelia/);
  a.link('name-detail?name=seed%3Aamelia');a.clickBack();assert.match(a.main.innerHTML,/value="amel"/);
  a.run("state.filters=sanitiseNameFilters({letter:'Z'});searchResults()");assert.match(a.results.innerHTML,/No names found/);
});

test('newly verified account with no cloud workspace starts personal information without inheriting test data',async()=>{
  const a=mockApp(false,true);
  await a.run('changeSession(null)');
  assert.match(a.main.innerHTML,/Create an account/);
  await a.signIn();
  assert.equal(a.location.hash,'#onboarding');
  assert.match(a.main.innerHTML,/STEP 1 OF 3/);
  assert.equal(a.run('state.profile.first'),'');
  assert.equal(a.run('Object.keys(state.votes).length'),0);
  assert.equal(a.run('cloudRevision'),0);
});

test('email link is scrubbed before auth and survives a full-page sign-in return in the same tab',async()=>{
  const code='a'.repeat(64),sessionData=new Map();
  const a=mockApp(true,false,{initialHash:'#invite='+code,sessionData});
  assert.equal(a.location.hash,'#partner');
  await a.run('changeSession(null)');
  assert.match(a.main.innerHTML,/You’re invited to Piccino/);
  assert.doesNotMatch(a.main.innerHTML,new RegExp(code));
  const b=mockApp(true,false,{initialHash:'',sessionData});
  await b.signIn();
  assert.equal(b.location.hash,'#partner');
  assert.match(b.main.innerHTML,/Accept invitation/);
  assert.equal(b.run('pendingPartnerInviteCode()'),code);
  b.run('clearIncomingPartnerInvite(); postSignInRoute()');
  assert.equal(b.location.hash,'#home');
  assert.equal(sessionData.size,0);
});
test('new account reached from email still completes personal information before invitation acceptance',async()=>{
  const code='b'.repeat(64);
  const a=mockApp(false,true,{initialHash:'#invite='+code});
  await a.signIn();
  assert.equal(a.location.hash,'#onboarding');
  assert.match(a.main.innerHTML,/STEP 1 OF 3/);
  a.run('state.profile.onboarded=true;postSignInRoute()');
  assert.equal(a.location.hash,'#partner');
  assert.match(a.main.innerHTML,/Accept invitation/);
  assert.equal(a.run('pendingPartnerInviteCode()'),code);
  assert.equal(a.run('Object.keys(state.votes).length'),0);
});
test('email fragment never authenticates a signed-out visitor',async()=>{
  const a=mockApp(true,false,{initialHash:'#invite='+'c'.repeat(64)});
  await a.run('changeSession(null)');
  assert.equal(a.run('cloudReady()'),false);
  assert.doesNotMatch(a.main.innerHTML,/Accept invitation/);
  assert.match(a.main.innerHTML,/Create an account/);
});

test('pregnancy food art is distinct for every different weekly comparison and shared by Home and tracker',async()=>{
  const a=mockApp();await a.signIn();
  const comparisons=JSON.parse(a.run('JSON.stringify(PREG_SIZES.map(p=>({...p,art:pregnancyArt(p.week)})))'));
  assert.equal(comparisons.length,38);
  const artByName=new Map(),nameByArt=new Map();
  for(const p of comparisons){
    assert.match(p.art,/preg-illustration preg-art-(early|middle|later|final)/);
    if(artByName.has(p.food))assert.equal(artByName.get(p.food),p.art,p.food);
    else{
      assert.equal(nameByArt.has(p.art),false,p.food);
      artByName.set(p.food,p.art);nameByArt.set(p.art,p.food);
    }
  }
  assert.equal(artByName.size,37);
  assert.notEqual(a.run('pregnancyArt(0)'),a.run('pregnancyArt(4)'));
  a.run("state.pregnancyDue=new Date(Date.now()+14*7*86400000).toISOString().slice(0,10);render()");
  const currentWeek=a.run('pregWeek(pregnancyInfo(babyDetails().pregnancyDue))');
  const currentArt=a.run('pregnancyArt('+currentWeek+')');
  assert.ok(a.main.innerHTML.includes(currentArt));
  a.link('pregnancy');
  assert.ok(a.main.innerHTML.includes(currentArt));
  for(const week of [4,5,8,10,15,17,25,26,29,30,32,34,35,36,37]){
    a.run('browsedPregWeek='+week+';render()');
    const food=comparisons.find(p=>p.week===week);
    assert.ok(a.main.innerHTML.includes('<h2>'+food.food+'</h2>'),food.food);
    assert.ok(a.main.innerHTML.includes(food.art),food.food);
  }
  assert.equal(a.run("state.votes['seed:amelia']"),'love');
});
test('shared due date still controls the tracker and image week',async()=>{
  const a=mockApp();await a.signIn();
  a.run("partnerState={connected:true,baby:{babySex:'Unknown',nickname:'Test',pregnancyDue:new Date(Date.now()+20*7*86400000).toISOString().slice(0,10)}};render()");
  const week=a.run('pregWeek(pregnancyInfo(babyDetails().pregnancyDue))');
  assert.ok(a.main.innerHTML.includes(a.run('pregnancyArt('+week+')')));
  a.link('pregnancy');
  assert.match(a.main.innerHTML,/This due date is shared with your partner/);
  assert.ok(a.main.innerHTML.includes(a.run('pregnancyArt('+week+')')));
});

const exampleMatch=(name,you,partner)=>({key:name.toLowerCase(),name,you,partner,category:you==='maybe'||partner==='maybe'?'potential':you==='love'&&partner==='love'?'love':'match',gender:'Girl'});
test('Home replaces the Baby names tile only for unseen definite matches; opening the screen captures exactly those names',async()=>{
  const matches=[exampleMatch('Ruby','like','like'),exampleMatch('Scarlett','love','love'),exampleMatch('Daisy','love','like'),exampleMatch('Jasmine','like','love'),exampleMatch('Sophia','love','like'),exampleMatch('Elodie','like','love'),exampleMatch('MaybeName','like','maybe')];
  let unread=['sophia','elodie'];const writes=[];
  const partnerApi=body=>{
    if(body.action==='matches-seen'){writes.push(body);unread=unread.filter(k=>!body.keys.includes(k))}
    return {connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Girl',nickname:'',surname:'',pregnancyDue:''},matches,shortlist:[],newMatchKeys:[...unread]};
  };
  const a=mockApp(true,false,{partnerApi});await a.signIn();
  assert.match(a.main.innerHTML,/You have 2 new matches!/);
  assert.match(a.main.innerHTML,/class="tile new-match-tile" href="#new-matches"/);
  assert.doesNotMatch(a.main.innerHTML,/<b>Baby names<\/b>/);
  assert.equal(writes.length,0);
  a.link('new-matches');
  assert.match(a.main.innerHTML,/<b>Sophia<\/b>/);
  assert.match(a.main.innerHTML,/<b>Elodie<\/b>/);
  assert.doesNotMatch(a.main.innerHTML,/<b>(Ruby|Scarlett|Daisy|Jasmine|MaybeName)<\/b>/);
  assert.match(a.main.innerHTML,/href="#matches">See all matches/);
  await new Promise(setImmediate);
  assert.deepEqual([...writes[0].keys].sort(),['elodie','sophia']);
  assert.equal(writes[0].connectionId,'family1');
  // Acknowledging while the screen is open must not make the names disappear.
  assert.match(a.main.innerHTML,/<b>Sophia<\/b>/);
  a.link('matches');await new Promise(setImmediate);
  for(const m of matches)assert.ok(a.main.innerHTML.includes('<b>'+m.name+'</b>'),m.name);
  assert.match(a.main.innerHTML,/Potential matches/);
  a.link('home');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/<b>Baby names<\/b>/);
  assert.doesNotMatch(a.main.innerHTML,/See your new matches/);
  matches.push(exampleMatch('AnotherName','like','like'));unread=['anothername'];
  await a.run('refreshPartner(true)');
  assert.match(a.main.innerHTML,/You have 1 new match!/);
  a.link('new-matches');
  assert.match(a.main.innerHTML,/<b>AnotherName<\/b>/);
  assert.doesNotMatch(a.main.innerHTML,/<b>Sophia<\/b>/);
  await new Promise(setImmediate);
  await a.run('changeSession(null)');
  assert.equal(a.run('newMatchVisit'),null);
  assert.doesNotMatch(a.main.innerHTML,/AnotherName|new match!/);
});

test('visiting the full list acknowledges displayed definite matches, not potential or hidden names',async()=>{
  const matches=[exampleMatch('Sophia','love','like'),exampleMatch('MaybeName','love','maybe'),{...exampleMatch('Archie','like','like'),gender:'Boy'}];
  let unread=['sophia','archie'];const writes=[];
  const a=mockApp(true,false,{partnerApi:body=>{
    if(body.action==='matches-seen'){writes.push(body);unread=unread.filter(k=>!body.keys.includes(k))}
    return {connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Girl',nickname:'',surname:'',pregnancyDue:''},matches,shortlist:[],newMatchKeys:unread};
  }});
  await a.signIn();
  assert.match(a.main.innerHTML,/You have 1 new match!/);
  a.link('matches');await new Promise(setImmediate);
  assert.deepEqual([...writes[0].keys],['sophia']);
  assert.match(a.main.innerHTML,/MaybeName/);
  assert.doesNotMatch(a.main.innerHTML,/Archie/);
  a.link('home');await new Promise(setImmediate);
  assert.doesNotMatch(a.main.innerHTML,/See your new matches/);
});

test('memory timeline shows dated entries, ownership, category filtering and private-by-default composer',async()=>{
  const one={id:'a',title:'First scan',caption:'A special morning',category:'scan',date:'2026-11-01',week:18,hasPhoto:false,owned:true,visibility:'private',revision:1};
  const two={id:'b',title:'First kick',caption:'A little moment',category:'milestone',date:'2026-11-02',week:18,hasPhoto:false,owned:false,visibility:'shared',sharedWithCurrent:true,revision:1};
  const a=mockApp(true,false,{memoryApi:()=>({connectionId:'family1',entries:[two,one]}),partnerApi:()=>({connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Unknown',nickname:'',surname:'',pregnancyDue:''},matches:[],shortlist:[],newMatchKeys:[]})});
  await a.signIn();a.link('memories');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/First scan/);assert.match(a.main.innerHTML,/First kick/);assert.match(a.main.innerHTML,/Week 18/);
  assert.match(a.main.innerHTML,/Private · only you/);assert.match(a.main.innerHTML,/Added by your partner · Shared/);
  assert.match(a.main.innerHTML,/href="#memory-edit\?memory=a"/);assert.doesNotMatch(a.main.innerHTML,/href="#memory-edit\?memory=b"/);
  a.run("memoryFilter='scan';render()");
  assert.match(a.main.innerHTML,/First scan/);assert.doesNotMatch(a.main.innerHTML,/First kick/);
  a.link('memory-add');assert.match(a.main.innerHTML,/Add a memory/);assert.match(a.main.innerHTML,/name="visibility" value="private" checked/);assert.match(a.main.innerHTML,/Me and my partner/);
  a.clickBack();assert.equal(a.location.hash,'#memories');
  a.link('memory-edit?memory=a');assert.match(a.main.innerHTML,/value="First scan"/);assert.match(a.main.innerHTML,/data-revision="1"/);
  await a.run('changeSession(null)');
  assert.equal(a.run('memoryStore'),null);assert.equal(a.run('memoryPhotoUrls.size'),0);assert.doesNotMatch(a.main.innerHTML,/First scan|First kick/);
});
test('a guest cannot upload memories; unavailable R2 does not affect other screens',async()=>{
  const a=mockApp(true,false,{memoryApi:()=>{const e=Error('Missing private bucket');e.status=503;throw e}});
  await a.signIn();a.link('memories');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/Private memories are not ready/);
  assert.doesNotMatch(a.main.innerHTML,/href="#memory-add"/);
  a.link('home');assert.match(a.main.innerHTML,/Hello, Sam/);
  await a.run('changeSession(null)');
  a.run("guestEnabled=true;state.profile.onboarded=true;go('memories')");
  assert.match(a.main.innerHTML,/Sign in to add memories/);assert.doesNotMatch(a.main.innerHTML,/id="memory-form"/);
});

test('extended Memories offers journals and letters, full detail pages and chronological filters',async()=>{
  const letter={id:'letter-id',title:'To our little one',caption:'A note',category:'letter',date:'2026-11-01',week:18,hasPhoto:false,photoCount:0,owned:true,visibility:'private',revision:2,storyPreview:'Dear baby…'};
  const scan={id:'scan-id',title:'Our scans',caption:'First trimester',category:'scan',date:'2026-10-01',week:12,hasPhoto:true,photoCount:3,coverPhoto:'primary',owned:false,visibility:'shared',sharedWithCurrent:true,revision:1};
  const other={id:'other-id',title:'A special day',category:'milestone',date:'2026-12-01',week:null,hasPhoto:false,owned:true,visibility:'private',revision:1};
  const details={...letter,story:'Dear baby, this is a full private letter. <safe text>',photos:[]};
  const all=[other,letter,scan],calls=[];
  const a=mockApp(true,false,{memoryApi:body=>{
    calls.push(body);
    return body.action==='detail'?{entry:body.id===letter.id?details:{...scan,photos:['primary','extra-a','extra-b'],story:'Our first scan story'}}:{extended:true,connectionId:'family1',entries:all};
  },partnerApi:()=>({connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Unknown',nickname:'',surname:'',pregnancyDue:''},matches:[],shortlist:[],newMatchKeys:[]})});
  await a.signIn();a.link('memories');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/Write in your journal/);assert.match(a.main.innerHTML,/Write a letter to baby/);
  assert.match(a.main.innerHTML,/3 photos/);assert.match(a.main.innerHTML,/Trimester/);assert.match(a.main.innerHTML,/Pregnancy week/);
  assert.doesNotMatch(a.main.innerHTML,/full private letter/);
  a.run("memoryTrimester='1';render()");
  assert.match(a.main.innerHTML,/Our scans/);assert.doesNotMatch(a.main.innerHTML,/To our little one|A special day/);
  a.run("memoryTrimester='all';memoryWeek='18';render()");
  assert.match(a.main.innerHTML,/To our little one/);assert.doesNotMatch(a.main.innerHTML,/Our scans|A special day/);
  a.link('memory-detail?memory=letter-id');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/Your letter/);assert.match(a.main.innerHTML,/full private letter. &lt;safe text&gt;/);assert.doesNotMatch(a.main.innerHTML,/<safe text>/);
  assert.ok(calls.some(c=>c.action==='detail'&&c.id==='letter-id'));
  a.link('memory-edit?memory=letter-id');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/name="story"/);assert.match(a.main.innerHTML,/full private letter/);assert.match(a.main.innerHTML,/data-remaining="5"/);
  a.link('memory-add?category=journal');assert.match(a.main.innerHTML,/Write in your journal/);assert.match(a.main.innerHTML,/name="story" maxlength="8000"/);assert.match(a.main.innerHTML,/name="visibility" value="private" checked/);
  await a.run('changeSession(null)');assert.equal(a.run('memoryDetail'),null);assert.equal(a.run('memoryPhotoUrls.size'),0);assert.doesNotMatch(a.main.innerHTML,/full private letter/);
});
test('memory detail title is escaped; revoking access removes the story and gallery',async()=>{
  const unsafeTitle='<img src=x onerror=alert(1)>',m={id:'shared-id',title:unsafeTitle,caption:'',category:'scan',date:'2026-11-01',week:18,hasPhoto:true,photoCount:2,coverPhoto:'primary',owned:false,visibility:'shared',sharedWithCurrent:true,revision:1};
  let allowed=true;
  const a=mockApp(true,false,{memoryApi:body=>{
    if(body.action==='detail'){if(!allowed){const e=Error('Denied');e.status=404;throw e}return {entry:{...m,story:'Shared private story',photos:['primary','extra']}}}
    return {extended:true,entries:allowed?[m]:[]};
  }});
  await a.signIn();a.link('memories');await new Promise(setImmediate);a.link('memory-detail?memory=shared-id');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(a.main.innerHTML,/<img src=x onerror=/);
  assert.match(a.main.innerHTML,/Shared private story/);
  assert.equal((a.main.innerHTML.match(/data-memory-photo=/g)||[]).length,2);
  assert.doesNotMatch(a.main.innerHTML,/Edit memory/);
  allowed=false;await a.run('refreshMemoryDetail(true)');
  assert.match(a.main.innerHTML,/no longer accessible/);assert.doesNotMatch(a.main.innerHTML,/Shared private story|data-memory-photo=/);
  assert.equal(a.run('memoryDetail'),null);
});

test('home calendar shows only upcoming events; calendar navigation, ownership and due marker work',async()=>{
  const connection={connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Unknown',nickname:'',surname:'',pregnancyDue:'2027-03-30'},matches:[],shortlist:[],newMatchKeys:[]};
  const a=mockApp(true,false,{partnerApi:()=>connection,calendarApi:()=>({connectionId:'family1',events:[
    {id:'old',title:'Past event',category:'scan',date:'2000-01-01',time:'',location:'',notes:'',visibility:'shared',owned:true,sharedWithCurrent:true,revision:1},
    {id:'own',title:'Next scan',category:'scan',date:'2027-03-20',time:'10:30',location:'Test clinic',notes:'<script>private note</script>',visibility:'private',owned:true,sharedWithCurrent:false,revision:1},
    {id:'partner',title:'Midwife visit',category:'midwife',date:'2027-03-21',time:'',location:'',notes:'Shared note',visibility:'shared',owned:false,sharedWithCurrent:true,revision:1}
  ]})});
  await a.signIn();await new Promise(setImmediate);a.run('render()');
  assert.match(a.main.innerHTML,/Upcoming appointments|Next scan/);assert.doesNotMatch(a.main.innerHTML,/Past event|private note/);
  a.link('calendar?date=2027-03-20');await new Promise(setImmediate);
  assert.match(a.main.innerHTML,/March 2027/);assert.match(a.main.innerHTML,/Next scan/);assert.doesNotMatch(a.main.innerHTML,/<script>private note|Midwife visit/);assert.match(a.main.innerHTML,/&lt;script&gt;private note/);
  a.run("calendarSelected=null;render()");
  assert.match(a.main.innerHTML,/Midwife visit/);assert.match(a.main.innerHTML,/Estimated due date/);assert.match(a.main.innerHTML,/calendar-edit\?event=own/);assert.doesNotMatch(a.main.innerHTML,/calendar-edit\?event=partner/);
  a.run('calendarChangeMonth(1)');assert.match(a.main.innerHTML,/April 2027/);assert.doesNotMatch(a.main.innerHTML,/Midwife visit/);
  assert.equal(a.run("calendarMonthDays('2028-02').dates.length"),29);
  a.link('calendar-add?date=2027-04-12');assert.match(a.main.innerHTML,/value="2027-04-12"/);assert.match(a.main.innerHTML,/value="private" checked/);assert.match(a.main.innerHTML,/Me and my partner/);
  a.link('calendar-edit?event=partner');assert.match(a.main.innerHTML,/no longer available to edit/);
  a.link('calendar-edit?event=own');assert.match(a.main.innerHTML,/value="Next scan"/);
  await a.run('changeSession(null)');assert.equal(a.run('calendarStore'),null);assert.doesNotMatch(a.main.innerHTML,/Next scan|Shared note/);
});

test('calendar clears cached shared details after disconnect, and a missing migration leaves other screens usable',async()=>{
  let connected=true;
  const api=()=>connected?{connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Unknown',nickname:'',surname:'',pregnancyDue:''},matches:[],shortlist:[],newMatchKeys:[]}:{connected:false};
  const a=mockApp(true,false,{partnerApi:api,calendarApi:()=>({connectionId:connected?'family1':null,events:connected?[{id:'test',title:'Shared scan',category:'scan',date:'2027-04-16',time:'10:00',location:'',notes:'Sensitive synthetic note',visibility:'shared',owned:false,sharedWithCurrent:true,revision:1}]:[]})});
  await a.signIn();a.link('calendar?date=2027-04-16');await new Promise(setImmediate);assert.match(a.main.innerHTML,/Sensitive synthetic note/);
  connected=false;await a.run('refreshPartner(true)');await new Promise(setImmediate);
  assert.doesNotMatch(a.main.innerHTML,/Sensitive synthetic note|Shared scan/);
  const b=mockApp(true,false,{calendarApi:()=>{const error=Error('missing migration');error.status=503;throw error}});
  await b.signIn();b.link('calendar');await new Promise(setImmediate);
  assert.match(b.main.innerHTML,/Calendar unavailable|database migration/);
  b.link('names');assert.match(b.main.innerHTML,/Baby names/);
});

test('preparation shows starter/custom lists, section filters, assignment details and exact shopping totals',async()=>{
  const family={connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Unknown',nickname:'',surname:'',pregnancyDue:''},matches:[],shortlist:[],newMatchKeys:[]};
  const item=(overrides={})=>({id:'i1',title:'Test item',section:'Mum',done:false,quantity:1,estimate:null,actual:null,url:'',notes:'',due:'',assignee:'none',revision:1,...overrides});
  const lists=[
    {id:'bag',title:'Hospital bag',kind:'hospital',owned:true,visibility:'shared',sharedWithCurrent:true,revision:1,items:[item({title:'Mum clothes',done:true}),item({id:'i2',title:'Baby clothes',section:'Baby',assignee:'partner'})]},
    {id:'shop',title:'Baby shopping',kind:'shopping',owned:false,visibility:'shared',sharedWithCurrent:true,revision:1,items:[item({title:'Sleepsuits',section:'Clothing',quantity:3,estimate:199,actual:150,done:true,url:'https://example.com/product',notes:'<script>synthetic</script>',due:'2027-02-01',assignee:'me'})]},
    {id:'custom',title:'Our custom list',kind:'custom',owned:true,visibility:'private',sharedWithCurrent:false,revision:1,items:[]}
  ];
  const a=mockApp(true,false,{partnerApi:()=>family,prepApi:b=>b.action==='summary'?{total:3,done:2}:{connectionId:'family1',lists}});
  await a.signIn();await new Promise(setImmediate);a.run('render()');
  assert.match(a.main.innerHTML,/2 of 3 preparations complete/);
  a.link('prepare');await new Promise(setImmediate);assert.match(a.main.innerHTML,/Our custom list/);assert.match(a.main.innerHTML,/Nursery preparation/);assert.match(a.main.innerHTML,/2 of 3 complete/);
  a.link('prep-list?list=bag');await new Promise(setImmediate);assert.match(a.main.innerHTML,/Mum clothes/);assert.match(a.main.innerHTML,/Baby clothes/);assert.match(a.main.innerHTML,/Assigned to your partner/);
  a.run("prepFilter='Mum';render()");assert.match(a.main.innerHTML,/Mum clothes/);assert.doesNotMatch(a.main.innerHTML,/Baby clothes/);
  a.link('prep-list?list=shop');await new Promise(setImmediate);assert.match(a.main.innerHTML,/£5\.97/);assert.match(a.main.innerHTML,/£4\.50/);assert.match(a.main.innerHTML,/Product link/);assert.match(a.main.innerHTML,/calendar\?date=2027-02-01/);assert.match(a.main.innerHTML,/&lt;script&gt;synthetic/);assert.doesNotMatch(a.main.innerHTML,/<script>synthetic/);
  a.link('prep-settings?list=shop');assert.match(a.main.innerHTML,/only its creator can change sharing/);assert.doesNotMatch(a.main.innerHTML,/Remove entire checklist/);
  a.link('prep-item?list=shop&item=i1');assert.match(a.main.innerHTML,/name="quantity"[^>]*value="3"/);assert.match(a.main.innerHTML,/name="estimate"[^>]*value="1\.99"/);assert.match(a.main.innerHTML,/Both of us/);
  a.link('prep-new?kind=custom');assert.match(a.main.innerHTML,/value="private" checked/);assert.match(a.main.innerHTML,/Me and my partner/);
  assert.equal(a.run("prepToPence('1.99')"),199);assert.equal(a.run("prepToPence('0')"),0);assert.equal(a.run("prepToPence('')"),null);assert.throws(()=>a.run("prepToPence('1.999')"));
  assert.equal(a.run("prepSafeURL('javascript:alert(1)')"),'');
  await a.run('changeSession(null)');assert.equal(a.run('prepStore'),null);assert.equal(a.run('prepSummary'),null);assert.doesNotMatch(a.main.innerHTML,/Mum clothes|synthetic/);
});
test('preparation clears shared checklist on disconnection and keeps the rest of Piccino usable on migration failure',async()=>{
  let connected=true;
  const partner=()=>connected?{connected:true,connectionId:'family1',babyRevision:1,baby:{babySex:'Unknown',nickname:'',surname:'',pregnancyDue:''},matches:[],shortlist:[],newMatchKeys:[]}:{connected:false};
  const l={id:'list1',kind:'tasks',title:'Shared tasks',owned:false,visibility:'shared',sharedWithCurrent:true,revision:1,items:[{id:'i1',title:'Shared synthetic task',section:'',done:false,quantity:1,estimate:null,actual:null,url:'',notes:'Test note',due:'',assignee:'none',revision:1}]};
  const a=mockApp(true,false,{partnerApi:partner,prepApi:b=>b.action==='summary'?{total:connected?1:0,done:0}:{connectionId:connected?'family1':null,lists:connected?[l]:[]}});
  await a.signIn();a.link('prep-list?list=list1');await new Promise(setImmediate);assert.match(a.main.innerHTML,/Shared synthetic task/);
  connected=false;await a.run('refreshPartner(true)');await new Promise(setImmediate);assert.doesNotMatch(a.main.innerHTML,/Shared synthetic task|Test note/);
  const b=mockApp(true,false,{prepApi:()=>{const e=Error('missing migration');e.status=503;throw e}});
  await b.signIn();b.link('prepare');await new Promise(setImmediate);assert.match(b.main.innerHTML,/Preparation unavailable|database migration/);
  b.link('calendar');await new Promise(setImmediate);assert.match(b.main.innerHTML,/Our calendar/);
  b.link('memories');await new Promise(setImmediate);assert.match(b.main.innerHTML,/Our memories/);
});
