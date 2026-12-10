// 9단계: the time part of a transit card, shared by the result list, the full-screen list and the detail card.
// Everything is computed from stored times and the clock (no request). One page clock (15 s) repaints every card,
// so all routes count down together and a route whose planned start has passed is marked at the same moment.
import {journeyTimes,timeLabel,timeBreakdown,minutesText,tripTransfers} from './summary.js?v=u11';
import {rideName} from './transit-names.js?v=u1';
import {modeIcon} from './mode-icons.js?v=bike2';

function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}

// The word for the first ride: "버스", "지하철", "셔틀버스", "열차".
export function rideWord(leg,t){
  if(!leg)return t('ride_transit');
  if(leg.mode==='shuttle')return t('ride_shuttle');
  if(leg.mode==='rail'&&Array.isArray(leg.lines))return t('ride_subway');
  return t(leg.mode==='bus'?'ride_bus':leg.mode==='rail'?'ride_rail':'ride_transit');
}

// Text of the time lines of a card (no DOM): headline, arrival, the pre-departure split, facts, start.
// info: routeInfo() of the same route (fare, walk, transfers).
// 9.1단계: the same facts are also given in reading order for the card layout:
//   level 1  headline (total) · fare · arrive
//   level 2  ride (main vehicles · boarding time · minutes left) · startLine (set off · transfers)
//   level 3  detail (route time · wait before leaving · walking · distance)
// longWait: the wait before leaving is longer than an hour and longer than the trip itself.
export function cardTimes(r,q,t,now=Date.now(),info={}){
  const x=journeyTimes(r,q,now);
  if(!x)return null;
  const at=v=>timeLabel(v,q,t,now);
  if(x.missed){
    return {x,missed:true,headline:t('needsUpdate'),arrive:'',split:'',facts:[info.transfersText].filter(Boolean),start:'',ride:'',startLine:'',detail:'',longWait:'',
      // Timetable routes are planned again in the browser (next train shown); provider routes need a new search.
      warn:t('missedRoute').replace('{a}',at(x.boardAt||x.leaveAt))+(r.provider==='fukuoka-subway'?'':' · '+t('missedUnknown'))};
  }
  const facts=[];
  if(info.walkText)facts.push(info.walkText);
  // Waiting = the whole time not moving: before leaving plus on the way (platform, transfers). total = moving + waiting.
  const waitMin=x.totalMin-x.moveMin;
  if(waitMin>0)facts.push(t('waitShort')+' '+minutesText(waitMin,t));
  if(info.transfersText)facts.push(info.transfersText);
  const first=x.first,interval=first?.mode==='shuttle'&&first.interval;
  let start;
  if(interval)start=t('shuttleFirst').replace('{a}',at(first.departAt));
  else start=t('startAt').replace('{a}',at(x.leaveAt))+(x.boardAt?' · '+t('boardAt').replace('{a}',at(x.boardAt)).replace('{m}',rideWord(first,t)):'');
  // Level 2: which vehicles (names in order, a repeated name once), when to board and how long until then.
  const names=[];for(const l of (r.legs||[]).filter(l=>l.mode!=='walk')){const n=rideName(l,q.lang,t);if(n&&names.at(-1)!==n)names.push(n);}
  const left=x.boardAt?Math.floor((Date.parse(x.boardAt)-now)/60000):NaN;
  const soon=Number.isFinite(left)&&left<90?(left>=1?t('inMinutesShort').replace('{n}',left):left>=0?t('withinMinuteShort'):''):'';
  const rideParts=[names.slice(0,3).join(' → ')+(names.length>3?' …':''),interval?'':x.boardAt?t('boardAtShort').replace('{a}',at(x.boardAt)):'',interval?'':soon].filter(Boolean),ride=rideParts.join(' · ');
  const n=tripTransfers(r);
  const transfers=n===0?t('noTransfer'):Number.isInteger(n)?info.transfersText||t('transfers')+' '+n+t('times'):'';
  const startLine=[interval?t('shuttleFirst').replace('{a}',at(first.departAt)):t('startAt').replace('{a}',at(x.leaveAt)),transfers].filter(Boolean).join(' · ');
  const detailParts=[t('routeTime')+' '+minutesText(x.routeMin,t),x.preWaitMin>0?t('preWait')+' '+minutesText(x.preWaitMin,t):'',info.walkText,info.distance].filter(Boolean),detail=detailParts.join(' · ');
  const longWait=x.preWaitMin>=60&&x.preWaitMin>x.routeMin?t('longWait').replace('{w}',minutesText(x.preWaitMin,t)).replace('{r}',minutesText(x.routeMin,t)).replace('{a}',at(x.leaveAt)):'';
  return {x,missed:false,headline:t('journeyTotal')+' '+minutesText(x.totalMin,t),arrive:t('arriveAt').replace('{a}',at(x.arriveAt)),
    split:x.preWaitMin>0?t('preWait')+' '+minutesText(x.preWaitMin,t)+' · '+t('routeTime')+' '+minutesText(x.routeMin,t):'',facts,start,warn:'',
    ride,rideParts,startLine,detail,detailParts,longWait};
}

const SVG='http://www.w3.org/2000/svg';
// Clock face for waiting parts of the gauge (before leaving, at a stop or platform).
function waitIcon(){const svg=document.createElementNS(SVG,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','travel-mode-icon');
  const p=document.createElementNS(SVG,'path');p.setAttribute('d','M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3.5 2');p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','2');p.setAttribute('stroke-linecap','round');svg.append(p);return svg;}
export function gaugeKind(p){return p.type==='leg'?(p.leg.mode==='rail'&&Array.isArray(p.leg.lines)?'subway':p.leg.mode):p.type;}
// Time gauge (1.1): real proportions only, from timeBreakdown() — the wait before leaving, street walks, the time
// between street and platform ("역 이동", an estimate), waits before rides and each ride. Wide parts carry an icon and
// their minutes; below the bar a legend names every part in the same order with the same minutes, so narrow parts are
// never unexplained. The minutes add up to the total on the card. When the wait before leaving is most of the total
// (a bus tomorrow morning), the bar shows the route alone and the wait stands before it as a chip; no part is resized.
const partName=(p,t)=>p.type==='prewait'?t('preWait'):p.type==='wait'?t('transferWait'):p.type==='station'?t('stationMove'):t(p.kind==='subway'?'ride_subway':p.leg.mode);
const partIcon=p=>p.type==='leg'?modeIcon(p.kind==='subway'||p.kind==='rail'?'rail':p.kind==='shuttle'?'bus':p.leg.mode):p.type==='station'?modeIcon('walk'):waitIcon();
export function gaugeParts(r,x){return timeBreakdown(r,x);}
export function gauge(r,x,t){
  const parts=timeBreakdown(r,x);
  if(!parts?.length)return null;
  const mins=m=>m>0?minutesText(m,t):t('underMinute');
  const all=parts.reduce((n,p)=>n+p.seconds,0);
  const pre=parts[0]?.type==='prewait'?parts[0]:null,split=pre&&pre.seconds/all>0.5;
  const shown=split?parts.slice(1):parts;
  const box=el('span',null,'journey-gauge-box');
  const wrap=el('span',null,'journey-gauge-wrap');wrap.setAttribute('aria-hidden','true');
  if(split){const chip=el('span',null,'journey-gauge-skip');chip.append(waitIcon(),el('span',mins(pre.min)));chip.title=t('preWait')+' '+mins(pre.min);wrap.append(chip);wrap.dataset.split='true';}
  const strip=el('span',null,'journey-gauge');
  const total=shown.reduce((n,p)=>n+p.seconds,0);
  for(const p of shown){
    const share=p.seconds/total,seg=el('span');
    // Icon from 7 % of the bar, icon and minutes from 16 %; every part is also named in the legend below.
    if(share>=0.07)seg.append(partIcon(p));
    if(share>=0.16)seg.append(el('span',mins(p.min)));
    seg.dataset.mode=p.type==='leg'?p.kind:p.type;seg.title=partName(p,t)+' '+mins(p.min);seg.style.flexGrow=String(p.seconds);
    strip.append(seg);
  }
  wrap.append(strip);
  // Legend: the same parts in order (screen readers read this, not the bar).
  const legend=el('span',null,'journey-gauge-legend');
  parts.forEach((p,i)=>{const item=el('span',null,'journey-gauge-key');item.dataset.mode=p.type==='leg'?p.kind:p.type;
    const dot=el('i');dot.setAttribute('aria-hidden','true');item.append(dot,el('span',partName(p,t)+' '+mins(p.min)));
    if(p.type==='station')item.title=t('stationMoveHint');legend.append(item);});
  box.append(wrap,legend);
  return box;
}

// Fill (or refill) a card's time area. The element keeps its place; only its children change.
export function paintTimes(box,r,q,t,now,info,{extra=null,gauge:withGauge=false}={}){
  const c=cardTimes(r,q,t,now,info);
  box.replaceChildren();
  if(!c)return null;
  box.dataset.state=c.missed?'missed':c.longWait?'long':'ok';
  const head=el('span',null,'journey-time-head'),main=el('span',null,'journey-time-headline');
  main.append(el('strong',c.headline,'journey-time-total'));
  if(c.arrive)main.append(el('span',c.arrive,'journey-time-arrive'));
  head.append(main);
  if(info.fareText||info.childText){const price=el('span',null,'journey-time-price');if(info.fareText)price.append(el('span',info.fareText,'journey-time-fare'));if(info.childText)price.append(el('span',info.childText,'journey-time-child'));head.append(price);}
  box.append(head);
  if(c.longWait)box.append(el('small',c.longWait,'journey-time-long'));
  let drawn=null;if(withGauge&&!c.missed){drawn=gauge(r,c.x,t);if(drawn)box.append(drawn);}
  // Parts are kept whole when a line wraps ("18:56 탑승 예정" never splits); the separators may break.
  const joined=(tag,parts,cls)=>{const n=el(tag,null,cls);parts.forEach((p,i)=>{if(i)n.append(' · ');n.append(el('span',p,String(p).length<=18?'journey-nowrap':null));});return n;};
  // 1.1: with a gauge the legend already gives route time, waits and walking; the long text line is only a fallback.
  if(c.detail&&!c.missed&&!drawn)box.append(joined('small',c.detailParts,'journey-time-split'));
  if(c.ride){const ride=el('span',null,'journey-time-ride');const first=c.x.first;ride.append(modeIcon(first?.mode==='rail'?'rail':'bus'),joined('span',c.rideParts));box.append(ride);}
  if(c.warn)box.append(el('small','⚠ '+c.warn,'journey-time-warn'));
  if(extra)box.append(...extra(c));
  if(c.startLine)box.append(el('small',c.startLine,'journey-time-start'));
  return c;
}

// One clock per planner: every 15 s on the quarter minute while the page is visible, at once when it becomes visible.
export function createClock(){
  const jobs=new Set(),ac=new AbortController();let timer=null;
  const run=()=>{const now=Date.now();for(const job of [...jobs]){try{job(now);}catch{}}};
  function tick(){clearTimeout(timer);timer=null;if(!jobs.size)return;if(!document.hidden)run();timer=setTimeout(tick,15000-Date.now()%15000);}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&jobs.size)run();},{signal:ac.signal});
  return {
    add(job){jobs.add(job);if(!timer)timer=setTimeout(tick,15000-Date.now()%15000);return ()=>jobs.delete(job);},
    clear(){jobs.clear();clearTimeout(timer);timer=null;},
    stop(){this.clear();ac.abort();},
    get size(){return jobs.size;}
  };
}

// The same trip (same stations, lines and shuttle) leaving from now, planned in the browser from the official
// timetable. Walking times are the ones of the shown route (no routing request); nothing is changed silently: the
// caller shows the result as a suggestion next to the "recalculate" button.
export function routeShape(r){
  return (r.legs||[]).filter(l=>l.mode!=='walk').map(l=>l.mode==='shuttle'?'shuttle:'+l.from:l.mode+':'+(l.boardStation??l.board)+'>'+(l.alightStation??l.alight)).join('|');
}
export function reuseWalks(r){
  const near=(a,b)=>a&&b&&Math.abs(a.lat-b.lat)<5e-5&&Math.abs(a.lng-b.lng)<5e-5;
  const walks=(r.legs||[]).filter(l=>l.mode==='walk'&&(l.role==='access'||l.role==='egress')&&Array.isArray(l.geometry)&&l.geometry.length>=2&&Number.isFinite(l.walkS));
  return async w=>{
    const hit=walks.find(l=>l.role==='access'?near(w.destination,l.walkTo):near(w.origin,l.walkFrom));
    return hit?{ok:true,provider:'ors',durationS:hit.walkS,distanceM:hit.distanceM,geometry:hit.geometry}:null;
  };
}
export async function nextSameRoute(r,q,now,plan){
  const shape=routeShape(r);
  const again=await plan({...q,departureTime:new Date(now+90000).toISOString()},{walk:reuseWalks(r),gap:0});
  if(!again?.ok)return null;
  return [again,...(again.alternatives||[])].find(o=>routeShape(o)===shape)||null;
}
