// Reuse the original route form and route details in a responsive, map-first layout.
const states=['peek','half','full'];
export function sheetTarget(state,direction){
 const index=Math.max(0,states.indexOf(state));return states[Math.max(0,Math.min(2,index+direction))];
}
export function mobileJourneyLayout({dlg,searchPanel,panel,routeList,t,q,options,index,routeOptions,routeInfo,onLayout,initialState}){
 const media=matchMedia('(max-width:850px)'),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 const shortcut=el('button','journey-mobile-search-toggle');shortcut.type='button';
 const mode=el('span','journey-mobile-mode',t(q.mode)),names=el('span','journey-mobile-endpoints'),from=el('span','journey-mobile-origin',q.origin.name),arrow=el('span','journey-mobile-arrow','→'),to=el('span','journey-mobile-destination',q.destination.name),edit=el('span','journey-mobile-edit-label',t('editSearch'));
 names.append(from,arrow,to);shortcut.append(mode,names,edit);shortcut.setAttribute('aria-label',t('editSearch')+' · '+q.origin.name+' → '+q.destination.name);
 searchPanel.before(shortcut);
 const sheet=el('button','journey-mobile-sheet');sheet.type='button';
 const grip=el('span','journey-mobile-grip'),row=el('span','journey-mobile-sheet-row'),summary=el('span','journey-mobile-sheet-summary'),action=el('span','journey-mobile-sheet-action'),chevron=el('span','journey-mobile-chevron');
 grip.setAttribute('aria-hidden','true');chevron.setAttribute('aria-hidden','true');row.append(summary,action,chevron);sheet.append(grip,row);panel.prepend(sheet);
 const prompt=el('div','journey-mobile-stale',t('searchEdited'));prompt.setAttribute('role','status');dlg.append(prompt);
 let state=states.includes(initialState)?initialState:'half',editing=false,dirty=false,disposed=false,frame=0,pointer=null,suppressClick=false;
 function changed(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!disposed&&dlg.open)onLayout?.();});}
 function paint(){
  dlg.dataset.mobileSheet=state;dlg.classList.toggle('journey-mobile-edit',editing);
  shortcut.setAttribute('aria-expanded',String(editing));edit.textContent=editing?t('collapseSearch'):t('editSearch');
  const selected=routeOptions[index],info=selected?routeInfo(selected,q,t):null;
  summary.textContent=state==='peek'?(info?[info.time,info.timeNote,info.distance].filter(Boolean).join(' · '):options[index]||t('steps')):t('routeTab')+(options.length?' · '+t('foundRoutes')+' '+options.length:'');
  action.textContent=state==='peek'?t('expandPanel'):state==='half'?t('steps'):t('collapsePanel');
  sheet.setAttribute('aria-expanded',String(state!=='peek'));sheet.setAttribute('aria-label',summary.textContent+' · '+action.textContent);
  if(dirty){shortcut.setAttribute('aria-disabled','true');edit.textContent=t('searchEditedShort');}else shortcut.removeAttribute('aria-disabled');
  changed();
 }
 function setState(next){if(!states.includes(next)||next===state)return;state=next;if(state==='peek')panel.scrollTop=0;paint();}
 function setEditing(next){if(dirty&&!next)return;editing=next;paint();}
 function syncMedia(){
  if(disposed)return;
  if(media.matches){if(routeList.parentElement===searchPanel)panel.insertBefore(routeList,panel.querySelector('.journey-detail-tabs'));paint();}
  else{if(routeList.parentElement===panel)searchPanel.append(routeList);dlg.classList.remove('journey-mobile-edit');changed();}
 }
 shortcut.onclick=()=>setEditing(!editing);
 sheet.onclick=()=>{if(suppressClick){suppressClick=false;return;}setState(state==='full'?'peek':sheetTarget(state,1));};
 sheet.addEventListener('keydown',ev=>{let next;if(ev.key==='ArrowUp')next=sheetTarget(state,1);else if(ev.key==='ArrowDown')next=sheetTarget(state,-1);else if(ev.key==='Home')next='peek';else if(ev.key==='End')next='full';else return;ev.preventDefault();setState(next);});
 sheet.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;suppressClick=false;pointer={id:ev.pointerId,y:ev.clientY};sheet.setPointerCapture?.(ev.pointerId);});
 sheet.addEventListener('pointerup',ev=>{if(pointer?.id!==ev.pointerId)return;const dy=ev.clientY-pointer.y;pointer=null;if(Math.abs(dy)>28){suppressClick=true;setState(sheetTarget(state,dy<0?1:-1));}});
 sheet.addEventListener('pointercancel',()=>{pointer=null;suppressClick=false;});
 media.addEventListener('change',syncMedia);syncMedia();
 return {invalidate(){dirty=true;editing=true;paint();},state:()=>state,destroy(){disposed=true;cancelAnimationFrame(frame);media.removeEventListener('change',syncMedia);}};
}
