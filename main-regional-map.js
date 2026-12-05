import {loadGoogleMaps} from './routes/google-map.js?v=20261205-controls';
import {loadNaverMaps} from './routes/naver-map.js?v=20261205-controls';

// The native SDK draws the actual basemap. Leaflet retains only MUSUBU-owned
// coordinates, markers, selection and controls, avoiding a rewrite of registration.
export function mainProvider(region,config){
 return region==='nonsan'&&config.naverClientId?'naver':region==='fukuoka'?'google':null;
}
export function cameraState(map){
 const p=map.getCenter();return {lat:p.lat,lng:p.lng,zoom:Math.round(map.getZoom())};
}
function timeout(promise,ms,message){
 let id;return Promise.race([promise,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(id));
}
function createHost(container,provider){
 const host=document.createElement('div');host.className='musubu-native-basemap';host.dataset.provider=provider;
 container.prepend(host);return host;
}
function awaitTiles(api,native,provider){
 return new Promise((resolve,reject)=>{
   let done=false,listener,timer;
   const cleanup=()=>{clearTimeout(timer);if(listener){if(provider==='naver')api.Event.removeListener(listener);else listener.remove();}window.removeEventListener('musubu:map-auth-error',auth);};
   const finish=error=>{if(done)return;done=true;cleanup();error?reject(error):resolve();};
   const auth=e=>{if(e.detail?.provider===provider)finish(Error(provider+' authorization failed'));};
   window.addEventListener('musubu:map-auth-error',auth);
   listener=provider==='naver'?api.Event.addListener(native,'tilesloaded',()=>finish()):api.event.addListenerOnce(native,'tilesloaded',()=>finish());
   timer=setTimeout(()=>finish(Error(provider+' tiles not loaded')),35000);
 });
}
export function mountRegionalMap(leaf,base,startFallback){
 const container=leaf.getContainer(),config=window.MUSUBU_MAP_CONFIG||{},I=window.MUSUBU_I18N;
 const sessions=new Map(),failed=new Map();let current=null,requested=null,version=0,visible=false,frame=0,cleanupFallback=null,disposed=false;
 const note=document.createElement('div');note.className='notice regional-map-note';note.setAttribute('role','status');const message=document.createElement('span'),retry=document.createElement('button');retry.type='button';retry.className='regional-map-retry';retry.hidden=true;note.append(message,retry);document.getElementById('mapTileStatus')?.after(note);
 const region=()=>window.MUSUBU_REGION.current;
 const providerName=p=>p==='naver'?'NAVER Maps':p==='google'?'Google Maps':'OpenStreetMap';
 function label(p,state){
   container.dataset.mapProvider=p||'leaflet';container.dataset.mapState=state;
   container.classList.toggle('native-map-active',state==='ready');
   const name=providerName(p),lang=I.lang;
   const ko=state==='ready'?name+' 지도':state==='loading'?name+' 연결 중…':name+' 연결 실패 · 기존 지도 표시';
   const ja=state==='ready'?name+' 地図':state==='loading'?name+' に接続中…':name+' 接続失敗・標準地図を表示';
   const en=state==='ready'?name+' map':state==='loading'?'Connecting to '+name+'…':name+' unavailable · fallback map';
   message.textContent=({ko,ja,en})[lang]||en;
   retry.hidden=state!=='fallback'||!p;retry.textContent=({ko:'다시 연결',ja:'再接続',en:'Retry'})[lang]||'Retry';
   const reason=failed.get(p)||'';retry.title=reason;
   if(state==='fallback'&&p){const type=/authorization/i.test(reason)?'auth':/timeout|tiles not loaded|SDK unavailable/i.test(reason)?'timeout':'load';const detail={ko:{auth:'인증 설정 확인 필요',timeout:'지도 응답 지연',load:'지도 로딩 오류'},ja:{auth:'認証設定を確認',timeout:'地図応答の遅延',load:'地図読み込みエラー'},en:{auth:'Check authorization',timeout:'Map response delayed',load:'Map loading error'}};message.append(' · '+(detail[lang]||detail.en)[type]);}
   // No extra permanent label on the map itself; native provider attribution remains visible.
   note.hidden=state==='ready';
   if(state==='fallback')container.dataset.mapError=failed.get(p)||'provider unavailable';else delete container.dataset.mapError;
 }
 function ensureBase(){if(!leaf.hasLayer(base))base.addTo(leaf);}
 function stopFallback(){cleanupFallback?.();cleanupFallback=null;ensureBase();}
 function useFallback(p,error){
   if(disposed)return;failed.set(p,String(error?.message||error||'provider unavailable'));
   if(current){current.host.hidden=true;current=null;}
   const broken=sessions.get(p);if(broken){broken.host.remove();if(p==='naver')broken.map.destroy?.();sessions.delete(p);}
   for(const session of sessions.values())session.host.hidden=true;
   ensureBase();if(!cleanupFallback)cleanupFallback=startFallback?.()||null;label(p,'fallback');
   console.warn('MUSUBU regional map:',p,failed.get(p));
 }
 function synchronize(session,resize=false){
   if(!session||session.host.hidden||!container.clientWidth||!container.clientHeight)return;
   const {lat,lng,zoom}=cameraState(leaf),w=container.clientWidth,h=container.clientHeight;
   const moved=!session.camera||session.camera.lat!==lat||session.camera.lng!==lng,zoomed=!session.camera||session.camera.zoom!==zoom;
   const changedSize=resize||w!==session.width||h!==session.height;
   if(session.provider==='naver'){
     if(changedSize)session.map.setSize(new session.api.Size(w,h));
     if(zoomed)session.map.setZoom(zoom,false);
     if(moved||zoomed||changedSize)session.map.setCenter(new session.api.LatLng(lat,lng));
   }else{
     if(changedSize)session.api.event.trigger(session.map,'resize');
     if(zoomed)session.map.setZoom(zoom);
     if(moved||zoomed||changedSize)session.map.setCenter({lat,lng});
   }
   session.camera={lat,lng,zoom};session.width=w;session.height=h;
 }
 function sync(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;if(current?.ready&&!disposed){try{synchronize(current);}catch(error){useFallback(current.provider,error);}}});}
 async function activate(){
   if(disposed||!visible||!container.clientWidth||!container.clientHeight)return;
   const p=mainProvider(region(),config);
   if(requested===p&&p!==null)return;
   requested=p;const ticket=++version;
   if(current){current.host.hidden=true;current=null;}
   for(const session of sessions.values())session.host.hidden=true;
   stopFallback();
   if(!p){useFallback(p,'provider not configured');return;}
   failed.delete(p);
   label(p,'loading');
   let session=sessions.get(p),host=null;
   try{
     if(!session){
       const api=await timeout(p==='naver'?loadNaverMaps(config.naverClientId):loadGoogleMaps(),30000,p+' SDK unavailable');
       if(disposed||ticket!==version)return;
       host=createHost(container,p);const c=cameraState(leaf);
       const native=p==='naver'?new api.Map(host,{center:new api.LatLng(c.lat,c.lng),zoom:Math.max(6,c.zoom),minZoom:6,maxZoom:19,size:new api.Size(container.clientWidth,container.clientHeight),draggable:false,scrollWheel:false,disableDoubleClickZoom:true,disableDoubleTapZoom:true,pinchZoom:false,keyboardShortcuts:false,zoomControl:false,mapTypeControl:false,scaleControl:false,mapDataControl:true,logoControl:true,tileTransition:false}):new api.Map(host,{center:{lat:c.lat,lng:c.lng},zoom:c.zoom,minZoom:1,maxZoom:19,disableDefaultUI:true,gestureHandling:'none',keyboardShortcuts:false,clickableIcons:false,isFractionalZoomEnabled:false,heading:0,tilt:0,headingInteractionEnabled:false,tiltInteractionEnabled:false});
       session={provider:p,api,map:native,host,camera:null};sessions.set(p,session);current=session;
       const ready=awaitTiles(api,native,p);session.camera=c;session.width=container.clientWidth;session.height=container.clientHeight;await ready;
       if(disposed||ticket!==version)return;
       session.ready=true;
     }else{
       session.host.hidden=false;current=session;
       const ready=session.ready?Promise.resolve():awaitTiles(session.api,session.map,p);synchronize(session,true);await ready;
       if(disposed||ticket!==version)return;session.ready=true;
     }
     if(leaf.hasLayer(base))leaf.removeLayer(base);label(p,'ready');synchronize(session,true);
   }catch(error){
     if(disposed||ticket!==version)return;
     if(!session)host?.remove();
     useFallback(p,error);
   }
 }
 function resize(){if(!visible||!container.clientWidth||!container.clientHeight)return;if(current)sync();else if(requested===null)activate();}
 const observer=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);if(visible){activate();sync();}},{threshold:0.01});
 observer.observe(container);
 const ro=new ResizeObserver(resize);ro.observe(container);
 retry.onclick=()=>{const p=mainProvider(region(),config);failed.delete(p);requested=null;activate();};
 const changeRegion=()=>{requested=null;requestAnimationFrame(activate);};
 const changeLanguage=()=>{if(current&&current.ready)label(current.provider,'ready');else if(requested)label(requested,failed.has(requested)?'fallback':'loading');};
 const auth=e=>{const p=e.detail?.provider;if(p&&requested===p){version++;useFallback(p,Error(p+' authorization failed'));}};
 window.addEventListener('musubu:map-auth-error',auth);
 document.addEventListener('musubu:regionchange',changeRegion);
 document.addEventListener('musubu:languagechange',changeLanguage);
 leaf.on('move zoom moveend zoomend resize',sync);
 leaf.once('unload',()=>{disposed=true;version++;observer.disconnect();ro.disconnect();cancelAnimationFrame(frame);cleanupFallback?.();document.removeEventListener('musubu:regionchange',changeRegion);document.removeEventListener('musubu:languagechange',changeLanguage);window.removeEventListener('musubu:map-auth-error',auth);leaf.off('move zoom moveend zoomend resize',sync);for(const s of sessions.values()){s.host.remove();if(s.provider==='naver')s.map.destroy?.();}note.remove();});
 return {activate};
}
