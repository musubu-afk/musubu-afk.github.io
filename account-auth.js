(() => {
'use strict';
const X=window.MUSUBU_EXPLORE, db=X.makeAccountClient();
const intentKey='musubu.account.oauth';
let account=null, pending=null, settings=null;
let allowWalletEntry=true;
let currentPolicy={google:false,email:false,required:false,kind:'guest'};

function authError(cause){
 return Object.assign(new Error('MUSUBU account sign-in failed',{cause}),{code:'musubu_auth_required'});
}
async function user(){
 const result=await db.auth.getUser();
 if(!result.error&&result.data.user)return result.data.user;
 if(!result.error||result.error.name==='AuthSessionMissingError')return null;
 throw result.error;
}
async function signIn(){
 const existing=await user();
 if(existing)return existing;
 const attempt=await db.auth.signInAnonymously();
 if(attempt.error)throw attempt.error;
 return attempt.data.user;
}
async function ensure(){
 if(!pending){
  pending=(navigator.locks
   ?navigator.locks.request('musubu-account-establish',signIn)
   :signIn()).then(result=>{
    if(!result?.id)throw authError();
    allowWalletEntry=true;
    account=result;
    return result;
   }).catch(error=>{throw authError(error);}).finally(()=>{pending=null;});
 }
 return pending;
}
db.auth.onAuthStateChange((event,session)=>{
 const previous=account?.id;
 account=session?.user||null;
 if(event==='SIGNED_OUT')allowWalletEntry=false;
 if(previous!==account?.id)currentPolicy={...currentPolicy,kind:'guest'};
 if(previous!==account?.id||event==='SIGNED_OUT'||event==='USER_UPDATED'){
  queueMicrotask(()=>document.dispatchEvent(new Event('musubu:account-change')));
 }
});
async function policy(){
 if(!account)return currentPolicy;
 const id=account.id;
 if(!settings)settings=X.readAuthSettings().then(data=>data.external||{}).catch(()=>{settings=null;return {};});
 const [{data,error},external]=await Promise.all([db.rpc('coupon_account_policy'),settings]);
 if(id!==account?.id)return currentPolicy;
 if(error){
  currentPolicy={...currentPolicy,google:false,email:false};
  return currentPolicy;
 }
 currentPolicy={
  google:data?.google===true&&external.google===true,
  email:data?.email===true&&external.email===true,
  required:data?.required===true,kind:data?.kind||'guest'
 };
 return currentPolicy;
}
async function requestEmail(mode,email,expected){
 if(!(await policy()).email)throw authError();
 if(mode==='link'){
  const guest=await ensure();
  if(!guest.is_anonymous||(expected&&expected!==guest.id))throw authError();
  const {error}=await db.auth.updateUser({email});
  if(error)throw error;
  return guest.id;
 }
 const {error}=await db.auth.signInWithOtp({email,options:{shouldCreateUser:false}});
 if(error)throw error;
 return null;
}
async function verifyEmail(mode,email,token,expected){
 if(!(await policy()).email)throw authError();
 if(mode==='link'&&(!expected||(await user())?.id!==expected))throw authError();
 const {error}=await db.auth.verifyOtp({email,token,type:mode==='link'?'email_change':'email'});
 if(error)throw error;
 const verified=await user();
 if(!verified||verified.is_anonymous||verified.email?.toLowerCase()!==email.toLowerCase()
    ||(mode==='link'&&verified.id!==expected))throw authError();
 account=verified;
 allowWalletEntry=true;
 const state=await policy();
 if(!['email','google'].includes(state.kind))throw authError();
 document.dispatchEvent(new Event('musubu:account-change'));
 return verified;
}
const hasGoogle=identity=>identity?.identities?.some(candidate=>candidate.provider==='google')===true;
async function google(mode,rewardId,expectedId){
 if(!['login','link'].includes(mode)||expectedId!==account?.id)throw authError();
 if(!(await policy()).google)throw authError();
 // Never create a replacement guest after a session expires.
 const identity=await user();
 if(identity?.id!==expectedId||account?.id!==expectedId||hasGoogle(identity))throw authError();
 if(mode==='link'&&(!identity?.id||(!identity.is_anonymous&&currentPolicy.kind!=='email')))throw authError();
 if(mode==='login'&&identity&&!identity.is_anonymous)throw authError();
 const state={mode,started:Date.now(),userId:identity?.id,rewardId:mode==='link'?rewardId:null,lang:window.MUSUBU_I18N.lang,region:window.MUSUBU_REGION.current};
 sessionStorage.setItem(intentKey,JSON.stringify(state));
 const options={redirectTo:location.origin+'/index.html',scopes:'openid email',skipBrowserRedirect:true,queryParams:{prompt:'select_account'}};
 try{
  const result=mode==='link'?await db.auth.linkIdentity({provider:'google',options}):
   await db.auth.signInWithOAuth({provider:'google',options});
  if(result.error||!result.data.url)throw result.error||authError();
  if(account?.id!==expectedId)throw authError();
  location.assign(result.data.url);
 }catch(error){
  sessionStorage.removeItem(intentKey);
  throw error;
 }
}
async function signOut(){
 const active=await user();
 if(!active||active.is_anonymous)throw authError();
 const result=await db.auth.signOut({scope:'local'});
 if(result.error)throw result.error;
}
async function finishOAuth(){
 let intent;
 try{
  const stored=sessionStorage.getItem(intentKey);
  if(!stored)return;
  intent=JSON.parse(stored);
  sessionStorage.removeItem(intentKey);
 }catch{return;}
 const url=new URL(location.href),fragment=new URLSearchParams(url.hash.slice(1));
 const callbackError=url.searchParams.get('error_code')||fragment.get('error_code')||url.searchParams.get('error')||fragment.get('error');
 let outcome='accountOAuthFailed';
 allowWalletEntry=false;
 try{
  const result=await user();
  allowWalletEntry=!!result?.id;
  if(!['login','link'].includes(intent.mode)||!Number.isFinite(intent.started)||intent.started>Date.now()||Date.now()-intent.started>900000)throw authError();
  if(['identity_already_exists','email_exists','user_already_exists'].includes(callbackError))outcome='accountConflict';
  else if(!callbackError&&result?.id&&!result.is_anonymous&&hasGoogle(result)&&(intent.mode!=='link'||result.id===intent.userId)){
   outcome=intent.mode==='link'?'accountLinked':'accountRestored';
  }
 }catch{}
 for(const key of ['code','error','error_code','error_description'])url.searchParams.delete(key);
 if(fragment.has('error')||fragment.has('error_code'))url.hash='';
 history.replaceState(history.state,'',url);
 window.MUSUBU_I18N.setLanguage(intent.lang);
 window.MUSUBU_REGION.setRegion(intent.region);
 window.MUSUBU_UI.go('coupon');
 document.dispatchEvent(new CustomEvent('musubu:account-oauth',{detail:{outcome,rewardId:outcome==='accountLinked'?intent.rewardId:null}}));
}
document.addEventListener('DOMContentLoaded',finishOAuth);
window.MUSUBU_ACCOUNT={
 db,ensure,policy,google,signOut,requestEmail,verifyEmail,
 get currentPolicy(){return currentPolicy;},
 get account(){return account;},get walletEntryAllowed(){return allowWalletEntry;}
};
})();
