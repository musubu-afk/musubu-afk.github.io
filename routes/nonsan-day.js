import {isWalk} from './nonsan-network.js?v=tf1';
// The city tables are retained only for local Node review. Browser builds
// must not fetch them, including when a network is constructed by a caller.
const city = import.meta.url.startsWith('file:') && globalThis.process?.release?.name === 'node'
  ? await import('../.github/review/nonsan/nonsan-clocks.js?v=tf1') : null;
const reviewing = net => city !== null && net.reviewCity !== false;

// Disputed routes remain on hold even when the review files are excluded.
// A hold is not an assertion that a vehicle has been cancelled.
export function scheduleHold(net,p,day) {
  if (p.start && ['401','403'].includes(p.number)) return true;
  if (day.holiday && p.number==='801-2') return true;
  if (reviewing(net)) return false;
  if (['801','802','803','805'].includes(p.number)) return true; // branch conflicts
  if (day.holiday || day.weekday===0) {
    if (['218','219','422','515','706','707','806'].includes(p.number)) return true;
    if (['307','316'].includes(p.number)) return true;
  }
  return false;
}

// KASA 월력요항 2026/27, including Labour Day and Constitution Day.
// Sundays are separate. A civic holiday does not prove Sunday bus service.
const holidays={
  2026:'0101 0216 0217 0218 0301 0302 0501 0505 0524 0525 0603 0606 0717 0815 0817 0924 0925 0926 1003 1005 1009 1225',
  2027:'0101 0206 0207 0208 0209 0301 0501 0503 0505 0513 0606 0717 0719 0815 0816 0914 0915 0916 1003 1004 1009 1011 1225 1227'
};
const substitutes=['20260302','20260525','20260817','20261005','20270209','20270503','20270719','20270816','20271004','20271011','20271227'];
export function serviceDay(instant,temporary=[]){
  if(typeof instant!=='string'||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(instant)||
      !Number.isFinite(Date.parse(instant))||new Date(instant.slice(0,10)).toISOString().slice(0,10)!==instant.slice(0,10))return null;
  const kst=new Date(Date.parse(instant)+32400000),date=kst.toISOString().slice(0,10);
  const key=date.replaceAll('-',''),list=holidays[key.slice(0,4)];
  const extra=temporary.includes(date),holiday=extra||list?.split(' ').includes(key.slice(4));
  const weekday=kst.getUTCDay(),substitute=substitutes.includes(key);
  // day is the legacy TS row selector. calendarDay is the actual classification.
  const calendarDay=!list?'unknown':extra?'temporary':substitute?'substitute':holiday?'holiday':
    weekday===0?'sunday':weekday===6?'saturday':'weekday';
  return {date,weekday,holiday,temporary:extra,substitute,calendarDay,
    day:!list?null:holiday?'공휴일':weekday===0?null:weekday===6?'토요일':'평일'};
}

export function exceptionStatus(day,{days,skip=[],only,dates={},between}={},stopId,clock){
  if(!day||day.calendarDay==='unknown')return 'unknown';
  if(skip.includes(stopId)||dates[day.date]===false)return 'off';
  if(between){
    if(!clock)return 'unknown';
    const [a,b]=between;
    if(a<=b?clock<a||clock>b:clock<a&&clock>b)return 'off';
  }
  if(dates[day.date]===true)return 'scheduled';
  if(days&&!days.includes(day.weekday))return 'off';
  const type=day.calendarDay==='sunday'?'일요일':day.day;
  if(only&&!type)return 'unknown';
  return only&&!only.includes(type)?'off':'scheduled';
}

export function stopStatus(net,p,day,id,clock){
  if(!id||!['801','802','803','805','808'].includes(p.number))return 'scheduled';
  const name=net.stops.get(id)?.name;
  if(!reviewing(net)&&['보건소','부영아파트','청솔아파트'].includes(name))return 'unknown';
  if(name==='보건소'&&(day.weekday===0||day.weekday===6))return 'off';
  if(name==='보건소'&&day.holiday)return 'unknown'; // municipal "공요일" is ambiguous
  if(!['보건소','부영아파트','청솔아파트'].includes(name))return 'scheduled';
  // 08–18 is a stop restriction, never compare it with a terminal clock.
  return exceptionStatus(day,{between:['08:00','18:00']},id,clock);
}

const combine=states=>states.includes('off')?'off':states.includes('unknown')?'unknown':'scheduled';
const split=s=>s?s.split(' '):[];
export function suspendedClocks(p,day,net={}){
  return reviewing(net)&&(day.holiday||day.weekday===0)?split(city.citySuspensions[p.number]?.[p.start?1:0]):[];
}

export function terminalPlan(net,pattern,instant,{stopId,order,alightId,to,temporary=[],rules={}}={}){
  const day=serviceDay(instant,temporary),p=net.patterns.get(pattern);
  const unknown={day,status:'unknown',departures:[],next:null};
  if(!p||!day||day.calendarDay==='unknown')return unknown;
  const valid=(id,i)=>Number.isInteger(i)&&i>=p.start&&i<=p.end&&p.stops[i]===id&&net.stops.has(id);
  if((stopId!=null&&!valid(stopId,order))||(alightId!=null&&(!stopId||!valid(alightId,to)||!(to>order))))return unknown;
  const ids=[stopId,alightId].filter(Boolean);
  const rule=rules[pattern]||{};
  const stops=combine(ids.map(id=>stopStatus(net,p,day,id)));
  const off={...unknown,status:'off'};
  if(stops==='off'||exceptionStatus(day,{...rule.all,between:null})==='off'||
     ids.some(id=>rule.all?.skip?.includes(id)))return off;
  if(scheduleHold(net,p,day))return {...unknown,hold:true};
  if(stops==='unknown')return unknown;
  const side=p.start?1:0;
  const unique=reviewing(net)&&net.uniqueNumber(p);
  const entry=unique?city.cityClocks[p.number]:null;
  const listed=split(entry?.[1+side]);
  const cancelled=unique?suspendedClocks(p,day):[];
  if(listed.length&&listed.every(t=>cancelled.includes(t)))return {...off,source:'city',page:entry[0]};
  const sunday=unique&&!side&&day.calendarDay==='sunday'&&city.citySundayOrigins.has(p.number);
  const w=net.schedule.windows(pattern).find(x=>x.day==='매일'||x.day===(sunday?'공휴일':day.day));
  if(!w)return unknown;
  const values=listed.filter(t=>t>=w.first&&t<=w.last&&(w.day==='매일'||!cancelled.includes(t)));
  const count=net.terminalHours(p.routeId,w.day)?.count;
  const matched=values[0]===w.first&&values.at(-1)===w.last&&
    values.every((x,i)=>!i||x>values[i-1])&&
    (side ? w.day==='매일'||!day.holiday : values.length===count);
  if(sunday&&!matched)return unknown;
  const times=matched?values:[...new Set([w.first,w.last])];
  const complete=matched||w.first===w.last||(!side&&count===2);
  const departures=times.map(time=>{
    const states=[rule.all,rule[time]].flatMap(r=>(ids.length?ids:[null]).map(id=>exceptionStatus(day,r,id,time)));
    return {time,at:day.date+'T'+time+':00+09:00',status:cancelled.includes(time)?'off':combine(states)};
  });
  const active=departures.filter(x=>x.status==='scheduled');
  const terminal=stopId===w.stopId&&order===p.start;
  const next=terminal&&complete&&!departures.some(x=>x.status==='unknown')?active.find(x=>Date.parse(x.at)>=Date.parse(instant))?.at:null;
  const pastLast=terminal&&Date.parse(instant)>Date.parse(day.date+'T'+(complete&&active.length?active.at(-1).time:w.last)+':00+09:00');
  const window=complete&&active.length?{...w,first:active[0].time,last:active.at(-1).time}:w;
  return {...unknown,window,terminal,complete,departures,next:next||null,pastLast,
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
export function nextBoarding(net,pattern,instant,{origin,access,temporary,rules,bufferS=0,alightId,to}={}){
  const p=net.patterns.get(pattern);
  if(!p||!origin||!serviceDay(instant)||!Number.isFinite(bufferS)||bufferS<0)return null;
  const stopId=p.stops[p.start];
  if(origin.stopId!==stopId&&(!isWalk(access)||access.from!==(origin.stopId||origin.id)||access.to!==stopId))return null;
  const ready=Date.parse(instant)+1000*(bufferS+(origin.stopId===stopId?0:access.durationS));
  if(!Number.isFinite(new Date(ready).getTime()))return null;
  const result=terminalPlan(net,pattern,new Date(ready).toISOString(),{stopId,order:p.start,temporary,rules,alightId,to});
  if(!result.terminal||result.status!=='scheduled'||result.day.date!==serviceDay(instant).date)return null;
  // A partial TS table establishes the first departure before boarding
  // starts, and the last only at that exact instant. Never bridge the gap.
  const [first,last]=result.departures;
  const boundary=!result.complete && (ready<=Date.parse(first.at)?first:
    ready===Date.parse(last?.at)?last:null);
  const departAt=result.next||(boundary?.status==='scheduled'?boundary.at:null);
  if(!departAt)return null;
  return {pattern,stopId,departAt,waitS:(Date.parse(departAt)-ready)/1000,
    source:result.source,terminalOnly:true,arrivalAt:null};
}

// One plan per direction for the duration of a single spatial search.
// Only stop-specific exceptions need the exact pair. Unknown stays a reference.
export function referenceFilter(net,q){
  const instant=q.timeMode==='depart'&&q.when?q.when:q.departureTime;
  if(!instant)return null;
  const plans=new Map();
  return leg=>{
    const p=net.patterns.get(leg.pattern);
    const specific=q.rules?.[p.id]||['801','802','803','805','808'].includes(p.number);
    const key=specific?p.id+':'+leg.from+':'+leg.to:p.id;
    if(!plans.has(key)){
      const plan=terminalPlan(net,p.id,instant,{stopId:specific?leg.board:p.stops[p.start],
        order:specific?leg.from:p.start,alightId:specific?leg.alight:null,to:leg.to,rules:q.rules,temporary:q.temporary});
      plans.set(key,plan);
    }
    const plan=plans.get(key);
    return !plan.hold&&plan.status!=='off'&&!(leg.from===p.start&&plan.pastLast);
  };
}
