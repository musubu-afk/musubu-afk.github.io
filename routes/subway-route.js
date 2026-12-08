// Fukuoka transit in MUSUBU: the subway timetable search runs in the browser (fukuoka-subway.js); only the
// walking parts of the recommended option are confirmed with openrouteservice (at most two walking requests).
// NAVITIME is not called: this works whatever JP_TRANSIT_PROVIDER is set to.
import {loadSubway,planSubway,metres,SUBWAY_PROVIDER} from './fukuoka-subway.js?v=sub1';

const reasons={no_subway_nearby:'subway_none',walk_closer:'subway_walk',no_route:'subway_no_route',invalid:'invalid'};
const stationPoint=(data,station,lang)=>{const s=data.stations[station];return {lat:s.lat,lng:s.lng,name:lang==='en'?s.en:s.ja,kind:'pin'};};

export async function subwayRoute(q,{walk,signal,load=loadSubway,gap=1100}={}){
  const data=await load();
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const request={origin:q.origin,destination:q.destination,departAt:Date.parse(q.departureTime),lang:q.lang};
  let plan=planSubway(data,request);
  if(!plan.ok)return {ok:false,provider:SUBWAY_PROVIDER,reason:reasons[plan.reason]||'subway_no_route'};
  // Confirm the walking parts of the recommended option. If the confirmed times change which station is best,
  // the new station's walk is confirmed once more (at most two rounds, four walking requests).
  // destination.id is always the card place the server checks; placeId names an edited destination (e.g. a station) and is not accepted there.
  const placeId=q.destination.id;
  const done={access:new Map(),egress:new Map()};
  const usable=r=>r?.ok===true&&r.provider==='ors'&&Array.isArray(r.geometry)&&r.geometry.length>=2&&Number.isFinite(r.durationS);
  // The server allows one routing request per visitor per second, so walking requests go one at a time.
  let lastStart=-Infinity;
  const pause=ms=>new Promise((resolve,reject)=>{if(ms<=0)return resolve();const id=setTimeout(resolve,ms);
    signal?.addEventListener('abort',()=>{clearTimeout(id);reject(new DOMException('Aborted','AbortError'));},{once:true});});
  // An endpoint at the station itself (e.g. 天神駅 chosen as origin) needs no walking request: ORS refuses a zero-length route.
  const atStation=(point,station)=>metres(point,data.stations[station])<30;
  const here={ok:true,provider:'none',atStation:true,durationS:0,distanceM:0,geometry:null};
  const ask=async w=>{
    if(!walk)return null;
    await pause(lastStart+gap-Date.now());lastStart=Date.now();
    return walk(w,signal).catch(e=>{if(signal?.aborted)throw e;return null;});
  };
  for(let round=0;round<2;round++){
    const first=plan.options[0];
    const access=first.legs.find(l=>l.role==='access'),egress=first.legs.find(l=>l.role==='egress');
    const jobs=[];
    // Walking to the boarding station keeps the visitor's destination place as the permitted place (kind 'pin').
    if(!done.access.has(access.station)&&atStation(q.origin,access.station))done.access.set(access.station,here);
    if(!done.egress.has(egress.station)&&atStation(q.destination,egress.station))done.egress.set(egress.station,here);
    if(!done.access.has(access.station))jobs.push(()=>ask({...q,mode:'walk',destination:{...stationPoint(data,access.station,q.lang),id:placeId}}).then(r=>done.access.set(access.station,r)));
    if(!done.egress.has(egress.station))jobs.push(()=>ask({...q,mode:'walk',origin:stationPoint(data,egress.station,q.lang)}).then(r=>done.egress.set(egress.station,r)));
    if(!jobs.length)break;
    for(const job of jobs)await job();
    const pick=m=>Object.fromEntries([...m].filter(([,r])=>usable(r)||r?.atStation).map(([station,r])=>[station,r.durationS]));
    const override={access:pick(done.access),egress:pick(done.egress)};
    if(!Object.keys(override.access).length&&!Object.keys(override.egress).length)break;
    // Plan again with the confirmed walking times so the train choice still holds.
    const again=planSubway(data,{...request,override});
    if(!again.ok)break;
    plan=again;
  }
  const confirmed={access:done.access,egress:done.egress};
  const options=plan.options.map(option=>({...option,legs:option.legs.map(leg=>{
    const hit=(leg.role==='access'?confirmed.access:leg.role==='egress'?confirmed.egress:null)?.get(leg.station);
    if(hit?.atStation)return {...leg,geometry:null,distanceM:0,estimated:false};
    if(!usable(hit))return leg;
    return {...leg,geometry:hit.geometry,distanceM:hit.distanceM,estimated:false,confirmedBy:'ors'};
  })}));
  // Total distance only when every part has a measured length (rail track and confirmed walks; transfers excluded).
  for(const o of options){const parts=o.legs.filter(l=>l.role!=='transfer');o.distanceM=parts.every(l=>Number.isFinite(l.distanceM))?parts.reduce((n,l)=>n+l.distanceM,0):null;}
  const unconfirmed=options[0].legs.some(l=>l.mode==='walk'&&l.role!=='transfer'&&l.estimated);
  return {...options[0],ok:true,alternatives:options.slice(1),walkUnconfirmed:unconfirmed,directWalkS:plan.directWalkS,
    queriedAt:new Date().toISOString()};
}
