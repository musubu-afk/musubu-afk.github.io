import {placeLayer,placeMarker} from './nearby-places.js?v=u23';
import {routeOutline,routePaths,routePins,mapPins,placePopup,closePlacePopup,arrangeLabels,PICK_PIN,pickPinUrl,bicycleParkingIcon} from './route-map-style.js?v=u23';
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
// Green MUSUBU pin (chosen or previewed point); the tip is the coordinate.
const greenPin=()=>({url:pickPinUrl(),scaledSize:new window.google.maps.Size(PICK_PIN.w,PICK_PIN.h),anchor:new window.google.maps.Point(PICK_PIN.ax,PICK_PIN.ay)});
export function googleMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton,point,slot='viewer',places=[]){
  let host,map,cancelWait;let active=true,gm,highlighted,pin,userDot,userAccuracy,info,focusedStop;
  const overlays=[],handlers=[],lots=[],stationMarkers=[];
  let nearbyProjection,placePins=[];
  const nearby=placeLayer(places,addPlace);
  const controls=mapControls(locate,t,delta=>{if(active&&map)map.setZoom(map.getZoom()+delta);});
  // Layers on the one reused map: the route, endpoint marks before a search, a preview pin and highlighted sections.
  const marks=[],previews=[],sections=[],independentWalks=[];
  function line(coords,color,dotted=false,weight=5,arrows=false,list=overlays,zIndex=undefined){
    if(!coords||coords.length<2)return;
    const path=new gm.Polyline({map,path:coords.map(latLng),strokeColor:color,strokeWeight:weight,strokeOpacity:dotted?0:.95,clickable:false,zIndex,icons:dotted?[{icon:{path:gm.SymbolPath.CIRCLE,scale:2,fillColor:color,fillOpacity:1,strokeOpacity:0},repeat:'8px'}]:arrows?[{icon:{path:gm.SymbolPath.FORWARD_OPEN_ARROW,scale:2,strokeWeight:1.5,strokeColor:'#fff'},repeat:'96px',offset:'48px'}]:[]});
    list.push(path);return path;
  }
  function fit(coords){
    if(!gm||!map||!active)return;
    const b=new gm.LatLngBounds();for(const p of coords)b.extend(p);const compact=canvas.clientHeight<260;
    map.fitBounds(b,{top:compact?23:40,right:70,bottom:compact?27:40,left:40});
  }
  const reset=()=>{if(!gm||!map||!active)return;if(point){map.setCenter(point);map.setZoom(15);}else fit([q.origin,q.destination,...(r.geometry||[]).map(latLng),...(r.legs||[]).flatMap(l=>(l.geometry||[]).map(latLng)),...independentWalks.flatMap(w=>w.getPath().getArray())]);};
  function marker(spec,list=overlays){
    if(!spec.role){
      const marker=new gm.Marker({map,position:spec.point,title:spec.name,icon:greenPin(),zIndex:60});
      list.push(marker);
      return marker;
    }
    const button=document.createElement('button');button.type='button';
    button.title=spec.full||[spec.role,spec.name].filter(Boolean).join(' · ');
    button.className='journey-google-pin '+spec.kind+(spec.position?' '+spec.position:'');
    button.setAttribute('aria-label',button.title);
    const label=document.createElement('span');label.className='journey-pin-label '+spec.kind;label.textContent=spec.label||spec.role;
    button.append(label);
    gm.OverlayView.preventMapHitsAndGesturesFrom(button);
    button.onclick=()=>select(spec);
    const overlay=new gm.OverlayView();
    overlay.onAdd=()=>overlay.getPanes().overlayMouseTarget.append(button);
    overlay.draw=()=>{
      const point=overlay.getProjection().fromLatLngToDivPixel(new gm.LatLng(spec.point));
      if(point){button.style.left=point.x+'px';button.style.top=point.y+'px';}
      queueArrange();
    };
    overlay.onRemove=()=>button.remove();
    overlay.setMap(map);list.push(overlay);
    return overlay;
  }
  // Labels are placed once the markers are drawn (they can be added after the map's first 'idle').
  let arranging=false;
  function queueArrange(){if(arranging)return;arranging=true;requestAnimationFrame(()=>{arranging=false;if(active)arrangeLabels(canvas);});}
  function addPlace(spec){
    const button=placeMarker(spec),overlay=new gm.OverlayView();
    gm.OverlayView.preventMapHitsAndGesturesFrom(button);
    button.onclick=()=>select(spec);
    overlay.onAdd=()=>overlay.getPanes().overlayMouseTarget.append(button);
    overlay.draw=()=>{
      const pixel=overlay.getProjection().fromLatLngToDivPixel(new gm.LatLng(spec.point));
      if(pixel){button.style.left=pixel.x+'px';button.style.top=pixel.y+'px';}
    };
    overlay.onRemove=()=>button.remove();
    overlay.setMap(map);
    return ()=>overlay.setMap(null);
  }
  function refreshPlaces(){
    const projection=nearbyProjection?.getProjection();
    if(!projection)return;
    const occupied=[...placePins,...lots.map(l=>l.getPosition())];
    nearby.refresh(occupied,p=>projection.fromLatLngToContainerPixel(new gm.LatLng(p))||{x:Infinity,y:Infinity},
      {zoom:map.getZoom(),width:host.clientWidth,height:host.clientHeight});
  }
  function select(spec,pan=false){
    // 9.1: the viewer follows a marker tap in the step list (same event for every map provider).
    if(!pan)canvas.dispatchEvent(new CustomEvent('journey-pin',{detail:{kind:spec.kind,legIndex:spec.legIndex,position:spec.position}}));
    focusedStop?.setMap(null);focusedStop=null;
    if(pan||spec.kind==='stop')map.panTo(spec.point);
    if(spec.kind==='stop'){
      closePlacePopup(canvas);
      focusedStop=new gm.Marker({map,position:spec.point,clickable:false,
        icon:{path:gm.SymbolPath.CIRCLE,scale:10,fillOpacity:0,strokeColor:'#256342',strokeWeight:2}});
    }else info=placePopup(canvas,spec,t);
  }
  const ready=loadGoogleMaps().then(api=>{
    if(!active)throw Error('closed');gm=api;
    const saved=cache.get(slot);if(saved){({host,map}=saved);}else{host=document.createElement('div');host.style.cssText='width:100%;height:100%';}
    canvas.replaceChildren(host,controls);
    if(!map){map=new gm.Map(host,{center:point||q.destination,zoom:14,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'greedy'});cache.set(slot,{host,map,loaded:false});}
    map.setOptions({zoomControl:false,cameraControl:false});
    // The map is reused between views: drop the previous view's fit button before adding this one.
    const corner=map.controls[gm.ControlPosition.RIGHT_BOTTOM];
    for(let i=corner.getLength()-1;i>=0;i--)if(corner.getAt(i)?.classList?.contains('travel-fit'))corner.removeAt(i);
    corner.push(fitButton);
    gm.event.trigger(map,'resize');
    if(point&&!point.mute)marker({point,name:point.name,kind:'end'});
    else if(!point){
      for(const path of routePaths(q,r)){
        const width=q.mode==='walk'?5:6;
        if(!path.dotted)line(path.coordinates,routeOutline,false,width+2);
        line(path.coordinates,path.color,path.dotted,width,!path.dotted);
      }
      const pins=routePins(q,r,t);placePins=pins.map(spec=>spec.point);
      for(const spec of mapPins(q,pins,{t}))marker(spec);
    }
    if(places.length){
      nearbyProjection=new gm.OverlayView();
      nearbyProjection.onAdd=()=>{};
      nearbyProjection.onRemove=nearby.clear;
      nearbyProjection.draw=refreshPlaces;
      nearbyProjection.setMap(map);
    }
    handlers.push(map.addListener('idle',()=>{arrangeLabels(canvas);refreshPlaces();}));
    handlers.push(map.addListener('click',e=>{if(e.placeId)closePlacePopup(canvas);
      // While a point is being picked, a click on a Google place only puts the pin (no Google info window).
      if(e.latLng&&onPick(e.latLng.toJSON())===true&&e.placeId)e.stop?.();}));return new Promise((resolve,reject)=>{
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
  return {ready,reset,getCenter(){return map?.getCenter()?.toJSON()||point||q.destination;},resize(){if(gm&&map&&active){gm.event.trigger(map,'resize');queueArrange();}},center(p,accuracy,follow=true){if(gm&&map){userDot?.setMap(null);userAccuracy?.setMap(null);if(!p)return;if(Number.isFinite(accuracy))userAccuracy=new gm.Circle({map,center:p,radius:accuracy,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12,clickable:false});userDot=new gm.Marker({map,position:p,icon:{path:gm.SymbolPath.CIRCLE,scale:8,fillColor:'#2878e9',fillOpacity:1,strokeColor:'white',strokeWeight:3},clickable:false});if(follow)map.setCenter(p);}},
    place(p,drag){pin?.setMap(null);if(!gm)return;pin=new gm.Marker({map,position:p,draggable:true,icon:greenPin(),zIndex:60});handlers.push(pin.addListener('dragend',e=>drag(e.latLng.toJSON())));},
    highlight(coords){if(gm){highlighted?.setMap(null);highlighted=line(coords,'#6FB482',false,8);fit(coords.map(latLng));}},
    focusStop(spec){if(gm&&active)select(spec,true);},
    clearSelection(){pin?.setMap(null);pin=null;},
    // 사용자 검수 1차: change what the same map shows instead of making a new map.
    clearRoute(){if(!gm)return;this.setStations([]);for(const o of overlays.splice(0))o.setMap(null);placePins=[];highlighted?.setMap(null);highlighted=null;focusedStop?.setMap(null);focusedStop=null;closePlacePopup(canvas);this.setSections([]);this.setIndependentWalks([]);refreshPlaces();},
    setStations(progress){
      for(const item of stationMarkers.splice(0))item.setMap(null);
      if(!gm||!map||!active)return;
      for(const {segments,dots} of progress){
        for(const {path,color} of segments)line(path,color,false,5,false,stationMarkers,32);
        for(const {lat,lng,color,fill} of dots)stationMarkers.push(new gm.Marker({
          map,position:{lat,lng},clickable:false,zIndex:33,
          icon:{path:gm.SymbolPath.CIRCLE,scale:6,strokeColor:color,strokeWeight:2,fillColor:fill,fillOpacity:1}
        }));
      }
    },
    setIndependentWalks(paths){
      for(const current of independentWalks.splice(0))current.setMap(null);
      for(const geometry of paths)line(geometry,'#7FBF90',true,5,false,independentWalks,30);
    },
    setMarks(specs){if(!gm)return;for(const o of marks.splice(0))o.setMap(null);for(const spec of specs)marker(spec,marks);placePins=specs.map(s=>s.point);queueArrange();},
    setPreview(spec){if(!gm)return;for(const o of previews.splice(0))o.setMap(null);if(!spec)return;previews.push(new gm.Marker({map,position:spec.point,title:spec.name,icon:greenPin(),zIndex:60}));map.panTo(spec.point);if(map.getZoom()<15)map.setZoom(15);},
    setSections(runs,{fitTo=false}={}){if(!gm)return;for(const o of sections.splice(0))o.setMap(null);
      for(const run of runs){line(run.coordinates,'#ffffff',false,11,false,sections,40);line(run.coordinates,run.color||'#D7872B',false,6,false,sections,41);
        for(const end of [run.coordinates[0],run.coordinates.at(-1)])sections.push(new gm.Marker({map,position:latLng(end),clickable:false,zIndex:42,icon:{path:gm.SymbolPath.CIRCLE,scale:4.5,fillColor:'#ffffff',fillOpacity:1,strokeColor:run.color||'#B86A1B',strokeWeight:2.5}}));}
      if(fitTo&&runs.length)fit(runs.flatMap(r=>r.coordinates.map(latLng)));},
    fitPoints(ps,zoom=15){if(!gm||!map||!ps.length)return;if(ps.length===1){map.setCenter(ps[0]);map.setZoom(zoom);}else fit(ps);},
    clearParking(){info?.close();lots.splice(0).forEach(m=>m.setMap(null));refreshPlaces();},
    parking(p,showCard){
      if(!gm)return null;
      const bike=p.kind==='bikeparking',icon=bike?{
        url:'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="#276956" stroke="white"/>'+bicycleParkingIcon.replace('viewBox=', 'x="4" y="4" width="20" height="20" color="white" viewBox=')+'</svg>'),
        anchor:new gm.Point(14,14)
      }:{path:gm.SymbolPath.CIRCLE,scale:12,fillColor:'#426eaa',fillOpacity:1,strokeColor:'white',strokeWeight:2};
      const m=new gm.Marker({map,position:p,title:p.name,icon,...(bike?{}:{label:{text:'P',color:'white',fontWeight:'bold'}})});
      lots.push(m);refreshPlaces();const show=()=>{info?.close();map.setCenter(p);map.setZoom(16);showCard();};
      handlers.push(m.addListener('click',show));return {show};
    },
    fitParking(ps){if(ps.length===1){map.setCenter(ps[0]);map.setZoom(16);}else fit(ps);},
    close(){active=false;nearby.clear();nearbyProjection?.setMap(null);cancelWait?.();controls.remove();info?.close();lots.forEach(m=>m.setMap(null));for(const h of handlers)h.remove();for(const o of [...stationMarkers,...overlays,...marks,...previews,...sections,...independentWalks])o.setMap(null);pin?.setMap(null);focusedStop?.setMap(null);userDot?.setMap(null);userAccuracy?.setMap(null);if(gm&&map&&host?.parentElement===canvas){map.controls[gm.ControlPosition.RIGHT_TOP].clear();map.controls[gm.ControlPosition.RIGHT_BOTTOM].clear();host.remove();}}
  };
}
