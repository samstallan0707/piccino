import { createClerkClient } from '@clerk/backend';
import { validateState, readBody, getWorkspace, putWorkspace } from './workspace.mjs';
import { partnerRequest, PartnerError } from './partner.mjs';
import {memoryRequest, MemoryError} from './memories.mjs';
import {calendarRequest, CalendarError} from './calendar.mjs';
import {preparationRequest, PreparationError} from './preparation.mjs';
import { createInviteMailer } from './invite-email.mjs';

const origin = 'https://piccino.co.uk';
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {status, headers: {
    'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'private, no-store, max-age=0', 'X-Content-Type-Options':'nosniff'
  }});
}
function clerkConfig(env) {
  const key=env.CLERK_PUBLISHABLE_KEY;
  if(typeof key!=='string'||!key.startsWith('pk_test_')||typeof env.CLERK_SECRET_KEY!=='string'||!env.CLERK_SECRET_KEY.startsWith('sk_test_')) return null;
  try {
    const decoded=atob(key.slice(8));
    if(!decoded.endsWith('$'))return null;
    const host=decoded.slice(0,-1);
    if(!/^[a-z0-9-]+\.clerk\.accounts\.dev$/.test(host))return null;
    return {key,host,issuer:'https://'+host};
  } catch {return null}
}
async function account(request, env, workspace=false) {
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  if(request.headers.get('Origin')!==origin)return json({error:'Forbidden'},403);
  if(!/^Bearer [A-Za-z0-9._-]{1,8192}$/.test(request.headers.get('Authorization')||''))return json({error:'Sign in required'},401);
  const config=clerkConfig(env);
  if(!config)return json({error:'Account preview unavailable'},503);
  let auth,clerk;
  try {
    clerk=createClerkClient({publishableKey:config.key,secretKey:env.CLERK_SECRET_KEY});
    const state=await clerk.authenticateRequest(request,{authorizedParties:[origin],acceptsToken:'session_token'});
    if(!state.isAuthenticated)return json({error:'Sign in required'},401);
    auth=state.toAuth();
    if(!auth?.userId||!auth?.sessionId||auth.sessionClaims?.iss!==config.issuer||auth.sessionClaims?.azp!==origin)return json({error:'Sign in required'},401);
  } catch {return json({error:'Authentication could not be verified'},401)}
  try {
    // Never accept a caller-supplied user ID or store a password or session token.
    await env.DB.prepare('INSERT INTO users (id, auth_issuer, auth_subject) VALUES (?, ?, ?) ON CONFLICT(auth_issuer, auth_subject) DO NOTHING').bind(crypto.randomUUID(),config.issuer,auth.userId).run();
    const record=await env.DB.prepare('SELECT id FROM users WHERE auth_issuer = ? AND auth_subject = ?').bind(config.issuer,auth.userId).first();
    if(!record?.id)return json({error:'Account unavailable'},503);
    if(!workspace)return json({status:'ok',account:'connected'});
    if(workspace==='memories'){
      try{const result=await memoryRequest(env.DB,env.MEMORIES,record.id,request);return result instanceof Response?result:json(result)}
      catch(e){if(e instanceof MemoryError)return json({error:e.message},e.status);return json({error:'Memories unavailable. Check the database migration and private storage binding.'},503)}
    }
    if(workspace==='preparation'){
      let body;try{body=await readBody(request)}catch{return json({error:'Invalid preparation request'},400)}
      try{return json(await preparationRequest(env.DB,record.id,body))}catch(e){if(e instanceof PreparationError)return json({error:e.message},e.status);return json({error:'Preparation unavailable. Check the database migration.'},503)}
    }
    if(workspace==='calendar'){
      let body;try{body=await readBody(request)}catch{return json({error:'Invalid calendar request'},400)}
      try{return json(await calendarRequest(env.DB,record.id,body))}catch(e){if(e instanceof CalendarError)return json({error:e.message},e.status);return json({error:'Calendar unavailable. Check the database migration.'},503)}
    }
    if(workspace==='partner'){
      let body;try{body=await readBody(request)}catch{return json({error:'Invalid partner request'},400)}
      try{return json(await partnerRequest(env.DB,record.id,body,()=>clerk.users.getUser(auth.userId),createInviteMailer(env)))}catch(e){if(e instanceof PartnerError)return json({error:e.message},e.status);return json({error:'Partner service unavailable'},503)}
    }
    let body;
    try{body=await readBody(request);if(!body||!['read','write'].includes(body.action))throw Error('Invalid action');
      if(body.action==='write'){if(!Number.isSafeInteger(body.revision)||body.revision<0||body.revision>=Number.MAX_SAFE_INTEGER-1)throw Error('Invalid revision');body.data=validateState(body.data);if(new TextEncoder().encode(JSON.stringify(body.data)).byteLength>950000)throw Error('Too large');}
    }catch{return json({error:'Invalid workspace request'},400)}
    if(body.action==='read')return json(await getWorkspace(env.DB,record.id));
    const result=await putWorkspace(env.DB,record.id,body.revision,body.data);
    if(!result)return json({error:'Workspace changed on another device'},409);
    return json(result);
  } catch {return json({error:'Account database unavailable'},503)}
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/health') {
      if (request.method !== 'GET') return json({error:'Method not allowed'},405);
      try {
        const result = await env.DB.prepare('SELECT 1 AS ok').first();
        return result?.ok === 1 ? json({status:'ok',database:'connected'}) : json({status:'unavailable',database:'unavailable'},503);
      } catch { return json({status:'unavailable',database:'unavailable'},503) }
    }
    if(path==='/api/auth-config'){
      if(request.method!=='GET')return json({error:'Method not allowed'},405);
      const config=clerkConfig(env);
      return config?json({publishableKey:config.key,frontendHost:config.host,mode:'test'}):json({error:'Account preview unavailable'},503);
    }
    if(path==='/api/account')return account(request,env);
    if(path==='/api/workspace')return account(request,env,true);
    if(path==='/api/partner')return account(request,env,'partner');
    if(path==='/api/memories')return account(request,env,'memories');
    if(path==='/api/calendar')return account(request,env,'calendar');
    if(path==='/api/preparation')return account(request,env,'preparation');
    if(path==='/api'||path.startsWith('/api/'))return json({error:'Not found'},404);
    return env.ASSETS.fetch(request);
  }
};

