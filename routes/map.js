import {timeText} from './summary.js';
let vectorLoader;
function loadVector(){
  if(window.maplibregl&&window.L?.maplibreGL)return Promise.resolve();
  if(vectorLoader)return vectorLoader;
  const load=(url,ready)=>{if(ready())return Promise.resolve();return new Promise((resolve,reject)=>{let script=Array.from(document.scripts).find(s=>s.src===new URL(url,document.baseURI).href);const existing=!!script;if(!script){script=document.createElement('script');script.src=url;}const timeout=setTimeout(()=>reject(Error('map script timeout')),12000);script.addEventListener('load',()=>{clearTimeout(timeout);ready()?resolve():reject(Error('map script unavailable'));},{once:true});script.addEventListener('error',()=>{clearTimeout(timeout);reject(Error('map script error'));},{once:true});if(!existing)document.head.append(script);});};
  const css='https://unpkg.com/maplibre-gl@5.5.0/dist/maplibre-gl.css';if(!Array.from(document.querySelectorAll('link[rel=stylesheet]')).some(l=>l.href===css)){const link=document.createElement('link');link.rel='stylesheet';link.href=css;document.head.append(link);}
  vectorLoader=load('https://unpkg.com/maplibre-gl@5.5.0/dist/maplibre-gl.js',()=>!!window.maplibregl).then(()=>load('vendor/leaflet-maplibre-gl.js',()=>!!window.L?.maplibreGL)).catch(e=>{vectorLoader=null;throw e;});return vectorLoader;
}
function localizeRouteMap(map,base,config,lang){
  if(!['ko','ja','en'].includes(lang)||!config.routeTileUrl)return;
  const key=new URL(config.routeTileUrl).searchParams.get('apiKey');if(!key)return;
  let disposed=false,layer=null,gl=null,failed=false;map.once('unload',()=>{disposed=true;});
  function restore(){if(disposed||failed)return;failed=true;if(layer&&map.hasLayer(layer))map.removeLayer(layer);if(!map.hasLayer(base))base.addTo(map);}
  function localize(){if(disposed||failed||!gl)return;for(const l of gl.getStyle()?.layers||[]){if(l.type!=='symbol'||!JSON.stringify(l.layout?.['text-field']||'').includes('name'))continue;try{gl.setLayoutProperty(l.id,'text-field',['coalesce',['get','name:'+lang],['get','name_'+lang],['get','name'],['get','name:latin'],'']);}catch{}}}
  loadVector().then(()=>{if(disposed)return;try{layer=window.L.maplibreGL({style:'https://maps.geoapify.com/v1/styles/osm-bright/style.json?apiKey='+encodeURIComponent(key),interactive:false,attribution:config.routeAttribution,attributionControl:{customAttribution:config.routeAttribution}});layer.addTo(map);gl=layer.getMaplibreMap();gl.on('style.load',localize);gl.on('load',()=>{if(!disposed&&!failed){localize();if(map.hasLayer(base))map.removeLayer(base);}});gl.on('error',restore);localize();}catch{restore();}}).catch(restore);
}

// Retain all required provider credits; only the optional explanation is collapsible.
export function collectMapCredits(layers){
  return [...new Set(layers.map(layer=>layer.getAttribution?.()).filter(Boolean))];
}
function compactCredits(map,lang){
  const L=window.L,words=lang==='ja'?['地図データの提供元','地図・著作権情報']:lang==='en'?['Map data sources','Map & copyright information']:['지도 데이터 출처','지도 및 저작권 정보'];
  const control=L.control({position:'bottomright'});
  let root,credits,button,detail,links,pinned=false;
  const update=()=>{const layers=[];map.eachLayer(layer=>layers.push(layer));const items=collectMapCredits(layers);const html=items.join(' · ');credits.innerHTML=html;links.innerHTML=html;root.hidden=!items.length;};
  const show=on=>{detail.hidden=!on;button.setAttribute('aria-expanded',String(on));};
  const outside=e=>{if(pinned&&!root.contains(e.target)){pinned=false;show(false);}};
  control.onAdd=()=>{
    root=L.DomUtil.create('div','journey-map-credits');
    credits=L.DomUtil.create('span','journey-map-credit-line',root);
    button=L.DomUtil.create('button','journey-map-credit-toggle',root);button.type='button';button.textContent='ⓘ';button.setAttribute('aria-label',words[0]);button.setAttribute('aria-expanded','false');
    detail=L.DomUtil.create('section','journey-map-credit-detail',root);detail.hidden=true;
    const heading=L.DomUtil.create('strong','',detail);heading.textContent=words[1];links=L.DomUtil.create('div','journey-map-credit-links',detail);
    L.DomEvent.disableClickPropagation(root);L.DomEvent.disableScrollPropagation(root);
    root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')show(true);});
    root.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!pinned&&!root.contains(document.activeElement))show(false);});
    root.addEventListener('focusin',()=>show(true));
    root.addEventListener('focusout',e=>{if(!pinned&&!root.contains(e.relatedTarget)&&!root.matches(':hover'))show(false);});
    button.addEventListener('click',()=>{pinned=!pinned;show(pinned);});
    root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();pinned=false;show(false);}});
    document.addEventListener('pointerdown',outside);
    map.on('layeradd layerremove',update);update();return root;
  };
  control.onRemove=()=>{map.off('layeradd layerremove',update);document.removeEventListener('pointerdown',outside);};
  control.addTo(map);
}

export function makeMap(node,point,lang) {
  const L=window.L,config=window.MUSUBU_MAP_CONFIG;
  const map=L.map(node,{scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,attributionControl:false}).setView([point.lat,point.lng],14);map.zoomControl?.setPosition('topright');compactCredits(map,lang);
  const fallback=()=>L.tileLayer(config.tileUrl,{maxZoom:config.maxZoom,attribution:config.attribution}).addTo(map);
  if(config.routeTileUrl){const layer=L.tileLayer(L.Browser.retina?config.routeRetinaTileUrl:config.routeTileUrl,{maxZoom:config.maxZoom,attribution:config.routeAttribution}).addTo(map);let failed=false;layer.on('tileerror',()=>{if(failed)return;failed=true;map.removeLayer(layer);fallback();});if(lang)localizeRouteMap(map,layer,config,lang);}else fallback();
  return map;
}
export function routeMap(node,q,result,t,options=[],active=0,onOption) {
  const L=window.L,map=makeMap(node,q.destination,q.lang);
  L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
  const points=(result.geometry||[]).map(([lng,lat])=>[lat,lng]), bounds=L.latLngBounds(points);
  options.forEach((opt,n)=>{if(n===active||!opt.geometry?.length)return;const other=L.polyline(opt.geometry.map(([x,y])=>[y,x]),{color:'#84919a',weight:5,opacity:.8}).addTo(map);if(Number.isFinite(opt.durationS)){const text=document.createElement('span');text.textContent=timeText(opt.durationS,t);other.bindTooltip(text,{permanent:true,direction:'center',className:'journey-alt-label',opacity:1});}if(onOption)other.on('click',()=>onOption(n));});
  for(const [p,title] of [[q.origin,t('from')],[q.destination,t('to')]]){
    const label=document.createElement('span');label.textContent=title+' · '+p.name;label.title=p.name;
    L.circleMarker([p.lat,p.lng],{radius:7,color:p===q.origin?'#28649a':'#234c35',fillColor:p===q.origin?'#fff':'#335743',fillOpacity:1,weight:3}).addTo(map).bindTooltip(label,{permanent:true,direction:'top',offset:[0,-8],className:'journey-map-label '+(p===q.origin?'journey-start-label':'journey-end-label')}).bringToFront();
    bounds.extend([p.lat,p.lng]);
  }
  const stops=new Set();
  for(const leg of result.legs||[])for(const [coord,name] of [[leg.boardPoint,leg.board],[leg.alightPoint,leg.alight]]){
    if(!coord||stops.has(coord.join(',')))continue;
    stops.add(coord.join(','));
    const label=document.createElement('span');label.textContent=name||t(leg.mode);
    L.circleMarker([coord[1],coord[0]],{radius:5,color:'#335743',fillColor:'white',fillOpacity:1}).addTo(map).bindTooltip(label);
    bounds.extend([coord[1],coord[0]]);
  }
  map.fitBounds(bounds,{padding:[Math.min(90,Math.round(map.getSize().x*.14)),Math.min(65,Math.round(map.getSize().y*.14))],maxZoom:17,animate:false});
  if(points.length<2)return map;
  const dash=q.mode==='walk'?'3 7':null;
  L.polyline(points,{color:'#fff',weight:11,opacity:.95,dashArray:dash,interactive:false}).addTo(map);
  L.polyline(points,{color:'#20563a',weight:8,dashArray:dash,interactive:false}).addTo(map);
  const line=L.polyline(points,{color:'#2e9956',weight:5,dashArray:dash,interactive:false}).addTo(map);
  const arrows=L.layerGroup().addTo(map);
  function drawArrows(){arrows.clearLayers();if(q.mode!=='car')return;const size=map.getSize(),pixelBounds=L.bounds(L.point(-20,-20),size.add(L.point(20,20)));let remaining=85,count=0;for(let j=1;j<points.length;j++){const a=map.latLngToLayerPoint(points[j-1]),b=map.latLngToLayerPoint(points[j]),dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);if(!length)continue;while(remaining<=length){const layerPoint=L.point(a.x+dx*remaining/length,a.y+dy*remaining/length),p=map.layerPointToLatLng(layerPoint);if(!pixelBounds.contains(map.latLngToContainerPoint(p))||count>=160){remaining+=85;continue;}count++;const angle=Math.atan2(dy,dx)*180/Math.PI,icon=document.createElement('span');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 8 8');svg.setAttribute('width','8');svg.setAttribute('height','8');path.setAttribute('d','M2.5 2L5 4 2.5 6');path.setAttribute('fill','none');path.setAttribute('stroke','white');path.setAttribute('stroke-width','1.25');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);icon.append(svg);icon.style.transform='rotate('+angle+'deg)';L.marker(p,{interactive:false,keyboard:false,icon:L.divIcon({className:'journey-map-arrow',html:icon,iconSize:[8,8],iconAnchor:[4,4]})}).addTo(arrows);remaining+=85;}remaining-=length;}}map.on('moveend zoomend',drawArrows);drawArrows();
  // Keep the outline, fill and arrows synchronized during initial render.
  return map;
}
