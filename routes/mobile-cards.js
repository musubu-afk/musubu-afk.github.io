import {minutesText,timeLabel} from './summary.js?v=u11';
import {modeIcon} from './mode-icons.js?v=bike2';
import {rideName} from './transit-names.js?v=u1';
import {busQuery} from './stops.js?v=u15';
import {cachedPrediction,predictionText,journeyReview,reviewText} from './nonsan-boarding.js?v=tf1';
import {mobileMovement,mobileTransfers,hasLongTransfer} from './mobile-transit.js?v=u23';

const copy={
 ko:['다음 버스 도착시간','실시간 도착정보 확인 불가','이동시간','평균 이동시간'],
 ja:['次のバス到着まで','リアルタイム到着情報なし','移動時間','平均移動時間'],
 en:['Next bus arrival','Live arrival unavailable','Travel time','Average travel time']
};
const mobileWords=lang=>copy[lang]||copy.en;
export const boardingTime=(leg,q,t,now)=>Number.isFinite(Date.parse(leg.departAt))
 ?t('boardAtShort').replace('{a}',timeLabel(leg.departAt,q,t,now)):'';
export function element(tag,cls,text){
 const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;
}
export function busStatus(r,q,t,cache,now){
 const leg=r.legs?.find(l=>l.mode!=='walk');
 if(!leg)return '';
 if(leg.mode==='shuttle'&&leg.interval)return t('shuttleInterval');
 if(leg.mode!=='bus')return boardingTime(leg,q,t,now);
 const [next,unknown]=mobileWords(q.lang);
 const live=cachedPrediction(r,leg,q,cache,now);
 if(live){
   if(live.catchable===false)return predictionText(live,q.lang);
   const left=live.seconds-(now-live.updatedAt)/1000;
   return (live.skipped||q.departureTime?predictionText(live,q.lang):next)+' '+(left<60?t('arrivingSoon'):minutesText(Math.floor(left/60),t));
 }
 return boardingTime(leg,q,t,now)||unknown;
}
export function updateMobileSummary(host,summary){
 const previous=host.querySelector(':scope > .mobile-trip');
 const left=previous?.querySelector('.mobile-gauge')?.scrollLeft||0;
 if(previous)previous.replaceWith(summary);else host.insertBefore(summary,host.querySelector(':scope > .mobile-transfer'));
 const gauge=summary.querySelector('.mobile-gauge');
 if(gauge)gauge.scrollLeft=left;
}
export function finalWalkLegs(legs=[]){
 const lastRide=legs.findLastIndex(leg=>leg.mode!=='walk');
 return lastRide<0?[]:legs.slice(lastRide+1).filter(leg=>(leg.walkS??leg.durationS)!==0);
}
export function alightingWalkLabel(lang){
 return ({ko:'하차 후 도보',ja:'降車後に徒歩',en:'Walk after alighting'})[lang]||'Walk after alighting';
}
function tripFacts(info){
 return [info.fareText,info.childText,info.transfersText].filter(Boolean);
}
export function mobileTransferDisclosure(r,q,t,info,now=Date.now()){
 if(q.mode!=='transit'||!info.transfersText)return null;
 const transfers=mobileTransfers(r.legs);
 if(!hasLongTransfer(transfers))return null;
 const details=element('details','mobile-transfer'),summary=element('summary','mobile-trip-cost');
 const fees=tripFacts(info).slice(0,-1);
 if(fees.length)summary.append(document.createTextNode(fees.join(' · ')+' · '));
 const mark=element('span','mobile-transfer-mark','!');
 mark.setAttribute('aria-label',t('transferWait'));
 summary.append(mark,document.createTextNode(info.transfersText));
 details.append(summary);
 for(const {first,next,wait} of transfers){
   const row=element('div','mobile-transfer-row');
   row.append(element('strong','',rideName(first,q.lang,t)+' → '+rideName(next,q.lang,t)));
   const stop=next.board||first.alight||next.from;
   if(stop)row.append(element('small','',stop));
   if(wait!==null)row.append(element('small','',t('transferWait')+' '+(wait<60?t('underMinute'):minutesText(Math.ceil(wait/60),t))));
   const board=boardingTime(next,q,t,now);
   if(board)row.append(element('small','',board));
   details.append(row);
 }
 return details;
}
export function mobileSummary(r,q,t,info,cache,now,hasDisclosure=false){
 const box=element('span','mobile-trip'),metrics=element('span','mobile-trip-metrics'),x=info.times;
 box.dataset.mode=q.mode;
 const transit=q.mode==='transit';
 const movement=transit?mobileMovement(r):null;
 if(transit)box.append(element('small','mobile-movement-label',mobileWords(q.lang)[r.timing==='average'?3:2]));
 metrics.append(element('strong','',movement?(movement.minutes===null?'—':minutesText(movement.minutes,t)):info.time));
 if(info.distance)metrics.append(element('span','mobile-distance',info.distance));
 box.append(metrics);
 const review=transit&&journeyReview(r,q,cache,now);
 const arrival=x?.arriveAt||r.arrivalAt;
 if(review?.invalid){
   box.dataset.recheck='true';
   box.append(element('small','journey-dep-warn',reviewText(q.lang,true)));
 }else if(review?.separate)box.append(element('small','',reviewText(q.lang,false)));
 if(x?.missed)box.append(element('small','',t('needsUpdate')));
 else if(!review?.invalid&&transit&&r.timing!=='average'&&Number.isFinite(Date.parse(arrival)))box.append(element('small','journey-estimated-arrival',t('arriveAt').replace('{a}',timeLabel(arrival,q,t,now))));
 if(transit&&!review?.invalid&&x&&!x.missed&&Number.isFinite(x.totalMin)){
   const words=({ko:['예정','출발','총'],ja:['予定','出発','合計'],en:['Scheduled','Depart','Total']})[q.lang];
   const facts=[words[0],words[1]+' '+timeLabel(x.leaveAt,q,t,now),words[2]+' '+minutesText(x.totalMin,t)];
   if(q.region==='fukuoka'){
     if(r.reference)facts[0]=t('scheduleReference');
     else if(r.legs.some(l=>l.estimated||l.interval||l.stationS))facts[0]=t('scheduleEstimate');
     const wait=x.preWaitMin+x.waitMin;
     if(wait>0)facts.push(t('scheduleWait')+' '+minutesText(wait,t));
   }
   box.append(element('small','mobile-plan',facts.join(' · ')));
 }
 const affected=review?.invalid&&cachedPrediction(r,review.leg,q,cache,now);
 const bus=review?.invalid ? (affected&&[busQuery(review.leg).line,'TAGO',predictionText(affected,q.lang),
   timeLabel(affected.updatedAt+affected.seconds*1000,q,t,now)].join(' ')) : !x?.missed&&busStatus(r,q,t,cache,now);if(bus)box.append(element('small','mobile-bus',bus));
 const parts=movement?.parts||(Number.isFinite(r.durationS)?[{leg:{mode:q.mode},seconds:r.durationS,min:Math.ceil(r.durationS/60)}]:[]);
 const finalWalk=transit?finalWalkLegs(r.legs):[];
 const gauge=element('span','mobile-gauge'),track=element('span','mobile-gauge-track'),summary=element('span','mobile-chain');
 let addedFinalWalk=false;
 for(const {leg,seconds,min} of parts){
   const mode=leg.mode;
   const icon=()=>modeIcon(mode==='shuttle'?'bus':mode);
   const number=mode==='bus'?busQuery(leg).line:'';
   const routeName=number||(['rail','shuttle'].includes(mode)?rideName(leg,q.lang,t):'');
   const label=mode==='bus'?[t('bus'),number].filter(Boolean).join(' '):routeName||t(mode);
   if(Number.isFinite(min)&&seconds>0){
     const seg=element('span','mobile-segment');
     const duration=min?min+t('minute'):t('underMinute');
     seg.dataset.mode=mode==='rail'&&Array.isArray(leg.lines)?'subway':mode;
     seg.style.flexGrow=String(seconds);
     seg.title=label+' '+duration;
     seg.setAttribute('aria-label',seg.title);
     seg.append(icon(),document.createTextNode(duration));track.append(seg);
   }
   if(!transit||seconds===0)continue;
   const after=finalWalk.includes(leg);
   if(after&&addedFinalWalk)continue;
   const group=element('span','mobile-chain-group');
   if(summary.childNodes.length){
     const arrow=element('span','mobile-chain-arrow','→');
     arrow.setAttribute('aria-hidden','true');group.append(arrow);
   }
   const name=element('span',after?'mobile-chain-leg mobile-alighting-walk':'mobile-chain-leg',after?alightingWalkLabel(q.lang):routeName);
   if(after)addedFinalWalk=true;
   else{name.setAttribute('role','img');name.setAttribute('aria-label',label);name.title=label;}
   name.prepend(icon());group.append(name);summary.append(group);
 }
 if(track.childNodes.length){gauge.append(track);box.append(gauge);}
 if(summary.childNodes.length)box.append(summary);
 const facts=transit?(hasDisclosure?'':tripFacts(info).join(' · ')):info.cost;
 if(facts)box.append(element('small','mobile-trip-cost',facts));
 return box;
}
