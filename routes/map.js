export function makeMap(node,point) {
  const L=window.L,config=window.MUSUBU_MAP_CONFIG;
  const map=L.map(node,{scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false}).setView([point.lat,point.lng],14);
  const fallback=()=>L.tileLayer(config.tileUrl,{maxZoom:config.maxZoom,attribution:config.attribution}).addTo(map);
  if(config.routeTileUrl){const layer=L.tileLayer(L.Browser.retina?config.routeRetinaTileUrl:config.routeTileUrl,{maxZoom:config.maxZoom,attribution:config.routeAttribution}).addTo(map);let failed=false;layer.on('tileerror',()=>{if(failed)return;failed=true;map.removeLayer(layer);fallback();});}else fallback();
  return map;
}
export function routeMap(node,q,result,t,options=[],active=0,onOption) {
  const L=window.L,map=makeMap(node,q.destination);
  L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
  const points=(result.geometry||[]).map(([lng,lat])=>[lat,lng]), bounds=L.latLngBounds(points);
  options.forEach((opt,n)=>{if(n===active||!opt.geometry?.length)return;const other=L.polyline(opt.geometry.map(([x,y])=>[y,x]),{color:'#8b98a1',weight:6,opacity:.75}).addTo(map);if(onOption)other.on('click',()=>onOption(n));});
  for(const [p,title] of [[q.origin,t('from')],[q.destination,t('to')]]){
    const label=document.createElement('span');label.textContent=title+' · '+p.name;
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
  map.fitBounds(bounds,{padding:[16,16],maxZoom:17,animate:false});
  if(points.length<2)return map;
  const outline=L.polyline(points,{color:'#fff',weight:9,opacity:.95,interactive:false}).addTo(map);
  const line=L.polyline(points,{color:'#12804b',weight:6,dashArray:q.mode==='walk'?'3 7':null,interactive:false}).addTo(map);
  const arrows=L.layerGroup().addTo(map);
  function drawArrows(){arrows.clearLayers();if(q.mode!=='car')return;const size=map.getSize(),pixelBounds=L.bounds(L.point(-20,-20),size.add(L.point(20,20)));let remaining=85,count=0;for(let j=1;j<points.length;j++){const a=map.latLngToLayerPoint(points[j-1]),b=map.latLngToLayerPoint(points[j]),dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);if(!length)continue;while(remaining<=length){const layerPoint=L.point(a.x+dx*remaining/length,a.y+dy*remaining/length),p=map.layerPointToLatLng(layerPoint);if(!pixelBounds.contains(map.latLngToContainerPoint(p))||count>=160){remaining+=85;continue;}count++;const angle=Math.atan2(dy,dx)*180/Math.PI,icon=document.createElement('span');icon.textContent='➤';icon.style.transform='rotate('+angle+'deg)';L.marker(p,{interactive:false,keyboard:false,icon:L.divIcon({className:'journey-map-arrow',html:icon,iconSize:[14,14],iconAnchor:[7,7]})}).addTo(arrows);remaining+=85;}remaining-=length;}}map.on('moveend zoomend',drawArrows);drawArrows();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const start=performance.now(),duration=700;
    let frame;
    function draw(now){
      const progress=Math.min(1,(now-start)/duration);
      line.setLatLngs(points.slice(0,Math.max(2,Math.ceil(points.length*progress))));
      if(progress<1)frame=requestAnimationFrame(draw);
    }
    frame=requestAnimationFrame(draw);map.once('unload',()=>cancelAnimationFrame(frame));
  }
  return map;
}
