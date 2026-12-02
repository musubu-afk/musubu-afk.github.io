import {makeMap,routeMap} from './map.js';
export function openViewer({q,r,t,point,content,parking,onClose,lang,options,index,onOption,onChange}){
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
  const layers=window.L.layerGroup().addTo(map),controller=new AbortController();
  let edit=null,pin=null,selection=0,parkingGroup=null;
  if(!point){
    const controls=el('div');controls.className='journey-controls';
    const select=(label,items,active,fn)=>{const wrapper=el('label',label),select=el('select');items.forEach(([value,text])=>{const opt=el('option',text);opt.value=value;select.append(opt);});select.value=active;select.onchange=()=>fn(select.value);wrapper.append(select);controls.append(wrapper);};
    select(t('mode'),['transit','car','walk'].map(m=>[m,t(m)]),q.mode,v=>onChange('mode',v));
    if(options.length>1)select(t('options'),options.map((label,i)=>[String(i),(i+1)+' · '+label]),String(index),v=>onOption(Number(v)));
    const message=el('p'),confirm=el('button',t('confirmPin'));message.setAttribute('role','status');confirm.hidden=true;
    async function selectPin(latlng,field,name){
      const ticket=++selection,p={lat:latlng.lat,lng:latlng.lng,kind:'pin',name:name||latlng.lat.toFixed(5)+', '+latlng.lng.toFixed(5)};
      layers.clearLayers();const marker=window.L.marker(latlng,{draggable:true}).addTo(layers);
      marker.on('dragend',()=>selectPin(marker.getLatLng(),field));confirm.hidden=true;pin=null;message.textContent=p.name;
      if(!name){try{p.name=await window.MUSUBU_JOURNEY_LOOKUP('reverse',p,q.region,lang,controller.signal)||p.name;}catch{}}
      if(ticket!==selection||!dlg.open)return;
      pin={field,p};message.textContent=p.name;confirm.hidden=false;
    }
    for(const [field,label] of [['origin','from'],['destination','to']]){const b=el('button',t(label)+' · '+t('map'));b.onclick=()=>{
      selection++;edit=edit===field?null:field;pin=null;layers.clearLayers();confirm.hidden=true;message.textContent=edit?t('pickHint'):'';
    };controls.append(b);}
    map.on('click',e=>{if(edit)selectPin(e.latlng,edit);});
    confirm.onclick=()=>{if(pin)onChange(pin.field,pin.p);};
    controls.append(message,confirm);panel.insertBefore(controls,content);
    const sheet=el('button',t('steps'));sheet.className='journey-sheet';sheet.setAttribute('aria-expanded','true');
    sheet.onclick=()=>{const folded=panel.classList.toggle('folded');sheet.setAttribute('aria-expanded',String(!folded));};panel.prepend(sheet);
    if(q.mode==='car'){
      const lots=el('section'),search=el('button',t('nearParking')),list=el('div');lots.append(search,list);panel.append(lots);
      search.onclick=async()=>{
        search.disabled=true;list.textContent=t('loading');
        try{
          const results=await window.MUSUBU_JOURNEY_LOOKUP('parking',q.destination,q.region,lang,controller.signal);
          if(!dlg.open)return;
          list.replaceChildren();parkingGroup?.remove();parkingGroup=window.L.layerGroup().addTo(map);
          if(!results.length)list.textContent=t('emptyLots');
          for(const place of results){
            const name=place.name||t('lot'),btn=el('button',[name,place.distance!=null?Math.round(place.distance)+' m':null].filter(Boolean).join(' · '));
            const popup=el('div');popup.append(el('strong',name),el('p',place.address||''),el('small',place.distance!=null?Math.round(place.distance)+' m':''));const route=el('button',t('to')+' · '+t('search'));popup.append(route);
            route.onclick=()=>onChange('destination',{...place,name:place.name||place.address||name});
            const marker=window.L.marker([place.lat,place.lng],{icon:window.L.divIcon({className:'journey-parking',html:'P',iconSize:[24,24]}),title:name}).addTo(parkingGroup).bindPopup(popup);
            btn.onclick=()=>{map.setView(marker.getLatLng(),16);marker.openPopup();};list.append(btn);
          }
          const credit=el('a','Geoapify · OpenStreetMap');credit.href='https://www.geoapify.com/';credit.target='_blank';credit.rel='noopener';list.append(credit);
        }catch{if(dlg.open)list.textContent=t('unavailable');}finally{search.disabled=false;}
      };
    }
  }
  function reset(){if(!dlg.open)return;map.invalidateSize();if(point)map.setView([point.lat,point.lng],15);else map.fitBounds([...(r.geometry||[]).map(([x,y])=>[y,x]),[q.origin.lat,q.origin.lng],[q.destination.lat,q.destination.lng]],{padding:[22,22],maxZoom:17,animate:false});}
  const observer=new ResizeObserver(reset);observer.observe(canvas);fit.onclick=reset;
  back.onclick=close.onclick=()=>dlg.close();
  dlg.addEventListener('close',()=>{selection++;controller.abort();observer.disconnect();map.stop();map.remove();dlg.remove();onClose?.();},{once:true});
  let selected;
  function highlight(geometry){selected?.remove();selected=window.L.polyline(geometry.map(([x,y])=>[y,x]),{color:'#1b4837',weight:6}).addTo(map);map.fitBounds(selected.getBounds(),{maxZoom:17,padding:[18,18]});}
  return {close:()=>dlg.close(),highlight};
}
