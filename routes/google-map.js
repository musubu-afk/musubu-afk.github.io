import {mapControls} from './map-controls.js';
let loader,authFailed=false,activeAuthFailure=null;
const cache=new Map();
const previousAuth=window.gm_authFailure;
window.gm_authFailure=()=>{authFailed=true;window.dispatchEvent(new CustomEvent('musubu:map-auth-error',{detail:{provider:'google'}}));activeAuthFailure?.();if(typeof previousAuth==='function')previousAuth();};
export function loadGoogleMaps(){
  if(authFailed)return Promise.reject(Error('Google Maps authorization failed'));
  if(window.google?.maps?.Map)return Promise.resolve(window.google.maps);
  if(loader)return loader;
  loader=(async()=>{
    const account=window.MUSUBU_ACCOUNT;await account.ensure();
    const {data}=await account.db.functions.invoke('travel-route',{body:{operation:'map-config'}});
    if(!data?.browserKey)throw Error('Google Maps browser key unavailable');
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script'),url=new URL('https://maps.googleapis.com/maps/api/js');
      url.search=new URLSearchParams({key:data.browserKey,callback:'musubuRouteMapReady',loading:'async',v:'quarterly'});
      const fail=()=>{clearTimeout(stop);script.remove();delete window.musubuRouteMapReady;reject(Error('map unavailable'));};const stop=setTimeout(fail,15000);activeAuthFailure=fail;
      window.musubuRouteMapReady=()=>{clearTimeout(stop);delete window.musubuRouteMapReady;activeAuthFailure=null;resolve();};
      script.onerror=fail;script.src=url;document.head.append(script);
    });
    return window.google.maps;
  })().catch(e=>{loader=null;throw e;});
  return loader;
}
const latLng=([lng,lat])=>({lat,lng});
export function googleMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton,point,slot='viewer'){
  let host,map;let active=true,gm,highlighted,pin,userDot,userAccuracy,info;
  const overlays=[],handlers=[],lots=[];
  const controls=mapControls(locate,t,delta=>{if(active&&map)map.setZoom(map.getZoom()+delta);});
  function line(coords,color,walk=false,weight=5){
    if(!coords?.length)return;
    const path=new gm.Polyline({map,path:coords.map(latLng),strokeColor:color,strokeWeight:weight,strokeOpacity:walk?0:0.9,
      ...(walk?{icons:[{icon:{path:gm.SymbolPath.CIRCLE,scale:2.3,fillColor:color,fillOpacity:1,strokeOpacity:0},offset:'0',repeat:'9px'}]}:{})});
    overlays.push(path);return path;
  }
  function fit(coords){
    if(!gm||!map||!active)return;
    const b=new gm.LatLngBounds();for(const p of coords)b.extend(p);map.fitBounds(b,44);
  }
  const reset=()=>{if(!gm||!map||!active)return;if(point){map.setCenter(point);map.setZoom(15);}else fit([q.origin,q.destination,...(r.geometry||[]).map(latLng),...(r.legs||[]).flatMap(l=>(l.geometry||[]).map(latLng))]);};
  function marker(point,label,color){
    const m=new gm.Marker({map,position:point,title:label,icon:{path:gm.SymbolPath.CIRCLE,scale:8,fillColor:color,fillOpacity:1,strokeColor:'white',strokeWeight:2}});overlays.push(m);
  }
  const ready=loadGoogleMaps().then(api=>{
    if(!active)throw Error('closed');gm=api;
    const saved=cache.get(slot);if(saved){({host,map}=saved);}else{host=document.createElement('div');host.style.cssText='width:100%;height:100%';}
    canvas.replaceChildren(host,controls);
    if(!map){map=new gm.Map(host,{center:point||q.destination,zoom:14,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'greedy'});cache.set(slot,{host,map,loaded:false});}
    map.setOptions({zoomControl:false,cameraControl:false});
    map.controls[gm.ControlPosition.RIGHT_BOTTOM].push(fitButton);
    gm.event.trigger(map,'resize');
    options.forEach((o,i)=>{if(i!==index){const l=line(o.geometry,'#89958f',false,4);if(l)handlers.push(l.addListener('click',()=>onOption(i)));}});
    if(r.geometry?.length&&!(r.legs||[]).some(l=>l.geometry?.length))line(r.geometry,'#256342',q.mode==='walk');
    for(const leg of r.legs||[]){
      line(leg.geometry,leg.mode==='bus'||leg.mode==='rail'?'#4277d5':'#256342',leg.mode==='walk');
      for(const [p,label] of [[leg.boardPoint,leg.board],[leg.alightPoint,leg.alight]])if(p)marker(latLng(p),label,'#46885c');
    }
    if(point)marker(point,point.name,'#235b36');else{marker(q.origin,t('from')+' · '+q.origin.name,'#2165aa');marker(q.destination,t('to')+' · '+q.destination.name,'#235b36');}
    handlers.push(map.addListener('click',e=>onPick(e.latLng.toJSON())));return new Promise((resolve,reject)=>{let timer;const listener=gm.event.addListenerOnce(map,'tilesloaded',()=>{clearTimeout(timer);activeAuthFailure=null;const saved=cache.get(slot);if(saved)saved.loaded=true;resolve();});const fail=()=>{clearTimeout(timer);listener.remove();activeAuthFailure=null;reject(Error('Google map unavailable'));};activeAuthFailure=fail;timer=setTimeout(fail,18000);if(authFailed){fail();return;}reset();if(cache.get(slot)?.loaded){clearTimeout(timer);listener.remove();activeAuthFailure=null;resolve();}});
  });
  return {ready,reset,getCenter(){return map?.getCenter()?.toJSON()||point||q.destination;},resize(){if(gm&&map&&active)gm.event.trigger(map,'resize');},center(p,accuracy){if(gm){userDot?.setMap(null);userAccuracy?.setMap(null);if(Number.isFinite(accuracy))userAccuracy=new gm.Circle({map,center:p,radius:accuracy,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12,clickable:false});userDot=new gm.Marker({map,position:p,icon:{path:gm.SymbolPath.CIRCLE,scale:8,fillColor:'#2878e9',fillOpacity:1,strokeColor:'white',strokeWeight:3},clickable:false});map.setCenter(p);}},
    place(p,drag){pin?.setMap(null);if(!gm)return;pin=new gm.Marker({map,position:p,draggable:true});handlers.push(pin.addListener('dragend',e=>drag(e.latLng.toJSON())));},
    highlight(coords){if(gm){highlighted?.setMap(null);highlighted=line(coords,'#193d2c',false,8);fit(coords.map(latLng));}},
    clearSelection(){pin?.setMap(null);pin=null;},
    clearParking(){info?.close();lots.splice(0).forEach(m=>m.setMap(null));},
    parking(p,content){if(!gm)return null;const m=new gm.Marker({map,position:p,title:p.name,label:{text:'P',color:'white',fontWeight:'bold'},icon:{path:gm.SymbolPath.CIRCLE,scale:12,fillColor:'#426eaa',fillOpacity:1,strokeColor:'white',strokeWeight:2}});lots.push(m);const show=()=>{info?.close();info=new gm.InfoWindow({content});map.setCenter(p);map.setZoom(16);info.open({map,anchor:m});};handlers.push(m.addListener('click',show));return {show};},
    fitParking(ps){if(ps.length===1){map.setCenter(ps[0]);map.setZoom(16);}else fit(ps);},
    close(){active=false;controls.remove();info?.close();lots.forEach(m=>m.setMap(null));for(const h of handlers)h.remove();for(const o of overlays)o.setMap(null);pin?.setMap(null);userDot?.setMap(null);userAccuracy?.setMap(null);if(gm&&map&&host?.parentElement===canvas){map.controls[gm.ControlPosition.RIGHT_TOP].clear();map.controls[gm.ControlPosition.RIGHT_BOTTOM].clear();host.remove();}}
  };
}
