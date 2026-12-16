'use strict';
// Clerk integration shared by all main-app routes. Session tokens are never persisted by Piccino.
window.PiccinoAuth=(function(){
  let clerk=null;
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
    await instance.load({ui:{ClerkUI:window.__internal_ClerkUICtor}});
    clerk=instance;
    clerk.addListener(()=>listener(session()));
    listener(session());
  }
  function session(){return clerk?.user&&clerk?.session?{userId:clerk.user.id,sessionId:clerk.session.id}:null}
  function same(identity){const s=session();return !!s&&s.userId===identity?.userId&&s.sessionId===identity?.sessionId}
  async function request(identity,body,endpoint='workspace'){
    if(!same(identity))throw Error('Session changed');
    const token=await clerk.session.getToken();
    if(!token||!same(identity))throw Error('Session changed');
    const response=await fetch(endpoint==='partner'?'/api/partner':'/api/workspace',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'same-origin'});
    const data=await response.json();
    if(!same(identity))throw Error('Session changed');
    if(!response.ok){const error=Error('Cloud request failed');error.status=response.status;error.detail=typeof data.error==='string'?data.error:'';throw error}
    return data;
  }
  const returnUrl=()=>location.origin+'/#home';
  return {init,same,request,session,available:()=>!!clerk,
    signIn:()=>clerk.openSignIn({fallbackRedirectUrl:returnUrl(),signUpFallbackRedirectUrl:returnUrl()}),
    signUp:()=>clerk.openSignUp({fallbackRedirectUrl:returnUrl(),signInFallbackRedirectUrl:returnUrl()}),
    manage:()=>clerk.openUserProfile(),
    signOut:()=>clerk.signOut({redirectUrl:location.origin+'/#account'})};
})();
