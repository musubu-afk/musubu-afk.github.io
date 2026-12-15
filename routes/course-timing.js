// Read-only. All durations are seconds, all instants include an offset.
// Verification applies to a particular journey, never to an operator as a whole.
import {journeyTimes} from './summary.js?v=u11';
import {journeyReview} from './nonsan-boarding.js?v=tf1';
import {estimates} from './estimates.js?v=fukuoka-access2';
import {inRentalArea,rentalEstimate,charichari} from './bike.js?v=opt5';

const number=n=>Number.isFinite(n)&&n>=0;
const iso=n=>new Date(n).toISOString();
export function instant(value){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value))return NaN;
  const time=Date.parse(value);
  return Number.isFinite(time)&&iso(Date.parse(value.slice(0,10))).slice(0,10)===value.slice(0,10)?time:NaN;
}
const date=value=>value?.replace?.(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3')||null;
const localDay=(at,timeZone)=>new Intl.DateTimeFormat('sv-SE',{timeZone}).format(at);
const walk=list=>list.reduce((s,l)=>s+(l.mode==='walk'?l.durationS:0),0);

// Walks between vehicles are already included in movement. Check every leg,
// including access/egress, before trusting even a plausible end-to-end total.
function connections(legs,times){
  let clock=instant(times.leaveAt),rides=0,wait=0;
  for(const leg of legs){
    if(!number(leg.durationS))return null;
    if(leg.mode==='walk'){clock+=leg.durationS*1000;continue;}
    const board=instant(leg.departAt),alight=instant(leg.arriveAt);
    if(!(board>=clock&&alight>board)||Math.abs((alight-board)/1000-leg.durationS)>1)return null;
    if(rides++)wait+=(board-clock)/1000;
    clock=alight;
  }
  return rides&&Math.abs(clock-instant(times.arriveAt))<1000?{rides,wait}:null;
}

function costs(q,r){
  const currency=q.region==='fukuoka'?'JPY':'KRW';
  if(!r?.ok||!number(r.distanceM))return null;
  if(q.mode==='car'){
    const {fuelCost,taxiFare,basis}=estimates({...q,country:currency==='JPY'?'JP':'KR'},r);
    return {currency,fuelCost,taxiFare:taxiFare??null,basis};
  }
  if(q.mode==='bike'&&q.region==='fukuoka'&&inRentalArea(q)&&r.durationS>0)
    return {currency,rental:rentalEstimate(r.durationS),checked:charichari.checked,source:charichari.site};
  return null;
}

export function courseTiming(route,q,{now=Date.now(),cache,serviceVerified=false,arrivalVerified=false}={}){
  const searchAt=q.timeMode==='depart'?q.when||q.departureTime:q.searchedAt||q.departureTime;
  const start=instant(searchAt),deadline=q.arriveBy==null?Infinity:instant(q.arriveBy);
  const source=route?.provider||null,legs=Array.isArray(route?.legs)?route.legs:[];
  const timeZone=q.region==='nonsan'?'Asia/Seoul':'Asia/Tokyo';
  const bus=legs.find(l=>l?.gtfs)?.source;
  const sources=[...new Set([source,...legs.flatMap(l=>[l?.source?.label,typeof l?.source==='string'?l.source:null,l?.confirmedBy,...(l?.agencies||[]).map(a=>a.name)])].filter(Boolean))];
  const firstDate=[date(route?.validFrom),date(bus?.validFrom)].filter(Boolean).sort().at(-1);
  const lastDate=[date(route?.validTo),date(bus?.validTo)].filter(Boolean).sort()[0];
  const base={mode:q.mode,region:q.region,timeZone,searchAt:searchAt||null,arriveBy:q.arriveBy??null,
    source,sources,queriedAt:route?.queriedAt||null,checkedAt:route?.checkedAt||bus?.checked||route?.queriedAt||null,
    validFrom:firstDate||null,validTo:lastDate||null,calendarThrough:route?.calendarThrough||null,
    serviceDate:route?.serviceDate||null,serviceDays:[...new Set(legs.map(l=>l?.serviceDate).filter(Boolean))],
    warnings:route?.warnings||[],valid:false,requiresRequery:false,verification:'unknown',reason:null,
    leaveAt:null,boardAt:null,arrivalAt:null,durationS:null,movementS:null,walkS:null,waitS:null,
    transferS:null,transferWalkS:null,transferWaitS:null,transfers:null,distanceM:null,fare:null,childFare:null,
    currency:null,estimatedCosts:null,meetsDeadline:null,unknown:[]};
  const fail=(reason,verification='unknown')=>({...base,verification,reason,requiresRequery:verification==='recheck',
    unknown:['arrivalAt','durationS','fare']});
  if(route?.reference===true||route?.reference?.length)return fail('reference','reference');
  if(route?.source?.mock||route?.mock)return fail('mock_blocked');
  if(!route?.ok){
    const reason=route?.reason||'unavailable';
    return fail(reason,['not_running','no_service'].includes(reason)?'not_running':'unknown');
  }
  if(!Number.isFinite(start)||!(deadline>start)||!source||legs.some(l=>!l))return fail('invalid');
  if(route.timing==='average')return fail('average_only');
  const transit=q.mode==='transit';
  if(transit){
    const review=journeyReview(route,q,cache,now);
    const times=journeyTimes(route,q,start);
    if(review?.invalid||times?.missed||instant(times?.leaveAt)<Math.max(start,now))
      return fail(review?.reason||'missed','recheck');
    const gaps=times&&connections(legs,times);
    if(!gaps||times.totalS==null||Math.abs((instant(times.arriveAt)-start)/1000-times.totalS)>=1)
      return fail('inconsistent_schedule');
    const first=legs.findIndex(l=>l.mode!=='walk'),last=legs.findLastIndex(l=>l.mode!=='walk');
    const transferWalkS=walk(legs.slice(first+1,last));
    const estimated=!!route.estimated||!!route.walkUnconfirmed||legs.some(l=>l.estimated||l.interval||l.stationS>0);
    base.serviceDate||=legs[first].serviceDate||localDay(instant(times.boardAt),timeZone);
    if(!base.serviceDays.length)base.serviceDays.push(base.serviceDate);
    if([base.serviceDate,...base.serviceDays].some(d=>firstDate&&d<firstDate||lastDate&&d>lastDate||base.calendarThrough&&d>base.calendarThrough))
      return fail('outside_feed');
    base.valid=!estimated&&serviceVerified===true&&arrivalVerified===true&&!base.warnings.length;
    Object.assign(base,{verification:base.valid?'verified':estimated?'estimated':'scheduled',
      leaveAt:times.leaveAt,boardAt:legs[first].interval?null:times.boardAt,arrivalAt:times.arriveAt,
      movementS:times.moveS,durationS:times.totalS,walkS:walk(legs),waitS:times.preWaitS+times.waitS,
      transfers:gaps.rides-1,transferWalkS,transferWaitS:gaps.wait,transferS:transferWalkS+gaps.wait});
    // The engine total already includes all operators. Never add the component fares twice.
    if(number(route.fare)&&route.currency===(q.region==='nonsan'?'KRW':'JPY')){
      base.fare=route.fare;base.currency=route.currency;
      if(number(route.childFare))base.childFare=route.childFare;
    }
    if(!base.boardAt)base.unknown.push('boardAt');
    if(base.fare===null)base.unknown.push('fare');
    if(!base.valid)base.unknown.push('confirmedArrival');
  }else{
    if(!['car','walk','bike'].includes(q.mode)||q.mode==='bike'&&q.region!=='fukuoka'||
        !['ors','fossgis'].includes(source)||!number(route.durationS)||route.durationS===0)return fail('unverified_duration');
    if(q.timeMode==='depart'&&start<now)return fail('missed','recheck');
    const end=start+Math.ceil(route.durationS*1000);
    if(!Number.isFinite(new Date(end).getTime()))return fail('invalid');
    Object.assign(base,{verification:'estimated',serviceDate:localDay(start,timeZone),
      leaveAt:iso(start),arrivalAt:iso(end),durationS:route.durationS,movementS:route.durationS,
      walkS:q.mode==='walk'?route.durationS:0,waitS:0,transfers:0,transferWalkS:0,transferWaitS:0,transferS:0,
      estimatedCosts:costs(q,route),unknown:['confirmedArrival']});
    base.currency=base.estimatedCosts?.currency||null;
  }
  base.distanceM=number(route.distanceM)?route.distanceM:null;
  if(base.distanceM===null)base.unknown.push('distanceM');
  if(q.arriveBy!=null){
    base.meetsDeadline=instant(base.arrivalAt)<=deadline;
    if(!base.meetsDeadline)Object.assign(base,{valid:false,requiresRequery:true,verification:'recheck',reason:'deadline'});
  }
  return base;
}
