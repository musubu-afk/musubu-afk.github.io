// Page-scoped adapter. The course planner can use .get directly, without a
// second time-bucket cache or persistence of provider responses.
import {calculateRoute,fukuokaTransit} from './service.js?v=tf1';
import {courseTiming,instant} from './course-timing.js?v=final1';
import {createRouteCache} from './route-cache.js?v=opt5-ni1';
import {modesFor} from './mode-icons.js?v=bike2';
import {splitUnderground} from './bike.js?v=opt5';
import {accessTarget} from './access-points.js?v=opt6';
import {metres} from './fukuoka-subway.js?v=tf1';

const failed=reason=>({ok:false,reason});
const registered=id=>typeof id==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id);
const point=p=>({...p,id:p?.placeId||p?.id||null});
const within=(p,region)=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&(region==='nonsan'
  ?p.lat>=35.4&&p.lat<=37&&p.lng>=126.4&&p.lng<=128
  :p.lat>=32.7&&p.lat<=34.2&&p.lng>=129.7&&p.lng<=132);
const minutes=s=>Number.isFinite(s)?Math.ceil(s/60):null;

// Local shortlist only. Straight-line proximity never becomes a trip duration.
export function shortlist(origin,candidates,limit=4){
  if(!origin||!Array.isArray(candidates)||!Number.isSafeInteger(limit)||limit<1)return [];
  return candidates.filter(p=>p&&(!origin?.region||!p.region||origin.region===p.region))
    .map(p=>({p,d:metres(origin,p)})).filter(x=>Number.isFinite(x.d)&&x.d>0)
    .sort((a,b)=>a.d-b.d).slice(0,limit).map(x=>x.p);
}

// Claude's current itinerary.js promotes 'scheduled' to a verified day.
// Keep unconfirmed legs conditional and preserve their precise status in timing.
export function courseLeg(timing){
  const status=timing.requiresRequery?'needs_refresh':timing.valid?'verified':
    timing.verification==='not_running'?'not_running':timing.arrivalAt?'estimated':'unknown';
  const available=['verified','estimated'].includes(status);
  const value=v=>available?v:null;
  return {status,available,mode:timing.mode,departAt:value(timing.leaveAt),boardAt:value(timing.boardAt),
    arriveAt:value(timing.arrivalAt),totalMinutes:value(minutes(timing.durationS)),moveMinutes:value(minutes(timing.movementS)),
    walkMinutes:value(minutes(timing.walkS)),waitMinutes:value(minutes(timing.waitS)),transferMinutes:value(minutes(timing.transferS)),
    transfers:value(timing.transfers),distanceMetres:value(timing.distanceM),
    fare:available&&timing.fare!=null?{amount:timing.fare,currency:timing.currency}:null,
    source:{provider:timing.source,label:timing.sources.join(' · ')||null,mock:false},queriedAt:timing.queriedAt,
    running:status==='not_running'?false:timing.valid?true:null,refresh:timing.requiresRequery,reason:timing.reason,timing};
}

function pause(ms,signal){
  signal.throwIfAborted();
  if(ms<=0)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const id=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
    function stop(){clearTimeout(id);reject(signal.reason);}
    signal.addEventListener('abort',stop,{once:true});
  });
}

export function createCourseRoutes({maxCalls=6,account,now=Date.now,route=calculateRoute}={}){
  if(!Number.isSafeInteger(maxCalls)||maxCalls<0)throw RangeError('maxCalls');
  const cache=createRouteCache({now});
  let queue=Promise.resolve(),nextStart=0,blocked=null,calls=0;
  const stats={get calls(){return calls;},get remaining(){return maxCalls-calls;},
    get shared(){return cache.stats.shared;},get cached(){return cache.stats.cached;}};

  // The budget counts actual Edge requests, including nested station walks.
  // Never send an unregistered anchor as a destination or borrow another place ID.
  function external(q,signal){
    if(!registered(q.destination.id))return failed('destination');
    const task=queue.then(async()=>{
      signal.throwIfAborted();
      if(blocked)return failed(blocked);
      if(calls>=maxCalls)return failed('budget');
      await pause(nextStart-Date.now(),signal);
      signal.throwIfAborted();
      calls++;
      nextStart=Date.now()+1100;
      const result=await route(q,{signal,account});
      if(['quota','visitor_quota','auth','provider_auth'].includes(result?.reason))blocked=result.reason;
      return result;
    });
    queue=task.catch(()=>{});
    return task;
  }
  const lookup=(q,signal)=>cache.fetch(q,s=>{
    if(q.region==='fukuoka'&&q.mode==='transit'){
      // The shared queue already spaces every Edge call, even across legs.
      const local=route===calculateRoute?fukuokaTransit:route;
      return local(q,{account,signal:s,gap:0,walk:(w,a)=>lookup(w,a)});
    }
    return external(q,s);
  },{signal}).then(x=>x.r);

  async function search(request={}, {signal=request.signal}={}){
    const {region,mode,lang='ko',arriveBy}=request;
    if(request.departAt===null)return courseTiming(failed('previous_leg_unknown'),request);
    const specified=request.departAt??request.departureTime;
    // Match the directions UI's provider lead for immediate transit queries.
    // Count the full wait from the user's request, including those 90 seconds.
    const start=now(),departureTime=specified??new Date(start+(mode==='transit'?90000:0)).toISOString();
    const q={region,mode,lang,arriveBy,country:region==='fukuoka'?'JP':'KR',
      origin:point(request.origin),destination:point(request.destination),departureTime,
      searchedAt:new Date(start).toISOString(),timeMode:specified==null?'now':'depart',avoidTolls:request.avoidTolls===true};
    const fail=reason=>courseTiming(failed(reason),q,{now:now()});
    if(signal?.aborted)return fail('aborted');
    if(route.mock)return fail('mock_blocked');
    if(!['nonsan','fukuoka'].includes(region)||!modesFor(region).includes(mode)||!['ko','ja','en'].includes(lang)||
       !within(q.origin,region)||!within(q.destination,region)||request.via?.length)return fail('invalid');
    if(!Number.isFinite(instant(departureTime))||arriveBy!=null&&!(instant(arriveBy)>instant(departureTime)))return fail('invalid_time');
    if(instant(departureTime)<start)return {...fail('missed'),verification:'recheck',requiresRequery:true};
    const access=accessTarget(q.destination.id,mode,request.parking);
    if(access?.type==='unverified')return fail('unverified_access');
    if(access){
      const p=access.lot||access;
      if(!within(p,region))return fail('unverified_access');
      Object.assign(q.destination,{lat:p.lat,lng:p.lng,kind:'pin'});
    }
    try{
      const r=await lookup(q,signal);
      if(signal?.aborted)return fail('aborted');
      if(!r?.ok)return courseTiming(r,q,{now:now()});
      let options=[r,...(r.alternatives||[])];
      if(mode==='bike')options=splitUnderground(options).kept;
      if(!options.length)return fail('bike_underground');
      const at=now();
      const results=options.map(o=>courseTiming({ok:true,provider:r.provider,queriedAt:r.queriedAt,...o},q,{now:at}));
      const usable=results.filter(t=>t.arrivalAt&&!t.requiresRequery);
      if(arriveBy)usable.sort((a,b)=>instant(b.leaveAt)-instant(a.leaveAt));
      return usable[0]||results[0];
    }catch(e){return fail(signal?.aborted||e?.name==='AbortError'?'aborted':'unavailable');}
  }
  async function get(request,options){
    return courseLeg(await search(request,options));
  }
  return {search,get,stats,get remaining(){return stats.remaining;}};
}
