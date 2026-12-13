import {isWalk} from './nonsan-network.js?v=ni2';
import {cityClocks} from './nonsan-clocks.js';
// KASA 월력요항 2026/27, including Labour Day and Constitution Day.
// Sundays are separate. A civic holiday does not prove Sunday bus service.
const holidays={
  2026:'0101 0216 0217 0218 0301 0302 0501 0505 0524 0525 0603 0606 0717 0815 0817 0924 0925 0926 1003 1005 1009 1225',
  2027:'0101 0206 0207 0208 0209 0301 0501 0503 0505 0513 0606 0717 0719 0815 0816 0914 0915 0916 1003 1004 1009 1011 1225 1227'
};
const substitutes=['20260302','20260525','20260817','20261005','20270209','20270503','20270719','20270816','20271004','20271011','20271227'];
export function serviceDay(instant,temporary=[]){
  if(typeof instant!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(instant)||!Number.isFinite(Date.parse(instant)))return null;
  const kst=new Date(Date.parse(instant)+32400000),date=kst.toISOString().slice(0,10);
  const key=date.replaceAll('-',''),list=holidays[key.slice(0,4)];
  const extra=temporary.includes(date),holiday=extra||list?.split(' ').includes(key.slice(4));
  const weekday=kst.getUTCDay();
  return {date,weekday,holiday,temporary:extra,substitute:substitutes.includes(key),
    day:holiday?'공휴일':!list||weekday===0?null:weekday===6?'토요일':'평일'};
}

// Rules are attached only to the reviewed pattern. A skipped stop is not a cancelled bus.
export function exceptionStatus(day,{days,skip=[],only,dates={},between}={},stopId,clock){
  if(!day)return 'unknown';
  if(skip.includes(stopId)||dates[day.date]===false)return 'off';
  if(between && (!clock||clock<between[0]||clock>between[1]))return clock?'off':'unknown';
  if(dates[day.date]===true)return 'scheduled';
  if(days&&!days.includes(day.weekday))return 'off';
  if(only&&!day.day)return 'unknown';
  return only&&!only.includes(day.day)?'off':'scheduled';
}

export function terminalPlan(net,pattern,instant,{stopId,order,temporary=[],rules={}}={}){
  const day=serviceDay(instant,temporary),p=net.patterns.get(pattern);
  const unknown={day,status:'unknown',departures:[],next:null};
  if(!p||!day)return unknown;
  const stop=net.stops.get(stopId);
  if(p.number==='401'&&p.start>0)return unknown; // shared 401/420 table conflicts with TS return times
  if(['801','802'].includes(p.number)&&stop?.name==='보건소'&&p.stops.includes(stopId)&&
      (day.weekday===0||day.weekday===6))return {...unknown,status:'off'};
  const w=net.schedule.windows(pattern).find(x=>x.day==='매일'||x.day===day.day);
  if(!w)return unknown;
  if(!day.day&&day.holiday===undefined)return unknown;
  const scope={...unknown,window:w};
  const entry=cityClocks[p.number],side=p.start===0?0:1;
  const values=(entry?.[1+side]?.split(' ')||[]).filter(t=>t>=w.first&&t<=w.last);
  const count=net.terminalHours(p.routeId,w.day)?.count;
  const matched=values[0]===w.first&&values.at(-1)===w.last&&
    values.every((x,i)=>!i||x>values[i-1])&&
    (side ? w.day==='매일'||day.day!=='공휴일' : values.length===count);
  const times=matched?values:[...new Set([w.first,w.last])];
  const complete=matched||w.first===w.last||(!side&&count===2);
  const rule=rules[pattern]||{};
  const departures=times.map(time=>({time,at:day.date+'T'+time+':00+09:00',
    status:exceptionStatus(day,rule[time]||rule.all,stopId,time)}));
  const active=departures.filter(x=>x.status==='scheduled');
  const terminal=stopId===w.stopId&&order===p.start;
  if(stopId!=null&&(p.stops[order]!==stopId||order<p.start||order>p.end))return unknown;
  const next=terminal&&complete&&!departures.some(x=>x.status==='unknown')?active.find(x=>Date.parse(x.at)>=Date.parse(instant))?.at:null;
  return {...scope,terminal,complete,departures,next:next||null,
    source:matched?'city+TS-BIS':'TS-BIS',page:matched?entry[0]:null,
    status:active.length?'scheduled':complete&&departures.every(x=>x.status==='off')?'off':'unknown'};
}

export function dayNote(plan,lang){
  if(!plan?.day)return '';
  const w=({
    ko:['시간표 기준 운행 예정','미운행','운행 여부 미확인','기점 출발','회차지 출발','막차 지남'],
    ja:['時刻表上の運行予定','運休','運行未確認','始発地発','折返し地点発','最終便終了'],
    en:['Scheduled service','No service','Service unknown','Origin departure','Return departure','Last departure passed']
  })[lang]||[];
  const info=[plan.day.date,w[plan.status==='scheduled'?0:plan.status==='off'?1:2]];
  if(plan.status==='scheduled'&&plan.terminal&&plan.complete&&!plan.departures.some(x=>x.status==='unknown'))
    info.push(plan.next?w[plan.window.back?4:3]+' '+plan.next.slice(11,16):w[5]);
  return info.join(' · ');
}

// A terminal departure can be quoted from an actual stop or a verified
// directed approach. It never supplies an arrival at the other end.
export function nextBoarding(net,pattern,instant,{origin,access,temporary,rules,bufferS=0}={}){
  const p=net.patterns.get(pattern);
  if(!p||!origin||!serviceDay(instant)||!Number.isFinite(bufferS)||bufferS<0)return null;
  const stopId=p.stops[p.start];
  if(origin.stopId!==stopId&&(!isWalk(access)||access.from!==(origin.stopId||origin.id)||access.to!==stopId))return null;
  const ready=Date.parse(instant)+1000*(bufferS+(origin.stopId===stopId?0:access.durationS));
  if(!Number.isFinite(new Date(ready).getTime()))return null;
  const result=terminalPlan(net,pattern,new Date(ready).toISOString(),{stopId,order:p.start,temporary,rules});
  if(!result.next)return null;
  return {pattern,stopId,departAt:result.next,waitS:(Date.parse(result.next)-ready)/1000,
    source:result.source,arrivalAt:null};
}
