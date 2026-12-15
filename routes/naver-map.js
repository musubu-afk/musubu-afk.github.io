import {placeLayer,placeMarker} from './nearby-places.js?v=u23';
import {routeOutline,routePaths,routePins,mapPins,placePopup,closePlacePopup,arrangeLabels,directionMarkers,directionIcon,PICK_PIN,bicycleParkingIcon} from './route-map-style.js?v=u23';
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
// 사용자 검수 1차: one NAVER map per slot ('viewer', 'inline') for the page, reused by every later view (each
// new naver.maps.Map counts as a map load). Its host element is detached on close and attached to the next canvas.
const naverCache=new Map();
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
export function naverMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton,point,key,places=[],slot='viewer'){
  let active=true,api,map,pin,dot,accuracy,highlighted,info,w=0,h=0,stopWaiting=null;
  const overlays=[],listeners=[],lots=[];
  let placePins=[];
  const nearby=placeLayer(places,addPlace);

  let focusedStop,arrows=[],arrowFrame=0,routeCleared=false;
  let host=document.createElement('div');host.className='journey-native-host';
  const controls=mapControls(locate,t,delta=>{if(active&&map)map.setZoom(Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),map.getZoom()+delta)));});
  const fitWrap=document.createElement('div');fitWrap.className='journey-native-fit';fitWrap.append(fitButton);
  const ll=p=>new api.LatLng(p.lat,p.lng),coords=c=>(c||[]).map(([lng,lat])=>({lat,lng})).filter(valid);
  const listen=(o,n,fn)=>{const l=api.Event.addListener(o,n,fn);listeners.push(l);return l;};
  function fit(ps){if(!map||!active)return;const a=ps.filter(valid);if(!a.length)return;if(a.length===1){map.setCenter(ll(a[0]));map.setZoom(15);return;}const bounds=new api.LatLngBounds(ll(a[0]),ll(a[0]));a.forEach(p=>bounds.extend(ll(p)));const pad=host.clientHeight<260?25:55;map.fitBounds(bounds,{top:pad,right:70,bottom:pad,left:50});}
  // 1.1: green MUSUBU pin for a chosen or previewed point (tip = coordinate).
  function greenPin(p,title,list,draggable=false){if(!valid(p))return null;const m=new api.Marker({map,position:ll(p),title,draggable,zIndex:60,icon:{content:'<div class="journey-pick-pin">'+PICK_PIN.svg+'</div>',size:new api.Size(PICK_PIN.w,PICK_PIN.h),anchor:new api.Point(PICK_PIN.ax,PICK_PIN.ay)}});list?.push(m);return m;}
  function marker(p,label,kind='end',list=overlays){if(!valid(p))return;const html=document.createElement('span');html.className='journey-native-marker '+kind;if(kind==='bikeparking')html.innerHTML=bicycleParkingIcon;else html.textContent=kind==='parking'?'P':kind==='gps'?'':'●';const m=new api.Marker({map,position:ll(p),title:label,icon:{content:html.outerHTML,anchor:new api.Point(12,12)}});list.push(m);return m;}
  const marks=[],previews=[],sections=[];
  function line(raw,color,weight=5,dotted=false,list=overlays,zIndex=undefined){const path=coords(raw);if(path.length<2)return;const l=new api.Polyline({map,path:path.map(ll),strokeColor:color,strokeWeight:weight,strokeOpacity:.95,strokeStyle:dotted?'shortdot':'solid',strokeLineCap:'round',strokeLineJoin:'round',clickable:true,...(zIndex?{zIndex}:{})});list.push(l);return l;}
  function routeMarker(spec,list=overlays){
    const p=spec.point;if(!valid(p))return;
    const icon=document.createElement('span');icon.className='journey-pin-wrap '+spec.kind;
    const role=document.createElement('b');role.className='journey-pin-label '+spec.kind;role.textContent=spec.label||spec.role;
    const dot=document.createElement('i');icon.append(role,dot);
    const m=new api.Marker({map,position:ll(p),title:spec.full||[spec.role,spec.name].filter(Boolean).join(' · '),icon:{content:icon.outerHTML,anchor:new api.Point(10,10)}});
    list.push(m);listen(m,'click',()=>select(spec));return m;
  }
  function addPlace(spec){
    const button=placeMarker(spec);
    const marker=new api.Marker({map,position:ll(spec.point),title:spec.name,
      icon:{content:button.outerHTML,anchor:new api.Point(12,12)}});
    const click=api.Event.addListener(marker,'click',()=>select(spec));
    return ()=>{api.Event.removeListener(click);marker.setMap(null);};
  }
  function refreshPlaces(){
    if(!places.length)return;
    const projection=map.getProjection(),center=projection.fromCoordToOffset(map.getCenter());
    const width=host.clientWidth,height=host.clientHeight;
    const left=center.x-width/2,top=center.y-height/2;
    const occupied=[...placePins,...lots.map(l=>{const p=l.getPosition();return {lat:p.lat(),lng:p.lng()};})];
    nearby.refresh(occupied,p=>{
      const pixel=projection.fromCoordToOffset(ll(p));
      return {x:pixel.x-left,y:pixel.y-top};
    },{zoom:map.getZoom(),width,height});
  }
  function select(spec,pan=false){
    // 9.1: the viewer follows a marker tap in the step list (same event for every map provider).
    if(!pan)canvas.dispatchEvent(new CustomEvent('journey-pin',{detail:{kind:spec.kind,legIndex:spec.legIndex,position:spec.position}}));
    focusedStop?.setMap(null);focusedStop=null;
    if(pan||spec.kind==='stop')map.panTo(ll(spec.point));
    if(spec.kind==='stop'){
      closePlacePopup(canvas);
      focusedStop=new api.Marker({map,position:ll(spec.point),clickable:false,icon:{
        content:'<span class="journey-stop-highlight"></span>',anchor:new api.Point(11,11)
      }});
    }else info=placePopup(canvas,spec,t);
  }
  const reset=()=>point?fit([point]):fit([q.origin,q.destination,...coords(r.geometry),...(r.legs||[]).flatMap(l=>coords(l.geometry))]);
  const ready=loadNaverMaps(key).then(maps=>{
    if(!active)throw Error('closed');api=maps;const saved=naverCache.get(slot);if(saved)host=saved.host;canvas.replaceChildren(host,controls,fitWrap);
    w=host.clientWidth;h=host.clientHeight;
    if(saved){map=saved.map;if(w>0&&h>0)map.setSize(new api.Size(w,h));}
    else{map=new api.Map(host,{center:ll(point||q.destination),zoom:14,zoomControl:false,mapTypeControl:false,scaleControl:true,mapDataControl:true,logoControl:true});naverCache.set(slot,{host,map,loaded:false});}
    let refreshArrows=()=>{};
    if(point&&!point.mute)greenPin(point,point.name,overlays);
    else if(!point){
      const paths=routePaths(q,r);
      for(const path of paths){
        const width=q.mode==='walk'?5:6;
        if(!path.dotted)line(path.coordinates,routeOutline,width+2);
        line(path.coordinates,path.color,width,path.dotted);
      }
      const pins=routePins(q,r,t);placePins=pins.map(spec=>spec.point);
      for(const spec of mapPins(q,pins,{t}))routeMarker(spec);
      if(paths.some(path=>!path.dotted)){
        const draw=()=>{
          arrows.forEach(m=>m.setMap(null));
          const projection=map.getProjection(),width=host.clientWidth,height=host.clientHeight;
          const center=projection.fromCoordToOffset(map.getCenter());
          const left=center.x-width/2,top=center.y-height/2;
          arrows=paths.filter(path=>!path.dotted).flatMap(path=>{
            const pixels=coords(path.coordinates).map(p=>{
              const offset=projection.fromCoordToOffset(ll(p));
              return {x:offset.x-left,y:offset.y-top};
            });
            return directionMarkers(pixels,width,height);
          }).map(p=>new api.Marker({map,position:projection.fromOffsetToCoord(new api.Point(p.x+left,p.y+top)),clickable:false,
            icon:{content:directionIcon(p.angle).outerHTML,anchor:new api.Point(5,5)}}));
        };
        refreshArrows=()=>{
          if(arrowFrame)return;
          arrowFrame=requestAnimationFrame(()=>{arrowFrame=0;if(active&&!routeCleared)draw();});
        };
        listen(map,'idle',refreshArrows);
        listen(map,'zoom_changed',refreshArrows);
        listen(map,'bounds_changed',refreshArrows);
      }
    }
    listen(map,'idle',()=>{arrangeLabels(canvas);refreshPlaces();});
    listen(map,'click',e=>onPick?.({lat:e.coord.lat(),lng:e.coord.lng()}));return new Promise((resolve,reject)=>{let timer,settled=false;const listener=api.Event.addListener(map,'tilesloaded',()=>finish());const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);api.Event.removeListener(listener);window.removeEventListener('musubu:map-auth-error',auth);stopWaiting=null;if(error){if(naverCache.get(slot)?.map===map&&!naverCache.get(slot).loaded){naverCache.delete(slot);map.destroy?.();}reject(error);}else{const entry=naverCache.get(slot);if(entry)entry.loaded=true;refreshArrows();refreshPlaces();resolve();}};const auth=event=>{if(event.detail?.provider==='naver')finish(Error('NAVER map authorization failed'));};window.addEventListener('musubu:map-auth-error',auth);stopWaiting=()=>finish(Error('closed'));timer=setTimeout(()=>finish(Error('NAVER map tiles not loaded')),35000);if(authFailed){auth({detail:{provider:'naver'}});return;}reset();if(saved?.loaded)requestAnimationFrame(()=>finish());});
  });
  return {ready,reset,getCenter(){const p=map?.getCenter();return p?{lat:p.lat(),lng:p.lng()}:point||q.destination;},resize(){if(map&&active){const width=host.clientWidth,height=host.clientHeight;if(width>0&&height>0&&(width!==w||height!==h)){w=width;h=height;map.setSize(new api.Size(w,h));}}},center(p,a,follow=true){if(!map)return;dot?.setMap(null);accuracy?.setMap(null);if(!p)return;if(Number.isFinite(a))accuracy=new api.Circle({map,center:ll(p),radius:a,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12});dot=marker(p,'','gps',[]);if(follow)map.setCenter(ll(p));},
    place(p,drag){if(!map)return;pin?.setMap(null);pin=greenPin(p,'',null,true);listen(pin,'dragend',()=>{const v=pin.getPosition();drag({lat:v.lat(),lng:v.lng()});});},
    focusStop(spec){if(map&&active)select(spec,true);},
    clearSelection(){pin?.setMap(null);pin=null;},
    // 사용자 검수 1차: change what the same map shows instead of making a new map.
    clearRoute(){if(!map)return;cancelAnimationFrame(arrowFrame);arrowFrame=0;for(const o of [...overlays.splice(0),...arrows.splice(0)])o.setMap(null);placePins=[];highlighted?.setMap(null);highlighted=null;focusedStop?.setMap(null);focusedStop=null;closePlacePopup(canvas);this.setSections([]);routeCleared=true;},
    setMarks(specs){if(!map)return;for(const o of marks.splice(0))o.setMap(null);for(const spec of specs)routeMarker(spec,marks);placePins=specs.map(s=>s.point);},
    setPreview(spec){if(!map)return;for(const o of previews.splice(0))o.setMap(null);if(!spec)return;greenPin(spec.point,spec.name,previews);map.panTo(ll(spec.point));if(map.getZoom()<15)map.setZoom(15);},
    setSections(runs,{fitTo=false}={}){if(!map)return;for(const o of sections.splice(0))o.setMap(null);
      for(const run of runs){line(run.coordinates,'#ffffff',11,false,sections,40);line(run.coordinates,run.color||'#D7872B',6,false,sections,41);
        for(const end of [run.coordinates[0],run.coordinates.at(-1)])sections.push(new api.Marker({map,position:new api.LatLng(end[1],end[0]),clickable:false,zIndex:42,icon:{content:'<span class="journey-section-end"></span>',anchor:new api.Point(6,6)}}));}
      if(fitTo&&runs.length)fit(runs.flatMap(r=>coords(r.coordinates)));},
    fitPoints(ps){fit(ps);},
    highlight(raw){if(!map)return;highlighted?.setMap(null);highlighted=line(raw,'#6FB482',8);fit(coords(raw));},
    clearParking(){info?.close();lots.splice(0).forEach(m=>m.setMap(null));refreshPlaces();},
    parking(p,showCard){const m=marker(p,p.name,p.kind==='bikeparking'?'bikeparking':'parking',lots);if(!m)return null;refreshPlaces();const show=()=>{info?.close();map.setCenter(ll(p));map.setZoom(16);showCard();};listen(m,'click',show);return {show};},
    fitParking(ps){fit(ps);},
    close(){active=false;nearby.clear();cancelAnimationFrame(arrowFrame);stopWaiting?.();info?.close();listeners.forEach(l=>api?.Event.removeListener(l));[...overlays,...arrows,...lots,...marks,...previews,...sections,pin,dot,accuracy,focusedStop].forEach(o=>o?.setMap(null));host.remove();controls.remove();fitWrap.remove();}
  };
}
