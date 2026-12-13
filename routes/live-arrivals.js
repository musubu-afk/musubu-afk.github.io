import {prediction,predictionText,journeyReview,reviewText,liveEligible} from './nonsan-boarding.js?v=tf1';
import {busQuery} from './stops.js?v=u1';
import {loadSubway} from './fukuoka-subway.js?v=tf1';
import {loadedBusGtfs} from './bus-gtfs.js?v=final1';
import {subwayRecord,shuttleRecord,providerRecord,gtfsBusRecord,boardLines,clock} from './departures.js?v=tf1';
import {labels} from './labels.js?v=tf1';

const copy={
  ko:['출발 예정','내일','분 후 도착','개 정류장 전','실시간 도착정보 확인 불가'],
  ja:['出発予定','明日','分後に到着','停留所手前','リアルタイム情報を確認できません'],
  en:['scheduled departure','Tomorrow',' min until arrival',' stops away','Live arrivals unavailable']
};
const day=(time,region)=>new Intl.DateTimeFormat('sv-SE',{timeZone:region==='nonsan'?'Asia/Seoul':'Asia/Tokyo',dateStyle:'short'}).format(time);
export function scheduled(leg,q,now=Date.now()){
  const date=Date.parse(leg.departAt);if(!Number.isFinite(date))return '';
  const words=copy[q.lang]||copy.en;
  const tomorrow=day(date,q.region)===day(now+86400000,q.region);
  // 24-hour clock, as on the departure board that replaces this line once tracking starts.
  return [tomorrow?words[1]:'',clock(date,q),words[0]].filter(Boolean).join(' ');
}
export function recommendedOrder(routes,q){
  if(q.mode!=='transit')return routes;
  const now=Date.parse(q.region==='nonsan'?q.when||q.searchedAt||q.departureTime:q.departureTime);
  function arrival(r){
    if(journeyReview(r,q,null,now)?.invalid)return Infinity;
    const legs=r.legs||[],first=legs.findIndex(l=>l.mode!=='walk');
    if(first<0)return Number.isFinite(r.travelDurationS)?now+r.travelDurationS*1000:Infinity;
    const board=Date.parse(legs[first].departAt),walk=legs.slice(0,first).reduce((n,l)=>n+(l.durationS??0),0);
    if(Number.isFinite(board)&&board+60000<now+walk*1000)return Infinity;
    const last=legs.findLastIndex(l=>l.mode!=='walk'),end=Date.parse(legs[last].arriveAt);
    if(Number.isFinite(end))return end+legs.slice(last+1).reduce((n,l)=>n+(l.durationS??0)*1000,0);
    return Number.isFinite(r.durationS)?now+r.durationS*1000:Infinity;
  }
  return [...routes].sort((a,b)=>arrival(a)-arrival(b));
}
// One tracker per shown route: a local tick (every 15 s, no network) redraws the countdowns from stored times; the
// Nonsan TAGO prediction is fetched at most every 90 s while the page is visible. Fukuoka never calls a service here.
// The returned function stops both timers; a new route, region, language or closing the planner calls it.
// Last TAGO answers of this page, for diagnosis without keys or personal data: time, duration, line, result,
// HTTP status and the server's non-sensitive diagnostic (stage, upstream status/code). Read: MUSUBU_ROUTE_STATS.tago.
const TAGO_LOG_MAX=12;
const blockedUntil=new WeakMap();
function note(entry){
  const stats=(window.MUSUBU_ROUTE_STATS||={});
  stats.tago=[...(stats.tago||[]),entry].slice(-TAGO_LOG_MAX);
}
// A cold lookup may reserve four or more upstream calls. Keep one in flight per
// page cache. Matching views subscribe to it, other legs wait for the quota result.
const flights=new WeakMap();
function subscribe(flight,signal){
  flight.subscribers++;
  const release=()=>{
    flight.subscribers--;
    // A synchronous language/card remount can take over the same request.
    if(!flight.subscribers)queueMicrotask(()=>{
      if(!flight.subscribers&&flights.get(flight.cache)===flight){
        flights.delete(flight.cache);
        flight.cache.delete(flight.id);
        flight.controller.abort();
      }
    });
  };
  signal.addEventListener('abort',release,{once:true});
  flight.pending.then(()=>signal.removeEventListener('abort',release));
  return flight.pending;
}
async function invoke(bus,region,signal){
  return window.MUSUBU_ACCOUNT.db.functions.invoke('travel-route',{
    body:{operation:'bus-arrivals',region,bus},signal});
}
function request(cache,id,bus,region){
  const cached=cache.get(id),started=Date.now();
  const flight={cache,id,controller:new AbortController(),subscribers:0};
  flights.set(cache,flight);
  flight.pending=(async()=>{
    let result;
    try{
      result=await invoke(bus,region,flight.controller.signal);
    }catch(error){result={error};}
    if(flights.get(cache)!==flight)return;
    flights.delete(cache);
    const {data,error}=result||{};
    const ms=Date.now()-started,diagnostic=data?.diagnostic;
    // On v27 only the final upstream duration is exposed. The residual includes
    // transport, auth and matching, and cannot be attributed to any one of them.
    const remainingMs=diagnostic?.stage==='done'&&Number.isFinite(diagnostic.ms)&&diagnostic.ms>=0&&diagnostic.ms<=ms
      ?ms-diagnostic.ms:null;
    note({at:new Date(started).toISOString(),ms,remainingMs,line:bus.line,ok:data?.ok===true,
      reason:data?.reason||(error?'network':null),status:error?.context?.status??null,
      count:Array.isArray(data?.arrivals)?data.arrivals.length:null,diagnostic:diagnostic||null});
    const failed=!data?.ok&&data?.reason!=='no_arrivals';
    const failures=failed?(cached?.failures||0)+1:0;
    const limit=[401,403,429].includes(error?.context?.status)||
      ['auth','provider_auth','quota','visitor_quota','not_configured'].includes(data?.reason);
    const paused=limit||failures>=3;
    const hold=data?.reason==='no_match'?Infinity:paused?300000:90000;
    cache.set(id,{data,failures,paused,until:Date.now()+hold});
    if(limit)blockedUntil.set(cache,Date.now()+hold);
    // Infinite no-match backoffs otherwise accumulate stop coordinates for
    // every failed route on a long-lived page. Keep only the last 32 keys.
    if(cache.size>32){
      for(const [key,item] of cache){
        if(cache.size<=32)break;
        if(key!==id&&!item.pending&&(item.until<=Date.now()||item.until===Infinity))cache.delete(key);
      }
      while(cache.size>32)cache.delete(cache.keys().next().value);
    }
  })();
  cache.set(id,{...cached,pending:flight.pending,until:started+90000});
  return flight;
}
export function trackArrivals(entries,q,cache,{clock:pageClock=null}={}){
  const controller=new AbortController(),words=copy[q.lang]||copy.en,t=labels(q.lang);
  let netTimer,tickTimer,subway=null;
  if(entries.some(e=>e.route?.provider==='fukuoka-subway'&&e.leg.mode==='rail'))
    loadSubway().then(d=>{subway=d;paint();}).catch(()=>{});
  const busKey=leg=>JSON.stringify(busQuery(leg));
  const liveable=leg=>{
    const bus=busQuery(leg);
    // Live predictions belong to a search from now only: never to a chosen future departure time or another day.
    return liveEligible(leg,q,Date.now())&&bus.line&&bus.board&&bus.alight;
  };
  function record(e,now){
    const {leg,route,legIndex}=e;
    if(leg.mode==='shuttle'&&route)return shuttleRecord(route,legIndex,now);
    if(route?.provider==='fukuoka-subway'&&leg.mode==='rail')return subway?subwayRecord(subway,route,legIndex,now):null;
    if(leg.gtfs&&route)return gtfsBusRecord(loadedBusGtfs(),route,legIndex,now);
    if(liveable(leg)){
      const cached=cache.get(busKey(leg));
      const live=cached&&prediction(route,leg,cached.data,q,now);
      if(live)return live;
      const base=providerRecord(leg);
      if(cached?.pending)return base;
      // A rejected or stale prediction is not proof that TAGO returned an empty list.
      if(blockedUntil.get(cache)>now||cached?.data?.ok||
         (cached?.data?.reason==='no_arrivals'&&cached.data.diagnostic?.rawCount>0))
        return {...base,liveNote:'paused'};
      const failed=cached&&!cached.data?.ok&&!['no_match','no_arrivals'].includes(cached.data?.reason);
      return {...base,liveNote:cached?.paused?'paused':cached?(cached.data?.reason==='no_match'?'liveNoMatch':failed?'liveRetry':'liveNone'):null,retryAt:failed?cached.until:null};
    }
    const base=providerRecord(leg);
    return q.region==='nonsan'&&q.timeMode==='depart'&&leg.mode==='bus'?{...base,liveNote:'noLiveFuture'}:base;
  }
  function paint(){
    if(controller.signal.aborted)return;
    const now=Date.now();
    const review=journeyReview(entries[0]?.route,q,cache,now);
    for(const e of entries){
      const r=record(e,now);
      if(!r){e.element.textContent=scheduled(e.leg,q)||words[4];continue;}
      const lines=boardLines(r,now,q,t);
      if(r.kind==='realtime'&&(r.catchable===false||r.skipped))
        lines.unshift({role:'warn',text:predictionText(r,q.lang)});
      const recheck=review?.invalid&&review.leg===e.leg;
      const timeline=e.element.closest('.journey-timeline');
      if(timeline)timeline.dataset.recheck=String(!!review?.invalid);
      if(r.kind==='realtime'&&e.route&&!r.sameTrip){
        const original=scheduled(e.leg,q,now);
        lines.push({role:'note',text:'TAGO · '+clock(r.updatedAt+r.seconds*1000,q)+
          (original?' / Google · '+original:'')});
        if(!recheck)lines.push({role:'note',text:reviewText(q.lang,false)});
      }
      if(recheck)lines.push({role:'warn',text:reviewText(q.lang,true)});
      if(r.liveNote==='paused')lines.push({role:'note',text:words[4]});
      else if(r.liveNote)lines.splice(lines.length-1,0,{role:'note',text:t(r.liveNote).replace('{a}',Number.isFinite(r.retryAt)?clock(r.retryAt,q):'')});
      e.element.replaceChildren(...lines.map(l=>{const x=document.createElement(l.role==='main'?'strong':'small');x.className='journey-dep-'+l.role;x.textContent=l.text;return x;}));
      // The planned train can no longer be reached from here: offer a new search from the current time.
      if((recheck||r.catchable===false)&&typeof e.refresh==='function'){const b=document.createElement('button');b.type='button';b.className='journey-dep-research';b.textContent=t('recalcNow');b.onclick=()=>e.refresh();e.element.append(b);}
      e.element.dataset.kind=r.kind;e.element.dataset.live=String(r.kind==='realtime');
      // 9.1: a word for the kind of information (and a passed / last / next-day service), shown as a badge.
      const lead=r.recommended||r.following?.[0];
      const state=recheck||r.catchable===false?'missed':lead?.nextDay?'nextDay':lead?.last?'last':r.kind;
      e.element.dataset.state=state;e.element.dataset.kindLabel=t('kind_'+state);
      if(r.kind==='realtime'){
        const source=e.element.closest('.travel-card')?.querySelector('.journey-source-body');
        if(source&&!source.querySelector('[data-arrival-source]')){
          const link=document.createElement('a');link.href='https://www.data.go.kr/data/15098530/openapi.do';link.textContent='TAGO';link.target='_blank';link.rel='noopener noreferrer';link.dataset.arrivalSource='';source.append(link);
        }
      }
    }
    entries.at(-1)?.element.dispatchEvent(new Event('arrival-update'));
  }
  async function refresh(){
    for(const {leg} of entries){
      if(!liveable(leg))continue;
      const id=busKey(leg);
      while(!controller.signal.aborted&&!document.hidden&&!(blockedUntil.get(cache)>Date.now())){
        const flight=flights.get(cache);
        if(flight?.id!==id&&cache.get(id)?.until>Date.now())break;
        if(flight&&flight.id!==id){
          await flight.pending;
          if(!liveable(leg))break;
          continue;
        }
        await subscribe(flight||request(cache,id,busQuery(leg),q.region),controller.signal);
        // Do not delay the first boarding prediction until every transfer has loaded.
        if(!document.hidden)paint();
        break;
      }
    }
  }
  let busy=false;
  async function network(){
    if(busy||controller.signal.aborted)return;busy=true;clearTimeout(netTimer);
    try{if(!document.hidden)await refresh();}finally{
      busy=false;
      if(!controller.signal.aborted&&!document.hidden){
        // Re-arm paused searches after the five-minute backoff. A permanent
        // direction mismatch remains excluded even after the tab is restored.
        const now=Date.now();
        let next=Infinity;
        for(const {leg} of entries)if(liveable(leg)){
          const item=cache.get(busKey(leg));
          next=Math.min(next,item?.until??now+90000);
        }
        if(Number.isFinite(next))
          netTimer=setTimeout(network,Math.max(1000,next-now,(blockedUntil.get(cache)||0)-now));
      }
    }
  }
  function tick(){
    clearTimeout(tickTimer);if(controller.signal.aborted)return;
    if(!document.hidden)paint();
    tickTimer=setTimeout(tick,15000-Date.now()%15000);
  }
  // The planner's page clock repaints every card together; without one this tracker keeps its own 15 s tick.
  const detach=pageClock?pageClock.add(()=>paint()):null;
  // Back from a background tab or sleep: redraw from the real clock at once and renew a stale prediction.
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){paint();network();}},{signal:controller.signal});
  if(pageClock)paint();else tick();network();
  return ()=>{controller.abort();clearTimeout(netTimer);clearTimeout(tickTimer);detach?.();};
}
