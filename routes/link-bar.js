// 사용자 검수 1차: outside links as two buttons of the same height: [Google 지도] and [공식 교통정보] (one official
// link directly, several in a small menu). The Google link keeps the start and end coordinates (service.js
// externalLinks). Notes (e.g. "the chosen departure time is not passed on") stay visible under the buttons.
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const isGoogle=l=>/^https:\/\/www\.google\.com\/maps\//.test(l.url);
// The links of one trip, in the order shown: Google first, then the official / other ones.
export function splitLinks(links=[]){
  const google=links.find(isGoogle)||null;
  return {google,others:links.filter(l=>l!==google)};
}
function outIcon(){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','journey-out-icon');
  const p=document.createElementNS(ns,'path');p.setAttribute('d','M6 3H3v10h10v-3M9 3h4v4M13 3 7.5 8.5');svg.append(p);return svg;
}
function anchor(text,url,t,cls){
  const a=el('a',null,cls);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.append(el('span',text),outIcon());
  a.setAttribute('aria-label',text+' ('+t('externalMark')+')');return a;
}
// label(l): the shown name of a link (labelKey already translated by the caller when needed).
export function linkBar(links,{t,label=l=>l.label,notes=[]}){
  const {google,others}=splitLinks(links);
  const bar=el('div',null,'journey-link-bar');if(!google&&!others.length)return null;
  const row=el('div',null,'journey-link-row');bar.append(row);
  if(google)row.append(anchor(label(google),google.url,t,'journey-link-main journey-link-google'));
  if(others.length===1)row.append(anchor(label(others[0]),others[0].url,t,'journey-link-main'));
  else if(others.length>1){
    // A small menu (details/summary: keyboard and touch; closes on a click elsewhere or Escape).
    const menu=el('details',null,'journey-link-menu'),summary=el('summary',null,'journey-link-main');
    summary.append(el('span',t('officialTransit')),el('span','▾','journey-link-caret'));menu.append(summary);
    const list=el('div',null,'journey-link-list');for(const l of others)list.append(anchor(label(l),l.url,t,'journey-link-item'));menu.append(list);
    const outside=e=>{if(!menu.contains(e.target))menu.open=false;};
    menu.addEventListener('toggle',()=>{
      if(menu.open){document.addEventListener('pointerdown',outside,true);
        // Keep the menu inside the window: open it to the left of the button when it would pass the right edge.
        list.classList.remove('journey-link-list-end');if(list.getBoundingClientRect().right>innerWidth-8)list.classList.add('journey-link-list-end');}
      else document.removeEventListener('pointerdown',outside,true);});
    menu.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){e.preventDefault();e.stopPropagation();menu.open=false;summary.focus();}});
    row.append(menu);
  }
  for(const n of notes.filter(Boolean))bar.append(el('small',n,'journey-link-note'));
  return bar;
}
