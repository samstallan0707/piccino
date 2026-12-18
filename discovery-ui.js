'use strict';

// Browser UI for discovery. The private workspace is the sole persistence layer.
let searchDraft='',searchLimit=50,builderDraft=null,builderContext='';
function resetDiscoveryUI(){searchDraft='';searchLimit=50;builderDraft=null;builderContext=''}
function discoverySex(){return ['Girl','Boy'].includes(state.filters.gender)?state.filters.gender:['Girl','Boy'].includes(babyDetails().babySex)?babyDetails().babySex:'All'}
function formatOptions(options,current){return options.map(([key,label])=>opt(key,label,current)).join('')}
function activeFiltersLabel(){
  const f=state.filters;
  const labels=[];
  if(f.gender!=='All')labels.push(f.gender);
  if(f.letter)labels.push('Starts '+f.letter.toUpperCase());
  if(f.length!=='Any')labels.push(f.length);
  if(f.popularity!=='Any')labels.push(POPULARITY_OPTIONS.find(([v])=>v===f.popularity)?.[1]);
  if(f.syllables!=='Any')labels.push(SYLLABLE_OPTIONS.find(([v])=>v===f.syllables)?.[1]);
  if(f.sort!=='Catalogue')labels.push(SORT_OPTIONS.find(([v])=>v===f.sort)?.[1]);
  return labels.filter(Boolean).join(' · ')||'All eligible names';
}
function nameRoute(id){return '#name-detail?name='+encodeURIComponent(id)}
function builderRoute(id){return '#name-builder'+(id?'?name='+encodeURIComponent(id):'')}
function routeName(){const i=location.hash.indexOf('?');return i<0?'':new URLSearchParams(location.hash.slice(i+1)).get('name')||''}
function nameMeta(n){const s=syllableEstimate(n.name);return letterCount(n.name)+' letters'+(s?' · ~'+s+' syllable'+(s===1?'':'s'):'')}
function addNameButton(n){return '<button type="button" data-action="add" data-id="'+esc(n.id)+'" '+(state.shortlist.includes(n.id)?'disabled':'')+'>'+(state.shortlist.includes(n.id)?'Saved':'☆ Add')+'</button>'}
function historicalRows(n){
  const canonical=seedById.get('seed:'+nameKey(n.name))||n;
  return historyForName(canonical);
}
function popularityTable(n){
  const rows=historicalRows(n),show=rows.some(r=>r.boy||r.girl);
  if(!show)return '<p class="sub">No published ranks are available for this spelling in the selected years.</p>';
  const rank=r=>r?'#'+r.toLocaleString('en-GB'):'—';
  return '<table class="rank-table"><caption>England &amp; Wales · selected years</caption><thead><tr><th scope="col">Year</th><th scope="col">Boys</th><th scope="col">Girls</th></tr></thead><tbody>'+rows.map(r=>'<tr'+(r.year===2024?' class="rank-current"':'')+'><th scope="row">'+r.year+'</th><td>'+rank(r.boy)+'</td><td>'+rank(r.girl)+'</td></tr>').join('')+'</tbody></table><p class="sub">Rank 1 is most popular. A dash means no rank was published, not zero births. <a class="inline-link" href="https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/datasets/babynamesinenglandandwalesfrom1996" target="_blank" rel="noopener noreferrer">ONS source ↗</a></p>';
}
function nameDetail(){
  const n=get(routeName());
  if(!n||!allowedGender(n.gender))return '<div class="stack">'+title('Name details','This name is not available in your current baby profile.')+'<a class="primary" href="#search">Search names</a></div>';
  const note=referenceNote(n.name),similar=similarNameList(n,all().filter(x=>allowedGender(x.gender)));
  return '<div class="stack"><section class="panel detail-hero stack"><span class="chip">'+esc(n.gender)+' name</span><h1>'+esc(n.name)+'</h1><p class="sub">'+esc(nameMeta(n))+'</p>'+(babyDetails().surname?'<h2>'+esc(n.name+' '+babyDetails().surname)+'</h2>':'')+'<div class="row detail-actions">'+addNameButton(n)+'<a class="primary" href="'+esc(builderRoute(n.id))+'">Try full name</a></div></section><section class="panel stack"><h2>Meaning &amp; origin</h2>'+(note?'<h3>'+esc(note[0])+'</h3><p>'+esc(note[1])+'</p><a class="inline-link" href="https://www.behindthename.com/name/'+esc(note[2])+'" target="_blank" rel="noopener noreferrer">Reference: Behind the Name ↗</a>':'<p class="sub">A meaning and origin have not yet been verified for this spelling.</p>')+'</section><section class="panel stack"><h2>Popularity over time</h2>'+popularityTable(n)+'</section><section class="panel stack"><h2>Similar spellings</h2>'+(similar.length?'<div class="similar-grid">'+similar.map(x=>'<a class="secondary" href="'+esc(nameRoute(x.id))+'">'+esc(x.name)+'</a>').join('')+'</div>':'<p class="sub">No close spellings found in the current catalogue.</p>')+'<p class="sub">Suggestions use spelling similarity, not confirmed linguistic relationships or pronunciation.</p></section><section class="panel stack"><h3>Your private rating</h3><div class="actions detail-votes">'+Object.keys(labels).map(v=>'<button type="button" class="vote'+(state.votes[n.id]===v?' selected-vote':'')+'" data-detail-vote="'+v+'" data-id="'+esc(n.id)+'" aria-pressed="'+(state.votes[n.id]===v)+'"><span class="bubble">'+symbols[v]+'</span>'+labels[v]+'</button>').join('')+'</div></section></div>';
}
function discoveryFilterForm(){
  const f=state.filters;const from=new URLSearchParams(location.hash.includes('?')?location.hash.split('?')[1]:'').get('from')==='search'?'search':'discover';
  return '<div class="stack">'+title('Filter names','Find names that suit your style.')+'<form id="filters" class="panel filters"><input type="hidden" name="from" value="'+from+'"><label class="field full">Gender<select name="gender">'+genderOptions().map(x=>opt(x,x,f.gender)).join('')+'</select></label><label class="field">Starting letter<input name="letter" maxlength="1" value="'+esc(f.letter)+'" placeholder="Any"></label><label class="field">Name length<select name="length">'+formatOptions([['Any','Any length'],['Short','Short · 1–4 letters'],['Medium','Medium · 5–7 letters'],['Long','Long · 8+ letters']],f.length)+'</select></label><label class="field full">Popularity · 2024<select name="popularity">'+formatOptions(POPULARITY_OPTIONS,f.popularity)+'</select></label><label class="field full">Estimated syllables<select name="syllables">'+formatOptions(SYLLABLE_OPTIONS,f.syllables)+'</select></label><label class="field full">Sort by<select name="sort">'+formatOptions(SORT_OPTIONS,f.sort)+'</select></label><p class="sub full">Popularity uses ONS England &amp; Wales ranks (gender/baby sex when specified; otherwise the better of the published ranks). Syllables are spelling-based estimates and may differ from your pronunciation.</p><button class="primary full">Apply filters</button><button class="secondary full" type="button" data-action="reset-filters">Reset filters</button></form></div>';
}
function builderFavourites(){
  const ids=[...state.shortlist,...Object.keys(state.votes).filter(id=>['love','like'].includes(state.votes[id]))];
  return [...new Set(ids)].map(get).filter(n=>n&&allowedGender(n.gender)).slice(0,80);
}
function normaliseCombination(d){const clean=(x,max)=>String(x??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().replace(/\s+/g,' ').slice(0,max);return {first:clean(d.first,60),middle:clean(d.middle,120),surname:clean(d.surname,60)}}
function getBuilderDraft(){
  const key=routeName(),n=key?get(key):null;
  if(!builderDraft||builderContext!==key){builderContext=key;builderDraft={first:n&&allowedGender(n.gender)?n.name:'',middle:'',surname:babyDetails().surname||''}}
  return builderDraft;
}
function builderPage(){
  const d=getBuilderDraft(),fav=builderFavourites(),pick=(field,label)=>fav.length?'<label class="field">'+label+'<select data-builder-pick="'+field+'"><option value="">Choose a favourite…</option>'+fav.map(n=>'<option value="'+esc(n.id)+'">'+esc(n.name)+'</option>').join('')+'</select></label>':'';
  const saved=state.combinations||[];
  return '<div class="stack">'+title('Full name builder','Try first and middle names with your baby’s surname.')+'<section class="name-preview panel stack"><span class="preg-kicker">FULL NAME PREVIEW</span><h2 id="full-name-preview">'+esc(fullName(d)||'Your baby’s name')+'</h2><p class="sub" id="full-name-initials">'+(fullName(d)?'Initials: '+esc(nameInitials(d)):'Start typing to preview a combination')+'</p></section><form id="name-builder-form" class="panel stack"><label class="field">First name<input name="first" maxlength="60" required value="'+esc(d.first)+'" placeholder="First name"></label>'+pick('first','Use a favourite first name')+'<label class="field">Middle name(s)<input name="middle" maxlength="120" value="'+esc(d.middle)+'" placeholder="Optional"></label>'+pick('middle','Use a favourite middle name')+'<label class="field">Surname<input name="surname" maxlength="60" value="'+esc(d.surname)+'" placeholder="Optional"></label><p class="sub">Trying a surname here does not change your baby profile. Saved combinations are private to your account.</p><button class="primary">Save combination</button><button type="button" class="secondary" data-action="clear-builder">Start again</button></form><section class="stack"><h2>My saved combinations</h2>'+(saved.length?saved.map(c=>'<div class="listitem combination-row"><div class="details"><b>'+esc(fullName(c))+'</b><div class="sub">Initials: '+esc(nameInitials(c))+'</div></div><button type="button" data-action="load-combination" data-id="'+esc(c.id)+'">Try</button><button type="button" data-action="remove-combination" data-id="'+esc(c.id)+'" aria-label="Remove '+esc(fullName(c))+'">×</button></div>').join(''):'<div class="panel empty">No combinations saved yet.</div>')+'</section><a class="secondary" href="#shortlist">My private shortlist</a></div>';
}
function updateBuilder(form){
  const e=form.elements;builderDraft={first:e.first.value,middle:e.middle.value,surname:e.surname.value};
  const full=fullName(builderDraft);document.getElementById('full-name-preview').textContent=full||'Your baby’s name';
  document.getElementById('full-name-initials').textContent=full?'Initials: '+nameInitials(builderDraft):'Start typing to preview a combination';
}
function saveCombination(form){
  const d=normaliseCombination(Object.fromEntries(new FormData(form)));
  if(!d.first){toast('Enter a first name.');return}
  const key=fullName(d).normalize('NFC').toLowerCase();
  if(state.combinations.some(c=>fullName(c).normalize('NFC').toLowerCase()===key)){toast('This combination is already saved.');return}
  if(state.combinations.length>=100){toast('Remove a saved combination before adding another.');return}
  state.combinations.push({id:crypto.randomUUID(),...d});builderDraft=d;save();render();toast('Combination added to your private list');
}
