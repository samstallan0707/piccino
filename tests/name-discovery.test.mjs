import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {validateState} from '../workspace.mjs';
import {matchesFor} from '../partner.mjs';

const context=vm.createContext({window:{}});
for(const path of ['names.js','rank-history.js','name-tools.js'])vm.runInContext(readFileSync(new URL('../'+path,import.meta.url),'utf8'),context);
const run=code=>vm.runInContext(code,context);
const plain=v=>JSON.parse(JSON.stringify(v));
const data=run('window.PICCINO_NAMES');
const history=run('window.PICCINO_RANK_HISTORY');
const n=(name,gender,boyRank,girlRank)=>({id:'seed:'+name.toLowerCase(),name,gender,boyRank,girlRank});
const legacy=()=>({profile:{first:'Test',role:'Dad',surname:'Example',nickname:'',theme:'auto',babySex:'Unknown',firstBaby:'',onboarded:true},pregnancyDue:'',filters:{gender:'All',letter:'',length:'Any'},votes:{'seed:amelia':'love'},history:[{id:'seed:amelia',previous:null}],custom:[],shortlist:['seed:amelia']});

test('historical ranks cover only existing catalogue spellings and retain the same IDs',()=>{
  assert.equal(data.length,15862);assert.equal(Object.keys(history).length,13177);
  const keys=new Set(data.map(row=>row[0].normalize('NFC').toLowerCase()));
  for(const [name,ranks] of Object.entries(history)){assert.ok(keys.has(name),name);assert.equal(ranks.length,12);assert.ok(ranks.every(v=>Number.isSafeInteger(v)&&v>=0))}
  const olivia=data.find(row=>row[0]==='Olivia');
  assert.equal(olivia[3],1);assert.deepEqual(plain(history.olivia),[0,24,0,8,0,4,0,1,0,2,0,1]);
  const historical=run("historyForName({name:'Olivia',girlRank:1})");
  assert.equal(historical[0].girl,24);assert.equal(historical[0].boy,null);assert.equal(historical[6].year,2024);assert.equal(historical[6].girl,1);
});

test('popularity filters distinguish missing ranks from uncommon published names',()=>{
  assert.equal(run("rankMatches(null,'1000+')"),false);assert.equal(run("rankMatches(null,'Unranked')"),true);
  assert.equal(run("rankMatches(100,'Top100')"),true);assert.equal(run("rankMatches(101,'Top100')"),false);
  assert.equal(run("rankMatches(1000,'501-1000')"),true);assert.equal(run("rankMatches(1001,'1000+')"),true);
  assert.equal(run("rankForName({boyRank:20,girlRank:300},'Girl')"),300);
  assert.equal(run("rankForName({boyRank:20,girlRank:300},'All')"),20);
});
test('sorting keeps unranked names at the end; catalogue order stays intact',()=>{
  context.sample=[n('Zed','Boy',null,null),n('Ada','Girl',null,32),n('Eve','Girl',null,900)];
  assert.deepEqual(plain(run("sortNameCatalogue(sample,'Popular','All').map(x=>x.name)")),['Ada','Eve','Zed']);
  assert.deepEqual(plain(run("sortNameCatalogue(sample,'Unusual','All').map(x=>x.name)")),['Eve','Ada','Zed']);
  assert.deepEqual(plain(run("sortNameCatalogue(sample,'Catalogue','All').map(x=>x.name)")),['Zed','Ada','Eve']);
});
test('accents, letter counts and syllable estimates work without changing name IDs',()=>{
  assert.equal(run("foldName('Élodie')"),'elodie');assert.equal(run("letterCount('Anne-Marie')"),9);
  assert.equal(run("syllableEstimate('Amelia')"),4);assert.equal(run("syllableEstimate('Niamh')"),1);
  assert.equal(run("syllableEstimate('李')"),null);
  assert.equal(run("meetsNameFilters({name:'Amelia',gender:'Girl',girlRank:2},sanitiseNameFilters({gender:'Girl',letter:'a',length:'Medium',popularity:'Top100',syllables:'4+'}),'Girl')"),true);
});
test('similar names are bounded, gender-compatible and do not include the target',()=>{
  context.sample=[n('Amelia','Girl',null,2),n('Amilia','Girl',null,200),n('Amelie','Girl',null,120),n('Amelio','Boy',300,null),n('Noah','Boy',2,null)];
  assert.deepEqual(plain(run("similarNameList(sample[0],sample).map(x=>x.name)")),['Amelie','Amilia']);
});
test('curated meanings are explicitly absent for unverified names; builder formats names',()=>{
  assert.equal(run("Object.keys(NAME_NOTES).length"),20);
  assert.equal(run("referenceNote('A totally unknown name')"),null);
  assert.match(run("referenceNote('Arthur')[1]"),/unresolved/);
  assert.equal(run("fullName({first:' Ada ',middle:' Rose   May ',surname:' Test '})"),'Ada Rose May Test');
  assert.equal(run("nameInitials({first:'Ada',middle:'Rose May',surname:'Test'})"),'ARMT');
});
test('old cloud workspaces migrate on read without losing any original profile or votes',()=>{
  const old=legacy(),next=validateState(old);
  assert.deepEqual(next.profile,old.profile);assert.deepEqual(next.votes,old.votes);assert.deepEqual(next.history,old.history);assert.deepEqual(next.shortlist,old.shortlist);
  assert.deepEqual(next.combinations,[]);assert.equal(next.filters.popularity,'Any');assert.equal(next.filters.syllables,'Any');assert.equal(next.filters.sort,'Catalogue');
});
test('new private combinations and filters survive a validated round trip',()=>{
  const old=legacy();
  old.filters={...old.filters,popularity:'Top100',syllables:'2',sort:'AZ'};
  old.combinations=[{id:'50d41245-f8fa-4086-be61-6c20ec0b513f',first:'Amelia',middle:'Rose',surname:'Example'}];
  const next=validateState(old);assert.deepEqual(next,old);assert.deepEqual(validateState(JSON.parse(JSON.stringify(next))),next);
  const partner=legacy();partner.votes={'seed:amelia':'like'};
  const matched=matchesFor(JSON.stringify(next),JSON.stringify(partner));
  assert.equal(matched.length,1);assert.ok(!JSON.stringify(matched).includes('Rose'));assert.ok(!JSON.stringify(matched).includes('Example'));
});
test('malformed or oversized private fields are rejected rather than stored',()=>{
  const old=legacy();assert.throws(()=>validateState({...old,filters:{...old.filters,popularity:'wrong'}}),/Invalid filters/);
  assert.throws(()=>validateState({...old,combinations:[{id:'bad',first:'Ada',middle:'',surname:''}]}),/Invalid name combinations/);
  assert.throws(()=>validateState({...old,combinations:null}),/Invalid name combinations/);
  assert.throws(()=>validateState({...old,combinations:Array(101).fill({})}),/Invalid name combinations/);
});
test('all discovery scripts are included in the service worker and Cloudflare allowlist',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8'),ignore=readFileSync(new URL('../.assetsignore',import.meta.url),'utf8');
  for(const name of ['name-tools.js','rank-history.js','discovery-ui.js']){assert.ok(html.includes('src="./'+name+'"'));assert.ok(sw.includes("'./"+name+"'"));assert.ok(ignore.includes('!/'+name))}
});
