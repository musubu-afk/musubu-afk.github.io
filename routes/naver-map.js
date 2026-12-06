import {routeOutline,routePaths,routePins,placePopup,arrangeLabels,directionMarkers} from './route-map-style.js?v=journey-live1';
import {mapControls} from './map-controls.js';
import {sdkLoader} from './sdk-loader.js';
let authFailed=false;

const previousAuth=window.navermap_authFailure;
window.navermap_authFailure=()=>{
  authFailed=true;
  window.dispatchEvent(new CustomEvent('musubu:map-auth-error',{detail:{provider:'naver'}}));
  previousAuth?.();
};
export const loadNaverMaps=sdkLoader('naver',()=>window.naver?.maps,(key,callback)=>{
  const url=new URL('https://oapi.map.naver.com/openapi/v3/maps.js');
  url.search=new URLSearchParams({ncpKeyId:key,callback});
  return url;
});
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
export function naverMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton,point,key){
  let active=true,api,map,pin,dot,accuracy,highlighted,info,w=0,h=0,stopWaiting=null;
  const overlays=[],listeners=[],lots=[];
  const routeMarkers=new Map();
  let focusedStop,arrows=[];
  const host=document.createElement('div');host.className='journey-native-host';
  const controls=mapControls(locate,t,delta=>{if(active&&map)map.setZoom(Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),map.getZoom()+delta)));});
  const fitWrap=document.createElement('div');fitWrap.className='journey-native-fit';fitWrap.append(fitButton);
  const ll=p=>new api.LatLng(p.lat,p.lng),coords=c=>(c||[]).map(([lng,lat])=>({lat,lng})).filter(valid);
  const listen=(o,n,fn)=>{const l=api.Event.addListener(o,n,fn);listeners.push(l);return l;};
  function fit(ps){if(!map||!active)return;const a=ps.filter(valid);if(!a.length)return;if(a.length===1){map.setCenter(ll(a[0]));map.setZoom(15);return;}const bounds=new api.LatLngBounds(ll(a[0]),ll(a[0]));a.forEach(p=>bounds.extend(ll(p)));const pad=host.clientHeight<260?25:55;map.fitBounds(bounds,{top:pad,right:70,bottom:pad,left:50});}
  function marker(p,label,kind='end',list=overlays){if(!valid(p))return;const html=document.createElement('span');html.className='journey-native-marker '+kind;html.textContent=kind==='parking'?'P':kind==='gps'?'':kind==='start'?'●':'●';const m=new api.Marker({map,position:ll(p),title:label,icon:{content:html.outerHTML,anchor:new api.Point(12,12)}});list.push(m);return m;}
  function line(raw,color,weight=5,dotted=false){const path=coords(raw);if(path.length<2)return;const l=new api.Polyline({map,path:path.map(ll),strokeColor:color,strokeWeight:weight,strokeOpacity:.95,strokeStyle:dotted?'shortdot':'solid',strokeLineCap:'round',strokeLineJoin:'round',clickable:true});overlays.push(l);return l;}
  function routeMarker(spec){
    const p=spec.point;if(!valid(p))return;
    const icon=document.createElement('span');icon.className='journey-pin-wrap '+spec.kind;icon.dataset.pin=String(overlays.length);
    const role=document.createElement('b');role.className='journey-pin-label '+spec.kind;role.textContent=spec.label||spec.role;
    const dot=document.createElement('i');icon.append(role,dot);
    const m=new api.Marker({map,position:ll(p),title:[spec.role,spec.name].filter(Boolean).join(' · '),icon:{content:icon.outerHTML,anchor:new api.Point(10,10)}});
    m.pinKey=icon.dataset.pin;overlays.push(m);listen(m,'click',()=>openInfo(spec,m));return m;
  }
  function openInfo(spec,marker){info?.close();info=placePopup(canvas,spec,t,()=>host.querySelector('[data-pin="'+marker.pinKey+'"]'));}
  const reset=()=>point?fit([point]):fit([q.origin,q.destination,...coords(r.geometry),...(r.legs||[]).flatMap(l=>coords(l.geometry))]);
  const ready=loadNaverMaps(key).then(maps=>{
    if(!active)throw Error('closed');api=maps;canvas.replaceChildren(host,controls,fitWrap);
    w=host.clientWidth;h=host.clientHeight;
    map=new api.Map(host,{center:ll(point||q.destination),zoom:14,zoomControl:false,mapTypeControl:false,scaleControl:true,mapDataControl:true,logoControl:true});
    if(point)marker(point,point.name);
    else{
      const paths=routePaths(q,r);
      for(const path of paths){
        const width=q.mode==='walk'?5:6;
        if(!path.dotted)line(path.coordinates,routeOutline,width+2);
        line(path.coordinates,path.color,width,path.dotted);
      }
      for(const spec of routePins(q,r,t))routeMarkers.set(spec.position?spec.legIndex+'/'+spec.position:spec.kind,routeMarker(spec));
      if(paths.some(path=>!path.dotted)){
        const draw=()=>{
          arrows.forEach(m=>m.setMap(null));
          arrows=paths.filter(path=>!path.dotted).flatMap(path=>directionMarkers(path.coordinates,map.getZoom())).map(p=>{
            const arrow=document.createElement('span');arrow.className='journey-native-arrow';arrow.textContent='›';arrow.style.transform='rotate('+p.angle+'deg)';
            return new api.Marker({map,position:ll(p),clickable:false,icon:{content:arrow.outerHTML,anchor:new api.Point(5,8)}});
          });
        };
        listen(map,'zoom_changed',draw);draw();
      }
    }
    listen(map,'idle',()=>{arrangeLabels(canvas);info?.reposition?.();});
    listen(map,'click',e=>onPick?.({lat:e.coord.lat(),lng:e.coord.lng()}));return new Promise((resolve,reject)=>{let timer,settled=false;const listener=api.Event.addListener(map,'tilesloaded',()=>finish());const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);api.Event.removeListener(listener);window.removeEventListener('musubu:map-auth-error',auth);stopWaiting=null;error?reject(error):resolve();};const auth=event=>{if(event.detail?.provider==='naver')finish(Error('NAVER map authorization failed'));};window.addEventListener('musubu:map-auth-error',auth);stopWaiting=()=>finish(Error('closed'));timer=setTimeout(()=>finish(Error('NAVER map tiles not loaded')),35000);if(authFailed){auth({detail:{provider:'naver'}});return;}reset();});
  });
  return {ready,reset,getCenter(){const p=map?.getCenter();return p?{lat:p.lat(),lng:p.lng()}:point||q.destination;},resize(){if(map&&active){const width=host.clientWidth,height=host.clientHeight;if(width>0&&height>0&&(width!==w||height!==h)){w=width;h=height;map.setSize(new api.Size(w,h));}}},center(p,a){if(!map)return;dot?.setMap(null);accuracy?.setMap(null);if(Number.isFinite(a))accuracy=new api.Circle({map,center:ll(p),radius:a,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12});dot=marker(p,'','gps');map.setCenter(ll(p));},
    place(p,drag){if(!map)return;pin?.setMap(null);pin=new api.Marker({map,position:ll(p),draggable:true});listen(pin,'dragend',()=>{const v=pin.getPosition();drag({lat:v.lat(),lng:v.lng()});});},
    focusStop(spec){if(!map||!active)return;focusedStop?.setMap(null);focusedStop=null;let selected=routeMarkers.get(spec.position?spec.legIndex+'/'+spec.position:spec.kind);if(!selected){focusedStop=routeMarker(spec);selected=focusedStop;}if(selected){map.panTo(ll(spec.point));openInfo(spec,selected);}},
    clearSelection(){pin?.setMap(null);pin=null;},
    highlight(raw){if(!map)return;highlighted?.setMap(null);highlighted=line(raw,'#6FB482',8);fit(coords(raw));},
    clearParking(){info?.close();lots.splice(0).forEach(m=>m.setMap(null));},
    parking(p,content){const m=marker(p,p.name,'parking',lots);if(!m)return null;const show=()=>{info?.close();info=new api.InfoWindow({content});map.setCenter(ll(p));map.setZoom(16);info.open(map,m);};listen(m,'click',show);return {show};},
    fitParking(ps){fit(ps);},
    close(){active=false;stopWaiting?.();info?.close();listeners.forEach(l=>api?.Event.removeListener(l));[...overlays,...arrows,...lots,pin,dot,accuracy].forEach(o=>o?.setMap(null));map?.destroy?.();host.remove();controls.remove();fitWrap.remove();}
  };
}
