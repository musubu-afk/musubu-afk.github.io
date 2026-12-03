import {googleMap} from './google-map.js';
import {makeMap,routeMap} from './map.js';
import {routeInfo,routeBadges,sortedIndices} from './summary.js';
export function openViewer({q,r,t,point,content,parking,onClose,lang,options,index,onOption,onChange,routeOptions=[],bindForm,runAgain}){
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  const dlg=el('dialog'),header=el('header'),canvas=el('div'),panel=el('aside'),fit=el('button',t('fit')),back=el('button',t('back')),close=el('button','×');
  const title=point?point.name:q.origin.name+' → '+q.destination.name;
  dlg.className='travel-viewer';dlg.setAttribute('aria-label',t('full'));close.setAttribute('aria-label',t('close'));
  header.append(el('b','MUSUBU'),el('strong',t('viewerTitle')),close,el('small',title));
  const heading=el('h3',title);panel.append(heading);
  if(content)panel.append(content);
  if(parking)panel.append(parking.cloneNode(true));
  const searchPanel=el('section');searchPanel.className='journey-search';if(!point){dlg.classList.add('journey-three');dlg.append(header,searchPanel,panel,canvas,fit);}else dlg.append(header,panel,canvas,fit);canvas.className='travel-canvas';fit.className='travel-fit';
  document.body.append(dlg);dlg.showModal();
  const locate=el('button','◎');
  const usesGoogle=!point&&r.provider==='google';
  const g=usesGoogle?googleMap(canvas,q,r,t,routeOptions,index,onOption,p=>{if(edit)selectPin(p,edit);},locate,fit):null;
  const map=g?null:point?makeMap(canvas,point):routeMap(canvas,q,r,t,routeOptions,index,onOption);
  if(point)window.L.circleMarker([point.lat,point.lng],{color:'#335743'}).addTo(map);
  map?.scrollWheelZoom.enable();
  const layers=map?window.L.layerGroup().addTo(map):null,controller=new AbortController();
  let edit=null,pin=null,selection=0,parkingGroup=null;
  let selectPin,restoreForm,submitted=false;
  if(!point){
    const controls=el('div');controls.className='journey-controls';
    const select=(label,items,active,fn)=>{const wrapper=el('label',label),select=el('select');items.forEach(([value,text])=>{const opt=el('option',text);opt.value=value;select.append(opt);});select.value=active;select.onchange=()=>fn(select.value);wrapper.append(select);controls.append(wrapper);};
    const modes=el('div');modes.className='journey-mode-tabs';for(const m of ['transit','car','walk']){const b=el('button',t(m));const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',({transit:'M4 16V5q0-2 8-2t8 2v11H4zm0-6h16M7 17v3m10-3v3M7 13h1m8 0h1',car:'M3 16v-5l3-6h12l3 6v5H3zm1-5h16M6 16v3m12-3v3',walk:'M12 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4m-4 18 4-8 3 3 1 5m-8-9 4-4 4 4h3'})[m]);svg.append(path);b.prepend(svg);b.setAttribute('aria-pressed',String(m===q.mode));b.onclick=()=>{if(m!==q.mode)onChange('mode',m);};modes.append(b);}searchPanel.append(modes);
    const message=el('p'),confirm=el('button',t('confirmPin'));message.setAttribute('role','status');confirm.hidden=true;
    selectPin=async(latlng,field,name)=>{
      const ticket=++selection,p={lat:latlng.lat,lng:latlng.lng,kind:'pin',name:name||latlng.lat.toFixed(5)+', '+latlng.lng.toFixed(5)};
      layers?.clearLayers();if(g)g.place(latlng,p=>selectPin(p,field));else{const marker=window.L.marker(latlng,{draggable:true}).addTo(layers);marker.on('dragend',()=>selectPin(marker.getLatLng(),field));}confirm.hidden=true;pin=null;message.textContent=p.name;
      if(!name){try{p.name=await window.MUSUBU_JOURNEY_LOOKUP('reverse',p,q.region,lang,controller.signal)||p.name;}catch{}}
      if(ticket!==selection||!dlg.open)return;
      pin={field,p};message.textContent=p.name;confirm.hidden=false;
    }
    const endpoints=el('div');endpoints.className='journey-endpoint-list';for(const [field,label] of [['origin','from'],['destination','to']]){const b=el('button');b.className='journey-endpoint';b.dataset.field=field;b.append(el('small',t(label)),el('strong',q[field].name),el('span',t('map')));b.onclick=()=>{
      selection++;edit=edit===field?null:field;pin=null;layers?.clearLayers();confirm.hidden=true;message.textContent=edit?t('pickHint'):'';
    };endpoints.append(b);}searchPanel.append(endpoints);
    map?.on('click',e=>{if(edit)selectPin(e.latlng,edit);});
    confirm.onclick=()=>{if(pin)onChange(pin.field,pin.p);};
    controls.append(message,confirm);searchPanel.append(controls);const find=el('button',t('search'));find.className='journey-search-again';find.onclick=()=>{if(pin)onChange(pin.field,pin.p);else onChange('mode',q.mode);};searchPanel.append(find);
    if(bindForm){restoreForm=bindForm(searchPanel);modes.remove();endpoints.remove();find.remove();}
    const routeList=el('div');routeList.className='journey-route-list';const filters=el('div'),results=el('div');filters.className='journey-sort-tabs';results.className='journey-view-options';
    function renderList(key){results.replaceChildren();const ids=key?sortedIndices(routeOptions,key):options.map((_,n)=>n);for(const n of ids){const opt=routeOptions[n],b=el('button');b.className='journey-route-option';b.setAttribute('aria-pressed',String(n===index));const info=opt?routeInfo(opt,q,t):null;const tags=opt?routeBadges(routeOptions,n,t):[];const tag=el('small');tag.className='journey-option-heading';const num=el('span',String(n+1));num.className='journey-option-number';tag.append(el('span',tags.join(' · ')||t('alternative')));const metrics=el('div');metrics.className='journey-option-metrics';if(info){metrics.append(el('strong',info.time),el('span',info.distance));}else metrics.append(el('strong',options[n]));const chevron=el('span','›');chevron.className='journey-option-chevron';b.append(tag,metrics,chevron);if(info?.cost){const cost=el('small',info.cost);cost.className='journey-option-extra';b.append(cost);}if(info?.routeText){const road=el('small',info.routeText);road.className='journey-option-extra';b.append(road);}b.onclick=()=>{if(n!==index)onOption(n);};results.append(b);}}
    if(options.length){for(const [key,label] of [['',t('foundRoutes')+' '+options.length],['durationS',t('fast')],['distanceM',t('short')],...(q.mode==='transit'?[['transfers',t('few')]]:[])]){const b=el('button',label);b.setAttribute('aria-pressed',String(!key));b.onclick=()=>{for(const x of filters.children)x.setAttribute('aria-pressed',String(x===b));renderList(key);};filters.append(b);}routeList.append(filters,results);renderList('');searchPanel.append(routeList);}
    const tabs=el('div');tabs.className='journey-detail-tabs';const detailPane=el('section');detailPane.className='journey-detail-pane';const parkingPane=el('section');parkingPane.className='journey-parking-pane';const visitPane=el('section');visitPane.className='journey-visit-pane';if(content)detailPane.append(content);const visit=panel.querySelector(':scope > details');if(visit){visit.open=true;visitPane.append(visit);}else visitPane.append(el('p',t('noVisit')));const groups=[['routeTab',detailPane],...(q.mode==='car'?[['lot',parkingPane]]:[]),...(q.mode==='transit'&&visit?[['visitTab',visitPane]]:[])];for(const [name,pane] of groups){const b=el('button',t(name));b.setAttribute('aria-pressed',String(name==='routeTab'));b.onclick=()=>{for(const [,p] of groups)p.hidden=p!==pane;for(const x of tabs.children)x.setAttribute('aria-pressed',String(x===b));};pane.hidden=name!=='routeTab';tabs.append(b);panel.append(pane);}heading.remove();panel.prepend(tabs);if(groups.length===1){tabs.replaceChildren(el('h3',t('steps')));}
    if(matchMedia('(max-width:850px)').matches&&options.length)panel.insertBefore(routeList,tabs);
    if(r.externalLinks?.length){const external=el('div');external.className='journey-external';for(const l of r.externalLinks){const a=el('a',l.label+' ↗');a.href=l.url;a.target='_blank';a.rel='noopener noreferrer';external.append(a);}detailPane.append(external);}
    const sheet=el('button',t('steps'));sheet.className='journey-sheet';sheet.setAttribute('aria-expanded','true');
    sheet.onclick=()=>{const folded=panel.classList.toggle('folded');sheet.setAttribute('aria-expanded',String(!folded));};panel.prepend(sheet);
    if(q.mode==='car'){
      const lots=el('section'),search=el('button',t('nearParking')),list=el('div');lots.append(search,list);parkingPane.append(lots);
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
  function reset(){if(!dlg.open)return;if(g){g.reset();return;}map.invalidateSize();if(point)map.setView([point.lat,point.lng],15);else map.fitBounds([...(r.geometry||[]).map(([x,y])=>[y,x]),[q.origin.lat,q.origin.lng],[q.destination.lat,q.destination.lng],...(r.legs||[]).flatMap(l=>[l.boardPoint,l.alightPoint].filter(Boolean).map(([x,y])=>[y,x]))],{padding:[Math.min(90,Math.round(map.getSize().x*.14)),Math.min(65,Math.round(map.getSize().y*.14))],maxZoom:17,animate:false});}
  locate.className='journey-locate';locate.setAttribute('aria-label',t('location'));locate.title=t('location');
  locate.onclick=()=>navigator.geolocation?.getCurrentPosition(pos=>{if(!dlg.open)return;const p={lat:pos.coords.latitude,lng:pos.coords.longitude};if(g)g.center(p);else map.setView(p,16);},()=>{locate.title=t('denied');locate.setAttribute('aria-label',t('denied'));});
  if(map){const c=window.L.control({position:'topleft'});c.onAdd=()=>{window.L.DomEvent.disableClickPropagation(locate);return locate;};c.addTo(map);const bounds=window.L.control({position:'bottomright'});bounds.onAdd=()=>{window.L.DomEvent.disableClickPropagation(fit);return fit;};bounds.addTo(map);}
  const observer=new ResizeObserver(()=>{if(dlg.open)map?.invalidateSize({pan:false});});observer.observe(canvas);fit.onclick=reset;requestAnimationFrame(reset);
  back.onclick=close.onclick=()=>dlg.close();
  dlg.addEventListener('close',()=>{selection++;controller.abort();observer.disconnect();g?.close();map?.stop();map?.remove();restoreForm?.();dlg.remove();onClose?.();if(submitted)runAgain?.();},{once:true});
  let selected;
  function highlight(geometry){if(g){g.highlight(geometry);return;}selected?.remove();selected=window.L.polyline(geometry.map(([x,y])=>[y,x]),{color:'#1b4837',weight:6}).addTo(map);map.fitBounds(selected.getBounds(),{maxZoom:17,padding:[18,18]});}
  return {close:()=>dlg.close(),highlight,...(bindForm?{invalidate:()=>dlg.classList.add('journey-editing'),submit:()=>{submitted=true;dlg.close();}}:{})};
}
