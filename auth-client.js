'use strict';
// Clerk integration shared by all main-app routes. Session tokens are never persisted by Piccino.
window.PiccinoAuth=(function(){
  let clerk=null,sessionListener=null,lastIdentity,watchTimer=null;
  // A distinct document URL avoids conflicts between Clerk's modal router and
  // Piccino's hash-based screen navigation. No account data is encoded in it.
  const returnUrl=()=>location.origin+'/?auth=complete';
  function stopWatching(){if(watchTimer!==null){clearInterval(watchTimer);watchTimer=null}}
  function reconcile(){
    const identity=session();
    if(identity)stopWatching();
    const key=identity?identity.userId+':'+identity.sessionId:null;
    if(key===lastIdentity)return;
    lastIdentity=key;
    sessionListener?.(identity);
  }
  function watchForSession(){
    stopWatching();
    // Also catch an SDK update that arrives after its resource notification.
    // This only inspects Clerk's current active session; it makes no API calls.
    let remaining=240;
    watchTimer=setInterval(()=>{
      reconcile();
      if(--remaining<=0)stopWatching();
    },1000);
    reconcile();
  }
  function openAuth(kind){
    const url=returnUrl();
    const options={forceRedirectUrl:url};
    if(kind==='signUp')options.signInForceRedirectUrl=url;
    else options.signUpForceRedirectUrl=url;
    watchForSession();
    try{return kind==='signUp'?clerk.openSignUp(options):clerk.openSignIn(options)}
    catch(error){stopWatching();throw error}
  }
  function loadScript(url,key){
    return new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src=url;s.async=true;s.crossOrigin='anonymous';
      if(key)s.setAttribute('data-clerk-publishable-key',key);
      const timer=setTimeout(()=>reject(Error('timeout')),20000);
      s.onload=()=>{clearTimeout(timer);resolve()};
      s.onerror=()=>{clearTimeout(timer);reject(Error('script'))};
      document.head.appendChild(s);
    });
  }
  async function init(listener){
    const response=await fetch('/api/auth-config',{cache:'no-store',credentials:'same-origin'});
    if(!response.ok)throw Error('config');
    const {publishableKey,frontendHost,mode}=await response.json();
    if(mode!=='test'||typeof publishableKey!=='string'||!publishableKey.startsWith('pk_test_')||typeof frontendHost!=='string'||!/^[a-z0-9-]+\.clerk\.accounts\.dev$/.test(frontendHost))throw Error('config');
    const base='https://'+frontendHost;
    await Promise.all([loadScript(base+'/npm/@clerk/ui@1/dist/ui.browser.js'),loadScript(base+'/npm/@clerk/clerk-js@6/dist/clerk.browser.js',publishableKey)]);
    const instance=window.Clerk;
    const url=returnUrl();
    await instance.load({ui:{ClerkUI:window.__internal_ClerkUICtor},signInForceRedirectUrl:url,signUpForceRedirectUrl:url});
    clerk=instance;
    sessionListener=listener;
    clerk.addListener(()=>{reconcile();queueMicrotask(reconcile)});
    window.addEventListener('focus',reconcile);
    window.addEventListener('pageshow',reconcile);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconcile()});
    // Clean only our exact return marker, after Clerk has consumed its own
    // callback parameters. A URL marker never grants access to an account.
    const returning=location.search==='?auth=complete';
    if(returning){
      try{window.history.replaceState(window.history.state,'',location.pathname+location.hash)}catch{}
      watchForSession();
    }
    reconcile();
  }
  function session(){
    const active=clerk?.session,user=clerk?.user;
    if(!active?.id||!user?.id||active.status!=='active'||active.user?.id!==user.id)return null;
    return {userId:user.id,sessionId:active.id};
  }
  function same(identity){const s=session();return !!s&&s.userId===identity?.userId&&s.sessionId===identity?.sessionId}
  async function request(identity,body,endpoint='workspace'){
    if(!same(identity))throw Error('Session changed');
    const token=await clerk.session.getToken();
    if(!token||!same(identity))throw Error('Session changed');
    const multipart=typeof FormData!=='undefined'&&body instanceof FormData;
    const path=endpoint==='preparation'?'/api/preparation':endpoint==='calendar'?'/api/calendar':endpoint==='memories'?'/api/memories':endpoint==='partner'?'/api/partner':'/api/workspace';
    const response=await fetch(path,{method:'POST',headers:{Authorization:'Bearer '+token,...(multipart?{}:{'Content-Type':'application/json'})},body:multipart?body:JSON.stringify(body),cache:'no-store',credentials:'same-origin'});
    const data=response.ok&&endpoint==='memories'&&body.action==='photo'?await response.blob():await response.json();
    if(!same(identity))throw Error('Session changed');
    if(!response.ok){const error=Error('Cloud request failed');error.status=response.status;error.detail=typeof data.error==='string'?data.error:'';throw error}
    return data;
  }
  return {init,same,request,session,available:()=>!!clerk,
    signIn:()=>openAuth('signIn'),
    signUp:()=>openAuth('signUp'),
    manage:()=>clerk.openUserProfile(),
    signOut:()=>{stopWatching();return clerk.signOut({redirectUrl:location.origin+'/#account'})}};
})();

