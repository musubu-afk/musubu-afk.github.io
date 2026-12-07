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
// Japanese rail transit: NAVITIME route_transit via RapidAPI (BASIC plan, verified 2026-12-07).
// Average travel times only (train_data=average). No timetable, local bus, lang or shape data is used:
// the response carries no departure/arrival clock time to the client, and nothing is stored or logged.
const railMoves=new Set(['superexpress_train','sleeper_ultraexpress','ultraexpress_train','express_train','rapid_train','semiexpress_train','local_train']);
const busMoves=new Set(['shuttle_bus','local_bus','highway_bus']);
const text=v=>typeof v==='string'&&v.trim()?v.trim():null;
// jpTransit: Edge env JP_TRANSIT_PROVIDER. Unset or 'navitime' = NAVITIME, 'google' = previous Google Routes, 'off' = external links only.
export function routeProvider({mapping,mode,country,ors,jpTransit}){
  if(mapping)return 'tago';
  if(mode==='transit'){
    if(country!=='JP')return 'google';
    const choice=(jpTransit||'navitime').trim().toLowerCase();
    return choice==='google'?'google':choice==='off'?'off':'navitime';
  }
  return ors?'ors':'fossgis';
}
// NAVITIME terms art. 4: the goal sent is always the coordinate stored in MUSUBU's place table (an official place),
// never a coordinate taken from the request. A request whose destination is moved away from that place is refused.
export function registeredGoal(place,destination,maxM=300){
  if(!place||place.kind!=='official'||place.is_example!==false||!Number.isFinite(place.latitude)||!Number.isFinite(place.longitude))return null;
  const offM=Math.hypot((destination.lat-place.latitude)*111000,(destination.lng-place.longitude)*111000*Math.cos(place.latitude*Math.PI/180));
  return offM<=maxM?{lat:place.latitude,lng:place.longitude}:null;
}
export function navitimeRequest(q,goal,now=Date.now()){
  const host='navitime-route-totalnavi.p.rapidapi.com',url=new URL('https://'+host+'/route_transit');
  const departure=Math.max(now,Date.parse(q.departureTime)||now);
  url.search=new URLSearchParams({start:[q.origin.lat,q.origin.lng].join(','),goal:[goal.lat,goal.lng].join(','),
    start_time:new Date(departure+9*3600000).toISOString().slice(0,19),datum:'wgs84',coord_unit:'degree',
    train_data:'average',bus_data:'none',limit:'5',options:'railway_calling_at'}).toString();
  return {url,host};
}
export async function japaneseTransit(q,key,goal) {
  if(!goal)throw Error('destination');
  const {url,host}=navitimeRequest(q,goal);
  const data=await json(url,{headers:{'x-rapidapi-key':key,'x-rapidapi-host':host}});
  const routes=(Array.isArray(data?.items)?data.items:[]).map(japaneseOption).filter(Boolean);
  if(!routes.length)throw Error('no_route');
  // Rail routes first; routes that only walk are kept as clearly marked walking alternatives.
  const ordered=[...routes.filter(r=>!r.walkOnly),...routes.filter(r=>r.walkOnly)];
  return {...ordered[0],alternatives:ordered.slice(1)};
}
const name=v=>text(v)||text(v?.name);
const stamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?([+-]\d\d:?\d\d|Z)?$/.test(v)?v:null;
export function japaneseOption(item){
  const summary=item?.summary?.move,sections=Array.isArray(item?.sections)?item.sections:[];
  if(!summary||!sections.length)return null;
  const point=i=>sections[i]?.type==='point'?sections[i]:null;
  const legs=[];
  for(const [i,s] of sections.entries()){
    if(s?.type!=='move')continue;
    const mode=s.move==='walk'?'walk':railMoves.has(s.move)?'rail':busMoves.has(s.move)?'bus':'transit';
    const transport=s.transport||null;
    // NAVITIME display rule: transport.self_name when present, otherwise line_name. Official Japanese names, untranslated.
    const label=mode==='walk'?null:text(transport?.self_name)||text(s.line_name);
    const calling=Array.isArray(transport?.calling_at)?transport.calling_at.map(name).filter(Boolean):null;
    legs.push({mode,label,board:mode==='walk'?null:text(point(i-1)?.name),alight:mode==='walk'?null:text(point(i+1)?.name),
      company:name(transport?.company),service:text(transport?.type),headsign:name(transport?.links?.[0]?.destination),
      stopNames:mode==='walk'?undefined:calling??undefined,stops:mode!=='walk'&&calling?calling.length+1:null,
      distanceM:numeric(s.distance),durationS:seconds(s.time),transferS:numeric(s.transfer_seconds),
      startAt:stamp(s.from_time),endAt:stamp(s.to_time),geometry:null,boardPoint:null,alightPoint:null});
  }
  if(!legs.length)return null;
  const walkOnly=legs.every(l=>l.mode==='walk');
  // reference_fare adds the default seat/limited-express charge to the base fare (unit_0). A missing or zero fare
  // on a route that rides a train is unknown, never shown as 0 yen.
  const positive=v=>numeric(v)>0?v:null;
  const base=positive(summary.fare?.unit_0),total=walkOnly?null:positive(summary.reference_fare?.lowest_total_ticket)??base;
  return requireRoute({distanceM:numeric(summary.distance),durationS:seconds(summary.time),fare:total,currency:total===null?null:'JPY',
    fareIncludesCharge:total!==null&&base!==null&&total>base,fareIc:walkOnly?null:positive(summary.reference_fare?.lowest_total_ic),
    transfers:numeric(summary.transit_count),walkM:numeric(summary.walk_distance),timing:'average',walkOnly,
    startAt:stamp(summary.from_time),endAt:stamp(summary.to_time),legs});
}
