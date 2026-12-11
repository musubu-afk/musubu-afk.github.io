import {minutesText,timeLabel,timeBreakdown,averageSegments} from './summary.js?v=u11';
import {modeIcon} from './mode-icons.js?v=bike2';
import {rideName} from './transit-names.js?v=u1';
import {busQuery} from './stops.js?v=u15';
import {liveRecord} from './departures.js?v=dep8';

const copy={
 ko:['다음 버스 도착시간','실시간 도착정보 확인 불가','출발 예정'],
 ja:['次のバス到着まで','リアルタイム到着情報なし','出発予定'],
 en:['Next bus arrival','Live arrival unavailable','Scheduled departure']
};
const mobileWords=lang=>copy[lang]||copy.en;
export function element(tag,cls,text){
 const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;
}
export function busStatus(r,q,t,cache,now){
 const leg=r.legs?.find(l=>l.mode!=='walk');
 if(leg?.mode!=='bus')return '';
 const [next,unknown,scheduled]=mobileWords(q.lang);
 const date=Date.parse(leg.departAt);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'});
 const live=q.region==='nonsan'&&q.timeMode!=='depart'&&(!Number.isFinite(date)||today.format(date)===today.format(now))
   &&liveRecord(leg,cache?.get(JSON.stringify(busQuery(leg)))?.data,now);
 if(live){
   const left=live.seconds-(now-live.updatedAt)/1000;
   return next+' '+(left<60?t('arrivingSoon'):minutesText(Math.floor(left/60),t));
 }
 return [Number.isFinite(date)?scheduled+' '+timeLabel(leg.departAt,q,t,now):'',unknown].filter(Boolean).join(' · ');
}
function clockIcon(){
 const icon=element('span','mobile-clock');
 icon.setAttribute('aria-hidden','true');
 return icon;
}
export function updateMobileSummary(host,summary){
 const previous=host.querySelector(':scope > .mobile-trip');
 const left=previous?.querySelector('.mobile-gauge')?.scrollLeft||0;
 if(previous)previous.replaceWith(summary);else host.append(summary);
 const gauge=summary.querySelector('.mobile-gauge');
 if(gauge)gauge.scrollLeft=left;
}
export function mobileSummary(r,q,t,info,cache,now){
 const box=element('span','mobile-trip'),metrics=element('span','mobile-trip-metrics'),x=info.times;
 metrics.append(element('strong','',x?minutesText(x.routeMin,t):info.time));
 if(info.distance)metrics.append(element('span','mobile-distance',info.distance));
 box.append(metrics);
 if(x)box.append(element('small','',x.missed?t('needsUpdate'):t('arriveAt').replace('{a}',timeLabel(x.arriveAt,q,t,now))));
 const bus=busStatus(r,q,t,cache,now);if(bus)box.append(element('small','mobile-bus',bus));
 const parts=q.mode!=='transit'&&Number.isFinite(r.durationS)?[{type:'leg',leg:{mode:q.mode},seconds:r.durationS}]:
   (x&&timeBreakdown(r,x)||averageSegments(r)).filter(p=>p.type!=='prewait');
 const gauge=element('span','mobile-gauge'),track=element('span','mobile-gauge-track'),summary=element('span','mobile-chain');
 for(const p of parts){
   const mode=p.type==='station'?'walk':p.leg?.mode;
   const icon=()=>mode?modeIcon(mode==='shuttle'?'bus':mode):clockIcon();
   const line=mode==='bus'?busQuery(p.leg).line:'';
   const label=mode==='bus'?[t('bus'),line].filter(Boolean).join(' '):
     ['rail','shuttle'].includes(mode)?rideName(p.leg,q.lang,t):t(mode||({wait:'transferWait',transfer:'transferTime',other:'otherTime'}[p.type]));
   if(Number.isFinite(p.seconds)){
     const min=p.min??Math.ceil(p.seconds/60),seg=element('span','mobile-segment');
     const duration=min?min+t('minute'):t('underMinute');
     seg.dataset.mode=p.kind==='subway'?'subway':mode||'wait';
     seg.style.flexGrow=String(p.seconds||1);
     seg.title=label+' '+duration;
     seg.setAttribute('aria-label',seg.title);
     seg.append(icon(),document.createTextNode(duration));track.append(seg);
   }
   if(p.leg&&(p.type!=='station'||p.leg.role==='transfer')){
     if(summary.childNodes.length){
       const arrow=element('span','mobile-chain-arrow','→');
       arrow.setAttribute('aria-hidden','true');summary.append(arrow);
     }
     const name=element('span','mobile-chain-leg',line);
     name.setAttribute('role','img');name.setAttribute('aria-label',label);name.title=label;
     name.prepend(icon());summary.append(name);
   }
 }
 if(track.childNodes.length){gauge.append(track);box.append(gauge);}
 if(summary.childNodes.length)box.append(summary);
 const facts=q.mode==='transit'?[info.fareText,info.childText,info.transfersText].filter(Boolean).join(' · '):info.cost;
 if(facts)box.append(element('small','mobile-trip-cost',facts));
 return box;
}
