import {routeOutline,routePaths,routePins,placePopup,arrangeLabels} from './route-map-style.js?v=journey-live1';
import {mapControls} from './map-controls.js';
import {sdkLoader} from './sdk-loader.js';
let authFailed=false;
const cache=new Map();
const previousAuth=window.gm_authFailure;
window.gm_authFailure=()=>{
  authFailed=true;
  window.dispatchEvent(new CustomEvent('musubu:map-auth-error',{detail:{provider:'google'}}));
  previousAuth?.();
};
let browserKey;
async function googleBrowserKey(){
  if(browserKey)return browserKey;
  const account=window.MUSUBU_ACCOUNT;
  await account.ensure();
  const {data,error}=await account.db.functions.invoke('travel-route',{body:{operation:'map-config'}});
  if(error){const status=error.context?.status;throw Error(status===429?'Google quota exceeded':[401,403].includes(status)?'Google authorization failed':'Google configuration network error');}
  if(!data?.browserKey)throw Error('Google map configuration missing');
  browserKey=data.browserKey;
  return browserKey;
}
export const loadGoogleMaps=sdkLoader('google',()=>window.google?.maps,async (_,callback)=>{
  const url=new URL('https://maps.googleapis.com/maps/api/js');
  url.search=new URLSearchParams({key:await googleBrowserKey(),callback,loading:'async',v:'quarterly'});
  return url;
});
const latLng=([lng,lat])=>({lat,lng});
export function googleMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton,point,slot='viewer'){
  let host,map,cancelWait;let active=true,gm,highlighted,pin,userDot,userAccuracy,info,focusedStop;
  const overlays=[],handlers=[],lots=[],stopMarkers=new Map();
  const controls=mapControls(locate,t,delta=>{if(active&&map)map.setZoom(map.getZoom()+delta);});
  function line(coords,color,dotted=false,weight=5,arrows=false){
    if(!coords||coords.length<2)return;
    const path=new gm.Polyline({map,path:coords.map(latLng),strokeColor:color,strokeWeight:weight,strokeOpacity:dotted?0:.95,clickable:false,icons:dotted?[{icon:{path:gm.SymbolPath.CIRCLE,scale:2,fillColor:color,fillOpacity:1,strokeOpacity:0},repeat:'8px'}]:arrows?[{icon:{path:gm.SymbolPath.FORWARD_OPEN_ARROW,scale:2,strokeWeight:1.5,strokeColor:'#fff'},repeat:'96px',offset:'48px'}]:[]});
    overlays.push(path);return path;
  }
  function fit(coords){
    if(!gm||!map||!active)return;
    const b=new gm.LatLngBounds();for(const p of coords)b.extend(p);const compact=canvas.clientHeight<260;
    map.fitBounds(b,{top:compact?23:40,right:70,bottom:compact?27:40,left:40});
  }
  const reset=()=>{if(!gm||!map||!active)return;if(point){map.setCenter(point);map.setZoom(15);}else fit([q.origin,q.destination,...(r.geometry||[]).map(latLng),...(r.legs||[]).flatMap(l=>(l.geometry||[]).map(latLng))]);};
  function marker(spec){
    if(!spec.role){
      const marker=new gm.Marker({map,position:spec.point,title:spec.name});
      overlays.push(marker);
      return marker;
    }
    const button=document.createElement('button');button.type='button';
    button.title=[spec.role,spec.name].filter(Boolean).join(' · ');
    button.className='journey-google-pin '+spec.kind+(spec.position?' '+spec.position:'');
    button.setAttribute('aria-label',button.title);
    const label=document.createElement('span');label.className='journey-pin-label '+spec.kind;label.textContent=spec.label||spec.role;
    button.append(label);
    gm.OverlayView.preventMapHitsAndGesturesFrom(button);
    button.onclick=()=>openInfo(spec,button);
    const overlay=new gm.OverlayView();
    overlay.onAdd=()=>overlay.getPanes().overlayMouseTarget.append(button);
    overlay.draw=()=>{
      const point=overlay.getProjection().fromLatLngToDivPixel(new gm.LatLng(spec.point));
      if(point){button.style.left=point.x+'px';button.style.top=point.y+'px';}
    };
    overlay.onRemove=()=>button.remove();
    overlay.setMap(map);overlays.push(overlay);overlay.button=button;
    return overlay;
  }
  function openInfo(spec,button){
    info?.close();info=placePopup(canvas,spec,t,()=>button);
  }
  const ready=loadGoogleMaps().then(api=>{
    if(!active)throw Error('closed');gm=api;
    const saved=cache.get(slot);if(saved){({host,map}=saved);}else{host=document.createElement('div');host.style.cssText='width:100%;height:100%';}
    canvas.replaceChildren(host,controls);
    if(!map){map=new gm.Map(host,{center:point||q.destination,zoom:14,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'greedy'});cache.set(slot,{host,map,loaded:false});}
    map.setOptions({zoomControl:false,cameraControl:false});
    map.controls[gm.ControlPosition.RIGHT_BOTTOM].push(fitButton);
    gm.event.trigger(map,'resize');
    if(point)marker({point,name:point.name,kind:'end'});
    else {
      for(const path of routePaths(q,r)){
        const width=q.mode==='walk'?5:6;
        if(!path.dotted)line(path.coordinates,routeOutline,false,width+2);
        line(path.coordinates,path.color,path.dotted,width,!path.dotted);
      }
      for(const spec of routePins(q,r,t)){
        const pin=marker(spec);stopMarkers.set(spec.position?spec.legIndex+'/'+spec.position:spec.kind,pin);
      }
    }
    handlers.push(map.addListener('idle',()=>{arrangeLabels(canvas);info?.reposition?.();}));
    handlers.push(map.addListener('click',e=>onPick(e.latLng.toJSON())));return new Promise((resolve,reject)=>{
      function finish(error){
        clearTimeout(timer); listener.remove(); cancelWait=null;
        window.removeEventListener('musubu:map-auth-error',auth);
        if(error)reject(error);else{cache.get(slot).loaded=true;resolve();}
      }
      function auth(event){if(event.detail?.provider==='google')finish(Error('Google authorization failed'));}
      // A previously loaded host keeps its map and tile layers while detached.
      const reused=cache.get(slot)?.loaded;
      const listener=gm.event.addListenerOnce(map,'tilesloaded',()=>finish());
      const timer=setTimeout(()=>finish(Error('Google tiles timeout')),35000);
      cancelWait=()=>finish(Error('closed'));
      window.addEventListener('musubu:map-auth-error',auth);
      if(authFailed){cancelWait=undefined;finish(Error('Google authorization failed'));return;}
      reset();
      if(reused)finish();
    });
  });
  return {ready,reset,getCenter(){return map?.getCenter()?.toJSON()||point||q.destination;},resize(){if(gm&&map&&active)gm.event.trigger(map,'resize');},center(p,accuracy){if(gm){userDot?.setMap(null);userAccuracy?.setMap(null);if(Number.isFinite(accuracy))userAccuracy=new gm.Circle({map,center:p,radius:accuracy,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12,clickable:false});userDot=new gm.Marker({map,position:p,icon:{path:gm.SymbolPath.CIRCLE,scale:8,fillColor:'#2878e9',fillOpacity:1,strokeColor:'white',strokeWeight:3},clickable:false});map.setCenter(p);}},
    place(p,drag){pin?.setMap(null);if(!gm)return;pin=new gm.Marker({map,position:p,draggable:true});handlers.push(pin.addListener('dragend',e=>drag(e.latLng.toJSON())));},
    highlight(coords){if(gm){highlighted?.setMap(null);highlighted=line(coords,'#6FB482',false,8);fit(coords.map(latLng));}},
    focusStop(spec){if(!gm||!active)return;focusedStop?.setMap(null);focusedStop=null;let selected=stopMarkers.get(spec.position?spec.legIndex+'/'+spec.position:spec.kind);if(!selected){focusedStop=marker(spec);selected=focusedStop;}map.panTo(spec.point);openInfo(spec,selected.button);},
    clearSelection(){pin?.setMap(null);pin=null;},
    clearParking(){info?.close();lots.splice(0).forEach(m=>m.setMap(null));},
    parking(p,content){if(!gm)return null;const m=new gm.Marker({map,position:p,title:p.name,label:{text:'P',color:'white',fontWeight:'bold'},icon:{path:gm.SymbolPath.CIRCLE,scale:12,fillColor:'#426eaa',fillOpacity:1,strokeColor:'white',strokeWeight:2}});lots.push(m);const show=()=>{info?.close();info=new gm.InfoWindow({content});map.setCenter(p);map.setZoom(16);info.open({map,anchor:m});};handlers.push(m.addListener('click',show));return {show};},
    fitParking(ps){if(ps.length===1){map.setCenter(ps[0]);map.setZoom(16);}else fit(ps);},
    close(){active=false;cancelWait?.();controls.remove();info?.close();lots.forEach(m=>m.setMap(null));for(const h of handlers)h.remove();for(const o of overlays)o.setMap(null);pin?.setMap(null);userDot?.setMap(null);userAccuracy?.setMap(null);if(gm&&map&&host?.parentElement===canvas){map.controls[gm.ControlPosition.RIGHT_TOP].clear();map.controls[gm.ControlPosition.RIGHT_BOTTOM].clear();host.remove();}}
  };
}
