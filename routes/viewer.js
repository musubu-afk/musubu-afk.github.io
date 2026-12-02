import {makeMap,routeMap} from './map.js';
export function openViewer({q,r,t,point,content,parking,onClose}){
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  const dlg=el('dialog'),header=el('header'),canvas=el('div'),panel=el('aside'),fit=el('button',t('fit')),back=el('button',t('back')),close=el('button','×');
  const title=point?point.name:q.origin.name+' → '+q.destination.name;
  dlg.className='travel-viewer';dlg.setAttribute('aria-label',t('full'));close.setAttribute('aria-label',t('close'));
  header.append(el('b','MUSUBU'),el('strong',t('search')),back,close,el('small',title));
  const heading=el('h3',title);panel.append(heading);
  if(content)panel.append(content);
  if(parking)panel.append(parking.cloneNode(true));
  dlg.append(header,panel,canvas,fit);canvas.className='travel-canvas';fit.className='travel-fit';
  document.body.append(dlg);dlg.showModal();
  const map=point?makeMap(canvas,point):routeMap(canvas,q,r,t);
  if(point)window.L.circleMarker([point.lat,point.lng],{color:'#335743'}).addTo(map);
  map.scrollWheelZoom.enable();
  function reset(){if(!dlg.open)return;map.invalidateSize();if(point)map.setView([point.lat,point.lng],15);else map.fitBounds([...r.geometry.map(([x,y])=>[y,x]),[q.origin.lat,q.origin.lng],[q.destination.lat,q.destination.lng]],{padding:[22,22],maxZoom:17,animate:false});}
  const observer=new ResizeObserver(reset);observer.observe(canvas);fit.onclick=reset;
  back.onclick=close.onclick=()=>dlg.close();
  dlg.addEventListener('close',()=>{observer.disconnect();map.stop();map.remove();dlg.remove();onClose?.();},{once:true});
  let selected;
  function highlight(geometry){selected?.remove();selected=window.L.polyline(geometry.map(([x,y])=>[y,x]),{color:'#1b4837',weight:6}).addTo(map);map.fitBounds(selected.getBounds(),{maxZoom:17,padding:[18,18]});}
  return {close:()=>dlg.close(),highlight};
}
