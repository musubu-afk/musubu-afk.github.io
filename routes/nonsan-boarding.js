import {liveRecord} from './departures.js?v=dep8';

// Earliest feasible boarding from the search origin. Never propagate a TAGO
// prediction into the itinerary of a different, scheduled vehicle.
export function prediction(route,leg,data,q,now){
  if(q.region!=='nonsan'||q.timeMode==='depart'||q.timeMode==='arrive'||leg.mode!=='bus')return null;
  const queried=Date.parse(data?.queriedAt);
  if(!Array.isArray(data?.arrivals)||queried>now||!data.ok)return null;
  const line=leg.label?.split(/[（(]/)[0].trim();
  const valid=data.arrivals.filter(a=>a&&(!a.routeName||String(a.routeName).trim()===line)&&
    Number.isFinite(a.seconds)&&a.seconds>=0&&queried+a.seconds*1000>=now);
  const raw=liveRecord(leg,{...data,arrivals:valid},now);
  if(!raw)return null;
  const index=route?.legs?.indexOf(leg)??-1;
  if(index<0)return raw;
  const prior=route.legs.slice(0,index),i=prior.findLastIndex(x=>x.mode!=='walk');
  const start=i<0?Date.parse(q.searchedAt||q.departureTime):Date.parse(prior[i].arriveAt);
  const walks=prior.slice(i+1);
  if(!Number.isFinite(start)||walks.some(x=>!Number.isFinite(x.durationS)||x.durationS<0))
    return i<0&&!q.departureTime?raw:null;
  const ready=Math.max(start,now)+1000*(walks.reduce((s,x)=>s+x.durationS,0)+(i<0?0:60));
  const reachable=valid.filter(a=>queried+a.seconds*1000>=ready);
  if(!reachable.length)return {...raw,catchable:false};
  return {...liveRecord(leg,{...data,arrivals:reachable},now),skipped:valid.length-reachable.length};
}

export function predictionText(r,lang){
  const labels=({
    ko:['실시간 도착 예상','도보·환승 시간 부족 · 재검색 필요','후속 버스 도착 예상'],
    ja:['リアルタイム到着予測','乗車に間に合わない可能性・再検索','後続便の到着予測'],
    en:['Live arrival estimate','May miss bus · search again','Later bus estimate']
  })[lang];
  return labels[r.catchable===false?1:r.skipped?2:0];
}
