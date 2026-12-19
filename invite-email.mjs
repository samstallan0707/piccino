// Transactional partner invitations only. Never expose provider credentials,
// include private profile information, or log the raw invitation token.
const FROM='Piccino <hello@updates.piccino.co.uk>';
const SITE='https://piccino.co.uk/';
const tokenPattern=/^[a-f0-9]{64}$/;
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export function invitationEmail(code){
  if(typeof code!=='string'||!tokenPattern.test(code))throw Error('Invalid invitation');
  const url=SITE+'#invite='+code;
  const subject='You’re invited to share your Piccino journey ♡';
  const text=[
    'Every little beginning is better together.',
    'Your partner has invited you to share their little world on Piccino.',
    'Discover baby names you both love, follow your little one’s journey and build a shared shortlist, one little moment at a time.',
    'Join your partner: '+url,
    'Sign in or create an account using the email address that received this invitation. You can then choose to connect.',
    'If the button does not open, use your invitation code in Piccino: '+code,
    'This invitation expires after 48 hours and can only be accepted by the invited verified account. If you weren’t expecting it, you can safely ignore this email.',
    'With love, Piccino'
  ].join('\n\n');
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head><body style="margin:0;padding:0;background:#e6efe4;color:#314b3a;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">A little invitation to begin this journey together.</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#e6efe4"><tr><td align="center" style="padding:30px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffaf3;border:1px solid #d6e3d4;border-radius:24px;overflow:hidden"><tr><td align="center" style="background:#dceadd;padding:32px 24px 26px"><div style="font-size:36px;font-weight:800;letter-spacing:-1.5px;color:#42674e">piccino<span style="color:#b86f5b">♡</span></div><div style="margin-top:14px;font-size:35px;color:#b86f5b">♡</div><h1 style="font-size:29px;line-height:1.25;font-weight:700;margin:12px 0 0;color:#2d4937">Every little beginning<br>is better together.</h1></td></tr><tr><td style="padding:30px 30px 12px;font-size:16px;line-height:1.65"><p style="margin:0 0 16px">Your partner has invited you to share their little world on <strong>Piccino.</strong></p><p style="margin:0 0 18px">Discover baby names you both love, follow your little one’s journey and build a shared shortlist, one little moment at a time.</p><table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr><td align="center" style="padding:10px 0 18px"><a href="${url}" style="display:inline-block;background:#42674e;color:#ffffff;border-radius:28px;text-decoration:none;padding:16px 30px;font-size:17px;font-weight:bold">Join your partner &nbsp;→</a></td></tr></table><p style="font-size:14px;margin:0 0 18px;color:#536657">Sign in or create an account with the email address that received this invitation. You can then choose to connect.</p><div style="background:#f0e8d9;border-radius:12px;padding:14px 16px;font-size:13px;line-height:1.6;color:#635b4c">If the button doesn't open, use this invitation code in Piccino:<div style="margin-top:8px;font-family:monospace;word-break:break-all;color:#314b3a">${code}</div></div><p style="margin:22px 0 12px;color:#42674e;font-weight:bold">With love,<br>Piccino ♡</p></td></tr><tr><td style="padding:20px 30px;background:#f1f4ed;color:#536657;font-size:12px;line-height:1.6">This invitation expires after 48 hours and can only be accepted by the invited verified account. If you weren't expecting it, you can safely ignore this email.</td></tr></table></td></tr></table></body></html>`;
  return {subject,text,html};
}
// A durable, per-sender quota survives invite replacement and revocation. A
// separate global daily ceiling protects the preview's email allowance.
async function reserve(db,scope,limit,cooldown){
  const row=await db.prepare(`INSERT INTO partner_email_limits(scope,day,attempts,last_attempt_at)
    VALUES (?,date('now'),1,CURRENT_TIMESTAMP)
    ON CONFLICT(scope) DO UPDATE SET
      attempts=CASE WHEN day=excluded.day THEN attempts+1 ELSE 1 END,
      day=excluded.day,last_attempt_at=excluded.last_attempt_at
    WHERE (day<>excluded.day OR attempts<?)
      AND last_attempt_at<=datetime('now',?)
    RETURNING attempts`).bind(scope,limit,'-'+cooldown+' seconds').first();
  return !!row;
}
export function createInviteMailer(env,sendFetch=fetch){
  return async function sendInvite({inviterId,to,code,hash}){
    if(typeof env.RESEND_API_KEY!=='string'||!env.RESEND_API_KEY.startsWith('re_'))return 'not_configured';
    if(typeof inviterId!=='string'||!inviterId||typeof to!=='string'||to.length>254||!emailPattern.test(to)||typeof code!=='string'||!tokenPattern.test(code)||typeof hash!=='string'||!tokenPattern.test(hash))return 'failed';
    try{
      if(!await reserve(env.DB,'sender:'+inviterId,5,60))return 'rate_limited';
      if(!await reserve(env.DB,'global',80,0))return 'rate_limited';
    }catch{return 'unavailable'}
    try{
      // Do not send an invite that was already revoked or replaced while
      // reserving quota. A simultaneous later revoke still invalidates it.
      const current=await env.DB.prepare('SELECT 1 AS valid FROM partner_invites WHERE inviter_id=? AND invited_email=? AND token_hash=? AND expires_at>CURRENT_TIMESTAMP').bind(inviterId,to,hash).first();
      if(!current)return 'failed';
      const response=await sendFetch('https://api.resend.com/emails',{
        method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'piccino-invite/'+hash},
        body:JSON.stringify({from:FROM,to:[to],...invitationEmail(code)}),
        signal:AbortSignal.timeout(12000)
      });
      if(!response.ok)return 'failed';
      const result=await response.json();
      // Provider acknowledgement is not proof of delivery to an inbox.
      return typeof result?.id==='string'&&result.id.length>0?'submitted':'failed';
    }catch{return 'failed'}
  };
}
