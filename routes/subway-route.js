// Fukuoka transit in MUSUBU: the subway timetable search runs in the browser (fukuoka-subway.js); only the
// walking parts of the recommended option are confirmed with openrouteservice (at most two walking requests).
// NAVITIME is not called: this works whatever JP_TRANSIT_PROVIDER is set to.
import {loadSubway,planSubway,metres,SUBWAY_PROVIDER} from './fukuoka-subway.js?v=tf1';
import {nextShuttle,RIDE_S,TERMINAL_S,SHUTTLE_SOURCE} from './airport-shuttle.js?v=tf1';
import {landmarks} from './landmarks.js?v=air1';

const reasons={no_subway_nearby:'subway_none',walk_closer:'subway_walk',no_route:'subway_no_route',invalid:'invalid'};
const stationPoint=(data,station,lang)=>{const s=data.stations[station];return {lat:s.lat,lng:s.lng,name:lang==='en'?s.en:s.ja,kind:'pin'};};

async function subwayCore(q,{walk,signal,load=loadSubway,gap=1100}={}){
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
    if(!again.ok)return {ok:false,provider:SUBWAY_PROVIDER,reason:reasons[again.reason]||'subway_no_route'};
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

// Fukuoka Airport: the international terminal has no subway station. A trip that starts or ends there uses the free
// inter-terminal shuttle (official departure times, estimated riding time) between it and the domestic terminal,
// where 福岡空港駅 is. The subway part is planned from / to the domestic terminal as usual. The shuttle has no line on
// the map (no official route shape): only its boarding and alighting points are shown.
const INTL=landmarks.find(l=>l.id==='lm-fukuoka-airport-international');
const DOM=landmarks.find(l=>l.id==='lm-fukuoka-airport-domestic');
const near=(p,place,m)=>!!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&metres(p,place)<m;
const is=(p,place,m)=>!!p&&(p.id===place.id||p.placeId===place.id||p.registeredId===place.id||near(p,place,m));
export const atIntl=p=>is(p,INTL,300);
export const atDomestic=p=>is(p,DOM,400);
const name=(place,lang)=>place.names[{ko:0,ja:1,en:2}[lang]??1];
// Shown with t('shuttle'): "국내선·국제선 무료 연결버스", "国内線・国際線 無料連絡バス", "Inter-terminal free shuttle".
const SHUTTLE_LABEL={ko:'국내선·국제선',ja:'国内線・国際線',en:'Inter-terminal'};
function shuttleLeg(from,ready,lang){
  const s=nextShuttle(from,ready);
  if(!s)throw RangeError('outside_shuttle_schedule');
  const [a,b]=from==='international'?[INTL,DOM]:[DOM,INTL];
  // Names in every language travel with the leg, so a language switch relabels it without a new search.
  const i18n=Object.fromEntries(['ko','ja','en'].map(l=>[l,{label:SHUTTLE_LABEL[l],board:name(a,l),alight:name(b,l)}]));
  return {mode:'shuttle',role:'shuttle',serviceDate:s.serviceDate,from,...(i18n[lang]||i18n.ja),i18n,boardPoint:[a.lng,a.lat],alightPoint:[b.lng,b.lat],
    departAt:new Date(s.departAt).toISOString(),arriveAt:new Date(s.arriveAt).toISOString(),
    durationS:RIDE_S,distanceM:null,geometry:null,fare:0,estimated:true,interval:s.interval,nextDay:!!s.nextDay,
    agencies:[{name:lang==='en'?'Fukuoka Airport':'福岡空港',uri:SHUTTLE_SOURCE.url}]};
}
// Walking inside the domestic terminal to its shuttle stop: an estimate, no route shape.
const terminalWalk=()=>({mode:'walk',role:'terminal',durationS:TERMINAL_S,walkS:TERMINAL_S,distanceM:null,geometry:null,estimated:true});
function finish(option,legs,start,end){
  // rideS counts time on board, so the shuttle ride is added to the subway's.
  return {...option,legs,serviceDate:legs.find(l=>l.serviceDate)?.serviceDate,checkedAt:option.checkedAt||SHUTTLE_SOURCE.checked,
    validFrom:option.validFrom||SHUTTLE_SOURCE.validFrom,rideS:(Number.isFinite(option.rideS)?option.rideS:0)+RIDE_S,leaveAt:new Date(start).toISOString(),arrivalAt:new Date(end).toISOString(),durationS:Math.round((end-start)/1000),
    distanceM:null,shuttle:true,walkFaster:false,key:(option.key||'')+'|shuttle'};
}
// When the trip starts at a shuttle stop, the time to leave is the same base as a subway trip's leaveAt: for a listed
// departure (6時, 19–23時) the bus time minus any walk before it; in the 5–6 minute interval hours the departure is only
// an estimate, so the search time is kept and the wait of up to 6 minutes stays in the total.
function shuttleStart(leg,ready,walkS=0){return leg.interval?ready-walkS*1000:Date.parse(leg.departAt)-walkS*1000;}
function shuttleOnly(q,from){
  const leave=Date.parse(q.departureTime);
  const before=from==='domestic'?[terminalWalk()]:[];
  const leg=shuttleLeg(from,leave+before.length*TERMINAL_S*1000,q.lang);
  return finish({ok:true,provider:SUBWAY_PROVIDER,timing:'schedule',fare:0,childFare:0,currency:'JPY',transfers:0,
    alternatives:[],walkUnconfirmed:false,warnings:[],shuttleOnly:true,queriedAt:new Date().toISOString()},[...before,leg],
    shuttleStart(leg,leave+before.length*TERMINAL_S*1000,before.length*TERMINAL_S),Date.parse(leg.arriveAt));
}
// With the shuttle in front, later trains on the same stations look the same to the visitor: keep the first of each.
function distinct(options){
  const seen=new Set();
  return options.filter(o=>{const k=o.legs.filter(l=>l.mode==='rail').map(l=>l.board+'>'+l.alight).join('|');if(seen.has(k))return false;seen.add(k);return true;});
}
export async function subwayRoute(q,opts={}){
  const fromIntl=atIntl(q.origin),toIntl=atIntl(q.destination);
  if(!fromIntl&&!toIntl)return subwayCore(q,opts);
  if(!(Date.parse(q.departureTime)>=Date.parse(SHUTTLE_SOURCE.validFrom+'T00:00:00+09:00')))
    return {ok:false,provider:SUBWAY_PROVIDER,reason:'subway_no_route'};
  if(fromIntl&&toIntl)return {ok:false,provider:SUBWAY_PROVIDER,reason:'subway_walk'};
  if(fromIntl&&atDomestic(q.destination))return shuttleOnly(q,'international');
  if(toIntl&&atDomestic(q.origin))return shuttleOnly(q,'domestic');
  const domPoint={lat:DOM.lat,lng:DOM.lng,name:name(DOM,q.lang),kind:'pin'};
  const leave=Date.parse(q.departureTime);
  if(fromIntl){
    // The search point is the international shuttle stop itself, so the next bus after the requested time is taken.
    const leg=shuttleLeg('international',leave,q.lang);
    const inner=await subwayCore({...q,origin:domPoint,departureTime:leg.arriveAt},opts);
    if(!inner.ok)return {...inner,airportShuttle:'international'};
    const [main,...alts]=distinct([inner,...(inner.alternatives||[])]).map(o=>finish(o,[leg,...o.legs],shuttleStart(leg,leave),Date.parse(o.arrivalAt)));
    return {...main,alternatives:alts,walkUnconfirmed:inner.walkUnconfirmed,ok:true};
  }
  // To the international terminal: subway to the domestic terminal, a short walk to its shuttle stop, then the next bus.
  const toDomestic=time=>subwayCore({...q,departureTime:time,destination:{...domPoint,id:q.destination.id}},opts);
  const build=(inner,nextDay)=>distinct([inner,...(inner.alternatives||[])]).map(o=>{
    const ready=Date.parse(o.arrivalAt)+TERMINAL_S*1000,leg=shuttleLeg('domestic',ready,q.lang);
    return {...finish(o,[...o.legs,terminalWalk(),{...leg,nextDay:leg.nextDay||nextDay}],Date.parse(o.leaveAt),Date.parse(leg.arriveAt)),
      stopWaitS:(Date.parse(leg.departAt)-ready)/1000};
  });
  let inner=await toDomestic(q.departureTime);
  if(!inner.ok)return {...inner,airportShuttle:'domestic'};
  let options=build(inner,false);
  // Late at night the last shuttle may have gone by the time the subway reaches the airport: rather than a trip with
  // hours of waiting at the terminal, plan the subway for the next morning's first shuttle (walks come from the page
  // cache, keyed without time). The card then says the next day's first bus is used.
  const stopWait=o=>o.stopWaitS;
  if(stopWait(options[0])>2*3600){
    const firstBus=Date.parse(options[0].legs.at(-1).departAt);
    const morning=await toDomestic(new Date(firstBus-2*3600e3).toISOString());
    if(morning.ok){const next=build(morning,true);if(stopWait(next[0])<=2*3600){inner=morning;options=next;}}
  }
  const [main,...alts]=options;
  return {...main,alternatives:alts,walkUnconfirmed:inner.walkUnconfirmed,ok:true};
}
