'use strict';
(async function(){
  const status=document.getElementById('account-status');
  const actions=document.getElementById('account-actions');
  const signed=document.getElementById('signed-in');
  const connect=document.getElementById('connect');
  const say=text=>status.textContent=text;
  // Do not persist auth tokens or identity in localStorage.
  function loadScript(url,key){
    return new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src=url;s.async=true;s.crossOrigin='anonymous';
      if(key)s.setAttribute('data-clerk-publishable-key',key);
      const timer=setTimeout(()=>reject(new Error('timeout')),20000);
      s.onload=()=>{clearTimeout(timer);resolve()};
      s.onerror=()=>{clearTimeout(timer);reject(new Error('script'))};
      document.head.appendChild(s);
    });
  }
  try{
    const response=await fetch('/api/auth-config',{cache:'no-store',credentials:'same-origin'});
    if(!response.ok)throw new Error('config');
    const {publishableKey,frontendHost,mode}=await response.json();
    if(mode!=='test'||typeof publishableKey!=='string'||!publishableKey.startsWith('pk_test_')||typeof frontendHost!=='string'||!/^[a-z0-9-]+\.clerk\.accounts\.dev$/.test(frontendHost))throw new Error('config');
    const base='https://'+frontendHost;
    await Promise.all([loadScript(base+'/npm/@clerk/ui@1/dist/ui.browser.js'),loadScript(base+'/npm/@clerk/clerk-js@6/dist/clerk.browser.js',publishableKey)]);
    const clerk=window.Clerk;
    await clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}});
    const returnUrl=location.origin+'/account';
    let current=null;
    function show(){
      const id=clerk.user?.id||null;
      if(current===id && actions.dataset.ready)return;
      current=id;actions.dataset.ready='true';
      actions.hidden=!!id;signed.hidden=!id;connect.disabled=false;
      say(id?'Clerk session active.':'Create a test account or sign in.');
    }
    document.getElementById('sign-in').onclick=()=>clerk.openSignIn({fallbackRedirectUrl:returnUrl,signUpFallbackRedirectUrl:returnUrl});
    document.getElementById('sign-up').onclick=()=>clerk.openSignUp({fallbackRedirectUrl:returnUrl,signInFallbackRedirectUrl:returnUrl});
    document.getElementById('sign-out').onclick=async()=>{try{await clerk.signOut({redirectUrl:returnUrl});show()}catch{say('Sign-out failed. Please try again.')}};
    connect.onclick=async()=>{
      connect.disabled=true;const session=clerk.session;
      try{
        const token=await session?.getToken();
        if(!token)throw new Error('token');
        const res=await fetch('/api/account',{method:'POST',headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'same-origin'});
        const data=await res.json();
        if(clerk.session?.id!==session?.id)return;
        if(!res.ok||data.account!=='connected')throw new Error('account');
        say('Test account connected to the Piccino database.');
      }catch{if(clerk.session?.id===session?.id){say('Could not connect your account. Please try again.');connect.disabled=false}}
    };
    clerk.addListener(show);show();
  }catch{say('Account preview is unavailable. Check your connection and try refreshing.');}
})();
