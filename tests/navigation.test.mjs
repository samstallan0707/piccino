import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const source=readFileSync(new URL('../navigation.js',import.meta.url),'utf8');
const create=vm.runInNewContext(source+'\ncreatePiccinoNavigation',{crypto:{randomUUID}});

function browser(start='#home'){
  let index=0,changes=0,nav;
  const entries=[{hash:start,state:null}];
  const location={get hash(){return entries[index].hash},get href(){return 'https://piccino.test/'+entries[index].hash}};
  const fragment=url=>url?.includes('#')?'#'+url.split('#').slice(1).join('#'):url===undefined?location.hash:'';
  const history={
    get state(){return entries[index].state},
    pushState(state,_title,url){const hash=fragment(url);entries.splice(index+1,Infinity,{hash,state});index++},
    replaceState(state,_title,url){entries[index]={hash:fragment(url),state}},
    back(){if(index>0){index--;nav.sync();nav.sync()}},
    forward(){if(index<entries.length-1){index++;nav.sync();nav.sync()}}
  };
  nav=create({history,location,onChange:()=>changes++});
  return {nav,location,history,get changes(){return changes},get length(){return entries.length},get index(){return index}};
}

test('Home → Names → Discover → Filters returns through the exact previous screens',()=>{
  const b=browser();for(const p of ['names','discover','filters'])b.nav.navigate(p);
  assert.equal(b.location.hash,'#filters');assert.equal(b.changes,3);
  for(const p of ['discover','names','home']){assert.equal(b.nav.canBack(),true);b.nav.back();assert.equal(b.location.hash,'#'+p)}
  assert.equal(b.nav.canBack(),false);assert.equal(b.changes,6);
});

test('system Back and Forward follow screen history without duplicate renders',()=>{
  const b=browser();b.nav.navigate('pregnancy');b.nav.navigate('partner');
  b.history.back();assert.equal(b.location.hash,'#pregnancy');assert.equal(b.changes,3);
  b.history.forward();assert.equal(b.location.hash,'#partner');assert.equal(b.changes,4);
  b.history.back();b.nav.navigate('profile');b.history.forward();assert.equal(b.location.hash,'#profile');
});

test('direct links use logical parent fallback without leaving the app',()=>{
  const b=browser('#matches');assert.equal(b.nav.canBack(),false);b.nav.back('names');
  assert.equal(b.location.hash,'#names');assert.equal(b.length,1);
  b.nav.back('home');assert.equal(b.location.hash,'#home');assert.equal(b.length,1);
  b.nav.back();assert.equal(b.changes,2);
});

test('sign-in, onboarding completion and session changes reset in-app history',()=>{
  const b=browser('#account');b.nav.navigate('onboarding');b.nav.navigate('home',{root:true});
  assert.equal(b.nav.canBack(),false);b.nav.back();assert.equal(b.location.hash,'#home');
  b.nav.navigate('profile');b.nav.navigate('partner');b.nav.reset();
  assert.equal(b.nav.canBack(),false);
  b.nav.navigate('home',{root:true});b.nav.navigate('names');b.nav.back();assert.equal(b.location.hash,'#home');
  assert.equal(b.nav.canBack(),false);
  b.history.back();assert.equal(b.nav.canBack(),false);
  b.nav.back('home');assert.equal(b.location.hash,'#home');
});

test('duplicate navigation and ordinary renders do not create history entries',()=>{
  const b=browser();b.nav.navigate('home');b.nav.navigate('names');b.nav.navigate('names');b.nav.sync();b.nav.sync();
  assert.equal(b.length,2);assert.equal(b.changes,1);
});

test('a pasted hash is treated as a new root rather than guessing browser history',()=>{
  const b=browser();b.nav.navigate('names');b.history.pushState(null,'','#partner');b.nav.sync();
  assert.equal(b.nav.canBack(),false);b.nav.back('profile');assert.equal(b.location.hash,'#profile');
});
