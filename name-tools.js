'use strict';

// These helpers never change catalogue IDs or write any votes.
const POPULARITY_OPTIONS=[['Any','Any popularity'],['Top100','Top 100'],['101-500','101–500'],['501-1000','501–1,000'],['1000+','Outside top 1,000'],['Unranked','No published 2024 rank']];
const SYLLABLE_OPTIONS=[['Any','Any syllable count'],['1','1 syllable'],['2','2 syllables'],['3','3 syllables'],['4+','4 or more syllables']];
const SORT_OPTIONS=[['Catalogue','Catalogue order'],['Popular','Most popular first'],['Unusual','Least common published first'],['AZ','A–Z']];
const DEFAULT_NAME_FILTERS={gender:'All',letter:'',length:'Any',popularity:'Any',syllables:'Any',sort:'Catalogue'};
const optionHas=(options,value)=>options.some(([key])=>key===value);
function sanitiseNameFilters(f){
  f=f||{};
  return {gender:['All','Girl','Boy','Unisex'].includes(f.gender)?f.gender:'All',letter:typeof f.letter==='string'?f.letter.trim().slice(0,1):'',length:['Any','Short','Medium','Long'].includes(f.length)?f.length:'Any',popularity:optionHas(POPULARITY_OPTIONS,f.popularity)?f.popularity:'Any',syllables:optionHas(SYLLABLE_OPTIONS,f.syllables)?f.syllables:'Any',sort:optionHas(SORT_OPTIONS,f.sort)?f.sort:'Catalogue'};
}
const foldName=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const letterCount=s=>Array.from(s.normalize('NFC')).filter(c=>/\p{L}/u.test(c)).length;
const syllableOverrides={amelia:4,olivia:4,lia:2,mia:2,leo:2,theo:2,theodore:3,isla:2,noah:2,liam:2,freya:2,george:1,grace:1,james:1,rose:1,alice:2,florence:2,scarlett:2,siobhan:2,niamh:1,aoife:2,eoin:1,saoirse:2,ciaran:2,ciarán:2,aria:3,elijah:3,isaiah:3,zoe:2,chloe:2,phoebe:2,jorge:2,esther:2,beatrice:3,muhammad:3,aurora:3,matilda:3,celeste:2};
function syllableEstimate(name){
  const key=foldName(name).trim();
  if(Object.hasOwn(syllableOverrides,key))return syllableOverrides[key];
  // An English-spelling approximation, not a pronunciation dictionary.
  const words=key.split(/[\s'’\-]+/).filter(Boolean);
  if(!words.length||words.some(w=>!/^[a-z]+$/.test(w)))return null;
  let total=0;
  for(const w of words){
    const groups=w.match(/[aeiouy]+/g);
    if(!groups)return null;
    let count=groups.length;
    if(count>1&&/e$/.test(w)&&!/[aeiouy]e$/.test(w)&&!/[bcdfghjklmnpqrstvwxyz]le$/.test(w))count--;
    total+=Math.max(1,count);
  }
  return total;
}
function rankForName(n,sex){
  const clean=r=>Number.isSafeInteger(r)&&r>0?r:null;
  const b=clean(n.boyRank),g=clean(n.girlRank);
  if(sex==='Boy')return b;if(sex==='Girl')return g;
  return b!==null&&g!==null?Math.min(b,g):b??g;
}
function rankMatches(rank,filter){
  if(filter==='Any')return true;if(filter==='Unranked')return rank===null;if(rank===null)return false;
  return filter==='Top100'?rank<=100:filter==='101-500'?rank>100&&rank<=500:filter==='501-1000'?rank>500&&rank<=1000:filter==='1000+'?rank>1000:false;
}
function meetsNameFilters(n,f,sex){
  if(f.gender!=='All'&&n.gender!==f.gender)return false;
  if(f.letter&&!foldName(n.name).startsWith(foldName(f.letter)))return false;
  if(f.length!=='Any'){const l=letterCount(n.name);if(f.length==='Short'?l>4:f.length==='Medium'?l<5||l>7:l<8)return false}
  if(!rankMatches(rankForName(n,sex),f.popularity))return false;
  if(f.syllables!=='Any'){const s=syllableEstimate(n.name);if(s===null||(f.syllables==='4+'?s<4:s!==Number(f.syllables)))return false}
  return true;
}
function sortNameCatalogue(list,sort,sex){
  if(sort==='Catalogue')return list;
  const collator=new Intl.Collator('en-GB',{sensitivity:'base'});
  return [...list].sort((a,b)=>{
    if(sort==='AZ')return collator.compare(a.name,b.name);
    const x=rankForName(a,sex),y=rankForName(b,sex);
    if(x===null&&y!==null)return 1;if(y===null&&x!==null)return -1;
    return (x===null?0:sort==='Popular'?x-y:y-x)||collator.compare(a.name,b.name);
  });
}
function editDistance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(a[i-1]!==b[j-1]));row=next}
  return row[b.length];
}
function similarNameList(target,catalogue,limit=8){
  const a=foldName(target.name).replace(/[^\p{L}]/gu,'');if(!a)return [];
  const max=a.length<=4?1:2;
  const seen=new Set([target.id]);
  return catalogue.flatMap(n=>{
    if(seen.has(n.id)||n.gender!==target.gender&&target.gender!=='Unisex'&&n.gender!=='Unisex')return [];
    const b=foldName(n.name).replace(/[^\p{L}]/gu,'');if(!b||Math.abs(a.length-b.length)>max)return [];
    const d=editDistance(a,b);
    if(d>max||(d===max&&a[0]!==b[0]&&a.slice(-2)!==b.slice(-2)))return [];
    seen.add(n.id);return [{n,d,rank:rankForName(n,'All')??Infinity}];
  }).sort((x,y)=>x.d-y.d||x.rank-y.rank||x.n.name.localeCompare(y.n.name,'en-GB')).slice(0,limit).map(x=>x.n);
}
const HISTORY_YEARS=[1996,2000,2005,2010,2015,2020,2024];
function historyForName(n){
  const source=window.PICCINO_RANK_HISTORY||{},k=n.name.normalize('NFC').toLowerCase();
  // Custom variants can deliberately refer to an actually published spelling.
  const known=Object.hasOwn(source,k)?source[k]:[];
  return HISTORY_YEARS.map((year,i)=>({year,boy:i===6?rankForName(n,'Boy'):known[i*2]||null,girl:i===6?rankForName(n,'Girl'):known[i*2+1]||null}));
}
// Curated, paraphrased reference notes. Distinct usages and disputed roots are qualified.
const NAME_NOTES={
  amelia:['English and European','A form of Amalia, distinct in origin from Emilia.','amelia'],
  oliver:['Old French; uncertain root','Olivier may be connected with the Latin word for the olive tree.','oliver'],
  isla:['Scottish','A feminine form of Islay; also resembles the Spanish word for island.','isla'],
  olivia:['Literary; possible Latin root','May be related to olive, Oliva or Oliver; Shakespeare used this spelling.','olivia'],
  noah:['Hebrew (masculine usage)','The biblical masculine name is associated with rest. Other usages may differ.','noah-1'],
  arthur:['Uncertain; possible Celtic roots','Proposed roots include bear and man or king; the etymology is unresolved.','arthur'],
  leo:['Latin','Lion.','leo'],
  george:['Greek','From a word for someone who cultivates the land.','george'],
  muhammad:['Arabic','From a root relating to praise; someone worthy of praise.','muhammad'],
  daisy:['English','The flower name, historically connected with day and eye in Old English.','daisy'],
  scarlett:['English surname','Originally an occupational surname linked to making or selling scarlet cloth.','scarlett'],
  mia:['European; several usages','Often a shortened form of Maria; it also coincides with the Italian possessive word for mine.','mia'],
  grace:['English; Latin root','An English virtue name from Latin gratia.','grace'],
  ivy:['English','The climbing plant, named from Old English ifig.','ivy'],
  lily:['English; Latin root','A flower name ultimately connected to Latin lilium.','lily'],
  freya:['Old Norse','From Freyja, a title meaning lady and a goddess in Norse mythology.','freya'],
  henry:['Germanic','From elements referring to home and ruler.','henry'],
  theodore:['Greek','Combines elements for deity and gift.','theodore'],
  freddie:['English','A familiar form of Frederick or Freda.','freddie'],
  florence:['Latin; also a place name','From Florentius or Florentia, associated with flourishing.','florence']
};
function referenceNote(name){const k=name.normalize('NFC').toLowerCase();return Object.hasOwn(NAME_NOTES,k)?NAME_NOTES[k]:null}
function fullName(parts){return [parts.first,parts.middle,parts.surname].map(s=>String(s??'').trim().replace(/\s+/g,' ')).filter(Boolean).join(' ')}
function nameInitials(parts){return fullName(parts).split(/\s+/).map(w=>Array.from(w)[0]||'').join('').toUpperCase()}
