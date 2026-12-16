(() => {
'use strict';
const A=window.MUSUBU_ACCOUNT, I=window.MUSUBU_I18N;
const t=key=>I.t(key);
function el(tag,cls='',text=''){
 const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
}
function icon(name){
 const svg=window.MUSUBU_PHASE_ONE.icon(name);
 const paths={
  user:'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  mail:'M3 5h18v14H3z M3 6l9 7 9-7',
  shield:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z M8 12l3 3 5-6'
 };
 if(paths[name])svg.querySelector('path').setAttribute('d',paths[name]);
 return svg;
}
function makePanel({balance,hasHistory}){
 const dialog=el('dialog','place-dialog coupon-dialog coupon-account-dialog');
 dialog.setAttribute('aria-labelledby','couponAccountTitle');
 const body=el('div','coupon-account-body');
 const close=el('button','coupon-close coupon-account-close');
 close.type='button';close.append(icon('close'));close.onclick=()=>{if(!busy)dialog.close();};
 dialog.append(close,body);document.body.append(dialog);
 let view='profile',rewardId=null,notice='',busy=false;
 function button(key,action,style='coupon-button'){
  const node=el('button',style,t(key));node.type='button';node.disabled=busy;node.onclick=action;return node;
 }
 function action(key,fn,theme,mark){
  const b=button(key,fn,'coupon-button account-action account-'+theme);
  if(mark==='google'){
   const crop=el('span','account-google-mark'), img=el('img');
   img.src='assets/google-account-icon.png';img.alt='';crop.append(img);b.prepend(crop);
  }else if(mark)b.prepend(icon(mark));
  b.disabled=busy||!A.currentPolicy.google;
  return b;
 }
 function change(next){
  view=next;notice='';render();(body.querySelector('input')||body.querySelector('h2'))?.focus();
 }
 function heading(key,mark='user'){
  const avatar=el('div','account-avatar');avatar.append(icon(mark));
  const title=el('h2','',t(key));title.id='couponAccountTitle';title.tabIndex=-1;
  body.append(avatar,title);
 }
 let expected;
 function google(mode){run(()=>A.google(mode,rewardId,expected),'accountOAuthFailed');}
 function continueGoogle(){
  expected=A.account?.id;
  if(!expected)return google('login');
  // Coupon history says nothing about reviews, favorites or registered places.
  change(A.account.is_anonymous?'choice':'link');
 }
 function entry(){
  body.append(action('accountContinue',continueGoogle,'google','google'));
  if(!A.currentPolicy.google)body.append(el('p','account-provider-note',t('accountGooglePending')));
 }
 function render(){
  if(!dialog.open&&body.childElementCount) return;
  body.replaceChildren();
  close.setAttribute('aria-label',t('mapClose'));close.disabled=busy;
  const {kind,google:hasGoogle}=A.currentPolicy;
  if(view!=='profile'&&expected!==A.account?.id){view='profile';notice='accountAuthError';}
  if(view==='choice'||view==='link'){
   heading('accountContinue');
   if(view==='choice'){
    body.append(el('p','',t('accountChoose')),
      el('p','',t('accountSwitchWarning')),
      button('accountExisting',()=>google('login')));
   }
   body.append(el('p','',t('accountLinkConsent')),
    button('accountLink',()=>google('link')),
    button('accountBack',()=>change('profile'),'account-text-button'));
  }else if(view==='login'){
   heading('accountLoginShort');
   const amount=balance();
   if(amount!==null&&amount>0)body.append(el('p','',t('accountGuestBalance')+' '+new Intl.NumberFormat(I.locale,{style:'currency',currency:'KRW'}).format(amount)));
   body.append(el('p','',t('accountSwitchWarning')),
    action('accountContinue',()=>google('login'),'google','google'),
    button('accountBack',()=>change('profile'),'account-text-button'));
   if(!hasGoogle)body.append(el('p','account-provider-note',t('accountGooglePending')));
  }else if(kind==='email'||kind==='google'){
   heading(kind==='google'?'accountGoogleMember':'accountEmailMember');
   if(A.account?.email)body.append(el('p','coupon-identity',A.account.email));
   if(kind==='email'&&!A.account?.identities?.some(i=>i.provider==='google'))entry();
   else body.append(el('p','',t('accountRestorable')));
   body.append(el('p','account-provider-note',t('accountNotMine')));
   body.append(
    button('accountSignOut',()=>run(async()=>{await A.signOut();dialog.close();},'accountAuthError')));
  }else{
   heading(A.account?'accountGuest':'accountSignedOut');
   body.append(el('p','',t(A.account?'accountGuestDevice':'accountVisitorHelp')));
   entry();
   body.append(el('hr'),
    button('accountKeepGuest',()=>dialog.close(),'account-text-button'));
  }
  if(!hasGoogle&&A.account&&body.querySelector('.account-google')){
   const retry=button('accountContinue',()=>run(()=>A.policy(),'accountAuthError'),'account-text-button');
   retry.textContent=({ko:'로그인 설정 다시 확인',ja:'ログイン設定を再確認',en:'Retry sign-in settings'})[I.lang];
   body.append(retry);
  }
  if(notice){
   const message=el('p','account-message',t(notice));message.setAttribute('role','status');body.append(message);
  }
 }
 async function run(task,errorKey){
  if(busy)return;
  busy=true;notice='';render();
  try{await task();}
  catch(error){
   if(['identity_already_exists','email_exists','user_already_exists'].includes(error?.code)){notice='accountConflict';rewardId=null;view=A.account?.is_anonymous?'login':'profile';}
   else if(error?.code==='otp_expired')notice='accountCodeInvalid';
   else if(error?.status===429)notice='accountTryLater';
   else notice=errorKey;
  }finally{
   busy=false;
   if(dialog.open){render();(body.querySelector('input')||body.querySelector('h2'))?.focus();}
  }
 }
 dialog.addEventListener('click',e=>{if(e.target===dialog&&!busy)dialog.close();});
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{if(!dialog.open){rewardId=null;body.replaceChildren();}});
 return {render,open(options={}){
  view='profile';notice=options.notice||'';
  if(notice==='accountConflict'&&A.account?.is_anonymous){expected=A.account.id;view='login';}
  rewardId=notice==='accountConflict'?null:options.rewardId||null;
  if(!dialog.open){body.replaceChildren();render();dialog.showModal();close.focus();}
  else render();
  // The provider policy can finish after a conflict redirect has opened the login view.
  A.policy().then(()=>{if(dialog.open&&!busy&&(view==='profile'||view==='login'))render();});
 }};
}
window.MUSUBU_ACCOUNT_PANEL={makePanel,icon};
})();
