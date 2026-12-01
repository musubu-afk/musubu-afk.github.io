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
function makePanel({balance,resume}){
 const dialog=el('dialog','place-dialog coupon-dialog coupon-account-dialog');
 dialog.setAttribute('aria-labelledby','couponAccountTitle');
 const body=el('div','coupon-account-body');
 const close=el('button','coupon-close coupon-account-close');
 close.type='button';close.append(icon('close'));close.onclick=()=>{if(!busy)dialog.close();};
 dialog.append(close,body);document.body.append(dialog);
 let view='profile',mode='link',email='',expected=null,rewardId=null,notice='',busy=false;
 function button(key,action,style='coupon-button'){
  const node=el('button',style,t(key));node.type='button';node.disabled=busy;node.onclick=action;return node;
 }
 function action(key,fn,theme,mark){
  const b=button(key,fn,'coupon-button account-action account-'+theme);
  if(mark==='google'){
   const crop=el('span','account-google-mark'), img=el('img');
   img.src='assets/google-account-icon.png';img.alt='';crop.append(img);b.prepend(crop);
  }else if(mark)b.prepend(icon(mark));
  b.disabled=busy||(theme==='google'?!A.currentPolicy.google:theme==='email'&&!A.currentPolicy.email);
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
 function emailForm(){
  const isCode=view==='code';
  heading(isCode?'accountCodeTitle':mode==='link'?'accountEmailLink':'accountEmailLogin','mail');
  body.append(el('p','',isCode?email:t('accountEmailHelp')));
  const form=el('form','account-form'),label=el('label','',t(isCode?'accountCodeLabel':'accountEmailLabel'));
  const input=el('input');
  input.type=isCode?'text':'email';input.required=true;input.disabled=busy;
  input.autocomplete=isCode?'one-time-code':'email';
  if(isCode){input.inputMode='numeric';input.pattern='[0-9]+';input.maxLength=12;}
  else{input.value=email;input.maxLength=254;input.oninput=()=>{email=input.value;};}
  label.append(input);
  const submit=button(isCode?'accountVerify':'accountSendCode');
  submit.type='submit';
  form.append(label,submit);
  form.onsubmit=e=>{
   e.preventDefault();
   if(isCode){
    const code=input.value;
    run(async()=>{
     await A.verifyEmail(mode,email,code,expected);
     const target=mode==='link'?rewardId:null;
     if(target){dialog.close();resume(target);}
     else{view='profile';notice=mode==='link'?'accountDone':'accountRestored';}
    },'accountCodeInvalid');
   }else send();
  };
  body.append(form);
  const links=el('div','account-inline');
  if(isCode)links.append(button('accountResend',send,'account-text-button'),
   button('accountChangeEmail',()=>change('email'),'account-text-button'));
  links.append(button('accountBack',()=>change(isCode?'email':mode==='link'?'profile':'login'),'account-text-button'));
  body.append(links);
 }
 function send(){
  run(async()=>{
   email=email.trim();
   expected=await A.requestEmail(mode,email,expected);
   view='code';notice='accountSent';
  },'accountEmailFailed');
 }
 function beginEmail(next){mode=next;email='';expected=null;change('email');}
 function google(next){run(()=>A.google(next,rewardId),'accountOAuthFailed');}
 function render(){
  if(!dialog.open&&body.childElementCount) return;
  body.replaceChildren();
  close.setAttribute('aria-label',t('mapClose'));close.disabled=busy;
  const {kind,google:hasGoogle,email:hasEmail}=A.currentPolicy;
  if(view==='email'||view==='code')emailForm();
  else if(view==='login'){
   heading('accountLoginShort');
   const amount=balance();
   if(amount!==null&&amount>0)body.append(el('p','',t('accountGuestBalance')+' '+new Intl.NumberFormat(I.locale,{style:'currency',currency:'KRW'}).format(amount)));
   body.append(el('p','',t('accountSwitchWarning')),
    action('accountLogin',()=>google('login'),'google','google'),
    action('accountEmailLogin',()=>beginEmail('login'),'email','mail'),
    button('accountBack',()=>change('profile'),'account-text-button'));
   if(!hasGoogle&&!hasEmail)body.append(el('p','account-provider-note',t('accountProvidersPending')));
  }else if(kind==='email'||kind==='google'){
   heading(kind==='google'?'accountGoogleMember':'accountEmailMember');
   if(A.account?.email)body.append(el('p','coupon-identity',A.account.email));
   body.append(el('p','',t('accountRestorable')),
    button('accountSignOut',()=>run(async()=>{await A.signOut();dialog.close();},'accountAuthError')));
  }else{
   heading(A.account?'accountGuest':'accountSignedOut');
   body.append(el('p','',t('accountConnectHelp')),
    action('accountLink',()=>google('link'),'google','google'),
    action('accountEmailLink',()=>beginEmail('link'),'email','mail'));
   if(!hasGoogle||!hasEmail)body.append(el('p','account-provider-note',t(!hasGoogle&&!hasEmail?'accountProvidersPending':!hasGoogle?'accountGooglePending':'accountEmailPending')));
   const login=el('p','account-login-line',t('accountExisting')+' ');
   login.append(button('accountLoginShort',()=>change('login'),'account-text-button'));body.append(login,el('hr'),
    button('accountKeepGuest',()=>dialog.close(),'account-text-button'));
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
   if(['identity_already_exists','email_exists','user_already_exists'].includes(error?.code))notice='accountConflict';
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
 dialog.addEventListener('close',()=>{if(!dialog.open){email='';expected=null;rewardId=null;body.replaceChildren();}});
 return {render,open(options={}){
  view='profile';notice=options.notice||'';rewardId=options.rewardId||null;
  if(!dialog.open){body.replaceChildren();render();dialog.showModal();close.focus();}
  else render();
  A.policy().then(()=>{if(dialog.open&&!busy&&view==='profile')render();});
 }};
}
window.MUSUBU_ACCOUNT_PANEL={makePanel,icon};
})();
