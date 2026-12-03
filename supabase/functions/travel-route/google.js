const coord=p=>({latitude:p.lat,longitude:p.lng});
const waypoint=p=>({location:{latLng:coord(p)}});
const seconds=s=>typeof s==='string' && /^\d+(\.\d+)?s$/.test(s)?Number.parseFloat(s):null;
const xy=p=>p&&Number.isFinite(p.longitude)&&Number.isFinite(p.latitude)?[p.longitude,p.latitude]:null;
function option(route){
  const steps=route.legs.flatMap(l=>l.steps||[]);
  const legs=steps.map(s=>{
    const d=s.transitDetails,st=d?.stopDetails,line=d?.transitLine;
    return {mode:s.travelMode==='WALK'?'walk':/BUS/.test(line?.vehicle?.type)?'bus':s.travelMode==='TRANSIT'?'rail':'transit',
      label:line?.nameShort||line?.name||null,headsign:d?.headsign,board:st?.departureStop?.name,alight:st?.arrivalStop?.name,
      boardPoint:xy(st?.departureStop?.location?.latLng),alightPoint:xy(st?.arrivalStop?.location?.latLng),
      departAt:st?.departureTime,arriveAt:st?.arrivalTime,stops:d?.stopCount,distanceM:s.distanceMeters??null,durationS:seconds(s.staticDuration),
      agencies:line?.agencies||[],geometry:s.polyline?.geoJsonLinestring?.coordinates||null};
  });
  const fare=route.travelAdvisory?.transitFare;
  return {durationS:seconds(route.duration),distanceM:route.distanceMeters??null,geometry:route.polyline?.geoJsonLinestring?.coordinates||null,
    transfers:Math.max(0,legs.filter(l=>l.mode!=='walk').length-1),fare:fare?Number(fare.units||0)+(fare.nanos||0)/1e9:null,currency:fare?.currencyCode||null,legs,timing:'schedule'};
}
export async function googleTransit(q,key){
  const res=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':'routes.duration,routes.distanceMeters,routes.polyline,routes.legs.steps.travelMode,routes.legs.steps.staticDuration,routes.legs.steps.distanceMeters,routes.legs.steps.polyline,routes.legs.steps.transitDetails,routes.travelAdvisory.transitFare'},
    body:JSON.stringify({origin:waypoint(q.origin),destination:waypoint(q.destination),travelMode:'TRANSIT',departureTime:new Date(Math.max(Date.now()+60000,Date.parse(q.departureTime))).toISOString(),
      languageCode:q.lang,computeAlternativeRoutes:true,polylineEncoding:'GEO_JSON_LINESTRING'})});
  if(!res.ok)throw Error(res.status===429?'quota':[401,403].includes(res.status)?'provider_auth':'upstream');
  const routes=((await res.json()).routes||[]).filter(r=>r.legs?.length).map(option);
  if(!routes.length)throw Error('no_route');
  return {...routes[0],alternatives:routes.slice(1)};
}
