import {mapControls} from './map-controls.js';
let loader,authFailed=false,activeAuthFailure=null;
const previousAuth=window.navermap_authFailure;
window.navermap_authFailure=()=>{authFailed=true;window.dispatchEvent(new CustomEvent('musubu:map-auth-error',{detail:{provider:'naver'}}));activeAuthFailure?.();if(typeof previousAuth==='function')previousAuth();};
export function loadNaverMaps(key){
  if(authFailed)return Promise.reject(Error('NAVER map authorization failed; check Web service URL and Dynamic Map access'));
  if(window.naver?.maps?.Map)return Promise.resolve(window.naver.maps);
  if(loader)return loader;
  loader=new Promise((resolve,reject)=>{
    const script=document.createElement('script'),url=new URL('https://oapi.map.naver.com/openapi/v3/maps.js');script.referrerPolicy='strict-origin-when-cross-origin';
    url.searchParams.set('ncpKeyId',key);url.searchParams.set('callback','musubuNaverReady');
    let settled=false;const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);delete window.musubuNaverReady;activeAuthFailure=null;if(error){script.remove();reject(error);}else resolve(window.naver.maps);};
    const timer=setTimeout(()=>finish(Error('NAVER map SDK timeout')),25000);
    activeAuthFailure=()=>finish(Error('NAVER map authorization failed'));
    window.musubuNaverReady=()=>window.naver?.maps?.Map?finish():finish(Error('NAVER map unavailable'));
    script.onerror=()=>finish(Error('NAVER map unavailable'));script.src=url.href;document.head.append(script);
  }).catch(e=>{loader=null;throw e;});return loader;
}
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
export function naverMap(canvas,q,r,t,options,index,onOption,onPick,locate,fitButton,point,key){
  let active=true,api,map,pin,dot,accuracy,highlighted,info,w=0,h=0,stopWaiting=null;
  const overlays=[],listeners=[],lots=[];
  const host=document.createElement('div');host.className='journey-native-host';
  const controls=mapControls(locate,t,delta=>{if(active&&map)map.setZoom(Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),map.getZoom()+delta)));});
  const fitWrap=document.createElement('div');fitWrap.className='journey-native-fit';fitWrap.append(fitButton);
  const ll=p=>new api.LatLng(p.lat,p.lng),coords=c=>(c||[]).map(([lng,lat])=>({lat,lng})).filter(valid);
  const listen=(o,n,fn)=>{const l=api.Event.addListener(o,n,fn);listeners.push(l);return l;};
  function fit(ps){if(!map||!active)return;const a=ps.filter(valid);if(!a.length)return;if(a.length===1){map.setCenter(ll(a[0]));map.setZoom(15);return;}const bounds=new api.LatLngBounds(ll(a[0]),ll(a[0]));a.forEach(p=>bounds.extend(ll(p)));map.fitBounds(bounds,{top:55,right:50,bottom:55,left:50});}
  function marker(p,label,kind='end',list=overlays){if(!valid(p))return;const html=document.createElement('span');html.className='journey-native-marker '+kind;html.textContent=kind==='parking'?'P':kind==='gps'?'':kind==='start'?'●':'●';const m=new api.Marker({map,position:ll(p),title:label,icon:{content:html.outerHTML,anchor:new api.Point(12,12)}});list.push(m);return m;}
  function line(raw,color,weight=5,walk=false){const path=coords(raw);if(path.length<2)return;const l=new api.Polyline({map,path:path.map(ll),strokeColor:color,strokeWeight:weight,strokeOpacity:.95,strokeStyle:walk?'shortdash':'solid',clickable:true});overlays.push(l);return l;}
  const reset=()=>point?fit([point]):fit([q.origin,q.destination,...coords(r.geometry),...(r.legs||[]).flatMap(l=>coords(l.geometry))]);
  const ready=loadNaverMaps(key).then(maps=>{
    if(!active)throw Error('closed');api=maps;canvas.replaceChildren(host,controls,fitWrap);
    w=host.clientWidth;h=host.clientHeight;
    map=new api.Map(host,{center:ll(point||q.destination),zoom:14,zoomControl:false,mapTypeControl:false,scaleControl:true,mapDataControl:true,logoControl:true});
    options.forEach((o,i)=>{if(i!==index){const l=line(o.geometry,'#89958f',4);if(l)listen(l,'click',()=>onOption?.(i));}});
    if(r.geometry?.length)line(r.geometry,'#256342',6,q.mode==='walk');else for(const leg of r.legs||[])line(leg.geometry,leg.mode==='bus'||leg.mode==='rail'?'#4277d5':'#256342',5,leg.mode==='walk');
    if(point)marker(point,point.name);else{marker(q.origin,t('from')+' · '+q.origin.name,'start');marker(q.destination,t('to')+' · '+q.destination.name);}
    for(const l of r.legs||[])for(const [p,name] of [[l.boardPoint,l.board],[l.alightPoint,l.alight]])if(p)marker({lat:p[1],lng:p[0]},name);
    listen(map,'click',e=>onPick?.({lat:e.coord.lat(),lng:e.coord.lng()}));return new Promise((resolve,reject)=>{let timer,settled=false;const listener=api.Event.addListener(map,'tilesloaded',()=>finish());const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);api.Event.removeListener(listener);window.removeEventListener('musubu:map-auth-error',auth);stopWaiting=null;error?reject(error):resolve();};const auth=event=>{if(event.detail?.provider==='naver')finish(Error('NAVER map authorization failed'));};window.addEventListener('musubu:map-auth-error',auth);stopWaiting=()=>finish(Error('closed'));timer=setTimeout(()=>finish(Error('NAVER map tiles not loaded')),35000);if(authFailed){auth({detail:{provider:'naver'}});return;}reset();});
  });
  return {ready,reset,getCenter(){const p=map?.getCenter();return p?{lat:p.lat(),lng:p.lng()}:point||q.destination;},resize(){if(map&&active){const width=host.clientWidth,height=host.clientHeight;if(width>0&&height>0&&(width!==w||height!==h)){w=width;h=height;map.setSize(new api.Size(w,h));}}},center(p,a){if(!map)return;dot?.setMap(null);accuracy?.setMap(null);if(Number.isFinite(a))accuracy=new api.Circle({map,center:ll(p),radius:a,strokeColor:'#2878e9',strokeWeight:1,fillColor:'#2878e9',fillOpacity:.12});dot=marker(p,'','gps');map.setCenter(ll(p));},
    place(p,drag){if(!map)return;pin?.setMap(null);pin=new api.Marker({map,position:ll(p),draggable:true});listen(pin,'dragend',()=>{const v=pin.getPosition();drag({lat:v.lat(),lng:v.lng()});});},
    clearSelection(){pin?.setMap(null);pin=null;},
    highlight(raw){if(!map)return;highlighted?.setMap(null);highlighted=line(raw,'#193d2c',8);fit(coords(raw));},
    clearParking(){info?.close();lots.splice(0).forEach(m=>m.setMap(null));},
    parking(p,content){const m=marker(p,p.name,'parking',lots);if(!m)return null;const show=()=>{info?.close();info=new api.InfoWindow({content});map.setCenter(ll(p));map.setZoom(16);info.open(map,m);};listen(m,'click',show);return {show};},
    fitParking(ps){fit(ps);},
    close(){active=false;stopWaiting?.();info?.close();listeners.forEach(l=>api?.Event.removeListener(l));[...overlays,...lots,pin,dot,accuracy].forEach(o=>o?.setMap(null));map?.destroy?.();host.remove();controls.remove();fitWrap.remove();}
  };
}
