import {stations} from './service.js?v=tf1';
import {loadedPorts,usablePort,portName} from './bike-ports.js?v=u13';

const minZoom=14,maxMarkers=12;
const projectionDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const parkingDetailsUrl=p=>p.detailsUrl||'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.lat+','+p.lng);

export function nearbyPlaces(region,lang,t,lots=[]){
  const model=window.MUSUBU_PHASE_THREE_MODEL,discovery=window.MUSUBU_DISCOVERY;
  const candidates=(discovery?.allPlaces()||[]).filter(place=>
    place.region===region&&model.recommendable(place)&&window.MUSUBU_MAP_UI_MODEL.valid(place)
  ).map(place=>{
    const shop=Boolean(place.shop_id),view=shop?window.MUSUBU_I18N.shopView(place):window.MUSUBU_EXPLORE.view(place);
    const params=new URLSearchParams({region,lang,[shop?'shop':'place']:place.shop_id||place.id});
    return {key:shop?'shop:'+place.shop_id:place.id,kind:'poi',place,name:view.name,
      point:{lat:Number(place.latitude),lng:Number(place.longitude)},lines:[view.address],
      detail:{href:'?'+params}};
  });
  for(const station of stations.filter(item=>item.region===region)){
    const name=station.names[{ko:0,ja:1,en:2}[lang]??0];
    candidates.push({key:station.id,kind:'poi',point:station,name,category:t('railwayStation'),
      detail:{href:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(station.lat+','+station.lng)}});
  }
  for(const p of lots.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng))){
    candidates.push({key:'parking:'+p.lat+','+p.lng,kind:'parking',point:p,name:p.name,category:t('lot'),
      lines:[p.address,p.description],facts:p.facts,detail:{href:parkingDetailsUrl(p)}});
  }
  // 2차 B-1: confirmed share-bike ports (grade A/B) as their own marker; the card names the grade and the source.
  if(region==='fukuoka')for(const p of loadedPorts().filter(usablePort)){
    candidates.push({key:'port:'+p.id,kind:'bikeport',point:{lat:p.lat,lng:p.lng},name:portName(p,lang),
      category:t('sharePort')+' · '+t('portGrade'+p.grade),lines:[p.address,p.position==='gate'?t('portAtGate'):''].filter(Boolean),
      detail:{href:p.sources?.[0]?.url||'https://charichari.bike/map?region=FUK'}});
  }
  return candidates;
}

export function visiblePlaces(places,excluded,project,{width,height,zoom}){
  if(zoom<minZoom||width<=0||height<=0)return [];
  const occupied=excluded.map(project);
  const center={x:width/2,y:height/2};
  const items=places.map(place=>({place,pixel:project(place.point)}))
    .filter(({pixel})=>pixel.x>=14&&pixel.x<=width-14&&pixel.y>=14&&pixel.y<=height-14)
    .sort((a,b)=>projectionDistance(a.pixel,center)-projectionDistance(b.pixel,center));
  const selected=[];
  for(const {place,pixel} of items){
    if(selected.some(item=>item.key===place.key))continue;
    if(occupied.some(other=>projectionDistance(pixel,other)<(place.kind==='poi'?43:30)))continue;
    selected.push(place);occupied.push(pixel);
    if(selected.length===maxMarkers)break;
  }
  return selected;
}

export function placeLayer(places,add){
  const rendered=new Map();
  return {
    refresh(excluded,project,viewport){
      const visible=visiblePlaces(places,excluded,project,viewport);
      const keys=new Set(visible.map(p=>p.key));
      for(const [key,remove] of rendered)if(!keys.has(key)){remove();rendered.delete(key);}
      for(const place of visible)if(!rendered.has(place.key))rendered.set(place.key,add(place));
    },
    clear(){for(const remove of rendered.values())remove();rendered.clear();}
  };
}

export function placeMarker(spec){
  const button=document.createElement('button');
  button.className='journey-poi-marker '+spec.kind;button.type='button';button.title=spec.name;
  button.setAttribute('aria-label',spec.name);
  if(spec.kind==='poi'&&spec.place&&window.MUSUBU_MAP_PREVIEW){
    button.dataset.key=spec.key;
    button.append(window.MUSUBU_MAP_PREVIEW.markerContent(spec.place));
  }else if(spec.kind==='parking')button.textContent='P';
  else if(spec.kind==='bikeport')button.innerHTML='<svg aria-hidden="true" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M3.6 11.2a2.4 2.4 0 1 0 0-.01M12.4 11.2a2.4 2.4 0 1 0 0-.01M3.6 11.2 6.4 5.6h4.2l1.8 5.6M6.4 5.6 8.2 11.2h-4.6M9.6 3.6h2"/></svg>';
  else button.innerHTML='<svg aria-hidden="true" viewBox="0 0 16 16"><path fill="currentColor" d="M8 0.8a5 5 0 0 0-5 5c0 3.4 5 9.3 5 9.3s5-5.9 5-9.3a5 5 0 0 0-5-5Zm0 7.1a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2Z"/></svg>';
  return button;
}
