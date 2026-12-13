import {liveRecord} from './departures.js?v=tf1';
import {busQuery} from './stops.js?v=u1';

const kstDate=ms=>Math.floor((ms+32400000)/86400000);
export function liveEligible(leg,q,now){
  if(q.region!=='nonsan'||(q.timeMode&&q.timeMode!=='now')||leg.mode!=='bus')return false;
  // "Now" requests have a 90s provider lead. Never interpret a selected time as now.
  const start=Date.parse(q.searchedAt||q.departureTime);
  if((q.searchedAt||q.departureTime)&&(!Number.isFinite(start)||kstDate(start)!==kstDate(now)||start>now+90000))return false;
  if(q.departureTime&&Date.parse(q.departureTime)>now+90000)return false;
  return !leg.departAt||kstDate(Date.parse(leg.departAt))===kstDate(now);
}

// Earliest possible arrival at the platform, independently of vehicle identity.
export function readyAt(route,leg,q,now){
  const index=route?.legs?.indexOf(leg)??-1;
  if(index<0)return null;
  const prior=route.legs.slice(0,index),i=prior.findLastIndex(x=>x.mode!=='walk');
  const base=q.timeMode==='depart'?q.when||q.departureTime:q.searchedAt||q.departureTime;
  const start=i>=0?Date.parse(prior[i].arriveAt):base?Date.parse(base):now;
  const walks=prior.slice(i+1);
  if(!Number.isFinite(start)||walks.some(x=>!Number.isFinite(x.durationS)||x.durationS<0))return null;
  return Math.max(start,now)+1000*(walks.reduce((s,x)=>s+x.durationS,0)+(i<0?0:60));
}

// v27 verifies the stop pair upstream but provides no shared Google/TAGO trip ID.
// Neither similar times nor equal line numbers establish identity.
function sameRun(leg,a){
  return !!(leg.tripId&&leg.tripNamespace&&leg.routeId&&leg.boardId&&leg.serviceDate&&
    a.tripNamespace===leg.tripNamespace&&a.tripId===leg.tripId&&a.serviceDate===leg.serviceDate&&
    a.routeId===leg.routeId&&a.nodeId===leg.boardId);
}
export function prediction(route,leg,data,q,now){
  if(!liveEligible(leg,q,now)||!Array.isArray(data?.arrivals)||data.ok!==true)return null;
  const queried=Date.parse(data.queriedAt),line=busQuery(leg).line;
  if(!line||typeof data.queriedAt!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(data.queriedAt)||queried>now||kstDate(queried)!==kstDate(now))return null;
  const valid=data.arrivals.filter(a=>a&&(!a.routeName||String(a.routeName).trim()===line)&&
    (!leg.routeId||!a.routeId||leg.routeId===a.routeId)&&(!leg.boardId||!a.nodeId||leg.boardId===a.nodeId)&&
    Number.isFinite(a.seconds)&&a.seconds>=0&&queried+a.seconds*1000>=now).sort((a,b)=>a.seconds-b.seconds);
  const raw=liveRecord(leg,{...data,arrivals:valid},now);
  if(!raw)return null;
  const ready=readyAt(route,leg,q,now);
  if(ready===null)return q.departureTime&&route?null:{...raw,sameTrip:false};
  const reachable=valid.filter(a=>queried+a.seconds*1000>=ready);
  const missedRun=valid.some(a=>sameRun(leg,a)&&queried+a.seconds*1000<ready);
  if(!reachable.length)return {...raw,catchable:false,sameTrip:false,missedRun};
  return {...liveRecord(leg,{...data,arrivals:reachable},now),skipped:valid.length-reachable.length,
    sameTrip:sameRun(leg,reachable[0]),missedRun};
}

export function cachedPrediction(route,leg,q,cache,now){
  return prediction(route,leg,cache?.get(JSON.stringify(busQuery(leg)))?.data,q,now);
}

// Check every connection, even if the first leg has no live coverage.
// A separate TAGO vehicle never changes the times of a viable provider trip.
export function journeyReview(route,q,cache,now=Date.now()){
  if(q.region!=='nonsan'||!route?.legs?.some(l=>l.mode==='bus'))return null;
  let separate=false;
  for(const leg of route.legs){
    if(leg.mode==='walk'){
      if(!Number.isFinite(leg.durationS)||leg.durationS<0)
        return {invalid:true,reason:'unknown',leg:route.legs.find(l=>l.mode==='bus'),separate};
      continue;
    }
    const ready=readyAt(route,leg,q,now),dep=Date.parse(leg.departAt),arr=Date.parse(leg.arriveAt);
    const live=leg.mode==='bus'&&cachedPrediction(route,leg,q,cache,now);
    if(live&&!live.sameTrip)separate=true;
    if(ready===null||!Number.isFinite(dep)||!Number.isFinite(arr)||arr<=dep)
      return {invalid:true,reason:'unknown',leg,separate};
    if(ready>dep||live?.missedRun)return {invalid:true,reason:'missed',leg,separate};
  }
  return {invalid:false,separate};
}

export function reviewText(lang,invalid){
  return ({
    ko:['Google 예정 여정 · TAGO와 동일 편 미확인','도착시각 미확인 · 재검색 필요'],
    ja:['Googleの予定・TAGOと同一便か未確認','到着時刻未確認・再検索が必要です'],
    en:['Google schedule · TAGO trip unconfirmed','Arrival unknown · search again']
  })[lang]?.[invalid?1:0];
}
export function predictionText(r,lang){
  const labels=({
    ko:['실시간 도착 예상','도보·환승 시간 부족 · 재검색 필요','후속 버스 도착 예상'],
    ja:['リアルタイム到着予測','乗車に間に合わない可能性・再検索','後続便の到着予測'],
    en:['Live arrival estimate','May miss bus · search again','Later bus estimate']
  })[lang];
  return labels[r.catchable===false?1:r.skipped?2:0];
}
