// Read-only adapter. It never queries a provider or updates the provider response.
import {journeyTimes} from './summary.js?v=u11';
import {journeyReview} from './nonsan-boarding.js?v=nh2';

// Count only gaps between vehicles. Initial platform waiting and walking are
// already in the corresponding trip totals. Reject contradictory timestamps.
function transferWait(legs){
  let previous=null,walk=0,total=0;
  for(const leg of legs){
    if(leg.mode==='walk'){walk+=leg.durationS;continue;}
    const board=Date.parse(leg.departAt),alight=Date.parse(leg.arriveAt);
    if(!Number.isFinite(board)||!Number.isFinite(alight)||alight<=board)return null;
    if(previous!==null){
      const wait=(board-previous)/1000-walk;
      if(!Number.isFinite(wait)||wait<0)return null;
      total+=wait;
    }
    previous=alight;
    walk=0;
  }
  return total;
}

export function courseTiming(route,q,{now=Date.now(),cache,serviceVerified=false,arrivalVerified=false}={}){
  const searchAt=q.timeMode==='depart'?q.when||q.departureTime:q.searchedAt||q.departureTime;
  const start=Date.parse(searchAt);
  const review=journeyReview(route,q,cache,now);
  const times=Number.isFinite(start)&&route?.ok?journeyTimes(route,q,start):null;
  const legs=route?.legs||[],first=legs.findIndex(l=>l.mode!=='walk'),last=legs.findLastIndex(l=>l.mode!=='walk');
  const requiresRequery=!!review?.invalid||!!times&&(Date.parse(times.leaveAt)<now||times.missed);
  const source=route?.provider||null;
  const board=Date.parse(times?.boardAt);
  const serviceDate=route?.serviceDate||(Number.isFinite(board)?new Date(board+32400000).toISOString().slice(0,10):null);
  const transferWaitS=transferWait(legs);
  const timed=!!(transferWaitS!==null&&source&&times&&Number.isFinite(board)&&serviceDate&&!requiresRequery&&times.totalS!=null&&
    Date.parse(times.leaveAt)>=start&&Math.abs((Date.parse(times.arriveAt)-start)/1000-times.totalS)<1);
  // An estimate or a verified timetable alone cannot confirm the whole journey.
  const valid=timed&&serviceVerified===true&&arrivalVerified===true&&!route.warnings?.length&&
    !legs.some(l=>l.interval||l.estimated)&&!route.reference;
  const walk=list=>list.reduce((s,l)=>s+(l.mode==='walk'?l.durationS:0),0);
  const transferWalkS=timed?walk(legs.slice(first+1,last)):null;
  return {searchAt:searchAt||null,source,serviceDate,requiresRequery,valid,
    verification:valid?'verified':requiresRequery?'recheck':timed?'scheduled':route?.reference?'reference':'unknown',
    leaveAt:timed?times.leaveAt:null,arrivalAt:timed?times.arriveAt:null,durationS:timed?times.totalS:null,
    movementS:timed?times.moveS:null,walkS:timed?walk(legs):null,transferWalkS,
    waitS:timed?times.preWaitS+times.waitS:null,transferWaitS:timed?transferWaitS:null};
}
