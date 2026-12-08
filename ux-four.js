/* Presentation only. The existing region, language and QR owners retain behavior. */
(() => {
 'use strict';
 document.addEventListener('DOMContentLoaded',()=>{
  const D=window.MUSUBU_DISCOVERY,X=window.MUSUBU_EXPLORE;
  const pane=document.getElementById('discoveryMapPane');
  const anchor=pane.previousSibling;
  const storyIntro=document.createElement('p');storyIntro.className='ux-story-intro';
  if(anchor?.nodeType===8)anchor.before(storyIntro);else pane.before(storyIntro);
  const actions=document.querySelector('.location-tools'),register=document.getElementById('browseRegister');
  actions.classList.add('ux-story-actions');storyIntro.after(actions);
  const intro=document.createElement('p');intro.className='ux-new-intro';intro.dataset.i18n='uxNewIntro';document.querySelector('#discovery .p3-tabs').before(intro);
  function layout(){
   const view=document.body.dataset.browseView;
   const story=['story','new','discover'].includes(view)&&!X.picking;
   storyIntro.hidden=true;actions.hidden=!story;
   storyIntro.textContent=window.MUSUBU_I18N.t('uxStoryIntro');intro.hidden=view!=='new';
   if(story)actions.insertBefore(register,actions.querySelector('.notice'));
   else document.querySelector('.browse-title').append(register);
   intro.textContent=window.MUSUBU_I18N.t('uxNewIntro');
  }
  ['musubu:browse-view','musubu:map-mode','musubu:picking','musubu:languagechange'].forEach(event=>document.addEventListener(event,layout));layout();
  const I=window.MUSUBU_I18N,R=window.MUSUBU_REGION,top=document.querySelector('.hero-top');
  const controls=document.querySelector('.discovery-controls');
  const region=document.querySelector('.region-switch');
  const oldLanguage=controls.querySelector('.language-switch');
  const dialog=document.createElement('dialog');dialog.className='ux-settings';dialog.setAttribute('aria-labelledby','uxSettingsTitle');
  dialog.innerHTML='<div class="place-head"><h2 hidden id="uxSettingsTitle" data-i18n="uxSettings"></h2><button class="modal-x" type="button" data-i18n-aria="mapClose">×</button></div><h3 data-i18n="uxRegion"></h3><div class="ux-regions"></div><h3 data-i18n="uxLanguage"></h3><div class="ux-languages"></div>';
  dialog.querySelector('.modal-x').replaceChildren(window.MUSUBU_PHASE_ONE.icon('close'));
  dialog.querySelector('.ux-regions').append(region);
  for(const [code,label] of [['ko','한국어'],['ja','日本語']]){
   const b=document.createElement('button');b.type='button';b.dataset.language=code;b.lang=code;b.textContent=label;dialog.querySelector('.ux-languages').append(b);
  }
  oldLanguage.remove();document.body.append(dialog);
  const trigger=document.createElement('button');trigger.type='button';trigger.className='ux-settings-trigger';trigger.setAttribute('aria-haspopup','dialog');trigger.onclick=()=>dialog.showModal();
  dialog.querySelector('.place-head button').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  const qr=document.querySelector('.qrbtn');qr.removeAttribute('data-i18n');qr.replaceChildren();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.8" d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 13v4h-3v4h4M6 6h1v1H6zM17 6h1v1h-1zM6 17h1v1H6zM13 20h1"/>';qr.append(svg);controls.replaceChildren(qr,trigger);top.append(controls);
  const nav=document.querySelector('.phase-navigation'),navAnchor=document.createComment('main navigation');nav.before(navAnchor);
  const menu=document.createElement('dialog');menu.className='ux-menu-dialog';menu.id='uxStoryMenu';
  const menuTrigger=document.createElement('button');menuTrigger.type='button';menuTrigger.className='ux-menu-trigger';menuTrigger.setAttribute('aria-haspopup','dialog');menuTrigger.setAttribute('aria-controls',menu.id);menuTrigger.setAttribute('aria-expanded','false');
  const lines=document.createElement('span');lines.className='ux-menu-lines';lines.setAttribute('aria-hidden','true');menuTrigger.append(lines);top.prepend(menuTrigger);document.body.append(menu);
  function menuLabels(){
   if(nav.parentElement!==menu)return;
   nav.querySelector('[data-phase-menu=story] span').textContent=I.t('uxNewAttractions');
   nav.querySelector('[data-phase-menu=discover] span').textContent=I.t('uxNewBusinesses');
  }
  menuTrigger.onclick=()=>{
   if(menu.open){menu.close();return;}
   menuLayout();menu.showModal();menuTrigger.setAttribute('aria-expanded','true');
   nav.querySelector('[aria-current="page"]')?.focus({preventScroll:true});
  };
  menu.addEventListener('close',()=>{
   if(menu.open)return;
   menuTrigger.setAttribute('aria-expanded','false');
   const target=menuTrigger.getClientRects().length?menuTrigger:document.querySelector('.brand-home');
   target?.focus({preventScroll:true});
  });
  menu.addEventListener('click',e=>{
   if(e.target.closest('[data-phase-menu]')){menu.close();return;}
   if(e.target!==menu)return;
   // A modal delivers clicks on its inert background, including the launcher, to the dialog.
   const bounds=menu.getBoundingClientRect();
   if(e.clientX<bounds.left||e.clientX>=bounds.right||e.clientY<bounds.top||e.clientY>=bounds.bottom)menu.close();
  });
  const homeMenu=document.createElement('button');homeMenu.type='button';homeMenu.dataset.phaseMenu='home';const homeLabel=document.createElement('span');homeLabel.dataset.i18n='uiHome';homeMenu.append(window.MUSUBU_PHASE_ONE.icon('home'),homeLabel);homeMenu.onclick=()=>window.MUSUBU_UI.go('home');nav.prepend(homeMenu);
  const shopDialog=document.getElementById('shopDialog'),shopPanel=document.getElementById('shop-panel-reviews'),shopForm=document.getElementById('reviewForm');
  function shopReviewOpen(){return !!(shopDialog.open&&shopPanel&&!shopPanel.hidden);}
  function menuLayout(){const view=document.body.dataset.browseView,shopReview=shopReviewOpen();const subpage=shopReview||['story','new','discover','coupon','bookmarks','review'].includes(view);homeMenu.hidden=!subpage;if(subpage){if(nav.parentElement!==menu)menu.append(nav);menuLabels();}else {menu.close();navAnchor.after(nav);if(view==='home'){const preview=document.querySelector('.p3-preview');if(preview)nav.after(preview);}}const active=window.MUSUBU_UI.menuView();nav.querySelectorAll('[data-phase-menu]').forEach(b=>b.setAttribute('aria-current',b.dataset.phaseMenu===active?'page':'false'));}
  const observer=new MutationObserver(menuLayout);observer.observe(shopDialog,{attributes:true,attributeFilter:['open']});if(shopPanel)observer.observe(shopPanel,{attributes:true,attributeFilter:['hidden']});
  shopDialog.addEventListener('close',menuLayout);
  menu.addEventListener('click',e=>{const b=e.target.closest('[data-phase-menu]');if(!b||!shopReviewOpen())return;const P=window.MUSUBU_REVIEW_PHOTOS;if(P&&!P.canLeave('reviewForm')){e.preventDefault();e.stopImmediatePropagation();return;}P?.discard('reviewForm');menu.close();shopDialog.close();},true);
  shopDialog.addEventListener('click',e=>{if(!shopReviewOpen()||!e.target.closest('#closeDetail,[role=tab]')||shopForm.hidden)return;const P=window.MUSUBU_REVIEW_PHOTOS;if(P&&!P.canLeave('reviewForm')){e.preventDefault();e.stopImmediatePropagation();}else P?.discard('reviewForm');},true);
  shopDialog.addEventListener('cancel',e=>{if(!shopReviewOpen()||shopForm.hidden)return;const P=window.MUSUBU_REVIEW_PHOTOS;if(P&&!P.canLeave('reviewForm'))e.preventDefault();else P?.discard('reviewForm');});
  document.addEventListener('musubu:browse-view',menuLayout);menuLayout();
  qr.addEventListener('click',e=>{if(!['story','new','discover','coupon','bookmarks'].includes(document.body.dataset.browseView))return;const popup=window.open(qr.href,'musubu-qr','popup,width=560,height=720');if(popup)e.preventDefault();});
  function labels(){
   const region=window.MUSUBU_MAP_CONFIG.regions[R.current];
   // English uses the existing English region name (locale-data.js), not the Korean one.
   const name=I.lang==='ja'?region.name_ja:I.lang==='en'?(window.MUSUBU_REGION_LOCALES?.en?.[R.current]||region.name_ko):region.name_ko;
   trigger.replaceChildren(window.MUSUBU_PHASE_ONE.icon('globe'));
   const text=document.createElement('span');text.textContent=name+' · '+(I.lang==='ja'?'日本語':I.lang==='ko'?'한국어':'English')+' ▾';trigger.append(text);trigger.setAttribute('aria-label',I.t('uxSettings'));qr.setAttribute('aria-label',I.t('qrButton'));I.apply(dialog);I.apply(menu);menuLabels();menu.setAttribute('aria-label',I.t('phaseMenu'));menuTrigger.setAttribute('aria-label',I.t('phaseMenu'));
  }
  ['musubu:languagechange','musubu:regionchange'].forEach(event=>document.addEventListener(event,labels));labels();
 });
})();

