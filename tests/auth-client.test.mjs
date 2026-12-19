import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../auth-client.js',import.meta.url),'utf8');
const normalise=value=>JSON.parse(JSON.stringify(value));
async function setup({returning=false,active=false}={}){
  const events=[],timers=new Map(),windowEvents={},documentEvents={},calls=[],fetches=[];
  let count=0,notify;
  const identity={userId:'new-user',sessionId:'verified-session'};
  const user={id:identity.userId};
  const session={id:identity.sessionId,status:'active',user,getToken:async()=> 'session-token'};
  const Clerk={user:active?user:null,session:active?session:null,
    async load(options){calls.push(['load',normalise(options)])},
    addListener(fn){notify=fn;fn({user:this.user,session:this.session})},
    openSignUp(options){calls.push(['signup',normalise(options)])},
    openSignIn(options){calls.push(['signin',normalise(options)])},
    signOut(options){calls.push(['signout',normalise(options)]);this.user=null;this.session=null;notify({user:null,session:null});return Promise.resolve()}
  };
  const location={origin:'https://piccino.test',pathname:'/',hash:'',search:returning?'?auth=complete':''};
  const history={state:{navigation:true},replaceState(state,_title,url){calls.push(['replace',state,url]);location.search=''}};
  const document={hidden:false,head:{appendChild(s){s.onload()}},createElement:()=>({setAttribute(){}}),
    addEventListener(type,fn){documentEvents[type]=fn}};
  const sandbox={Clerk,location,history,document,queueMicrotask,
    addEventListener(type,fn){windowEvents[type]=fn},
    setInterval(fn){const id=++count;timers.set(id,fn);return id},clearInterval(id){timers.delete(id)},
    setTimeout:()=>++count,clearTimeout(){},
    fetch:async(url,options)=>{fetches.push([url,options]);return {ok:true,json:async()=>url==='/api/auth-config'?{publishableKey:'pk_test_mock',frontendHost:'sample.clerk.accounts.dev',mode:'test'}:{revision:0,data:null}}}
  };
  sandbox.window=sandbox;
  vm.runInNewContext(source,sandbox);
  const auth=sandbox.PiccinoAuth;
  await auth.init(id=>events.push(normalise(id)));
  return {auth,Clerk,identity,user,session,location,events,calls,timers,fetches,
    notify:()=>notify({user:Clerk.user,session:Clerk.session}),
    tick:()=>[...timers.values()].forEach(fn=>fn()),
    wake:()=>windowEvents.focus(),
    visible:()=>documentEvents.visibilitychange()};
}
test('sign-up and sign-in force the same full-document callback, including switching modal modes',async()=>{
  const a=await setup();const url='https://piccino.test/?auth=complete';
  assert.equal(a.calls[0][1].signUpForceRedirectUrl,url);
  assert.equal(a.calls[0][1].signInForceRedirectUrl,url);
  a.auth.signUp();a.auth.signIn();
  assert.deepEqual(a.calls[1],['signup',{forceRedirectUrl:url,signInForceRedirectUrl:url}]);
  assert.deepEqual(a.calls[2],['signin',{forceRedirectUrl:url,signUpForceRedirectUrl:url}]);
  assert.deepEqual(a.events,[null]);
});
test('verification notification waits for a coherent active session and missing events are recovered',async()=>{
  const a=await setup();a.auth.signUp();
  a.Clerk.session={...a.session,status:'pending'};a.Clerk.user=a.user;a.notify();await Promise.resolve();
  assert.deepEqual(a.events,[null]);
  a.Clerk.session=a.session;a.Clerk.user=null;a.notify();await Promise.resolve();
  assert.deepEqual(a.events,[null]);
  a.Clerk.user=a.user;a.tick();
  assert.deepEqual(a.events,[null,a.identity]);
  assert.equal(a.timers.size,0);
  a.notify();a.wake();a.visible();await Promise.resolve();
  assert.deepEqual(a.events,[null,a.identity]);
  const cloud=await a.auth.request(a.identity,{action:'read'});
  assert.deepEqual(cloud,{revision:0,data:null});
  assert.equal(a.fetches.at(-1)[1].headers.Authorization,'Bearer session-token');
  await a.auth.signOut();assert.deepEqual(a.events,[null,a.identity,null]);
  await assert.rejects(a.auth.request(a.identity,{action:'read'}),/Session changed/);
});
test('return URL restores an active session; a bare return URL never signs anyone in',async()=>{
  const a=await setup({returning:true,active:true});
  assert.deepEqual(a.events,[a.identity]);
  assert.equal(a.location.search,'');
  assert.equal(a.timers.size,0);
  const guest=await setup({returning:true});
  assert.deepEqual(guest.events,[null]);
  assert.equal(guest.location.search,'');
  assert.equal(guest.auth.session(),null);
  await assert.rejects(guest.auth.request(guest.identity,{action:'read'}),/Session changed/);
  guest.Clerk.user=guest.user;guest.Clerk.session=guest.session;guest.wake();
  assert.deepEqual(guest.events,[null,guest.identity]);
});

test('calendar requests use authenticated same-origin POST and are never cached',async()=>{
  const a=await setup({active:true});
  await a.auth.request(a.identity,{action:'list'},'calendar');
  const [url,options]=a.fetches.at(-1);
  assert.equal(url,'/api/calendar');assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer session-token');assert.equal(options.cache,'no-store');assert.equal(options.credentials,'same-origin');assert.deepEqual(JSON.parse(options.body),{action:'list'});
});

test('preparation requests are authenticated same-origin POSTs and not cached',async()=>{
  const a=await setup({active:true});
  await a.auth.request(a.identity,{action:'summary'},'preparation');
  const [url,options]=a.fetches.at(-1);
  assert.equal(url,'/api/preparation');assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer session-token');assert.equal(options.cache,'no-store');assert.equal(options.credentials,'same-origin');assert.deepEqual(JSON.parse(options.body),{action:'summary'});
});
