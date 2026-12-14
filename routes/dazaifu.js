// Stop-to-stop lookup only. The Mahoroba support vans have their own fare
// and calendar. Do not join these calls to Tenjin trains or assume access.
import {jstDate,serviceRuns,midnight,metres} from './bus-gtfs.js?v=final1';

export function vanTimes(data,q){
  const at=Date.parse(q.departureTime);
  if(!/(?:Z|[+-]\d\d:\d\d)$/.test(q.departureTime)||!Number.isFinite(at)||q.region!=='fukuoka'||q.mode!=='transit')return [];
  const date=jstDate(at),day=date.replaceAll('-','');
  if(day<data.validFrom||day>data.validTo)return [];
  const clock=hm=>midnight(date)+Number(hm.slice(0,2))*3600000+Number(hm.slice(3))*60000;
  const near=(point,id)=>metres(point,data.stops[id])<=250;
  const pairs=[];
  for(const trip of data.trips){
    if(!serviceRuns(data.services[trip.service],date))continue;
    for(const [i,[a,,d,pickup]] of trip.calls.entries()){
      if(!pickup||clock(d)<at||!near(q.origin,a))continue;
      for(const [b,t,,,dropoff] of trip.calls.slice(i+1)){
        if(!dropoff||t<=d||a===b||!near(q.destination,b))continue;
        pairs.push({line:trip.line,from:data.stops[a].name,to:data.stops[b].name,depart:d,arrive:t,
          offset:metres(q.origin,data.stops[a])+metres(q.destination,data.stops[b]),date,fare:data.fareJPY,valid:false,status:'reference'});
      }
    }
  }
  return pairs.sort((a,b)=>a.depart.localeCompare(b.depart)||a.offset-b.offset||a.arrive.localeCompare(b.arrive));
}

let pending;
export async function vanGuide(q){
  if(![q.origin,q.destination].every(p=>p.lat>33.48&&p.lat<33.56&&p.lng>130.48&&p.lng<130.56))return null;
  const data=await (pending??=fetch(new URL('./data/dazaifu.json?v=final1',import.meta.url)).then(r=>{
    if(!r.ok)throw Error('GTFS');
    return r.json();
  }).catch(e=>{pending=null;throw e;}));
  const [p]=vanTimes(data,q);
  if(!p)return null;
  const lang={ko:0,ja:1,en:2}[q.lang];
  const notice=['정류장 기준입니다. 접근 도보와 탑승 가능 여부는 미확인입니다.',
    '停留所の時刻です。徒歩経路・乗車可否は未確認です。',
    'Stop times only. Walking access and boarding are unconfirmed.'][lang];
  return {title:'まほろば号 · '+p.line+' · '+p.date,
    note:p.from+' '+p.depart+' → '+p.to+' '+p.arrive+' · ¥'+p.fare+' · '+notice,
    links:[{label:data.source,url:data.url},{label:data.licence,url:'https://creativecommons.org/licenses/by/4.0/'}]};
}
