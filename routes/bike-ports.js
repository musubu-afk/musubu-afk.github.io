// 사용자 검수 1.1: Charichari ports MUSUBU may name. Only ports whose position and name were confirmed from a source
// that allows it are listed here (with the source and the date checked). Charichari publishes no open port data or
// licence for reuse (checked 2026-12-10: homepage, 利用規約, 特定商取引法表記), and the official map is an app view, so
// nothing is copied from it: the list stays empty and the planner shows "not confirmed" with the official map link.
// A port is never inferred from a place name or guessed from a map tile.
export const VERIFIED_PORTS=[];
const R=6371008.8,rad=d=>d*Math.PI/180;
export function straightMetres(a,b){const x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);return Math.round(Math.hypot(x,y)*R);}
// The nearest verified port within maxM of a point, by straight-line distance (not walking distance).
export function verifiedPortNear(p,lang='ko',maxM=500,ports=VERIFIED_PORTS){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))return null;
  let best=null;
  for(const port of ports){const m=straightMetres(p,port);if(m<=maxM&&(!best||m<best.metres))best={...port,name:port.names?.[lang]||port.names?.ja||port.name,metres:m};}
  return best;
}

// 2차 집중 프로젝트 B-1: ports from routes/data/fukuoka-bike-ports.json (official notices; positions from a separately
// licensed source with their precision). Loaded once, lazily, when a Fukuoka planner opens; nothing is fetched elsewhere.
// Grades (internal): A official notice + seen on the operator's current map, B position confirmed but current operation
// not, C public map (OSM) only, D to be confirmed. Screen labels: four plain phrases, never "available".
export const GRADE_LABEL={A:'portGradeA',B:'portGradeB',C:'portGradeC',D:'portGradeD'};
// Only grades A and B may be offered as a rental or return port; C is a reference marker at most, D is text only.
export const usablePort=p=>p&&(p.grade==='A'||p.grade==='B')&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.status!=='closed';
// Walking distance is not measured (no ORS call for it): a straight line × 1.3 detour is shown as an estimate,
// labelled apart from the straight line. The same factor the subway planner uses to pre-select stations.
export const WALK_DETOUR=1.3,WALK_SPEED=1.2;
let loaded=null,pending=null;
export function loadBikePorts(fetchImpl=globalThis.fetch){
  if(!pending){
    const url=new URL('./data/fukuoka-bike-ports.json?v=u13',import.meta.url);
    pending=fetchImpl(url).then(r=>{if(!r.ok)throw new Error('bike_ports');return r.json();})
      .then(d=>{loaded=d;return d;}).catch(e=>{pending=null;throw e;});
  }
  return pending;
}
// Synchronous view of what has been loaded (empty until then).
export const loadedPorts=()=>loaded?.ports||[];
export const loadedNotices=()=>loaded?.areaNotices||[];
export const portName=(port,lang)=>port.names?.[lang]||port.names?.ja||port.officialName||port.name;

// Ports within maxM of a point, nearest first: straight line and the walking estimate are separate fields.
export function portsNear(p,{lang='ko',maxM=800,count=3,ports=loadedPorts()}={}){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))return [];
  return ports.filter(usablePort).map(port=>{const straight=straightMetres(p,port),walk=Math.round(straight*WALK_DETOUR);
    return {...port,name:portName(port,lang),metres:straight,straight,walkEstimate:walk,walkSeconds:Math.round(walk/WALK_SPEED)};})
    .filter(x=>x.straight<=maxM).sort((a,b)=>a.straight-b.straight).slice(0,count);
}
// Area notices (temporary or reported ports with no confirmed position) for a point: within radius of a named
// landmark and inside the notice's dates (Asia/Tokyo day). Text only: never a marker or a route end.
export function noticesNear(p,{lang='ko',now=Date.now(),landmarks=[],notices=loadedNotices()}={}){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))return [];
  const day=new Date(now+9*3600e3).toISOString().slice(0,10);
  return notices.filter(n=>(!n.from||n.from<=day)&&(!n.until||day<=n.until)).filter(n=>{
    const ids=n.anchors||[n.anchor];
    return ids.some(id=>{const lm=landmarks.find(l=>l.id===id);return lm&&straightMetres(p,lm)<=(n.radius||500);});
  }).map(n=>({...n,name:n.names?.[lang]||n.names?.ja}));
}
// Walk → rental port → bike → return port → walk. Each part keeps its own time; the rental fee counts only the ride.
// Returns null unless both ends have a usable port, the two ports differ and the ride is known; with no realtime
// data the plan is never "available" — `realtime:false` is carried for the screen to say so.
export function compoundBikePlan({rental,ret,rideSeconds,rideMetres,yenPerMinute}){
  if(!usablePort(rental)||!usablePort(ret)||rental.id===ret.id)return null;
  if(!(rideSeconds>0))return null;
  const walkIn=rental.walkSeconds??Math.round((rental.walkEstimate??rental.straight*WALK_DETOUR)/WALK_SPEED);
  const walkOut=ret.walkSeconds??Math.round((ret.walkEstimate??ret.straight*WALK_DETOUR)/WALK_SPEED);
  const rideMinutes=Math.ceil(rideSeconds/60);
  return {parts:[{kind:'walk',to:rental.id,seconds:walkIn,estimate:true},{kind:'bike',from:rental.id,to:ret.id,seconds:rideSeconds,metres:rideMetres??null},{kind:'walk',from:ret.id,seconds:walkOut,estimate:true}],
    totalSeconds:walkIn+rideSeconds+walkOut,rideMinutes,fee:yenPerMinute>0?Math.ceil(rideMinutes*yenPerMinute):null,realtime:false};
}
