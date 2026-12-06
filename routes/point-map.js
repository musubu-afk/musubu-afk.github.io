import {googleMap} from './google-map.js?v=journey-detail2';
import {naverMap} from './naver-map.js?v=journey-detail2';
import {chooseJourneyMap} from './map-provider.js?v=journey-final1';
import {makeMap} from './map.js?v=journey-detail2';
export function mountPointMap(canvas,{point,region,lang,t,onPick}){
  let active=true,native=null,leaf=null,obs=null;
  const config=window.MUSUBU_MAP_CONFIG||{},provider=chooseJourneyMap(region,null,config);
  canvas.dataset.mapProvider=provider;canvas.dataset.mapState='loading';
  function fallback(){
    if(!active)return;canvas.replaceChildren();canvas.dataset.mapProvider='leaflet';canvas.dataset.mapState='fallback';
    leaf=makeMap(canvas,point,lang);window.L.circleMarker([point.lat,point.lng],{color:'#335743'}).addTo(leaf);
    if(onPick)leaf.on('click',e=>onPick(e.latlng));
  }
  const locate=document.createElement('button'),fit=document.createElement('button');locate.type=fit.type='button';locate.className='journey-locate';locate.textContent='◎';locate.title=t('location');locate.setAttribute('aria-label',t('location'));fit.textContent=t('fit');fit.className='travel-fit';
  locate.onclick=()=>navigator.geolocation?.getCurrentPosition(pos=>{if(active)native?.center({lat:pos.coords.latitude,lng:pos.coords.longitude},pos.coords.accuracy);});fit.onclick=()=>native?.reset();
  const q={origin:point,destination:point,region,lang},r={geometry:null,legs:[]};
  let ready;
  if(provider==='leaflet'){fallback();ready=Promise.resolve();}
  else{async function connect(retry){canvas.textContent=t('loadingMap');native=provider==='google'?googleMap(canvas,q,r,t,[],0,null,onPick||(()=>{}),locate,fit,point,'inline'):naverMap(canvas,q,r,t,[],0,null,onPick||(()=>{}),locate,fit,point,config.naverClientId);return native.ready.then(()=>{if(active)canvas.dataset.mapState='ready';}).catch(async error=>{if(active){native?.close();native=null;if(retry&&/timeout|network error|tiles not loaded/i.test(error.message)){await new Promise(resolve=>setTimeout(resolve,800));if(active)return connect(false);return;}fallback();}});}ready=connect(true);}
  obs=new ResizeObserver(()=>{if(active){leaf?.invalidateSize({pan:false});native?.resize();}});obs.observe(canvas);
  return {ready,getCenter(){return native?.getCenter()||leaf?.getCenter()||point;},remove(){active=false;obs?.disconnect();native?.close();leaf?.remove();canvas.replaceChildren();}};
}
