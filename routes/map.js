export function makeMap(node,point) {
  const L=window.L,config=window.MUSUBU_MAP_CONFIG;
  const map=L.map(node,{scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false}).setView([point.lat,point.lng],14);
  L.tileLayer(config.tileUrl,{maxZoom:config.maxZoom,attribution:config.attribution}).addTo(map);
  return map;
}
export function routeMap(node,q,result,t) {
  const L=window.L,map=makeMap(node,q.destination);
  const points=(result.geometry||[]).map(([lng,lat])=>[lat,lng]), bounds=L.latLngBounds(points);
  for(const [p,title] of [[q.origin,t('from')],[q.destination,t('to')]]){
    const label=document.createElement('span');label.textContent=title+' · '+p.name;
    L.circleMarker([p.lat,p.lng],{radius:7,color:p===q.origin?'#28649a':'#234c35',fillColor:p===q.origin?'#fff':'#335743',fillOpacity:1,weight:3}).addTo(map).bindTooltip(label).bringToFront();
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
  const line=L.polyline(points,{color:'#276445',weight:5,dashArray:q.mode==='walk'?'3 7':null}).addTo(map);
  line.bringToBack();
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
