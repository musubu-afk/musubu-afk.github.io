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
export function mobileSummary(r,q,t,info,cache,now){
 const box=element('span','mobile-trip'),metrics=element('span','mobile-trip-metrics'),x=info.times;
 metrics.append(element('strong','',x?minutesText(x.routeMin,t):info.time));
 if(info.distance)metrics.append(element('span','mobile-distance',info.distance));
 box.append(metrics);
 if(x)box.append(element('small','',x.missed?t('needsUpdate'):t('arriveAt').replace('{a}',timeLabel(x.arriveAt,q,t,now))));
 const bus=busStatus(r,q,t,cache,now);if(bus)box.append(element('small','mobile-bus',bus));
 const legs=r.legs||[];
 const parts=q.mode!=='transit'&&Number.isFinite(r.durationS)?[{leg:{mode:q.mode},seconds:r.durationS}]:
   (x&&timeBreakdown(r,x)||averageSegments(r)).filter(p=>p.type!=='prewait');
 const gauge=element('span','mobile-gauge'),summary=element('span','mobile-chain');
 for(const p of parts){
   const mode=p.type==='station'?'walk':p.leg?.mode;
   const icon=()=>mode?modeIcon(mode==='shuttle'?'bus':mode):element('span','','◷');
   const label=mode==='bus'?[t('bus'),p.leg.label].filter(Boolean).join(' '):
     ['rail','shuttle'].includes(mode)?rideName(p.leg,q.lang,t):t(mode||({wait:'transferWait',transfer:'transferTime',other:'otherTime'}[p.type]));
   if(Number.isFinite(p.seconds)){
     const min=p.min??Math.ceil(p.seconds/60),seg=element('span','mobile-segment');
     seg.dataset.mode=mode||'wait';seg.style.flexGrow=String(p.seconds||1);
     seg.setAttribute('aria-label',label+' '+minutesText(min,t));
     seg.append(icon(),document.createTextNode(min?minutesText(min,t):t('underMinute')));gauge.append(seg);
   }
   if(p.leg&&p.type!=='station'||p.leg?.role==='transfer'&&p.type==='station'){
     if(summary.childNodes.length)summary.append(element('span','mobile-chain-arrow','→'));
     const name=element('span','mobile-chain-leg');name.append(icon(),document.createTextNode(label));summary.append(name);
   }
 }
 if(gauge.childNodes.length)box.append(gauge);
 if(summary.childNodes.length)box.append(summary);
 const facts=q.mode==='transit'?[info.fareText,info.childText,info.transfersText].filter(Boolean).join(' · '):info.cost;
 if(facts)box.append(element('small','mobile-trip-cost',facts));
 return box;
}
