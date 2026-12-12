// Google geometry and schedules stay in the original response. Only locally verified TAGO
// coordinates and MUSUBU endpoints are sent to ORS. No provider data is persisted here.
import {detailedWalk} from './mobile-transit.js?v=u23';
import {loadNonsan,matchBus} from './nonsan-integration.js?v=ni2';
import {busQuery} from './stops.js?v=ni1';

const distance=(a,b)=>Math.hypot((a.lng-b.lng)*111320*Math.cos((a.lat+b.lat)*Math.PI/360),(a.lat-b.lat)*111320);
const fromShape=([lng,lat]=[])=>({lng,lat});
const point=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
const normal=value=>String(value||'').normalize('NFKC').replace(/[\s.·()]/g,'');
const lineNumber=value=>String(value||'').split(/[（(]/)[0].trim();
const anchorId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const publicOrigin=p=>point(p) && !p.resident && !['gps','pin','address'].includes(p.kind)
  && (p.stationType||p.landmark||p.musubu);
const samePoint=(a,b,margin)=>point(a)&&point(b)&&distance(a,b)<=margin;

function matchStop(leg,side,lang,catalog){
  if(leg?.mode!=='bus')return null;
  if(!Array.isArray(catalog)){
    const match=catalog&&matchBus(catalog,{...busQuery(leg),routeId:leg.routeId},lang);
    return match?catalog.stops.get(match[side]):null;
  }
  // Legacy fixtures only. The viewer never falls back to hand-written pairs.
  const a=fromShape(leg.boardPoint||[]),b=fromShape(leg.alightPoint||[]);
  const matches=catalog.filter(s=>s.line===lineNumber(leg.label)&&
    (lang!=='ko'||(normal(s.board.name)===normal(leg.board)&&normal(s.alight.name)===normal(leg.alight)))&&
    samePoint(s.board,a,45)&&samePoint(s.alight,b,45));
  const candidates=new Map(matches.map(s=>[s[side].id,s[side]]));
  return candidates.size===1?candidates.values().next().value:null;
}

function secondsBetween(start,end){
  if(!start||!end)return null;
  const duration=(Date.parse(end)-Date.parse(start))/1000;
  return Number.isFinite(duration)?duration:null;
}

export function nonsanWalkJobs(q,route,catalog){
  if(q.region!=='nonsan'||q.mode!=='transit'||route.provider!=='google')return [];
  const legs=route.legs||[];
  const safeDestination=point(q.destination)&&anchorId.test(q.destination.id)&&!q.destination.edited;
  if(!safeDestination)return [];
  return legs.flatMap((leg,index)=>{
    if(leg.mode!=='walk'||detailedWalk(leg)||!(leg.distanceM>0))return [];
    // Only complete pedestrian legs with known adjacent rides. Consecutive incomplete
    // walking instructions cannot be independently split, so they stay unresolved.
    const previous=legs[index-1],next=legs[index+1];
    const role=previous?(next?'transfer':'egress'):'access';
    const from=previous?matchStop(previous,'alight',q.lang,catalog):(publicOrigin(q.origin)?q.origin:null);
    const to=next?matchStop(next,'board',q.lang,catalog):q.destination;
    const budgetS=next?secondsBetween(previous?.arriveAt||q.departureTime,next.departAt):null;
    return [{index,role,requestedS:leg.durationS,budgetS,from,to}];
  });
}

let queue=Promise.resolve(),nextStart=0;
function paced(run,signal){
  const task=queue.then(async()=>{
    if(signal?.aborted)return null;
    const delay=nextStart-Date.now();
    if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
    if(signal?.aborted)return null;
    nextStart=Date.now()+1150;
    return run();
  });
  queue=task.catch(()=>{});
  return task;
}

// opts.walk is the existing authenticated ORS path through the page cache. max bounds one option,
// and editing or switching a route aborts that option's queued and in-flight work.
export async function resolveNonsanWalk(q,route,{walk,signal,catalog,run=paced,max=4}={}){
  if(signal?.aborted||!nonsanWalkJobs(q,route).length)return {segments:[],unresolved:0,mismatched:0};
  if(!catalog)catalog=await loadNonsan().then(x=>x.network).catch(()=>null);
  const jobs=nonsanWalkJobs(q,route,catalog),segments=[];
  let unresolved=0,mismatched=0,attempts=0,blocked=false;
  for(const job of jobs){
    if(signal?.aborted)break;
    if(!point(job.from)||!point(job.to)){unresolved++;continue;}
    if(samePoint(job.from,job.to,8))continue;
    if(blocked||attempts>=max){unresolved++;continue;}
    attempts++;
    const pin=p=>({lat:p.lat,lng:p.lng,kind:'pin'});
    const query={...q,mode:'walk',origin:pin(job.from),destination:{...pin(job.to),id:q.destination.id},via:[]};
    const r=await run(()=>walk(query,signal),signal).catch(()=>null);
    if(signal?.aborted)break;
    if(!r||['quota','visitor_quota','provider_auth','not_configured','unavailable','upstream'].includes(r.reason))blocked=true;
    if(!r?.ok||r.provider!=='ors'||!(r.durationS>0)||!detailedWalk({geometry:r.geometry,confirmedBy:'ors'})||
       !samePoint(fromShape(r.geometry[0]),job.from,45)||!samePoint(fromShape(r.geometry.at(-1)),job.to,45)){
      unresolved++;continue;
    }
    if(job.role!=='egress' && (job.budgetS===null||r.durationS>job.budgetS)){mismatched++;continue;}
    // Show the independent time difference as a notice, leaving Google trip timing and rankings intact.
    if(!Number.isFinite(job.requestedS)||Math.abs(job.requestedS-r.durationS)>120)mismatched++;
    segments.push({index:job.index,role:job.role,coordinates:r.geometry,durationS:r.durationS});
  }
  return {segments,unresolved,mismatched};
}
