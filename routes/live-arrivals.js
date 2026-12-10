import {busQuery} from './stops.js?v=u1';
import {loadSubway} from './fukuoka-subway.js?v=u15';
import {loadBusGtfs} from './bus-gtfs.js?v=u15';
import {subwayRecord,shuttleRecord,providerRecord,liveRecord,gtfsBusRecord,boardLines,clock} from './departures.js?v=u15';
import {labels} from './labels.js?v=u15';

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
  const now=Date.parse(q.departureTime);
  function arrival(r){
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
function note(entry){
  const stats=(window.MUSUBU_ROUTE_STATS||={});
  stats.tago=[...(stats.tago||[]),entry].slice(-TAGO_LOG_MAX);
}
export function trackArrivals(entries,q,cache,{clock:pageClock=null}={}){
  const controller=new AbortController(),words=copy[q.lang]||copy.en,t=labels(q.lang);
  let netTimer,tickTimer,subway=null,busData=null;
  if(entries.some(e=>e.route?.provider==='fukuoka-subway'&&e.leg.mode==='rail'))
    loadSubway().then(d=>{subway=d;paint();}).catch(()=>{});
  if(entries.some(e=>e.leg.gtfs))loadBusGtfs().then(d=>{busData=d;paint();}).catch(()=>{});
  const busKey=leg=>JSON.stringify(busQuery(leg));
  const liveable=leg=>{
    const bus=busQuery(leg),date=Date.parse(leg.departAt);
    // Live predictions belong to a search from now only: never to a chosen future departure time or another day.
    return q.region==='nonsan'&&q.timeMode!=='depart'&&leg.mode==='bus'&&bus.line&&bus.board&&bus.alight&&!(Number.isFinite(date)&&day(date,q.region)!==day(Date.now(),q.region));
  };
  function record(e,now){
    const {leg,route,legIndex}=e;
    if(leg.mode==='shuttle'&&route)return shuttleRecord(route,legIndex,now);
    if(route?.provider==='fukuoka-subway'&&leg.mode==='rail')return subway?subwayRecord(subway,route,legIndex,now):null;
    if(leg.gtfs&&route)return busData?gtfsBusRecord(busData,route,legIndex,now):null;
    if(liveable(leg)){
      const cached=cache.get(busKey(leg));
      const live=cached&&liveRecord(leg,cached.data,now);
      if(live)return live;
      const base=providerRecord(leg);
      const failed=cached&&!cached.data?.ok&&!['no_match','no_arrivals'].includes(cached.data?.reason);
      return {...base,liveNote:cached?(cached.data?.reason==='no_match'?'liveNoMatch':failed?'liveRetry':'liveNone'):null,retryAt:failed?cached.until:null};
    }
    const base=providerRecord(leg);
    return q.region==='nonsan'&&q.timeMode==='depart'&&leg.mode==='bus'?{...base,liveNote:'noLiveFuture'}:base;
  }
  function paint(){
    if(controller.signal.aborted)return;
    const now=Date.now();
    for(const e of entries){
      const r=record(e,now);
      if(!r){e.element.textContent=scheduled(e.leg,q)||words[4];continue;}
      const lines=boardLines(r,now,q,t);
      if(r.liveNote)lines.splice(lines.length-1,0,{role:'note',text:t(r.liveNote).replace('{a}',Number.isFinite(r.retryAt)?clock(r.retryAt,q):'')});
      e.element.replaceChildren(...lines.map(l=>{const x=document.createElement(l.role==='main'?'strong':'small');x.className='journey-dep-'+l.role;x.textContent=l.text;return x;}));
      // The planned train can no longer be reached from here: offer a new search from the current time.
      if(r.catchable===false&&typeof e.refresh==='function'){const b=document.createElement('button');b.type='button';b.className='journey-dep-research';b.textContent=t('recalcNow');b.onclick=()=>e.refresh();e.element.append(b);}
      e.element.dataset.kind=r.kind;e.element.dataset.live=String(r.kind==='realtime');
      // 9.1: a word for the kind of information (and a passed / last / next-day service), shown as a badge.
      const lead=r.recommended||r.following?.[0];
      const state=r.catchable===false?'missed':lead?.nextDay?'nextDay':lead?.last?'last':r.kind;
      e.element.dataset.state=state;e.element.dataset.kindLabel=t('kind_'+state);
      if(r.kind==='realtime'){
        const source=e.element.closest('.travel-card')?.querySelector('.journey-source-body');
        if(source&&!source.querySelector('[data-arrival-source]')){
          const link=document.createElement('a');link.href='https://www.data.go.kr/data/15098530/openapi.do';link.textContent='TAGO';link.target='_blank';link.rel='noopener noreferrer';link.dataset.arrivalSource='';source.append(link);
        }
      }
      e.element.dispatchEvent(new Event('arrival-update'));
    }
  }
  async function refresh(){
    for(const {leg} of entries){
      if(controller.signal.aborted||document.hidden)return;
      if(!liveable(leg))continue;
      const id=busKey(leg),bus=busQuery(leg);let cached=cache.get(id);
      if(cached&&cached.until>Date.now())continue;
      const started=Date.now();
      const {data,error}=await window.MUSUBU_ACCOUNT.db.functions.invoke('travel-route',{body:{operation:'bus-arrivals',region:q.region,bus},signal:controller.signal}).catch(e=>({error:e}));
      if(controller.signal.aborted)return;
      note({at:new Date(started).toISOString(),ms:Date.now()-started,line:bus.line,ok:data?.ok===true,reason:data?.reason||(error?'network':null),
        status:error?.context?.status??null,count:Array.isArray(data?.arrivals)?data.arrivals.length:null,diagnostic:data?.diagnostic||null});
      // A journey whose stops do not match TAGO's stop order is not asked again on this page (it cannot match later).
      const hold=data?.reason==='no_match'?Infinity:['provider_auth','quota'].includes(data?.reason)?300000:90000;
      cache.set(id,{data,until:Date.now()+hold});
    }
  }
  let busy=false;
  async function network(){
    if(busy||controller.signal.aborted)return;busy=true;clearTimeout(netTimer);
    try{if(!document.hidden)await refresh();}finally{busy=false;if(!controller.signal.aborted){paint();netTimer=setTimeout(network,90000);}}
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
  paint();if(!pageClock)tick();network();
  return ()=>{controller.abort();clearTimeout(netTimer);clearTimeout(tickTimer);detach?.();};
}
