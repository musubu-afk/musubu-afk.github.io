import {sky} from './weather.js';

export function localTime(now, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:timezone, year:'numeric',month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const value = Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return value.year+'-'+value.month+'-'+value.day+'T'+value.hour+':'+value.minute;
}
const minutes = clock => Number(clock.slice(0,2))*60+Number(clock.slice(3,5));
export const clock = m => String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');

// ISO calendar dates and HH:mm are in the place's zone. A date override can close
// the day ([]) or supply replacement periods, including split opening hours.
export function scheduleDay(schedule, date, solar) {
  if (!schedule) return {state:'unknown',periods:[]};
  const weekday = new Date(date+'T12:00:00Z').getUTCDay();
  let periods = schedule.dates?.[date];
  if (!periods) {
    if (schedule.mode === 'confirm') return {state:'confirm',periods:[]};
    if (schedule.closedWeekdays?.includes(weekday)) return {state:'holiday', periods:[]};
    if (schedule.mode === 'always') return {state:'always',periods:[{open:'00:00',close:'24:00'}]};
    if (schedule.mode === 'daylight') {
      if (solar?.date!==date || !solar.sunrise || !solar.sunset) return {state:'unknown',periods:[]};
      return {state:'scheduled',periods:[{open:solar.sunrise.slice(11),close:solar.sunset.slice(11)}]};
    }
    const month=Number(date.slice(5,7));
    periods=schedule.rules?.filter(r=>(!r.months || r.months.includes(month)) && (!r.weekdays || r.weekdays.includes(weekday)));
    if (!periods?.length) return {state:'unknown',periods:[]};
  }
  return {state:periods.length?'scheduled':'holiday',periods};
}
export function operatingState(day, time) {
  if(day.state!=='scheduled') return day.state;
  const active=day.periods.find(p=>time>=p.open && time<p.close);
  if (!active) return 'closed';
  return active.lastEntry && time>active.lastEntry ? 'admissionEnded' : 'open';
}

function weatherScore(h,next,type) {
  // Open-Meteo reports precipitation for the preceding hour. For a visit from
  // 10:00 to 11:00, the 11:00 total and probability cover that interval.
  if (!h || !next || ![h.temp,h.wind,h.code,next.rain,next.rainChance,next.wind,next.code].every(Number.isFinite) ||
      sky(h.code,h.day)==='unknown' || sky(next.code,next.day)==='unknown') return null;
  const wind=Math.max(h.wind,next.wind);
  if ([h.code,next.code].some(code=>code>=95 || [65,67,75,82,86].includes(code)) || next.rain>=10 || wind>=50) return null;
  if (type==='indoor') return 0;
  if (h.temp<=-15 || h.temp>=35 || next.rain>=2 || next.rainChance>=75 ||
      wind >= (type==='bridge'?25:35) || [h.code,next.code].some(code=>[45,48,56,57,66].includes(code))) return null;
  return Math.abs(h.temp-19) + next.rainChance/8 + next.rain*5 + wind/4;
}

// Produce a dated interval that fits in one operating period. Prefer today
// before considering tomorrow. Thresholds rank visitor comfort, not advisories.
export function recommend(profile, weather, now, duration=profile.duration?.minutes) {
  if (!weather || !profile.type || !Number.isFinite(duration) || duration<=0) return {reason:'insufficient'};
  const today=now.slice(0,10), lookup=new Map(weather.hours.map(h=>[h.time,h]));
  let evaluated=false;
  for(const day of weather.days) {
    if(day.date!==today) continue;
    const hours=scheduleDay(profile.schedule,day.date,day);
    if (hours.state==='confirm'||hours.state==='unknown') continue;
    evaluated=true;
    let best=null;
    for(const p of hours.periods) {
      const earliest=Math.max(minutes(p.open),day.date===today?minutes(now.slice(11))+1:0);
      for(let start=Math.ceil(earliest/15)*15; start+duration<=minutes(p.close); start+=15) {
        const end=start+duration;
        if (p.lastEntry && start>minutes(p.lastEntry)) break;
        if (profile.type!=='indoor') {
          if (!day.sunrise || !day.sunset) continue;
          const rise=minutes(day.sunrise.slice(11)),set=minutes(day.sunset.slice(11));
          if(profile.type==='night' ? start<set : (start<rise || end>set)) continue;
        }
        let score=0, usable=true;
        for(let m=Math.floor(start/60)*60;m<end;m+=60) {
          const h=lookup.get(day.date+'T'+clock(m));
          const nextTime=m===1380 ? new Date(Date.parse(day.date+'T00:00Z')+86400000).toISOString().slice(0,10)+'T00:00'
            : day.date+'T'+clock(m+60);
          const cost=weatherScore(h,lookup.get(nextTime),profile.type);
          if(cost===null){usable=false;break;}
          score=Math.max(score,cost);
        }
        if(usable && (!best || score<best.score)) best={date:day.date,start:clock(start),end:clock(end),score};
      }
    }
    if(best) return {...best,reason:profile.type==='indoor'?'indoorTip':profile.type==='night'?'nightTip':'outdoorTip'};
  }
  return {reason:evaluated?'noSlot':'insufficient'};
}
