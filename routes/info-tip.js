// 사용자 검수 1차: one small "ⓘ" control for details that do not need to stay on screen (sources, engine notes,
// search provider notes). It opens a panel right after the line it belongs to (in the document flow, so it is never
// clipped by a scroll area), by click, touch or keyboard (Enter / Space), and closes with Escape, a second click or a
// click elsewhere. It is not a hover tooltip: touch screens and keyboards reach the same content.
let seq=0;
const ns='http://www.w3.org/2000/svg';
export function infoIcon(){
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  svg.setAttribute('class','journey-info-icon');
  const c=document.createElementNS(ns,'circle');c.setAttribute('cx','12');c.setAttribute('cy','12');c.setAttribute('r','9');
  const p=document.createElementNS(ns,'path');p.setAttribute('d','M12 11v6M12 7.5v.5');
  svg.append(c,p);return svg;
}
// label: accessible name (e.g. "교통정보 출처"); text: optional visible words next to the icon; fill(panel): adds the
// content the first time the panel opens (or at once when eager).
export function infoTip({label,text='',fill,eager=false,className=''}){
  const id='journey-info-'+(++seq);
  const button=document.createElement('button');button.type='button';button.className=('journey-info '+className).trim();
  button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',id);
  if(text){button.append(infoIcon(),Object.assign(document.createElement('span'),{textContent:text}));}
  else{button.append(infoIcon());button.setAttribute('aria-label',label);button.title=label;}
  const panel=document.createElement('div');panel.id=id;panel.className='journey-info-panel';panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-label',label);
  let filled=false;
  const fillOnce=()=>{if(filled)return;filled=true;fill?.(panel);};
  if(eager)fillOnce();
  function outside(e){if(!panel.contains(e.target)&&!button.contains(e.target))set(false);}
  function set(open){
    if(open)fillOnce();
    panel.hidden=!open;button.setAttribute('aria-expanded',String(open));
    if(open)document.addEventListener('pointerdown',outside,true);else document.removeEventListener('pointerdown',outside,true);
  }
  button.onclick=e=>{e.preventDefault();e.stopPropagation();set(panel.hidden);};
  const escape=e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();set(false);button.focus();}};
  button.addEventListener('keydown',escape);panel.addEventListener('keydown',escape);
  return {button,panel,open:()=>set(true),close:()=>set(false)};
}
