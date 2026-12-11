import {allocateMinutes} from './summary.js?v=u11';

const movingModes=new Set(['walk','bus','rail','transit','shuttle','bike','car','ferry']);
const secondsKnown=value=>Number.isFinite(value)&&value>=0;
export const LONG_TRANSFER_SECONDS=30*60;

// Display-only minutes. The same rounding feeds the headline and gauge; schedule and ranking keep their own times.
export function mobileMovement(route){
 const parts=(route.legs||[]).filter(leg=>movingModes.has(leg.mode))
   .map(leg=>({leg,seconds:leg.durationS}));
 const known=parts.filter(part=>secondsKnown(part.seconds));
 const total=Math.ceil(known.reduce((sum,part)=>sum+part.seconds,0)/60);
 const minutes=allocateMinutes(known.map(part=>part.seconds),total);
 known.forEach((part,i)=>{part.min=minutes[i];});
 return {parts,minutes:parts.length&&known.length===parts.length?total:null};
}

// The timeline splits the gauge's walking leg into street and station steps without re-rounding the trip.
export function movementStepMinutes(leg,min){
 if(!Number.isInteger(min)||leg.mode!=='walk'||leg.role==='transfer'||!(leg.stationS>0))return [min,null];
 return allocateMinutes([Math.max(0,leg.walkS??(leg.durationS-leg.stationS)),leg.stationS],min);
}

export function mobileTransfers(legs=[]){
 const transfers=[];
 let previous=-1;
 for(const [i,next] of legs.entries()){
   if(next.mode==='walk'||!movingModes.has(next.mode))continue;
   if(previous!==-1){
     const first=legs[previous],walks=legs.slice(previous+1,i);
     const elapsed=(Date.parse(next.departAt)-Date.parse(first.arriveAt))/1000;
     const wait=Number.isFinite(elapsed)&&elapsed>=0&&walks.every(leg=>leg.mode==='walk'&&secondsKnown(leg.durationS))
       ?Math.max(0,elapsed-walks.reduce((sum,leg)=>sum+leg.durationS,0)):null;
     transfers.push({first,next,wait});
   }
   previous=i;
 }
 return transfers;
}

export function hasLongTransfer(transfers){
 return transfers.reduce((sum,transfer)=>sum+(transfer.wait??0),0)>=LONG_TRANSFER_SECONDS;
}

export function detailedWalk(leg){
 const points=leg?.geometry;
 return !leg?.estimated&&Array.isArray(points)&&points.length>=(leg.confirmedBy==='ors'?2:3)&&
   points.every(point=>Array.isArray(point)&&point.length>=2&&point.slice(0,2).every(Number.isFinite))&&
   points.some(([x,y])=>x!==points[0][0]||y!==points[0][1]);
}

export function mobileMapRoute(route){
 return {...route,legs:route.legs?.map(leg=>leg.mode==='walk'&&!detailedWalk(leg)?{...leg,geometry:null}:leg)};
}
