// PHASE 05 §14–§15: one "my location" layer per Leaflet map (place map, shop map, registration map).
// - Starts only from the user's own tap on the locate button; never asks on load.
// - One watchPosition per map; every fix moves the same blue dot + accuracy circle (no new markers).
// - Follows until the user drags/zooms the map; tapping the button again recentres and resumes following.
// - No network call and no storage per fix: coordinates stay in this page's memory only.
// - The registration point (selected marker) is never moved by GPS.
(() => {
'use strict';
const trackers=new WeakMap();
const LOW=150,IGNORE=5000;
function attach(map){
 if(trackers.has(map))return trackers.get(map);
 let watch=null,following=false,dot=null,ring=null,last=null,epoch=0,listeners=[];
 const geo=navigator.geolocation;
 function state(kind,extra){for(const fn of listeners)fn(kind,extra);}
 if(!map.getPane('musubuUser')){const pane=map.createPane('musubuUser');pane.style.zIndex='620';pane.style.pointerEvents='none';}
 function draw(p){
  const at=[p.lat,p.lng];
  if(!ring)ring=L.circle(at,{radius:p.accuracy,color:'#2878e9',weight:1,opacity:.5,fillColor:'#2878e9',fillOpacity:.12,interactive:false,className:'p5-user-accuracy',pane:'musubuUser'}).addTo(map);
  else ring.setLatLng(at).setRadius(p.accuracy);
  if(!dot)dot=L.circleMarker(at,{radius:8,color:'#fff',weight:3,fillColor:'#2878e9',fillOpacity:1,interactive:false,className:'p5-user-dot',pane:'musubuUser'}).addTo(map);
  else dot.setLatLng(at);
  dot.bringToFront?.();
 }
 function clear(){dot?.remove();ring?.remove();dot=null;ring=null;}
 function pause(){if(watch!==null&&following){following=false;state('paused');}}
 map.on('dragstart',pause);map.on('zoomstart',e=>{if(e&&e.originalEvent)pause();});
 map.getContainer().addEventListener('wheel',pause,{passive:true});
 function stop(){
  epoch++;if(watch!==null)geo?.clearWatch(watch);
  watch=null;following=false;last=null;clear();state('stopped');
 }
 function start(){
  if(!geo){state('unavailable');return;}
  if(watch!==null){following=true;if(last)map.setView([last.lat,last.lng],Math.max(map.getZoom(),15));state(last?'following':'working');return;}
  const id=++epoch;following=true;state('working');
  try{
   watch=geo.watchPosition(pos=>{
    if(id!==epoch)return;
    const c=pos.coords;
    if(!c||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||!Number.isFinite(c.accuracy)||c.accuracy<=0)return;
    if(c.accuracy>IGNORE){state('approximate',{accuracy:c.accuracy});return;}
    const first=!last;
    last={lat:c.latitude,lng:c.longitude,accuracy:c.accuracy};
    draw(last);
    if(following)first?map.setView([last.lat,last.lng],Math.max(map.getZoom(),15)):map.panTo([last.lat,last.lng],{animate:true});
    state('fix',{...last});
    state(c.accuracy>LOW?'low':'following',{accuracy:c.accuracy});
   },e=>{
    if(id!==epoch)return;
    if(e?.code===1){stop();state('denied');return;}
    state(last?'stale':'unavailable');
   },{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
  }catch{stop();state('unavailable');}
 }
 const api={
  start,stop(){if(watch!==null)stop();},
  get watching(){return watch!==null;},
  get following(){return following;},
  get last(){return last&&{...last};},
  on(fn){listeners.push(fn);return()=>{listeners=listeners.filter(x=>x!==fn);};}
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&watch!==null)stop();});
 // The map's screen closed (pane hidden → zero size): end the watch.
 new ResizeObserver(()=>{const c=map.getContainer();if(watch!==null&&(!c.isConnected||!c.offsetWidth||!c.offsetHeight))stop();}).observe(map.getContainer());
 window.addEventListener('pagehide',()=>{if(watch!==null)stop();});
 trackers.set(map,api);
 return api;
}
window.MUSUBU_USER_LOCATION=Object.freeze({attach});
})();
