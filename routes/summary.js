import {estimates} from './estimates.js?v=fukuoka-access2';
import {rentalEstimate,inRentalArea} from './bike.js?v=opt5';
import {rideName} from './transit-names.js?v=u1';
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
export function timeText(seconds,t){if(!number(seconds))return '—';const minutes=Math.ceil(seconds/60);return minutes<60?minutes+t('minute'):Math.floor(minutes/60)+t('hour')+(minutes%60?' '+minutes%60+t('minute'):'');}
export function distanceText(m,lang){return number(m)?new Intl.NumberFormat(lang,{minimumFractionDigits:1,maximumFractionDigits:1}).format(m/1000)+' km':'—';}
const travelModes = new Set(['walk', 'bus', 'rail', 'transit', 'shuttle']);
export function transitTravelSeconds(legs) {
  const movement = legs?.filter(leg => travelModes.has(leg.mode));
  if (!movement?.length || movement.some(leg => !number(leg.durationS))) return null;
  return movement.reduce((seconds, leg) => seconds + leg.durationS, 0);
}
// Base of the times shown to the visitor: when they start counting. A search "now" counts from the clock (at the
// moment of the search, the search time); a search for a chosen departure time counts from that time while it is
// still ahead. Every figure of a card (pre-departure wait, total, ranking) uses this one base.
export function baseTime(q,now=Date.now()){
  const when=q?.timeMode==='depart'?Date.parse(q.when):NaN;
  return Number.isFinite(when)?Math.max(when,now):now;
}
// Door-to-door times of a timetable transit route.
// leave: the latest time to set off from the origin (Fukuoka subway leaveAt; Google: first ride minus the walks before
// it); arrive: the arrival at the destination. From the base (see baseTime):
//   preWait = leave - base           (waiting before setting off; 0 when leaving at once)
//   route   = arrive - leave         = moving + waiting on the way (transfers, platform)
//   total   = arrive - base          = preWait + route
// Minutes follow the clock times shown ("19:09 → 20:33" is 84 min) so that the parts add up to the total.
// missed: the planned start passed more than a minute ago; the old total and arrival are no longer given.
// Returns null when a time is missing or does not add up: the card then shows the moving time only (never a guess).
export function journeyTimes(r,q=null,now=Date.now()){
  if(!r||r.timing==='average'||r.walkOnly===true)return null;
  const legs=r.legs||[],rides=legs.filter(l=>l.mode!=='walk'),move=transitTravelSeconds(legs);
  if(!rides.length||!number(move))return null;
  const at=v=>typeof v==='string'?Date.parse(v):NaN,sum=list=>list.reduce((n,l)=>n+l.durationS,0);
  let leave=at(r.leaveAt),arrive=at(r.arrivalAt);
  if(!Number.isFinite(leave)||!Number.isFinite(arrive)){
    leave=at(rides[0].departAt)-sum(legs.slice(0,legs.indexOf(rides[0])))*1000;
    arrive=at(rides.at(-1).arriveAt)+sum(legs.slice(legs.indexOf(rides.at(-1))+1))*1000;
  }
  if(!Number.isFinite(leave)||!Number.isFinite(arrive)||arrive<=leave)return null;
  const routeS=Math.round((arrive-leave)/1000);
  if(routeS-move<-60)return null;
  const minute=x=>Math.floor(x/60000);
  const routeMin=Math.max(1,minute(arrive)-minute(leave)),moveMin=Math.min(routeMin,Math.ceil(move/60));
  const base=q?baseTime(q,now):leave,missed=base>leave+60000;
  const preWaitMin=missed?0:Math.max(0,minute(leave)-minute(base));
  return {leaveAt:new Date(leave).toISOString(),arriveAt:new Date(arrive).toISOString(),baseAt:new Date(base).toISOString(),
    routeS:Math.max(routeS,move),moveS:move,waitS:Math.max(0,routeS-move),routeMin,moveMin,waitMin:routeMin-moveMin,
    preWaitS:missed?0:Math.max(0,Math.round((leave-base)/1000)),preWaitMin,
    totalS:missed?null:Math.max(routeS,move)+Math.max(0,Math.round((leave-base)/1000)),totalMin:missed?null:preWaitMin+routeMin,
    missed,first:rides[0],boardAt:rides[0].departAt||null};
}
// Parts of a timed trip in order, for the time gauge: pre-departure wait, each leg, and the wait before each ride.
// Only real times are used; when the parts do not account for the route time the gauge is not drawn (null).
export function timeSegments(r,times){
  if(!times||times.missed)return null;
  const legs=r.legs||[],out=[];
  // Same minutes as the text (minute of leaving − minute of the base), so the gauge label matches the split line.
  if(times.preWaitS>=60)out.push({type:'prewait',seconds:Number.isFinite(times.preWaitMin)?times.preWaitMin*60:times.preWaitS});
  let clock=Date.parse(times.leaveAt);
  for(const leg of legs){
    if(!number(leg.durationS))return null;
    const dep=leg.mode!=='walk'?Date.parse(leg.departAt):NaN;
    if(Number.isFinite(dep)&&dep-clock>=60000)out.push({type:'wait',seconds:Math.round((dep-clock)/1000)});
    if(Number.isFinite(dep))clock=Math.max(clock,dep);
    out.push({type:'leg',leg,seconds:leg.durationS});
    const arr=leg.mode!=='walk'?Date.parse(leg.arriveAt):NaN;
    clock=Number.isFinite(arr)?arr:clock+leg.durationS*1000;
  }
  // The parts must account for the whole time shown (within 2 minutes of rounding), or no gauge is drawn.
  const end=Date.parse(times.arriveAt),sum=out.reduce((n,p)=>n+p.seconds,0);
  if(Math.abs(end-clock)>120000||Math.abs(sum-(end-Date.parse(times.leaveAt))/1000-times.preWaitS)>120)return null;
  return out;
}
// 1.1: one breakdown for the gauge and every minute shown with it. Walking legs are split into the street walk
// (walkS) and the estimated time between street and platform (stationS: gates, stairs, boarding preparation); a walk
// between two lines inside the station is "station" too. Waits before a ride are their own part. Minutes are given
// out so that the parts add up exactly to the minutes shown as the total (largest remainder), never each rounded
// on its own: "출발 전 대기 4분 + 도보 3분 + 지하철 8분 + 역 이동 2분 + 도보 9분" = "총 26분".
export function allocateMinutes(seconds,targetMin){
  const sum=seconds.reduce((a,b)=>a+b,0);
  if(!(sum>0)||!(targetMin>=0))return seconds.map(()=>0);
  const exact=seconds.map(x=>x/sum*targetMin),out=exact.map(Math.floor);
  let left=targetMin-out.reduce((a,b)=>a+b,0);
  const order=exact.map((x,i)=>[x-Math.floor(x),seconds[i],i]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]||a[2]-b[2]);
  for(const [,,i] of order){if(left<=0)break;out[i]++;left--;}
  return out;
}
export function timeBreakdown(r,times){
  const segs=timeSegments(r,times);
  if(!segs)return null;
  const parts=[];
  for(const p of segs){
    if(p.type!=='leg'||p.leg.mode!=='walk'){parts.push({...p,kind:p.type==='leg'?(p.leg.mode==='rail'&&Array.isArray(p.leg.lines)?'subway':p.leg.mode):p.type});continue;}
    const l=p.leg;
    if(l.role==='transfer'){parts.push({type:'station',kind:'station',leg:l,seconds:p.seconds});continue;}
    const walk=number(l.walkS)?Math.min(l.walkS,p.seconds):p.seconds,station=p.seconds-walk;
    const w={type:'leg',kind:'walk',leg:l,seconds:walk},st={type:'station',kind:'station',leg:l,seconds:station};
    // Street → platform on the way in; platform → street on the way out.
    const order=l.role==='egress'||parts.some(x=>x.type==='leg'&&x.kind!=='walk')?[st,w]:[w,st];
    for(const x of order)if(x.seconds>0)parts.push(x);
  }
  const pre=parts[0]?.type==='prewait'?parts[0]:null,rest=pre?parts.slice(1):parts;
  const mins=allocateMinutes(rest.map(x=>x.seconds),times.routeMin);
  rest.forEach((x,i)=>{x.min=mins[i];});
  if(pre)pre.min=times.preWaitMin;
  return parts;
}
// Clock time in the trip's own time zone, 24-hour: "16:05"; another day than today: "내일 06:15", "12월 15일 09:00".
const ZONE=q=>q.region==='nonsan'||q.country==='KR'?'Asia/Seoul':'Asia/Tokyo';
const dayOf=(at,q)=>new Intl.DateTimeFormat('sv-SE',{timeZone:ZONE(q)}).format(at);
export function hhmm(at,q){return new Intl.DateTimeFormat('en-GB',{timeZone:ZONE(q),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);}
export function timeLabel(at,q,t,now=Date.now()){
  const time=typeof at==='string'?Date.parse(at):at;
  if(!Number.isFinite(time))return '';
  const day=dayOf(time,q);
  if(day===dayOf(now,q))return hhmm(time,q);
  if(day===dayOf(now+86400000,q))return q?.lang==='en'||t('tomorrowShort')==='Tomorrow'?hhmm(time,q)+' tomorrow':t('tomorrowShort')+' '+hhmm(time,q);
  const date=new Intl.DateTimeFormat(q.lang==='en'?'en-GB':q.lang==='ja'?'ja':'ko',{timeZone:ZONE(q),month:q.lang==='en'?'short':'long',day:'numeric'}).format(time);
  return date+' '+hhmm(time,q);
}
export const minutesText=(minutes,t)=>timeText(minutes*60,t);
// Changes between vehicles over the whole trip (the shuttle counts; walking does not). Subway-only changes stay in
// r.transfers (engine value).
export function tripTransfers(r){
  if(r.walkOnly===true)return null;
  const rides=(r.legs||[]).filter(l=>l.mode!=='walk');
  return rides.length?rides.length-1:null;
}
export function transferText(r,t){
  const n=tripTransfers(r);if(!number(n))return '';
  const rides=(r.legs||[]).filter(l=>l.mode!=='walk');
  const base=t('transfers')+' '+n+t('times');
  if(!n||!rides.some(l=>l.mode==='shuttle'))return base;
  return base+' ('+rides.map(l=>t(l.mode==='shuttle'?'shuttle':'subway')).join(' → ')+')';
}
// Yen is written the same way in every language: ¥1,030 (no JP¥ in Korean, no full-width ￥ in Japanese).
export function moneyText(amount,currency,lang){
  if(currency==='JPY')return '¥'+new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(amount);
  return new Intl.NumberFormat(lang,{style:'currency',currency}).format(amount);
}
// NAVITIME gives one total average time per route plus per-step times. The steps can add up to less than the total.
// Gaps come only from NAVITIME data: a step's transfer_seconds, or the time between one step's end and the next
// step's start (from_time/to_time). Whatever is still unexplained is shown as "other", never as waiting.
export function averageSegments(r){
  const legs=r.legs||[],out=[];
  if(r.timing!=='average'||!legs.length)return legs.map(leg=>({type:'leg',leg,seconds:leg.durationS}));
  const at=v=>typeof v==='string'?Date.parse(v):NaN;
  const timed=legs.every(l=>Number.isFinite(at(l.startAt))&&Number.isFinite(at(l.endAt)));
  let known=0;
  for(const [i,leg] of legs.entries()){
    out.push({type:'leg',leg,seconds:leg.durationS});known+=number(leg.durationS)?leg.durationS:0;
    const next=legs[i+1];if(!next)continue;
    const transfer=number(leg.transferS)?leg.transferS:0;
    const gap=timed?(at(next.startAt)-at(leg.endAt))/1000:transfer;
    // The transfer part is at most NAVITIME's transfer_seconds; the rest of the gap stays "other".
    const shown=Math.min(transfer,Math.max(0,gap));
    if(shown>=60){out.push({type:'transfer',seconds:shown});known+=shown;}
    if(gap-shown>=60){out.push({type:'other',seconds:gap-shown});known+=gap-shown;}
  }
  const rest=number(r.durationS)?r.durationS-known:0;
  if(rest>=60)out.push({type:'other',seconds:rest});
  return out;
}
export function routeInfo(r,q,t,now=Date.now()){
  r={...r,...estimates(q,r)};
  const legs=r.legs||[],cost=[],roads=[],names=new Set();
  function money(label,amount,currency){if(!number(amount)||!currency)return;try{cost.push(t(label)+' '+moneyText(amount,currency,q.lang));}catch{}}
  const currency=r.currency||(q.country==='JP'?'JPY':'KRW');
  if(q.mode==='car'){money('taxiEstimate',r.taxiFare,currency);money('toll',r.tollFare,currency);
    // usesTolls comes from the routing provider: true = toll road on the route, false = none, null/absent = unknown.
    // The amount is not known, so it is never added to the taxi or fuel estimate. Shown for Fukuoka only.
    if(r.usesTolls===true&&!number(r.tollFare)&&q.country==='JP')cost.push(t('tollUnknown'));
    money('fuelEstimate',r.fuelCost,currency);}
  // Shared-bike rental estimate: its own item, never mixed with taxi or fuel estimates. Yen, upper estimate.
  if(q.mode==='bike'&&q.country==='JP'&&inRentalArea(q)){const fee=rentalEstimate(r.durationS);if(fee)cost.push(t('rentalEstimate')+' '+t('bikeStandard')+' '+moneyText(fee.standard,'JPY',q.lang)+' · '+t('bikeElectric')+' '+moneyText(fee.electric,'JPY',q.lang));}
  // Transit facts are also returned one by one so the card can put the fare next to the total (level 1) and walk,
  // waiting and transfers on one line below (levels 2–3).
  let fareText='',childText='',transfersText='',walkText='',walkMin=null;
  if(q.mode==='transit'&&r.provider==='fukuoka-subway'){if(r.fare===0&&!r.childFare){cost.push(t('freeRide'));fareText=t('freeRide');}else{money('subwayFare',r.fare,currency);if(number(r.fare))fareText=(number(r.childFare)?t('subwayFare')+' ':'')+moneyText(r.fare,currency,q.lang);if(number(r.childFare)){childText=t('childFare')+' '+moneyText(r.childFare,currency,q.lang);cost.push(childText);}}}
  else if(q.mode==='transit'){money('fare',r.fare,currency);try{if(number(r.fare)&&currency)fareText=moneyText(r.fare,currency,q.lang);}catch{}}
  if(q.mode==='transit'){if(r.fareIncludesCharge===true&&number(r.fare))cost.push(t('fareCharge'));if(r.walkOnly!==true){const text=r.legs?.length?transferText(r,t):number(r.transfers)?t('transfers')+' '+r.transfers+t('times'):'';if(text){cost.push(text);transfersText=text;}}const walks=legs.filter(l=>l.mode==='walk');if(walks.length&&walks.every(l=>number(l.durationS))){const secs=walks.reduce((a,l)=>a+(number(l.walkS)?l.walkS:l.durationS),0);walkMin=Math.ceil(secs/60);walkText=t('walk')+' '+timeText(secs,t);cost.push(walkText);}}
  // Walking inside the gates between two lines is part of the change, not a step of its own here.
  if(q.mode==='transit')for(const l of legs){if(l.role==='transfer')continue;const name=rideName(l,q.lang,t);if(roads.at(-1)!==name)roads.push(name);}
  else if(r.provider==='fossgis')for(const l of legs){if(l.label&&!names.has(l.label)){names.add(l.label);roads.push(l.label);}}
  const routeText=roads.slice(0,5).join(' → ')+(roads.length>5?' …':'');
  const times=q.mode==='transit'?journeyTimes(r,q,now):null;
  // Timed trips: the walking minutes are the street-walk parts of the same breakdown as the gauge.
  if(times&&!times.missed){const parts=timeBreakdown(r,times);if(parts){const m=parts.filter(x=>x.kind==='walk').reduce((a,x)=>a+x.min,0);const i=cost.indexOf(walkText);walkMin=m;walkText=m>0?t('walk')+' '+minutesText(m,t):'';if(i>=0){if(walkText)cost[i]=walkText;else cost.splice(i,1);}}}
  const duration = q.mode === "transit" ? r.travelDurationS : r.durationS;
  const timeNote = times ? t('includesWait') : q.mode === "transit" && number(duration) ? t(r.timing === "average" ? "averageTotal" : "excludesWait") : "";
  // Transit with known times: the total including waiting is the main figure. Distance only when it is known.
  return {time:times?(times.missed?t('needsUpdate'):t('journeyTotal')+' '+minutesText(times.totalMin,t)):timeText(duration,t),timeNote,times,
    distance:number(r.distanceM)?distanceText(r.distanceM,q.lang):'',cost:cost.join(' · '),routeText,fareText,childText,transfersText,walkText,walkMin};
}
// Transit options carry rankS (total incl. waiting, else moving time) and rankTransfers (whole-trip changes).
export function routeBadges(routes,index,t){const r=routes[index],keys=routes.some(x=>'rankS' in x)?['rankS','distanceM','rankTransfers']:['durationS','distanceM','transfers'];return [index===0?t('primaryRoute'):null,...keys.flatMap((key,i)=>routes.length>1&&number(r[key])&&r[key]===Math.min(...routes.map(x=>number(x[key])?x[key]:Infinity))&&(key!=='distanceM'||routes.every(x=>number(x.distanceM)))?[t(['fast','short','few'][i])]:[])].filter(Boolean);}
export function sortedIndices(routes,key){return routes.map((r,i)=>i).sort((a,b)=>{const x=routes[a][key],y=routes[b][key];return (number(x)?x:Infinity)-(number(y)?y:Infinity)||a-b;});}
