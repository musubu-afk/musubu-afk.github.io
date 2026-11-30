(() => {
'use strict';
const I=window.MUSUBU_I18N, X=window.MUSUBU_EXPLORE;
const D=window.MUSUBU_DISCOVERY, UI=window.MUSUBU_UI;
const t=key=>I.t(key), icon=name=>window.MUSUBU_PHASE_ONE.icon(name);
const el=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
const button=(key,action,cls='coupon-button')=>{
 const b=el('button',cls,t(key));b.type='button';b.onclick=action;return b;
};
const tabs={earn:'couponEarn',available:'couponAvailable',used:'couponUsed'};
const types={
 place:{title:'couponPlace',rule:'couponPlaceRule',action:'couponRegister',icon:'pin'},
 review:{title:'couponReview',rule:'couponReviewRule',action:'couponWrite',icon:'review'}
};
const hosts=[document.getElementById('voucher'),document.getElementById('fukuoka-voucher')];
const legacy=document.getElementById('voucherBox');
const storagePrefix='musubu.coupon.usedAt.';
const won=amount=>'₩'+new Intl.NumberFormat(I.locale).format(amount);
const date=iso=>iso&&Number.isFinite(Date.parse(iso))
 ?new Intl.DateTimeFormat(I.locale,{dateStyle:'medium'}).format(new Date(iso)):t('couponNoDate');
const inWallet=()=>document.body.dataset.browseView==='coupon';
const usedDates=new Map();
let selected='earn',rows=null,loadError=false,request=0,activeId=null,confirming=false,redeeming=false,redeemError=false;

const root=el('div','coupon-wallet'), summary=el('section','coupon-summary'), notice=el('p','coupon-disclaimer');
summary.setAttribute('aria-live','polite');
const tablist=el('div','coupon-tabs'), panel=el('section','coupon-panel'), tabButtons={};
tablist.setAttribute('role','tablist');
panel.id='couponPanel';panel.setAttribute('role','tabpanel');panel.tabIndex=0;
const shops=el('section','coupon-shops');shops.id='couponShops';
const shopHeading=el('div','coupon-shops-heading'),shopTitle=el('h2'),shopNotice=el('p'),shopGrid=el('div','discovery-cards');
const shopLink=button('couponShopList',()=>UI.go('discover'),'coupon-button coupon-secondary');
shopHeading.append(shopTitle,shopLink);shops.append(shopHeading,shopNotice,shopGrid);
root.append(summary,notice,tablist,panel,shops);

const dialog=el('dialog','place-dialog coupon-dialog');
dialog.setAttribute('aria-labelledby','couponDialogTitle');
const dialogHeader=el('header','place-head coupon-dialog-head');
const close=button('mapClose',()=>dialog.close(),'coupon-close');
close.replaceChildren(icon('close'));
dialogHeader.append(el('strong','','MUSUBU'),close);
const detail=el('div','place-scroll coupon-detail');
dialog.append(dialogHeader,detail);document.body.append(dialog);
dialog.addEventListener('click',e=>{if(e.target===dialog&&!redeeming)dialog.close();});
dialog.addEventListener('close',()=>{if(!dialog.open)activeId=null;});
dialog.addEventListener('cancel',e=>{if(redeeming)e.preventDefault();});

function bindTab(key){
 selected=key;renderTabs();renderPanel();tabButtons[key].focus();
}
Object.entries(tabs).forEach(([key,label])=>{
 const b=button(label,()=>bindTab(key),'coupon-tab');
 b.id='coupon-tab-'+key;b.setAttribute('role','tab');b.setAttribute('aria-controls',panel.id);
 tabButtons[key]=b;tablist.append(b);
});
tablist.addEventListener('keydown',e=>{
 const keys=Object.keys(tabs),index=keys.indexOf(selected);
 const target={ArrowLeft:(index+keys.length-1)%keys.length,ArrowRight:(index+1)%keys.length,Home:0,End:keys.length-1}[e.key];
 if(typeof target==='number'){e.preventDefault();bindTab(keys[target]);}
});

function usedAt(id){
 try{return localStorage.getItem(storagePrefix+id)||usedDates.get(id);}
 catch{return usedDates.get(id);}
}
function saveUsedAt(id,value){
 usedDates.set(id,value);
 try{localStorage.setItem(storagePrefix+id,value);}catch{}
}
function mount(){
 hosts[window.MUSUBU_REGION.current==='nonsan'?0:1].append(root);
 renderShops();
}
function field(list,label,value){
 const line=el('div');line.append(el('dt','',t(label)),el('dd','',value));list.append(line);
}
function renderSummary(){
 const available=rows?.filter(row=>!row.used),used=rows?.filter(row=>row.used);
 const top=el('div','coupon-summary-top'),badge=el('div','coupon-summary-icon');
 badge.append(icon('coupon'));top.append(el('h2','',t('couponWallet')),badge);
 const balance=el('div','coupon-balance');
 balance.append(el('span','',t('couponTotal')),el('strong','',available?won(available.reduce((sum,row)=>sum+row.amount,0)):'—'));
 const counts=el('dl','coupon-counts');
 field(counts,'couponAvailable',available?String(available.length):'—');
 field(counts,'couponUsed',used?String(used.length):'—');
 summary.replaceChildren(top,balance,counts);
 notice.textContent=t('couponDemoNotice');
}
function renderTabs(){
 tablist.setAttribute('aria-label',t('couponWallet'));
 for(const [key,label] of Object.entries(tabs)){
  const b=tabButtons[key];b.textContent=t(label);b.tabIndex=key===selected?0:-1;
  b.setAttribute('aria-selected',String(key===selected));
 }
 panel.setAttribute('aria-labelledby',tabButtons[selected].id);
}
function startReview(){
 UI.go('review');
 document.getElementById('writePlaceReview').click();
 requestAnimationFrame(()=>document.getElementById('reviewPlace').focus());
}
function earnCard(kind){
 const type=types[kind],earned=rows.some(row=>row.kind===kind);
 const card=el('article','coupon-card coupon-earn-card');
 const header=el('div','coupon-card-heading'),mark=el('span','coupon-type-icon');
 mark.append(icon(type.icon));header.append(mark,el('h3','',t(type.title)));
 card.append(header,el('strong','coupon-value',won(1000)),el('p','coupon-rule',t(type.rule)));
 card.append(earned?el('span','coupon-state',t('couponIssued')):
  button(type.action,kind==='place'?UI.startRegistration:startReview));
 return card;
}
function issuedCard(row){
 const card=el('article','coupon-card coupon-issued-card'),header=el('div','coupon-issued-heading');
 header.append(el('span','coupon-state',t(row.used?'couponUsed':'couponAvailable')),el('span','coupon-demo','DEMO'));
 const fields=el('dl','coupon-fields');
 field(fields,'couponDate',date(row.created_at));
 if(row.used)field(fields,'couponUsedDate',date(usedAt(row.id)));
 card.append(header,el('h3','',t('couponTitle')),el('strong','coupon-value',won(row.amount)),
  el('p','coupon-rule',t(types[row.kind].title)),fields);
 if(!row.used)card.append(button('couponDetail',()=>openDetail(row.id),'coupon-button coupon-secondary'));
 return card;
}
function renderPanel(){
 panel.replaceChildren();
 if(!rows){
  const empty=el('div','coupon-empty'), message=el('p','',t(loadError?'couponLoadError':'couponLoading'));
  message.setAttribute('role','status');empty.append(message);
  if(loadError)empty.append(button('retry',refresh,'coupon-button coupon-secondary'));
  panel.append(empty);return;
 }
 const entries=selected==='earn'?Object.keys(types).map(earnCard):
  rows.filter(row=>row.used===(selected==='used')).map(issuedCard);
 if(!entries.length){
  const empty=el('div','coupon-empty');
  empty.append(el('p','',t(selected==='used'?'couponUsedEmpty':'couponEmpty')));
  if(selected==='available')empty.append(button('couponEarn',()=>bindTab('earn'),'coupon-button coupon-secondary'));
  panel.append(empty);return;
 }
 const grid=el('div','coupon-card-grid');grid.append(...entries);panel.append(grid);
}
function renderShops(){
 shopTitle.textContent=t('couponShops');shopNotice.textContent=t('couponShopsNote');shopLink.textContent=t('couponShopList');
 const region=window.MUSUBU_REGION.current;
 const entries=window.MUSUBU_SHOPS.filter(shop=>shop.region===region&&shop.is_demo&&shop.registration_source!=='user').slice(0,2);
 shopGrid.replaceChildren(...entries.map(shop=>D.createCard(shop,false,{shopGallery:true,mobileListing:true,favorite:false})));
}
function openDetail(id){
 activeId=id;confirming=false;redeemError=false;
 if(renderDetail()){dialog.showModal();close.focus();}
}
function renderDetail(){
 const row=rows?.find(coupon=>coupon.id===activeId&&!coupon.used);
 if(!row){if(dialog.open)dialog.close();return false;}
 close.setAttribute('aria-label',t('mapClose'));close.disabled=redeeming;
 const title=el('h2','',t('couponTitle'));title.id='couponDialogTitle';
 const qr=el('img','coupon-qr');qr.src='assets/coupon-qr-'+row.kind+'.svg';
 qr.alt=t('couponQr');qr.width=132;qr.height=132;
 const fields=el('dl','coupon-fields');
 field(fields,'couponType',t(types[row.kind].title));
 field(fields,'couponDate',date(row.created_at));field(fields,'couponStatus',t('couponAvailable'));field(fields,'couponUses','0 / 1');
 detail.replaceChildren(el('span','coupon-demo','DEMO'),title,el('strong','coupon-value',won(row.amount)),
  qr,el('p','coupon-qr-label',t('couponQr')),fields,el('p','coupon-disclaimer',t('couponDemoNotice')));
 if(confirming){
  const confirm=el('div','coupon-confirm'),actions=el('div','coupon-confirm-actions');
  const cancel=button('mapCancel',()=>{confirming=false;renderDetail();detail.querySelector('.coupon-redeem').focus();},'coupon-button coupon-secondary');
  const use=button('couponConfirmUse',()=>redeem(row),'coupon-button');
  cancel.disabled=use.disabled=redeeming;actions.append(cancel,use);
  confirm.append(el('p','',t('couponConfirm')),actions);detail.append(confirm);
 }else{
  const detailsLink=button('couponShopLink',()=>{
   dialog.close();shopTitle.tabIndex=-1;shopTitle.focus({preventScroll:true});shops.scrollIntoView({block:'start'});
  },'coupon-button coupon-secondary');
  detail.append(detailsLink,button('couponRedeem',()=>{
   confirming=true;renderDetail();detail.querySelector('.coupon-confirm-actions button').focus();
  },'coupon-button coupon-redeem'));
 }
 if(redeemError){
  const error=el('p','coupon-error',t('couponUseError'));error.setAttribute('role','alert');detail.append(error);
 }
 return true;
}
function render(){
 renderSummary();renderTabs();renderPanel();
 if(dialog.open)renderDetail();
}
async function refresh(){
 if(redeeming)return;
 const version=++request;
 try{
  const {data,error}=await X.db.from('community_rewards').select('id,kind,amount,used,created_at').order('created_at');
  if(error)throw error;
  if(version===request){rows=data.filter(row=>Object.hasOwn(types,row.kind));loadError=false;}
 }catch{
  if(version===request){loadError=true;rows=null;}
 }finally{
  if(version===request)render();
 }
}
async function redeem(row){
 if(redeeming||!confirming)return;
 redeeming=true;redeemError=false;++request;renderDetail();
 try{
  const {data,error}=await X.db.from('community_rewards').update({used:true})
   .eq('id',row.id).eq('used',false).select('id').maybeSingle();
  if(error)throw error;
  if(data){
   saveUsedAt(row.id,new Date().toISOString());
   row.used=true;
  }
  redeeming=false;dialog.close();selected='used';render();
  await refresh();if(inWallet())tabButtons.used.focus();
 }catch{
  redeeming=false;confirming=false;redeemError=true;renderDetail();
  detail.querySelector('.coupon-redeem')?.focus();
 }
}
for(const host of hosts)for(const child of host.children)child.hidden=child!==legacy||legacy.classList.contains('locked');
mount();render();
document.addEventListener('musubu:browse-view',e=>{if(e.detail.view==='coupon')refresh();});
document.addEventListener('musubu:regionchange',()=>{if(dialog.open)dialog.close();mount();});
document.addEventListener('musubu:languagechange',()=>{render();renderShops();});
document.addEventListener('musubu:shop-stats',()=>{if(inWallet()&&!document.getElementById('shopDialog').open)renderShops();});
document.addEventListener('musubu:reward-earned',refresh);
document.addEventListener('musubu:coupon-change',refresh);
window.addEventListener('storage',e=>{if(e.key?.startsWith(storagePrefix)&&inWallet())refresh();});
window.addEventListener('focus',()=>{if(inWallet())refresh();});
})();
