import {element,mobileSummary,mobileTransferDisclosure,updateMobileSummary} from './mobile-cards.js?v=p05a';
// Reuse the original route form and route details in a responsive, map-first layout.
const states=['peek','half','full'];
export function sheetTarget(state,direction){
 const index=Math.max(0,states.indexOf(state));return states[Math.max(0,Math.min(2,index+direction))];
}
export function mobileJourneyLayout({dlg,searchPanel,panel,routeList,t,q,options,index,routeOptions,routeInfo,onLayout,initialState,onOption,arrivalCache,pageClock}){
 const media=matchMedia('(max-width:850px)'),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 const shortcut=el('div','journey-mobile-search-toggle');
 for(const [i,key] of ['origin','destination'].entries()){
  if(i)shortcut.append(el('span','journey-mobile-arrow','→'));
  const btn=el('button','mobile-endpoint');btn.type='button';
  btn.append(el('span','mobile-endpoint-name',q[key].name));
  btn.setAttribute('aria-label',t(i?'to':'from')+' '+q[key].name);
  btn.onclick=()=>{setEditing(true);const input=searchPanel.querySelectorAll('.travel-endpoints input')[i];input?.focus();input?.select();};
  shortcut.append(btn);
 }
 searchPanel.before(shortcut);
 const sheet=el('button','journey-mobile-sheet');sheet.type='button';
 const grip=el('span','journey-mobile-grip'),row=el('span','journey-mobile-sheet-row'),summary=el('span','journey-mobile-sheet-summary'),action=el('span','journey-mobile-sheet-action'),chevron=el('span','journey-mobile-chevron');
 grip.setAttribute('aria-hidden','true');chevron.setAttribute('aria-hidden','true');row.append(summary,action,chevron);sheet.append(grip,row);panel.prepend(sheet);
 const prompt=el('div','journey-mobile-stale',t('searchEdited'));prompt.setAttribute('role','status');dlg.append(prompt);
 let state=states.includes(initialState)?initialState:'half',editing=false,dirty=false,disposed=false,frame=0,pointer=null,suppressClick=false;
 let detail=initialState?.detail===true;
 if(states.includes(initialState?.height))state=initialState.height;
 const list=element('section','mobile-route-list'),detailHead=element('section','mobile-detail-head');
 const back=element('button','mobile-back');back.type='button';back.setAttribute('aria-label',t('foundRoutes'));
 const icon=window.MUSUBU_PHASE_ONE?.icon('back');
 if(icon)back.append(icon);
 else back.innerHTML='<svg class="musubu-outline-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
 detailHead.append(back,element('strong','',t('steps')));
 sheet.after(list,detailHead);
 let lastButton=0;
 back.onclick=()=>{detail=false;setState('half');paint();list.querySelectorAll('button')[lastButton]?.focus({preventScroll:true});panel.scrollTop=0;};
 const cards=routeOptions.map((route,n)=>{
  const row=element('article','mobile-route-row');
  const disclosure=mobileTransferDisclosure(route,q,t,routeInfo(route,q,t));
  const card=element('button','mobile-route-card');card.type='button';
  card.append(element('span','mobile-card-label',t(n?'alternative':'primaryRoute')));
  // A touch on a freshly moved sheet can lose its synthesized click.
  // Only consume a stationary single tap, leaving scroll and pinch to the UA.
  let tap;
  card.addEventListener('touchstart',e=>{
    tap=e.touches.length===1?e.touches[0]:null;
  },{passive:true});
  const moved=t=>!tap||!t||t.identifier!==tap.identifier||Math.hypot(t.clientX-tap.clientX,t.clientY-tap.clientY)>8;
  card.addEventListener('touchmove',e=>{if(moved(e.touches[0]))tap=null;},{passive:true});
  card.addEventListener('touchcancel',()=>{tap=null;});
  card.addEventListener('touchend',e=>{
    const select=!e.touches.length&&!moved(e.changedTouches[0]);
    tap=null;
    if(!select||!e.cancelable||disposed||!dlg.open)return;
    e.preventDefault();card.click();
  },{passive:false});
  card.onclick=()=>{if(detail||disposed)return;detail=true;lastButton=n;state='full';if(n!==index){onOption(n);return;}paint();panel.scrollTop=0;back.focus({preventScroll:true});};
  row.append(card);
  if(disclosure)row.append(disclosure);
  list.append(row);
  return {card,hasDisclosure:!!disclosure};
 });
 lastButton=index;
 const selected=routeOptions[index];
 const detailTransfer=selected&&mobileTransferDisclosure(selected,q,t,routeInfo(selected,q,t));
 if(detailTransfer)detailHead.after(detailTransfer);
 function draw(now=Date.now()){
   if(!media.matches)return;
   routeOptions.forEach((route,n)=>{
    const info=routeInfo(route,q,t,now),{card,hasDisclosure}=cards[n];
    const summary=mobileSummary(route,q,t,info,arrivalCache,now,hasDisclosure);
    const label=card.querySelector('.mobile-card-label'),text=t(summary.dataset.recheck==='true'?'needsUpdate':n?'alternative':'primaryRoute');
    if(label.textContent!==text)label.textContent=text;
    if(n===index)updateMobileSummary(detailHead,summary.cloneNode(true));
    updateMobileSummary(card,summary);
   });
 }
 const credit=panel.querySelector('.journey-detail-pane .journey-credit-line');
 if(credit)list.append(credit.cloneNode(true));
 const detach=pageClock?.add(draw);
 panel.addEventListener('arrival-update',()=>draw(),true);
 function cancelEdit(){if(!editing||dirty)return;searchPanel.dispatchEvent(new Event('mobile-edit-cancel'));setEditing(false);}
 function outside(e){if(media.matches&&!searchPanel.contains(e.target)&&!shortcut.contains(e.target))cancelEdit();}
 dlg.addEventListener('pointerdown',outside,true);
 dlg.addEventListener('cancel',e=>{if(media.matches&&editing&&!dirty){e.preventDefault();cancelEdit();}});
 searchPanel.addEventListener('keydown',e=>{if(e.key==='Escape'&&editing&&!dirty){e.preventDefault();e.stopPropagation();cancelEdit();shortcut.querySelector('button')?.focus();}},true);
 function changed(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!disposed&&dlg.open)onLayout?.();});}
 function paint(){
  dlg.dataset.mobileSheet=state;dlg.classList.toggle('journey-mobile-edit',editing);
  dlg.dataset.mobilePage=!options.length?'empty':detail?'detail':'list';
  summary.textContent=detail?t('steps'):t('foundRoutes')+' '+options.length;
  action.textContent=t(state==='full'?'collapsePanel':'expandPanel');
  sheet.setAttribute('aria-expanded',String(state!=='peek'));sheet.setAttribute('aria-label',summary.textContent+' · '+action.textContent);
  changed();
 }
 function setState(next){if(!states.includes(next)||next===state)return;state=next;if(state==='peek')panel.scrollTop=0;paint();}
 function setEditing(next){if(dirty&&!next)return;editing=next;paint();}
 function syncMedia(){
  if(disposed)return;
  if(media.matches){draw();if(routeList.parentElement===searchPanel)panel.insertBefore(routeList,panel.querySelector('.journey-detail-tabs'));paint();}
  else{cancelEdit();if(routeList.parentElement===panel)searchPanel.append(routeList);dlg.classList.remove('journey-mobile-edit');changed();}
 }

 sheet.onclick=()=>{if(suppressClick){suppressClick=false;return;}setState(state==='full'?'peek':sheetTarget(state,1));};
 sheet.addEventListener('keydown',ev=>{let next;if(ev.key==='ArrowUp')next=sheetTarget(state,1);else if(ev.key==='ArrowDown')next=sheetTarget(state,-1);else if(ev.key==='Home')next='peek';else if(ev.key==='End')next='full';else return;ev.preventDefault();setState(next);});
 sheet.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;suppressClick=false;pointer={id:ev.pointerId,y:ev.clientY};sheet.setPointerCapture?.(ev.pointerId);});
 sheet.addEventListener('pointerup',ev=>{if(pointer?.id!==ev.pointerId)return;const dy=ev.clientY-pointer.y;pointer=null;if(Math.abs(dy)>28){suppressClick=true;setState(sheetTarget(state,dy<0?1:-1));}});
 sheet.addEventListener('pointercancel',()=>{pointer=null;suppressClick=false;});
 media.addEventListener('change',syncMedia);syncMedia();
 if(media.matches&&detail)back.focus({preventScroll:true});
 return {invalidate(){dirty=true;editing=true;paint();},state:()=>({height:state,detail}),destroy(){detach?.();disposed=true;cancelAnimationFrame(frame);media.removeEventListener('change',syncMedia);}};
}
