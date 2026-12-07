// Shared transport icons: front-facing car and walking pedestrian.
export const modeKinds=['transit','car','walk'];
// Travel modes per region, in display order. Nonsan keeps its three modes; Fukuoka adds bike (ORS cycling) before walk,
// with car last so it sits on the right of the scrollable row.
export function modesFor(region){return region==='fukuoka'?['transit','bike','walk','car']:modeKinds;}
const ns='http://www.w3.org/2000/svg';
export function modeIcon(mode){
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('class','travel-mode-icon');
 const path=document.createElementNS(ns,'path');
 if(mode==='car'){
  path.setAttribute('d','M5.2 4.5h13.6c.9 0 1.6.5 1.9 1.4l1.6 4.8v7.9c0 .7-.5 1.2-1.2 1.2h-1.4c-.7 0-1.2-.5-1.2-1.2v-1.2h-13v1.2c0 .7-.5 1.2-1.2 1.2H2.9c-.7 0-1.2-.5-1.2-1.2v-7.9l1.6-4.8c.3-.9 1-1.4 1.9-1.4zM5.4 6.5 4.1 10h15.8l-1.3-3.5H5.4zm.4 5.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2zm12.4 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2z');
  path.setAttribute('fill','currentColor');path.setAttribute('fill-rule','evenodd');path.setAttribute('stroke','none');
 }else if(mode==='walk'){
  path.setAttribute('d','M13.2 1.7a2.15 2.15 0 1 0 0 4.3 2.15 2.15 0 0 0 0-4.3zM9.9 6.7l-3.7 2.1-2.1 4.6 1.8.8 1.8-3.7 2.3-1.1-1.5 6.3-3.6 5.6 1.9 1.2 4.1-5.7.8-2.6 2.2 3.1.7 5.1 2.2-.3-.8-6.1-2.8-4.1.7-2.9 2 2.3 3.7 1.2.6-1.9-3-1.1-2.8-3.4c-1-1.2-2.3-1.2-3.4-.6z');
  path.setAttribute('fill','currentColor');path.setAttribute('stroke','none');
 }else if(mode==='bike'){
  path.setAttribute('d','M2 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0m13 0a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M5.5 17.5 9 10l2.3 7.5H5.5M9 10h7l2.5 7.5M16 10l-4.7 7.5M7.5 7.5h3M14 6h2.3l-.3 4');
  path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.7');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
 }else if(mode==='rail'){
  path.setAttribute('d','M5 15V6q0-3 7-3t7 3v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zm0-5h14M8 17l-2 4m10-4 2 4M8 14h1m6 0h1');
  path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','round');
 }else{
  path.setAttribute('d','M4 16V5q0-2 8-2t8 2v11H4zm0-6h16M7 17v3m10-3v3M7 13h1m8 0h1');
  path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
 }
 svg.append(path);return svg;
}
