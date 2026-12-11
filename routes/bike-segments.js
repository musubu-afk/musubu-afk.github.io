// 사용자 검수 1차: where each bike caution lies on the route, from the route's own ORS steps only.
// The Edge function marks a step (leg) with a caution when an ORS extras range for that caution overlaps the step's
// way points (supabase/functions/travel-route/providers.js bikeDetails). A marked step can therefore be longer than
// the caution itself. The marked steps are used as the caution's position only when their length adds up to the
// caution total that ORS summed (within max(5 m, 1 %)): then the marked steps are the caution. Otherwise, or when a
// caution has no step marks (steepness) or no total (ferry/ford), the position is reported as unknown. No distance
// is ever laid out on an arbitrary part of the route, and separate sections are never joined.
const TOLERANCE=(total)=>Math.max(5,total*0.01);
// Which steps belong to a caution (ridden footway and push footway are told apart as in bikeCautions()).
const MATCH={
  footway:l=>l.cautions?.includes('footway')&&!l.push,
  push:l=>l.cautions?.includes('footway')&&l.push===true,
  steps:l=>l.cautions?.includes('steps'),
  stateRoad:l=>l.cautions?.includes('stateRoad'),
  underground:l=>l.cautions?.includes('underground')
};
const valid=c=>Array.isArray(c)&&c.length>=2&&Number.isFinite(c[0])&&Number.isFinite(c[1]);
// Consecutive marked steps make one run; a gap of one unmarked step starts a new run.
export function cautionRuns(r,key){
  const test=MATCH[key];if(!test)return [];
  const runs=[];let run=null;
  for(const [i,leg] of (r?.legs||[]).entries()){
    const geometry=(leg.geometry||[]).filter(valid);
    const zero=!(leg.distanceM>0)&&geometry.length<2;
    if(zero)continue; // a zero-length final step neither joins nor splits a run
    if(!test(leg)||geometry.length<2){run=null;continue;}
    const last=run?.coordinates.at(-1);
    if(last&&(last[0]!==geometry[0][0]||last[1]!==geometry[0][1]))run=null;
    if(!run){run={coordinates:[],distanceM:0,legs:[]};runs.push(run);}
    for(const c of geometry){const last=run.coordinates.at(-1);if(!last||last[0]!==c[0]||last[1]!==c[1])run.coordinates.push(c);}
    run.distanceM+=Number.isFinite(leg.distanceM)?leg.distanceM:0;run.legs.push(i);
  }
  return runs.filter(x=>x.coordinates.length>=2).map(x=>{
    const seconds=x.legs.map(i=>r.legs[i].durationS);
    return {...x,distanceM:Math.round(x.distanceM*10)/10,
      durationS:seconds.every(s=>Number.isFinite(s)&&s>=0)?seconds.reduce((a,b)=>a+b,0):null};
  });
}
// One entry per caution from bikeCautions(): {key, metres, runs, located}. located: the marked steps are the caution.
export function locateCautions(r,found){
  return found.map(c=>{
    if(!MATCH[c.key]||!(c.metres>0))return {...c,runs:[],located:false};
    const runs=cautionRuns(r,c.key),sum=runs.reduce((n,x)=>n+x.distanceM,0);
    const located=runs.length>0&&Math.abs(sum-c.metres)<=TOLERANCE(c.metres);
    return {...c,runs:located?runs:[],located,stepSum:Math.round(sum*10)/10};
  });
}
