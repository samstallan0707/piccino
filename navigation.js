'use strict';

// Only entries created by this running app/session count as safe Back targets.
// A direct link, reload or authenticated-session change starts a new history root.
function createPiccinoNavigation({history,location,onChange}) {
  const key='piccinoNavigation';
  let scope,depth=0,lastHash,lastDepth;
  const stamp=()=>({scope,depth});
  const mark=()=>history.replaceState({...history.state,[key]:stamp()},'');
  function reset(page){
    scope=crypto.randomUUID();
    depth=0;
    history.replaceState({...history.state,[key]:stamp()},'',page?'#'+page:location.href);
    lastHash=location.hash;lastDepth=depth;
    if(page)onChange();
  }
  function navigate(page,{replace=false,root=false}={}){
    if(root){reset(page);return}
    const hash='#'+page;
    if(location.hash===hash||(!location.hash&&page==='home'))return;
    if(!replace)depth++;
    history[replace?'replaceState':'pushState']({[key]:stamp()},'',hash);
    lastHash=location.hash;lastDepth=depth;
    onChange();
  }
  function sync(){
    const entry=history.state?.[key];
    // Unknown history entries (e.g. before sign-in or a pasted hash) are roots.
    if(entry?.scope===scope&&Number.isSafeInteger(entry.depth)&&entry.depth>=0)depth=entry.depth;
    else{scope=crypto.randomUUID();depth=0;mark()}
    if(lastHash===location.hash&&lastDepth===depth)return;
    lastHash=location.hash;lastDepth=depth;
    onChange();
  }
  function back(fallback){
    if(depth>0){history.back();return}
    if(fallback)navigate(fallback,{replace:true});
  }
  reset();
  return {navigate,sync,reset,back,canBack:()=>depth>0};
}
