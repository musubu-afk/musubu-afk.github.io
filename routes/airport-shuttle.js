// Fukuoka Airport free inter-terminal shuttle (国内線・国際線連絡バス), operated by 福岡国際空港株式会社.
// Departure times: the official timetable at https://www.fukuoka-airport.jp/access/bus2.html (checked 2026-12-13,
// the tabs shown on the page: 国内線旅客ターミナルビル バス乗り場 / 国際線旅客ターミナルビル バス乗り場). The page says the
// times are a guide (目安) and may vary, the bus is free, and from 7:00 to 18:59 it runs every 5–6 minutes without
// listed times. The page gives no riding time: RIDE_S (about 10 minutes since the dedicated road opened on
// 2024-12-03, as the airport company was reported saying) and TERMINAL_S (terminal ↔ bus stop) are MUSUBU estimates.
// No route shape is published, so no line is drawn for the shuttle.
import {jstDate} from './fukuoka-subway.js?v=tf1';

export const SHUTTLE_SOURCE={label:'福岡空港 国内線・国際線連絡バス 時刻表',url:'https://www.fukuoka-airport.jp/access/bus2.html',checked:'2026-12-13',validFrom:'2024-12-03',validTo:null};
export const RIDE_S=600, TERMINAL_S=180, INTERVAL_MAX_S=360;
const INTERVAL=[7*3600,19*3600];   // 7:00–18:59: every 5–6 minutes (no listed times)
const listed=rows=>Object.entries(rows).flatMap(([hour,minutes])=>minutes.map(m=>(+hour)*3600+m*60));
// From each terminal's stop: hour → listed departure minutes (outside the interval hours).
export const DEPARTURES={
  domestic:listed({6:[0,6,12,18,24,30,36,42,48,54],19:[0,5,10,15,21,27,33,38,43,48,54],20:[0,6,12,18,24,30,36,42,48,54,59],
    21:[4,11,20,29,38,47,56],22:[5,19,34,49],23:[4,19]}),
  international:listed({6:[18,24,30,36,42,48,53,58],19:[3,9,15,21,26,31,36,42,48,54],20:[0,6,12,18,24,30,36,42,47,52,59],
    21:[8,17,26,35,44,53],22:[7,22,37,52],23:[7,21]}),
};

// Keep listed times on exact minutes. An arrival 1 ms late misses the bus.
function shuttleClock(from,readyMs){
  if(!Object.hasOwn(DEPARTURES,from)||!Number.isFinite(readyMs))return null;
  const date=jstDate(readyMs);
  if(date<SHUTTLE_SOURCE.validFrom||(SHUTTLE_SOURCE.validTo&&date>SHUTTLE_SOURCE.validTo))return null;
  const dayStart=Date.parse(date+'T00:00:00+09:00');
  return {list:DEPARTURES[from],dayStart,s:(readyMs-dayStart)/1000};
}

// Departure board for the stop at `from`, for someone there at `readyMs`. Listed hours: the next `count` official
// departure times (a guide, 目安). Interval hours: no times exist, so only the published 5–6 minute spacing is returned
// (a wait of 0–6 minutes), never a countdown. After the last bus: tomorrow's first one.
export function shuttleBoard(from,readyMs,count=3){
  const clock=shuttleClock(from,readyMs);
  if(!clock)return {interval:false,departures:[],unavailable:true};
  const {list,s,dayStart}=clock;
  if(s>=INTERVAL[0]&&s<INTERVAL[1])return {interval:true,headwayS:[300,INTERVAL_MAX_S],rideS:RIDE_S,until:dayStart+INTERVAL[1]*1000};
  const before=s<INTERVAL[0];
  const row=(d,shift=0)=>({departAt:dayStart+(d+shift)*1000,arriveAt:dayStart+(d+shift+RIDE_S)*1000,last:!shift&&d===list.at(-1)});
  let rows=list.filter(d=>d>=s&&(!before||d<INTERVAL[0])).slice(0,count).map(d=>row(d));
  let nextDay=false;
  if(!rows.length&&!before){rows=list.slice(0,count).map(d=>row(d,86400));nextDay=true;}
  return {interval:false,departures:rows,nextDay,rideS:RIDE_S,
    intervalFrom:before&&rows.length<count?dayStart+INTERVAL[0]*1000:null};
}

// The next shuttle from `from` ('domestic' | 'international') for someone ready at the stop at `readyMs`.
// In the interval hours the longest wait (6 minutes) is assumed and marked `interval`.
export function nextShuttle(from,readyMs){
  const clock=shuttleClock(from,readyMs);
  if(!clock)return null;
  const {list,s,dayStart}=clock,day=86400;
  const at=(departS,extra)=>{
    const departAt=dayStart+departS*1000;
    return {departAt,arriveAt:departAt+RIDE_S*1000,serviceDate:jstDate(departAt),...extra};
  };
  if(s>=INTERVAL[0]&&s<INTERVAL[1]){
    // Do not extend the headway rule past the first published evening bus.
    return at(Math.min(s+INTERVAL_MAX_S,list.find(d=>d>=INTERVAL[1])),{interval:true});
  }
  const listedNext=list.find(d=>d>=s);
  if(s<INTERVAL[0]){if(listedNext!==undefined&&listedNext<INTERVAL[0])return at(listedNext,{interval:false});return at(INTERVAL[0]+INTERVAL_MAX_S,{interval:true});}
  if(listedNext!==undefined)return at(listedNext,{interval:false});
  // After the last bus: the first one of the next morning.
  return at(list[0]+day,{interval:false,nextDay:true});
}
