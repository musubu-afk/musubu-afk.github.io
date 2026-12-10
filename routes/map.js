import {placeLayer,placeMarker} from './nearby-places.js?v=journey-poi1';
import {routeOutline,routePaths,routePins,mapPins,placePopup,closePlacePopup,directionMarkers,directionIcon} from './route-map-style.js?v=u1';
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
export function routeMap(node,q,result,t,places=[]) {
  const L=window.L,map=makeMap(node,q.destination,q.lang);
  L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
  const paths=routePaths(q,result),group=L.layerGroup().addTo(map);
  const bounds=L.latLngBounds([q.origin,q.destination].map(p=>[p.lat,p.lng]));
  const point=p=>[p.lat,p.lng];
  for(const path of paths){
    const coordinates=path.coordinates.map(([lng,lat])=>[lat,lng]);bounds.extend(L.latLngBounds(coordinates));
    const width=q.mode==='walk'?5:6;
    if(!path.dotted)L.polyline(coordinates,{color:routeOutline,weight:width+2,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(group);
    L.polyline(coordinates,{color:path.color,weight:path.dotted?4:width,dashArray:path.dotted?'1 8':null,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(group);
  }
  const pins=routePins(q,result,t);
  let parking=[];
  const nearby=placeLayer(places,spec=>{
    const button=placeMarker(spec);
    L.DomEvent.disableClickPropagation(button);button.onclick=()=>select(spec);
    const marker=L.marker(point(spec.point),{icon:L.divIcon({className:'journey-poi-leaflet',html:button,iconSize:[24,24]})}).addTo(map);
    return ()=>marker.remove();
  });
  function refreshPlaces(){
    const size=map.getSize();
    nearby.refresh([...pins.map(pin=>pin.point),...parking],p=>map.latLngToContainerPoint(point(p)),
      {zoom:map.getZoom(),width:size.x,height:size.y});
  }
  map.setPlaceParking=points=>{parking=points;refreshPlaces();};
  map.on('unload',()=>{nearby.clear();closePlacePopup(node);});
  for(const spec of mapPins(q,pins,{t})){
    const label=document.createElement('span');label.textContent=spec.label||spec.role;
    const location=point(spec.point);bounds.extend(location);
    L.circleMarker(location,{radius:spec.kind==='stop'?5:7,color:spec.kind==='start'?'#1761bb':'#256342',fillColor:spec.kind==='stop'?'white':spec.kind==='start'?'#1761bb':'#256342',fillOpacity:1,weight:2}).addTo(group)
      .bindTooltip(label,{permanent:true,direction:'top',offset:[0,-6],className:'journey-pin-label '+spec.kind})
      .on('click',()=>select(spec)).bringToFront();
  }
  let selectedStop;
  function select(spec,pan=false){
    // 9.1: the viewer follows a marker tap in the step list (same event for every map provider).
    if(!pan)node.dispatchEvent(new CustomEvent('journey-pin',{detail:{kind:spec.kind,legIndex:spec.legIndex,position:spec.position}}));
    selectedStop?.remove();selectedStop=null;
    if(pan||spec.kind==='stop')map.panTo(point(spec.point));
    if(spec.kind==='stop'){
      closePlacePopup(node);
      selectedStop=L.circleMarker(point(spec.point),{radius:10,color:'#256342',weight:2,fill:false,interactive:false}).addTo(map);
    }else placePopup(node,spec,t);
  }
  map.focusRouteStop=spec=>select(spec,true);
  map.fitBounds(bounds,{padding:[Math.min(90,Math.round(map.getSize().x*.14)),Math.min(65,Math.round(map.getSize().y*.14))],maxZoom:17,animate:false});
  const arrows=L.layerGroup().addTo(map);
  // 사용자 검수 1차: the same map can drop the route (search edited) and show other layers; it is not made again.
  map.clearRoute=()=>{group.clearLayers();arrows.clearLayers();paths.length=0;pins.length=0;selectedStop?.remove();closePlacePopup(node);refreshPlaces();};
  function drawArrows(){
    arrows.clearLayers();
    for(const path of paths.filter(path=>!path.dotted)){
      const size=map.getSize();
      const pixels=path.coordinates.map(([lng,lat])=>map.latLngToContainerPoint([lat,lng]));
      for(const p of directionMarkers(pixels,size.x,size.y)){
        L.marker(map.containerPointToLatLng([p.x,p.y]),{interactive:false,keyboard:false,
          icon:L.divIcon({className:'journey-map-arrow',html:directionIcon(p.angle),iconSize:[10,10],iconAnchor:[5,5]})}).addTo(arrows);
      }
    }
  }
  map.on('moveend',()=>{drawArrows();refreshPlaces();});drawArrows();refreshPlaces();
  return map;
}
