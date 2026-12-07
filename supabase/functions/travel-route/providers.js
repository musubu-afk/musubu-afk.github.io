const numeric = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const seconds = minutes => numeric(minutes) === null ? null : minutes * 60;
const base = {fare:null,currency:null,transfers:null,arrivalAt:null,geometry:null,legs:[],timing:'estimate',usesTolls:null};
const point = p => [p.lng,p.lat];
const geo = line => line?.type === 'LineString' && line.coordinates?.length >= 2 &&
  line.coordinates.every(p=>Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) ? line.coordinates : null;

async function json(url, options = {}) {
  const response = await fetch(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if (!response.ok) {
    if(response.status===400 && url instanceof URL && url.hostname==='routing.openstreetmap.de'){
      const detail=await response.json().catch(()=>null);
      if(['NoSegment','NoRoute'].includes(detail?.code))throw Error('no_route');
    }
    if(typeof url==='string'&&url.startsWith('https://api.heigit.org/')){
      const info=await response.clone().json().catch(()=>null);
      console.info('ORS response',response.status,Number(info?.error?.code)||0);
      if([2009,2010].includes(info?.error?.code))throw Error('no_route');
    }
    if(response.status===404)throw Error('no_route');
    throw Error(response.status===429?'quota':[401,403].includes(response.status)?'provider_auth':'upstream');
  }
  return response.json();
}
function requireRoute(r) {
  if (!r || numeric(r.distanceM)===null && numeric(r.durationS)===null) throw Error('no_route');
  return {...base,...r};
}
// ORS extras.tollways (value 1 = tollway, 0 = none), checked per route. true only on a toll segment,
// false only when the summary covers the whole route, otherwise null (unknown). No fare is derived from it.
export function tollUse(extras,routeDistance){
  const rows=extras?.tollways?.summary;
  if(!Array.isArray(rows)||!rows.length||numeric(routeDistance)===null||routeDistance<=0)return null;
  if(rows.some(r=>r?.value===1&&numeric(r.distance)>0))return true;
  if(rows.some(r=>![0,1].includes(r?.value)||numeric(r.distance)===null))return null;
  const covered=rows.reduce((sum,r)=>sum+(r.value===0?r.distance:0),0);
  return Math.abs(covered-routeDistance)<=Math.max(10,routeDistance*0.02)?false:null;
}
export async function road(q, provider, key) {
  const points=[q.origin,...(q.via||[]),q.destination].map(point);
  if (provider==='ors') {
    const profile=q.mode==='walk'?'foot-walking':'driving-car';
    const data=await json('https://api.heigit.org/openrouteservice/v2/directions/'+profile+'/geojson',{
      method:'POST',headers:{Authorization:key,'Content-Type':'application/json'},
      body:JSON.stringify({coordinates:points,...(q.mode==='car'?{extra_info:['tollways'],...(q.avoidTolls?{options:{avoid_features:['tollways']}}:{})}:{}),language:'en',radiuses:points.map(()=>250),instructions:true,...(points.length===2&&Math.hypot((points[0][0]-points[1][0])*90,(points[0][1]-points[1][1])*111)<65?{alternative_routes:{target_count:2}}:{})})
    });
    const options=(data.features||[]).map(f=>{
    const summary=f?.properties?.summary, geometry=geo(f?.geometry);
    if (!summary || !geometry) throw Error('no_route');
    const legs=(f.properties.segments||[]).flatMap(seg=>(seg.steps||[]).map(s=>({
      mode:q.mode,label:q.lang==='en'?s.instruction:s.name,turn:s.type,distanceM:numeric(s.distance),durationS:numeric(s.duration),
      geometry:Array.isArray(s.way_points)?geometry.slice(s.way_points[0],s.way_points[1]+1):null
    })));
    return requireRoute({distanceM:summary.distance,durationS:summary.duration,geometry,legs,usesTolls:q.mode==='car'?tollUse(f.properties.extras,summary.distance):null});
    });
    if(!options.length)throw Error('no_route');
    return {...options[0],alternatives:options.slice(1)};
  }
  const profile=q.mode==='walk'?'foot':'car';
  const url=new URL('https://routing.openstreetmap.de/routed-'+profile+'/route/v1/driving/'+points.map(p=>p.join(',')).join(';'));
  url.search=new URLSearchParams({alternatives:points.length===2?'true':'false',overview:'full',geometries:'geojson',steps:'true',radiuses:points.map(()=>250).join(';')});
  const data=await json(url,{headers:{'User-Agent':'MUSUBU university travel pilot (https://musubu-afk.github.io/)'}});
  if(data.code!=='Ok'||!data.routes?.length)throw Error('no_route');
  const options=data.routes.filter(route=>geo(route.geometry)).map(route=>osmOption(route,q.mode));
  if(!options.length)throw Error('no_route');
  return {...options[0],alternatives:options.slice(1)};
}
function osmOption(route,mode){
  const geometry=geo(route.geometry);

  const legs=route.legs.flatMap(l=>l.steps.filter(s=>s.distance>0).map(s=>({
    mode,label:s.name||null,distanceM:numeric(s.distance),durationS:numeric(s.duration),geometry:geo(s.geometry)
  })));
  return requireRoute({distanceM:route.distance,durationS:route.duration,geometry,legs});
}
export async function koreanTransit(q,key) {
  const url=new URL('https://api.odsay.com/v1/api/searchPubTransPathT');
  url.search=new URLSearchParams({apiKey:key,SX:q.origin.lng,SY:q.origin.lat,EX:q.destination.lng,EY:q.destination.lat,lang:'0'});
  const result=(await json(url)).result;
  // The intercity format has different legs and fares. Never substitute a partial itinerary.
  if (result?.searchType!==0) throw Error('no_route');
  const options=(result.path||[]).filter(p=>p.info&&p.subPath?.length).map(koreanOption);
  if(!options.length)throw Error('no_route');
  return {...options[0],alternatives:options.slice(1)};
}
function stopPoint(x,y){
  if(x==null||y==null||x===''||y==='')return null;
  const lng=Number(x),lat=Number(y);
  return lng>=124&&lng<=146&&lat>=24&&lat<=46?[lng,lat]:null;
}
function koreanOption(path){
  const info=path.info;
  if (!info || !path.subPath?.length) throw Error('no_route');
  const legs=path.subPath.map(s=>({mode:({1:'rail',2:'bus',3:'walk'})[s.trafficType]||'transit',
    label:s.lane?.map(l=>l.busNo||l.name).filter(Boolean).join(' / ')||null,
    boardPoint:stopPoint(s.startX,s.startY),alightPoint:stopPoint(s.endX,s.endY),
    board:s.startName||null,alight:s.endName||null,boardId:s.startID??null,lineId:s.lane?.[0]?.busID??null,
    stops:numeric(s.stationCount),distanceM:numeric(s.distance),durationS:seconds(s.sectionTime)}));
  const fare=numeric(info.payment);
  return requireRoute({distanceM:numeric(info.totalDistance),durationS:seconds(info.totalTime),fare,currency:fare===null?null:'KRW',
    transfers:Math.max(0,legs.filter(l=>l.mode!=='walk').length-1),legs,timing:'average'});
}
export async function japaneseTransit(q,key) {
  const host='navitime-route-totalnavi.p.rapidapi.com',url=new URL('https://'+host+'/route_transit');
  url.search=new URLSearchParams({start:[q.origin.lat,q.origin.lng].join(','),goal:[q.destination.lat,q.destination.lng].join(','),
    datum:'wgs84',coord_unit:'degree',train_data:'average',bus_data:'none',limit:'3',start_time:new Date(Date.parse(q.departureTime)+9*3600000).toISOString().slice(0,19)});
  const data=await json(url,{headers:{'X-RapidAPI-Key':key,'X-RapidAPI-Host':host}});
  const routes=(data.items||[]).filter(route=>route.summary?.move).map(japaneseOption);
  if(!routes.length)throw Error('no_route');
  return {...routes[0],alternatives:routes.slice(1)};
}
function japaneseOption(route){
  const summary=route.summary.move;
  const sections=route.sections||[];
  const legs=sections.flatMap((s,i)=>s.type!=='move'?[]:[{mode:s.move==='walk'?'walk':/bus/.test(s.move)?'bus':/train|rail/.test(s.move)?'rail':'transit',
    boardPoint:stopPoint(sections[i-1]?.coord?.lon,sections[i-1]?.coord?.lat),alightPoint:stopPoint(sections[i+1]?.coord?.lon,sections[i+1]?.coord?.lat),
    label:s.line_name||s.transport?.links?.[0]?.name||null,board:sections[i-1]?.name||null,alight:sections[i+1]?.name||null,
    distanceM:numeric(s.distance),durationS:seconds(s.time)}]);
  const fare=numeric(summary.fare?.unit_0);
  return requireRoute({distanceM:numeric(summary.distance),durationS:seconds(summary.time),fare,currency:fare===null?null:'JPY',
    transfers:numeric(summary.transit_count),timing:'average',arrivalAt:summary.to_time||null,legs});
}
