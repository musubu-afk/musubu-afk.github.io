// Common arrival / departure information for every region (8단계). One record shape, whatever the source:
//   kind: 'realtime'          a vehicle prediction from the operator's live feed (Nonsan TAGO)
//         'provider_estimate' a time from a route provider's own schedule (Google Routes in Nonsan)
//         'scheduled'         an official timetable (Fukuoka City Subway, listed airport shuttle times)
//         'headway_estimate'  only a published spacing is known (airport shuttle 7–19 h): no clock time, no countdown
//         'unavailable'       nothing can be stated
// A field that a source does not give stays null and is not shown; nothing is filled in by guessing.
// Countdowns are computed in the browser from the stored times: refreshing them never calls a service.
import {legDepartures,nextServiceDate,jstDate} from './fukuoka-subway.js?v=u15';
import {shuttleBoard} from './airport-shuttle.js?v=u15';
import {busDepartures,jstDate as busDate} from './bus-gtfs.js?v=u15';

export const KINDS=['realtime','provider_estimate','scheduled','headway_estimate','unavailable'];
// A live prediction older than this is not shown as live any more (the 90 s refresh normally renews it).
export const LIVE_MAX_AGE_S=180;
export const COUNTDOWN_MAX_S=90*60;

export function arrivalRecord(fields){
  const r={kind:'unavailable',mode:null,line:null,direction:null,board:null,alight:null,departAt:null,arriveAt:null,
    seconds:null,remainingStops:null,following:[],headwayS:null,updatedAt:null,source:null,estimated:false,catchable:null,
    recommended:null,firstCatchable:null,last:false,nextDay:false,...fields};
  if(!KINDS.includes(r.kind))r.kind='unavailable';
  return r;
}

// Seconds spent before the first ride from the route's start (walks and terminal walks), used to tell whether the
// recommended train can still be reached if the visitor leaves now.
function leadSeconds(route,legIndex){
  let s=0;
  for(const leg of route.legs.slice(0,legIndex)){if(leg.mode!=='walk')return null;s+=Number.isFinite(leg.durationS)?leg.durationS:0;}
  return s;
}

// Subway leg: the recommended train and the next trains of the same service that call at both stations.
export function subwayRecord(data,route,legIndex,now=Date.now()){
  const leg=route.legs[legIndex];
  if(!data||!leg||leg.mode!=='rail'||!Number.isInteger(leg.boardStation)||!route.serviceDate)return arrivalRecord({mode:'rail'});
  const rec=Date.parse(leg.departAt);
  const midnight=Date.parse(route.serviceDate+'T00:00:00+09:00');
  const lead=leadSeconds(route,legIndex);
  // First ride: the visitor must still walk to the platform. Later rides: ready when the previous ride (as planned) is done.
  const ready=lead!==null?now+lead*1000:rec;
  const fromS=Math.min((ready-midnight)/1000,(rec-midnight)/1000);
  const list=legDepartures(data,{date:route.serviceDate,board:leg.boardStation,alight:leg.alightStation,fromS:Math.floor(fromS),count:6});
  let rows=list.map(d=>({departAt:d.departAt,arriveAt:d.arriveAt,headsign:d.headsign,recommended:d.departAt===rec}));
  let last=false,nextDay=false;
  if(rows.length&&rows.length<6){
    // The day's last train is among them: mark it, then add the first train of the next service day.
    last=true;
    const tomorrow=nextServiceDate(route.serviceDate);
    const first=legDepartures(data,{date:tomorrow,board:leg.boardStation,alight:leg.alightStation,count:1})[0];
    if(first)rows.push({departAt:first.departAt,arriveAt:first.arriveAt,headsign:first.headsign,recommended:false,nextDay:true});
  }else if(!rows.length){
    const tomorrow=nextServiceDate(route.serviceDate);
    rows=legDepartures(data,{date:tomorrow,board:leg.boardStation,alight:leg.alightStation,count:3}).map(d=>({...d,recommended:false,nextDay:true}));
    nextDay=rows.length>0;
  }
  const lastToday=last?rows.filter(r=>!r.nextDay).at(-1)?.departAt??null:null;
  for(const r of rows)r.last=r.departAt===lastToday;
  const firstCatchable=rows.find(r=>r.departAt>=ready)||null;
  return arrivalRecord({kind:'scheduled',mode:'rail',line:leg.lines||[leg.line],direction:leg.headsignJa||leg.headsign||null,
    board:leg.board,alight:leg.alight,departAt:rec,arriveAt:Date.parse(leg.arriveAt),stops:leg.stops??null,
    following:rows,recommended:rows.find(r=>r.recommended)||{departAt:rec,arriveAt:Date.parse(leg.arriveAt)},
    firstCatchable,catchable:lead===null?null:rec>=ready,leadS:lead,last,nextDay,
    source:{label:'福岡市交通局 時刻表',url:'https://subway.city.fukuoka.lg.jp/subway/about/data/'},updatedAt:null,estimated:false});
}

// 2차 C-2 (flag): a bus step from the official GTFS — same record as the subway's, kind 'scheduled', no live data.
export function gtfsBusRecord(data,route,legIndex,now=Date.now()){
  const leg=route.legs[legIndex];
  if(!data||!leg?.gtfs)return arrivalRecord({mode:'bus'});
  const rec=Date.parse(leg.departAt),date=busDate(rec),midnight=Date.parse(date+'T00:00:00+09:00'),lead=leadSeconds(route,legIndex);
  const ready=lead!==null?now+lead*1000:rec;
  let rows=busDepartures(data,{date,boardStop:leg.boardStop,alightStop:leg.alightStop,fromS:Math.floor((Math.min(ready,rec)-midnight)/1000),count:4})
    .map(d=>({...d,recommended:d.departAt===rec}));
  let last=false,nextDay=false;
  if(rows.length&&rows.length<4){last=true;const tomorrow=busDate(midnight+36*3600e3);
    const first=busDepartures(data,{date:tomorrow,boardStop:leg.boardStop,alightStop:leg.alightStop,count:1})[0];
    if(first)rows.push({...first,recommended:false,nextDay:true});}
  const lastToday=last?rows.filter(r=>!r.nextDay).at(-1)?.departAt??null:null;
  for(const r of rows)r.last=r.departAt===lastToday;
  if(rows.some(r=>r.nextDay))nextDay=false;
  return arrivalRecord({kind:'scheduled',mode:'bus',line:[leg.label],direction:leg.headsign||null,board:leg.board,alight:leg.alight,
    departAt:rec,arriveAt:Date.parse(leg.arriveAt),stops:leg.stops??null,following:rows,
    recommended:rows.find(r=>r.recommended)||{departAt:rec,arriveAt:Date.parse(leg.arriveAt)},firstCatchable:rows.find(r=>r.departAt>=ready)||null,
    catchable:lead===null?null:rec>=ready,leadS:lead,last,nextDay,source:leg.source||null,updatedAt:null,estimated:false});
}

// Airport shuttle leg: listed departures (scheduled) or the 5–6 minute spacing (headway_estimate, no countdown).
export function shuttleRecord(route,legIndex,now=Date.now()){
  const leg=route.legs[legIndex];
  if(!leg||leg.mode!=='shuttle')return arrivalRecord({mode:'shuttle'});
  const lead=leadSeconds(route,legIndex);
  // A shuttle after the subway: the stop is reached when the planned subway part is done (planned times).
  const prev=route.legs.slice(0,legIndex).reduce((t,l)=>l.mode!=='walk'&&l.arriveAt?Date.parse(l.arriveAt):t,null);
  const walkAfter=route.legs.slice(0,legIndex).reverse().findIndex(l=>l.mode!=='walk');
  const between=walkAfter<0?0:route.legs.slice(legIndex-walkAfter,legIndex).reduce((n,l)=>n+(l.durationS||0),0);
  const ready=lead!==null?now+lead*1000:(prev!==null?prev+between*1000:Date.parse(leg.departAt));
  const board=shuttleBoard(leg.from,Math.max(ready,lead!==null?now:ready));
  const base={mode:'shuttle',direction:leg.from,board:leg.board,alight:leg.alight,
    source:{label:'福岡空港 国内線・国際線連絡バス 時刻表',url:'https://www.fukuoka-airport.jp/access/bus2.html'},estimated:true};
  if(board.interval)return arrivalRecord({...base,kind:'headway_estimate',headwayS:board.headwayS,rideS:board.rideS,until:board.until});
  const rows=board.departures.map(d=>({...d,recommended:d.departAt===Date.parse(leg.departAt),nextDay:board.nextDay}));
  return arrivalRecord({...base,kind:'scheduled',departAt:Date.parse(leg.departAt),arriveAt:Date.parse(leg.arriveAt),following:rows,
    firstCatchable:rows[0]||null,catchable:lead===null?null:Date.parse(leg.departAt)>=ready,last:rows.some(r=>r.last),
    nextDay:board.nextDay,intervalFrom:board.intervalFrom,rideS:board.rideS});
}

// Countdown wording for a scheduled or provider time. Before the time: whole minutes left (floor), under a minute:
// "within a minute". After it: the time has been reached; this does not say the vehicle has left.
export function countdown(at,now,t,short=false){
  if(!Number.isFinite(at))return '';
  const s=Math.round((at-now)/1000);
  // Far-off times (tomorrow, next first train) read better as a clock time alone than as "720 minutes".
  if(s>=COUNTDOWN_MAX_S)return '';
  if(s>=60)return t(short?'inMinutesShort':'inMinutes').replace('{n}',String(Math.floor(s/60)));
  if(s>0)return t(short?'withinMinuteShort':'withinMinute');
  return t('timeReached');
}
export function clock(at,q){
  return new Intl.DateTimeFormat(q.lang==='en'?'en-GB':q.lang,{timeZone:q.region==='nonsan'?'Asia/Seoul':'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
}
const sameDay=(a,b,q)=>new Intl.DateTimeFormat('sv-SE',{timeZone:q.region==='nonsan'?'Asia/Seoul':'Asia/Tokyo'}).format(a)===new Intl.DateTimeFormat('sv-SE',{timeZone:q.region==='nonsan'?'Asia/Seoul':'Asia/Tokyo'}).format(b);
// "Tomorrow" only when the countdown does not already make the day clear (past midnight within 90 minutes it does).
const stamp=(at,now,q,t)=>(sameDay(at,now,q)||at-now<COUNTDOWN_MAX_S*1000?'':t('tomorrowShort')+' ')+clock(at,q);

// The lines shown under a ride: [{text, role}] where role is 'main' (the big line), 'next', 'note' or 'warn'.
// Departure rows: the recommended one first (or the first one still catchable), then the following ones.
export function boardLines(rec,now,q,t){
  const out=[];
  if(!rec||rec.kind==='unavailable'){out.push({role:'note',text:t('arrivalUnavailable')});return out;}
  if(rec.kind==='headway_estimate'){
    const [a,b]=rec.headwayS.map(s=>Math.round(s/60));
    out.push({role:'main',text:t('headwayMain').replace('{a}',a).replace('{b}',b)});
    out.push({role:'next',text:t('headwayWait').replace('{b}',b).replace('{r}',Math.round(rec.rideS/60))});
    out.push({role:'note',text:t('headwayNote')});
    return out;
  }
  if(rec.kind==='realtime'){
    const age=(now-rec.updatedAt)/1000,left=rec.seconds-age;
    out.push({role:'main',text:(left>=60?t('inMinutesArrive').replace('{n}',String(Math.floor(left/60))):t('arrivingSoon'))+
      (Number.isInteger(rec.remainingStops)?' · '+t('stopsAway').replace('{n}',rec.remainingStops):'')});
    for(const f of rec.following||[]){const l=f.seconds-age;if(l>=60)out.push({role:'next',text:t('nextBus')+' '+t('inMinutesArrive').replace('{n}',String(Math.floor(l/60)))});}
    out.push({role:'note',text:t('liveBasis').replace('{a}',clock(rec.updatedAt,q))});
    return out;
  }
  const rows=(rec.following||[]).filter(r=>r.departAt>=now-60000||r.recommended);
  const rec0=rec.recommended||rows[0];
  if(rec0&&Number.isFinite(rec0.departAt)){
    const passed=rec0.departAt<now;
    const cd=passed?'':countdown(rec0.departAt,now,t),at=stamp(rec0.departAt,now,q,t);
    // "5분 후 출발 예정 · 16:05"; far off: "내일 05:30 출발 예정"; passed: "16:05 출발 예정 · 출발 예정 시각 지남".
    out.push({role:'main',text:cd?cd+' · '+at:t('departsAt').replace('{a}',at)+(passed?' · '+t('timeReached'):'')});
  }
  if(rec.catchable===false&&rec.firstCatchable&&rec.firstCatchable.departAt!==rec0?.departAt){
    out.push({role:'warn',text:t('missedRecommended').replace('{a}',stamp(rec.firstCatchable.departAt,now,q,t)).replace(/[ ]?[(（]\{n\}[)）]/,countdown(rec.firstCatchable.departAt,now,t,true)?' ('+countdown(rec.firstCatchable.departAt,now,t,true)+')':'')});
  }
  // Following rides start after the one named in the warning, so the same departure is not listed twice.
  const warned=out.some(l=>l.role==='warn')?rec.firstCatchable.departAt:-Infinity;
  const later=rows.filter(r=>r.departAt>Math.max(rec0?.departAt??-Infinity,warned)).slice(0,2);
  if(later.length)out.push({role:'next',text:t('followingRides')+' '+later.map(r=>stamp(r.departAt,now,q,t)+(r.last?' ('+t('lastRide')+')':'')+(r.nextDay?' ('+t('firstRideNext')+')':'')+(countdown(r.departAt,now,t,true)?' · '+countdown(r.departAt,now,t,true):'')).join(' / ')});
  else if(rec0&&rec.last)out.push({role:'next',text:t('noLaterToday')});
  if(rec0?.last)out.push({role:'warn',text:t('lastRideNote')});
  if(rec.intervalFrom)out.push({role:'note',text:t('intervalFrom').replace('{a}',clock(rec.intervalFrom,q))});
  out.push({role:'note',text:t(rec.kind==='provider_estimate'?'providerBasis':rec.mode==='shuttle'?'shuttleBasisShort':'timetableBasis')});
  return out;
}

// Nonsan Google bus/rail leg: Google's scheduled time (provider_estimate) until a live TAGO prediction replaces it.
export function providerRecord(leg){
  const at=Date.parse(leg.departAt);
  if(!Number.isFinite(at))return arrivalRecord({mode:leg.mode});
  return arrivalRecord({kind:'provider_estimate',mode:leg.mode,line:leg.label,board:leg.board,alight:leg.alight,departAt:at,
    arriveAt:Date.parse(leg.arriveAt)||null,recommended:{departAt:at},following:[],source:{label:'Google Maps',url:'https://www.google.com/maps'}});
}
// TAGO response → realtime record (only predictions for this stop and route; nothing when the list is empty or old).
export function liveRecord(leg,data,now=Date.now()){
  const queried=Date.parse(data?.queriedAt);
  const list=(data?.arrivals||[]).filter(a=>Number.isFinite(a.seconds)&&a.seconds>=0).sort((a,b)=>a.seconds-b.seconds);
  if(!data?.ok||!list.length||!Number.isFinite(queried)||(now-queried)/1000>LIVE_MAX_AGE_S)return null;
  if(list[0].seconds-(now-queried)/1000<0)return null;
  return arrivalRecord({kind:'realtime',mode:'bus',line:leg.label,board:leg.board,alight:leg.alight,seconds:list[0].seconds,
    remainingStops:/^\d+$/.test(String(list[0].remainingStops??''))?Number(list[0].remainingStops):null,
    following:list.slice(1,3).map(a=>({seconds:a.seconds})),updatedAt:queried,
    source:{label:'TAGO',url:'https://www.data.go.kr/data/15098530/openapi.do'}});
}
export {jstDate};
