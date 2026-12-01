(() => {
'use strict';
const X=window.MUSUBU_EXPLORE, db=X.makeAccountClient();
const intentKey='musubu.account.oauth';
let account=null, pending=null, settings=null;
let allowWalletEntry=true;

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
 if(previous!==account?.id||event==='SIGNED_OUT'||event==='USER_UPDATED'){
  queueMicrotask(()=>document.dispatchEvent(new Event('musubu:account-change')));
 }
});
function providers(){
 if(!settings)settings=X.readAuthSettings().then(data=>({google:data.external?.google===true})).catch(()=>{
  settings=null;return {google:false};
 });
 return settings;
}
const hasGoogle=identity=>identity?.identities?.some(candidate=>candidate.provider==='google')===true;
async function google(mode){
 if(!(await providers()).google)throw authError();
 const identity=await ensure();
 if(mode==='link'&&(!identity.is_anonymous||hasGoogle(identity)))throw authError();
 const state={mode,userId:identity.id,lang:window.MUSUBU_I18N.lang,region:window.MUSUBU_REGION.current};
 sessionStorage.setItem(intentKey,JSON.stringify(state));
 const options={redirectTo:location.origin+'/index.html',scopes:'openid email',skipBrowserRedirect:true};
 try{
  const result=mode==='link'?await db.auth.linkIdentity({provider:'google',options}):
   await db.auth.signInWithOAuth({provider:'google',options:{...options,queryParams:{prompt:'select_account'}}});
  if(result.error||!result.data.url)throw result.error||authError();
  location.assign(result.data.url);
 }catch(error){
  sessionStorage.removeItem(intentKey);
  throw error;
 }
}
async function signOut(){
 if(!hasGoogle(await user()))throw authError();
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
 try{
  const result=await user();
  if(callbackError==='identity_already_exists')outcome='accountConflict';
  else if(!callbackError&&hasGoogle(result)&&(intent.mode!=='link'||result.id===intent.userId)){
   outcome=intent.mode==='link'?'accountLinked':'accountRestored';
  }
 }catch{}
 for(const key of ['code','error','error_code','error_description'])url.searchParams.delete(key);
 if(fragment.has('error')||fragment.has('error_code'))url.hash='';
 history.replaceState(history.state,'',url);
 window.MUSUBU_I18N.setLanguage(intent.lang);
 window.MUSUBU_REGION.setRegion(intent.region);
 window.MUSUBU_UI.go('coupon');
 document.dispatchEvent(new CustomEvent('musubu:account-oauth',{detail:outcome}));
}
document.addEventListener('DOMContentLoaded',finishOAuth);
window.MUSUBU_ACCOUNT={
 db,ensure,providers,google,signOut,hasGoogle,
 get account(){return account;},get walletEntryAllowed(){return allowWalletEntry;}
};
})();
