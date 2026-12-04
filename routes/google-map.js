let loader,host,map;
function library(){
  if(window.google?.maps?.Map)return Promise.resolve(window.google.maps);
  if(loader)return loader;
  loader=(async()=>{
    const account=window.MUSUBU_ACCOUNT;await account.ensure();
    const {data}=await account.db.functions.invoke('travel-route',{body:{operation:'map-config'}});
    if(!data?.browserKey)throw Error('map unavailable');
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script'),url=new URL('https://maps.googleapis.com/maps/api/js');
      url.search=new URLSearchParams({key:data.browserKey,callback:'musubuRouteMapReady',loading:'async',v:'quarterly'});
      const stop=setTimeout(()=>reject(Error('map timeout')),15000);
      window.musubuRouteMapReady=()=>{clearTimeout(stop);resolve();};
      script.onerror=()=>{clearTimeout(stop);reject(Error('map unavailable'));};script.src=url;document.head.append(script);
    });
    return window.google.maps;
  })().catch(e=>{loader=null;throw e;});
  return loader;
}
const latLng=([lng,lat])=>({lat,lng});
export function googleMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton){
  let active=true,gm,highlighted,pin,userDot,userAccuracy;
  const overlays=[],handlers=[];
  function line(coords,color,walk=false,weight=5){
    if(!coords?.length)return;
    const path=new gm.Polyline({map,path:coords.map(latLng),strokeColor:color,strokeWeight:weight,strokeOpacity:walk?0:0.9,
      ...(walk?{icons:[{icon:{path:gm.SymbolPath.CIRCLE,scale:2.3,fillColor:color,fillOpacity:1,strokeOpacity:0},offset:'0',repeat:'9px'}]}:{})});
    overlays.push(path);return path;
  }
  function fit(coords){
    if(!gm||!active)return;
    const b=new gm.LatLngBounds();for(const p of coords)b.extend(p);map.fitBounds(b,44);
  }
  const reset=()=>fit([q.origin,q.destination,...(r.geometry||[]).map(latLng)]);
  function marker(point,label,color){
    const m=new gm.Marker({map,position:point,title:label,icon:{path:gm.SymbolPath.CIRCLE,scale:8,fillColor:color,fillOpacity:1,strokeColor:'white',strokeWeight:2}});overlays.push(m);
  }
  library().then(api=>{
    if(!active)return;gm=api;
    if(!host){host=document.createElement('div');host.style.cssText='width:100%;height:100%';}
    canvas.replaceChildren(host);
    if(!map)map=new gm.Map(host,{center:q.destination,zoom:14,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'greedy'});
    map.setOptions({zoomControl:true,zoomControlOptions:{position:gm.ControlPosition.RIGHT_TOP},cameraControl:false});
    map.controls[gm.ControlPosition.RIGHT_TOP].push(locate);map.controls[gm.ControlPosition.RIGHT_BOTTOM].push(fitButton);
    gm.event.trigger(map,'resize');
    options.forEach((o,i)=>{if(i!==index){const l=line(o.geometry,'#89958f',false,4);if(l)handlers.push(l.addListener('click',()=>onOption(i)));}});
    for(const leg of r.legs){
      line(leg.geometry,'#256342',leg.mode==='walk');
      for(const [p,label] of [[leg.boardPoint,leg.board],[leg.alightPoint,leg.alight]])if(p)marker(latLng(p),label,'#46885c');
    }
    marker(q.origin,t('from')+' · '+q.origin.name,'#2165aa');marker(q.destination,t('to')+' · '+q.destination.name,'#235b36');
    handlers.push(map.addListener('click',e=>onPick(e.latLng.toJSON())));reset();
  }).catch(()=>{if(active)canvas.textContent=t('unavailable');});
  return {reset,resize(){if(gm&&active)gm.event.trigger(map,'resize');},center(p,accuracy){if(gm){userDot?.setMap(null);userAccuracy?.setMap(null);if(Number.isFinite(accuracy))userAccuracy=new gm.Circle({map,center:p,radius:accuracy,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12,clickable:false});userDot=new gm.Marker({map,position:p,icon:{path:gm.SymbolPath.CIRCLE,scale:8,fillColor:'#2878e9',fillOpacity:1,strokeColor:'white',strokeWeight:3},clickable:false});map.setCenter(p);map.setZoom(16);}},
    place(p,drag){pin?.setMap(null);if(!gm)return;pin=new gm.Marker({map,position:p,draggable:true});handlers.push(pin.addListener('dragend',e=>drag(e.latLng.toJSON())));},
    highlight(coords){if(gm){highlighted?.setMap(null);highlighted=line(coords,'#193d2c',false,8);fit(coords.map(latLng));}},
    close(){active=false;for(const h of handlers)h.remove();for(const o of overlays)o.setMap(null);pin?.setMap(null);userDot?.setMap(null);userAccuracy?.setMap(null);if(host?.parentElement===canvas){map.controls[gm.ControlPosition.RIGHT_TOP].clear();map.controls[gm.ControlPosition.RIGHT_BOTTOM].clear();host.remove();}}
  };
}
