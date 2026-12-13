// Adapted from PR #53 (5ddd750). MUSUBU's own bus engine over official GTFS-JP data (routes/data/fukuoka-bus-gtfs.json, built
// by tools/bus/build_gtfs_bus.py). Today it holds one verified feed: 福岡市 今宿姪浜線乗合バス (CC BY 4.0, 2025-04-01
// timetable, every one of its 658 stop times checked against the city's own timetable flyer on 2026-12-10).
// Earliest-arrival search: a connection scan (CSA) over the day's timetable. Only published times are used; a trip is
// boarded only at a stop it serves before the stop where it is left; the bus line on the map is cut from the published
// shape (no shape cut → no line, never a straight line between stops). Fares come from the feed's zones, adult and
// child, and an unknown fare stays null (never ¥0). No live data exists for this line.
export const BUS_PROVIDER='fukuoka-bus-gtfs';
export const BUS_ESTIMATE={walkSpeed:1.2,detour:1.3,accessRadius:800,transferS:60};
let pending=null,loaded=null;
export const loadedBusGtfs=()=>loaded;
export function loadBusGtfs(fetchImpl=globalThis.fetch){
  if(!pending){const url=new URL('./data/fukuoka-bus-gtfs.json?v=final1',import.meta.url);
    pending=fetchImpl(url).then(r=>{if(!r.ok)throw new Error('bus_gtfs');return r.json();}).then(d=>{loaded=d;return d;}).catch(e=>{pending=null;throw e;});}
  return pending;
}
const R=6371008.8,rad=d=>d*Math.PI/180;
export const metres=(a,b)=>{const x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);return Math.hypot(x,y)*R;};
const walkS=m=>Math.round(m*BUS_ESTIMATE.detour/BUS_ESTIMATE.walkSpeed);
const JST=9*3600e3;
export const jstDate=ms=>new Date(ms+JST).toISOString().slice(0,10);
export const jstSeconds=ms=>{const d=new Date(ms+JST);return d.getUTCHours()*3600+d.getUTCMinutes()*60+d.getUTCSeconds();};
export const midnight=date=>Date.parse(date+'T00:00:00+09:00');
const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
const compact=date=>date.replaceAll('-','');

// GTFS calendar: a service runs on a date inside start–end on a listed weekday, plus added dates, minus removed ones.
export function serviceRuns(svc,date){
  if(!svc||!validDate(date))return false;
  const d=compact(date);
  if(svc.remove?.includes(d))return false;if(svc.add?.includes(d))return true;
  if(!svc.start||d<svc.start||d>svc.end)return false;
  const wd=(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;return svc.days.includes(wd);
}
function validDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(midnight(date))&&jstDate(midnight(date))===date;
}
export function feedValid(data,date){
  const f=data?.feeds?.[0];
  return !!f&&f.timezone==='Asia/Tokyo'&&validDate(date)&&!!f.validFrom&&!!f.validTo&&compact(date)>=f.validFrom&&compact(date)<=f.validTo;
}
export function stopsNear(data,p,max=BUS_ESTIMATE.accessRadius){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))return [];
  // Keep both sides of a selected stop, without silently substituting a different stop.
  const id=[p.placeId,p.registeredId,p.id].find(k=>typeof k==='string'&&k.startsWith('gtfs:'));
  const selected=id&&data.stops.find(s=>s.id===id.slice(5));
  return data.stops.flatMap((s,stop)=>{
    if(s.provisional||(id&&s.name.ja!==selected?.name.ja))return [];
    const m=metres(p,s);
    return m<=max?[{stop,straight:Math.round(m),walk:walkS(m)}]:[];
  }).sort((a,b)=>a.straight-b.straight);
}
// Cache only the two distinct patterns, not a copy per calendar date.
// The static JSON is read-only. No location or query is kept here.
const patterns=new WeakMap();
function pattern(data,date){
  if(!feedValid(data,date))return null;
  let entries=patterns.get(data);
  if(!entries){entries=new Map();patterns.set(data,entries);}
  const active=Object.keys(data.services).filter(k=>serviceRuns(data.services[k],date));
  const key=JSON.stringify(active);
  if(entries.has(key))return entries.get(key);
  const calls=[],trips=[];
  data.trips.forEach((t,trip)=>{
    if(!active.includes(t.service))return;
    trips.push(t);
    for(let k=0;k<t.st.length-1;k++)calls.push({dep:t.st[k][2],arr:t.st[k+1][1],from:t.st[k][0],to:t.st[k+1][0],trip,k});
  });
  calls.sort((a,b)=>a.dep-b.dep||a.arr-b.arr);
  const value={calls,trips,ix:new Map(data.stops.map((s,i)=>[s.id,i]))};
  entries.set(key,value);
  return value;
}
export function connections(data,date){return pattern(data,date)?.calls||[];}
// Connection scan, earliest arrival. sources: [{stop,ready}] (seconds after the service day's midnight).
// A change between two trips needs BUS_ESTIMATE.transferS at the stop. Returns arrival and the ride chain per stop.
export function scan(data,conns,sources,{transferS=BUS_ESTIMATE.transferS}={}){
  const arr=new Map(),via=new Map(),onTrip=new Map();
  for(const s of sources)if(!(arr.get(s.stop)<=s.ready)){arr.set(s.stop,s.ready);via.set(s.stop,{source:s});}
  for(const c of conns){
    const t=data.trips[c.trip];
    if(!onTrip.has(c.trip)){
      const at=arr.get(c.from),prev=via.get(c.from);
      if(at===undefined||t.noBoard?.includes(c.k))continue;
      const need=prev?.ride?transferS:0;
      if(at+need>c.dep)continue;
      onTrip.set(c.trip,{boardK:c.k,prev});
    }
    const on=onTrip.get(c.trip);
    if(t.noAlight?.includes(c.k+1))continue;
    if(c.arr<(arr.get(c.to)??Infinity)){arr.set(c.to,c.arr);via.set(c.to,{ride:{trip:c.trip,boardK:on.boardK,alightK:c.k+1},prev:on.prev});}
  }
  return {arr,via};
}
export function chainOf(via,stop){const rides=[];let v=via.get(stop),source=null;while(v){if(v.ride){rides.unshift(v.ride);v=v.prev;}else{source=v.source;break;}}return {rides,source};}

const nameOf=(stop,lang)=>lang==='en'?stop.name.en||stop.name.ja:stop.name.ja;
function cutShape(data,t,a,b){
  const shape=data.shapes[t.shape];if(!shape||!Array.isArray(t.cut))return null;
  const part=shape.slice(t.cut[a],t.cut[b]+1);return part.length>=2?part:null;
}
const lengthOf=g=>g?Math.round(g.slice(1).reduce((n,p,i)=>n+metres({lng:g[i][0],lat:g[i][1]},{lng:p[0],lat:p[1]}),0)):null;
export function busFare(data,t,a,b){
  const route=data.routes.find(r=>r.id===t.route),table=data.fares[route?.feed];
  const za=data.stops[t.st[a][0]].zone,zb=data.stops[t.st[b][0]].zone;
  const key=za+'>'+zb,adult=table?.adult?.[key],child=table?.child?.[key];
  return {adult:Number.isFinite(adult)?adult:null,child:Number.isFinite(child)?child:null};
}
// One ride as a step: names in every language travel with it (no official Korean names: Japanese is shown for ko).
export function rideLeg(data,date,ride,lang='ja'){
  const t=data.trips[ride.trip],route=data.routes.find(r=>r.id===t.route),feed=data.feeds.find(f=>f.id===route.feed);
  const a=ride.boardK,b=ride.alightK,from=data.stops[t.st[a][0]],to=data.stops[t.st[b][0]];
  const base=midnight(date),geometry=cutShape(data,t,a,b),fare=busFare(data,t,a,b);
  const between=t.st.slice(a+1,b).map(s=>data.stops[s[0]]);
  const i18n=Object.fromEntries(['ko','ja','en'].map(l=>[l,{label:l==='en'?'Imajuku–Meinohama Line (なぎさ号)':route.name.ja,
    board:nameOf(from,l),alight:nameOf(to,l),headsign:t.headsign&&(l==='en'?(data.stops.find(s=>s.name.ja===t.headsign)?.name.en||t.headsign):t.headsign),stopNames:between.map(s=>nameOf(s,l))}]));
  return {mode:'bus',role:'ride',gtfs:true,trip:t.id,route:t.route,color:route.color,...(i18n[lang]||i18n.ja),i18n,serviceDate:date,service:t.service,
    boardStop:from.id,alightStop:to.id,boardPoint:[from.lng,from.lat],alightPoint:[to.lng,to.lat],
    departAt:new Date(base+t.st[a][2]*1000).toISOString(),arriveAt:new Date(base+t.st[b][1]*1000).toISOString(),
    departS:t.st[a][2],arriveS:t.st[b][1],stops:b-a,durationS:t.st[b][1]-t.st[a][2],
    geometry,distanceM:lengthOf(geometry),noLine:!geometry,fare:fare.adult,childFare:fare.child,
    provisional:[from,to].some(s=>s.provisional),
    agencies:[{name:feed.operator,uri:feed.operatorUrl||feed.official}],source:{label:feed.label,url:feed.page,licence:feed.licence,licenceUrl:feed.licenceUrl,checked:feed.checked,validFrom:feed.validFrom,validTo:feed.validTo}};
}
// Door-to-door bus options (walk → bus (→ bus) → walk). departAt: epoch ms.
export function planBus(data,{origin,destination,departAt,lang='ja',maxOptions=3,egressPoint=null,accessPoint=null,daysAhead=1}){
  const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
  if(!valid(origin)||!valid(destination)||!Number.isFinite(departAt)||!Number.isFinite(new Date(departAt+JST).getTime()))return {ok:false,reason:'invalid'};
  const from=accessPoint?[{stop:accessPoint.stop,straight:0,walk:0}]:stopsNear(data,origin),to=egressPoint?[{stop:egressPoint.stop,straight:0,walk:0}]:stopsNear(data,destination);
  if(!from.length||!to.length)return {ok:false,reason:'no_bus_nearby',origin:!from.length,destination:!to.length};
  const toMap=new Map(to.map(c=>[c.stop,c]));
  const today=jstDate(departAt),now=Math.ceil((departAt-midnight(today))/1000),options=[],seen=new Set();
  for(let d=0;d<=daysAhead&&!options.length;d++){
    const date=shift(today,d),base=d?0:now;
    if(!feedValid(data,date))return {ok:false,reason:'outside_feed',date};
    const conns=connections(data,date);let minBoard=-Infinity;
    for(let n=0;options.length<maxOptions&&n<maxOptions*4;n++){
      const sources=from.map(c=>({stop:c.stop,ready:Math.max(base+c.walk,minBoard+1),walk:c.walk}));
      // One line only. Changing to another run at a terminal creates
      // spurious out-and-back detours past the same boarding stop.
      const {arr,via}=scan(data,conns,sources,{transferS:Infinity});
      let best=null;
      for(const [stop,e] of toMap){const at=arr.get(stop);if(at===undefined)continue;const {rides,source}=chainOf(via,stop);if(!rides.length)continue;
        const total=at+e.walk;if(!best||total<best.total)best={total,rides,source,e};}
      if(!best)break;
      // The scan boards a trip at the first stop it can reach; the visitor boards it at the reachable stop with the
      // shortest walk (the same bus, a later boarding point). The same trips are offered once.
      const r0=best.rides[0],t0=data.trips[r0.trip];let access=from.find(c=>c.stop===best.source.stop);
      for(let k=r0.boardK;k<r0.alightK;k++){const c=from.find(x=>x.stop===t0.st[k][0]);if(c&&base+c.walk<=t0.st[k][2]&&!t0.noBoard?.includes(k)&&c.walk<=access.walk){access=c;r0.boardK=k;}}
      const legs=best.rides.map(r=>rideLeg(data,date,r,lang)),first=legs[0],last=legs.at(-1);
      const key=date+':'+best.rides.map(r=>data.trips[r.trip].id).join('|');
      minBoard=Math.max(minBoard,first.departS);
      if(seen.has(key))continue;seen.add(key);
      const leave=first.departS-access.walk,arrive=last.arriveS+best.e.walk;
      const out=accessPoint?[]:[{mode:'walk',role:'access',durationS:access.walk,walkS:access.walk,distanceM:null,estimated:true,geometry:null,
        walkFrom:origin,walkTo:{lat:data.stops[access.stop].lat,lng:data.stops[access.stop].lng,name:first.board}}];
      legs.forEach((l,i)=>{if(i)out.push({mode:'walk',role:'transfer',durationS:0,distanceM:null,estimated:true,geometry:null,transferAt:l.board});out.push(l);});
      if(!egressPoint)out.push({mode:'walk',role:'egress',durationS:best.e.walk,walkS:best.e.walk,distanceM:null,estimated:true,geometry:null,
        walkFrom:{lat:data.stops[best.e.stop].lat,lng:data.stops[best.e.stop].lng,name:last.alight},walkTo:destination});
      const fares=legs.map(l=>l.fare),child=legs.map(l=>l.childFare);
      const rideS=legs.reduce((n,l)=>n+l.durationS,0);
      const estimated=access.walk+best.e.walk>0||legs.length>1;
      options.push({ok:true,provider:BUS_PROVIDER,timing:'schedule',legs:out,serviceDate:date,nextDay:d>0,
        busDayType:first.service,busGtfs:true,dayType:first.service,walkUnconfirmed:estimated,
        fare:fares.every(Number.isFinite)?fares.reduce((a,b)=>a+b,0):null,childFare:child.every(Number.isFinite)?child.reduce((a,b)=>a+b,0):null,currency:'JPY',
        transfers:legs.length-1,rideS,walkS:access.walk+best.e.walk,waitS:legs.reduce((n,l,i)=>n+(i?l.departS-legs[i-1].arriveS:0),0),
        leaveAt:new Date(midnight(date)+leave*1000).toISOString(),arrivalAt:new Date(midnight(date)+arrive*1000).toISOString(),
        startWaitS:Math.max(0,(midnight(date)+leave*1000-departAt)/1000),durationS:arrive-leave,distanceM:null,key,estimated,live:false});
    }
  }
  if(!options.length)return {ok:false,reason:'no_route'};
  // Drop an option when another leaves no earlier, arrives no later and changes no more often (e.g. riding away and back).
  const L=o=>Date.parse(o.leaveAt),A=o=>Date.parse(o.arrivalAt);
  const kept=options.filter(o=>!options.some(x=>x!==o&&L(x)>=L(o)&&A(x)<=A(o)&&x.transfers<=o.transfers&&(L(x)>L(o)||A(x)<A(o)||x.transfers<o.transfers)));
  kept.sort((a,b)=>A(a)-A(b)||a.transfers-b.transfers);
  return {ok:true,options:kept.slice(0,maxOptions)};
}
// Every stop where a bus stop of this data and a subway station are within `max` metres: the places a trip may change.
export function interchanges(bus,subway,max=300){
  const out=[];
  bus.stops.forEach((s,stop)=>subway.stations.forEach((st,station)=>{const m=metres(s,st);if(!s.provisional&&m<=max)out.push({stop,station,metres:Math.round(m)});}));
  return out;
}
export const BUS_SOURCES=data=>data.feeds.map(f=>({label:f.label+' ('+f.licence+') を加工して作成',url:f.page}));
// Stops as search choices (one per name: the two sides of a road share it), with the feed's English name for en.
export function busStopChoices(data,lang){
  const seen=new Set(),out=[];
  for(const s of data?.stops||[]){if(s.provisional||seen.has(s.name.ja))continue;seen.add(s.name.ja);
    out.push({id:'gtfs:'+s.id,lat:s.lat,lng:s.lng,name:(lang==='en'?s.name.en:s.name.ja)+(lang==='en'?' (bus stop)':lang==='ko'?' (버스 정류장)':'（バス停）'),
      category:'public_transport.bus',busStop:true,aliases:[s.name.ja,s.name.en,s.name['ja-Hrkt']].filter(Boolean)});}
  return out;
}
// Departures of trips that serve boardStop and later alightStop on a date (seconds ≥ fromS), for the step's
// departure box: the recommended bus, the next ones and the day's last. Published times only.
export function busDepartures(data,{date,boardStop,alightStop,fromS=-Infinity,count=3}){
  const day=pattern(data,date);
  if(!day)return [];
  const a=day.ix.get(boardStop),b=day.ix.get(alightStop),out=[];
  if(a===undefined||b===undefined)return out;
  for(const t of day.trips){
    const i=t.st.findIndex(s=>s[0]===a);if(i<0||t.noBoard?.includes(i))continue;
    const j=t.st.findIndex((s,k)=>k>i&&s[0]===b);if(j<0||t.noAlight?.includes(j))continue;
    if(t.st[i][2]<fromS)continue;
    out.push({departAt:midnight(date)+t.st[i][2]*1000,arriveAt:midnight(date)+t.st[j][1]*1000,headsign:t.headsign});}
  return out.sort((x,y)=>x.departAt-y.departAt).slice(0,count);
}
