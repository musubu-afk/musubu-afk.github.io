// 9단계: the time part of a transit card, shared by the result list, the full-screen list and the detail card.
// Everything is computed from stored times and the clock (no request). One page clock (15 s) repaints every card,
// so all routes count down together and a route whose planned start has passed is marked at the same moment.
import {journeyTimes,timeLabel,timeSegments,minutesText} from './summary.js?v=t9';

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
export function cardTimes(r,q,t,now=Date.now(),info={}){
  const x=journeyTimes(r,q,now);
  if(!x)return null;
  const at=v=>timeLabel(v,q,t,now);
  if(x.missed){
    return {x,missed:true,headline:t('needsUpdate'),arrive:'',split:'',facts:[info.transfersText].filter(Boolean),start:'',
      // Timetable routes are planned again in the browser (next train shown); provider routes need a new search.
      warn:t('missedRoute').replace('{a}',at(x.boardAt||x.leaveAt))+(r.provider==='fukuoka-subway'?'':' · '+t('missedUnknown'))};
  }
  const facts=[];
  if(info.walkText)facts.push(info.walkText);
  // Waiting = the whole time not moving: before leaving plus on the way (platform, transfers). total = moving + waiting.
  const waitMin=x.totalMin-x.moveMin;
  if(waitMin>0)facts.push(t('waitShort')+' '+minutesText(waitMin,t));
  if(info.transfersText)facts.push(info.transfersText);
  const first=x.first;
  let start;
  if(first?.mode==='shuttle'&&first.interval)start=t('shuttleFirst').replace('{a}',at(first.departAt));
  else start=t('startAt').replace('{a}',at(x.leaveAt))+(x.boardAt?' · '+t('boardAt').replace('{a}',at(x.boardAt)).replace('{m}',rideWord(first,t)):'');
  return {x,missed:false,headline:t('journeyTotal')+' '+minutesText(x.totalMin,t),arrive:t('arriveAt').replace('{a}',at(x.arriveAt)),
    split:x.preWaitMin>0?t('preWait')+' '+minutesText(x.preWaitMin,t)+' · '+t('routeTime')+' '+minutesText(x.routeMin,t):'',facts,start,warn:''};
}

// Time gauge: real proportions only (pre-departure wait, each leg, waits before rides). Each part has a text label
// (shown when wide enough, always in the title), so colour is never the only cue. Hidden from screen readers: the
// same facts are in the text lines.
export function gauge(r,x,t,format){
  const parts=timeSegments(r,x);
  if(!parts?.length)return null;
  const strip=el('span',null,'journey-gauge');strip.setAttribute('aria-hidden','true');
  const total=parts.reduce((n,p)=>n+p.seconds,0);
  for(const p of parts){
    const kind=p.type==='leg'?(p.leg.mode==='rail'&&Array.isArray(p.leg.lines)?'subway':p.leg.mode):p.type;
    const name=p.type==='prewait'?t('preWait'):p.type==='wait'?t('transferWait'):t(kind==='subway'?'ride_subway':p.leg.mode);
    const share=p.seconds/total,seg=el('span',share>=0.14?format(p.seconds):'');
    seg.dataset.mode=kind;seg.title=name+' '+format(p.seconds);seg.style.flexGrow=String(p.seconds);
    strip.append(seg);
  }
  return strip;
}

// Fill (or refill) a card's time area. The element keeps its place; only its children change.
export function paintTimes(box,r,q,t,now,info,{extra=null,gauge:withGauge=false}={}){
  const c=cardTimes(r,q,t,now,info);
  box.replaceChildren();
  if(!c)return null;
  box.dataset.state=c.missed?'missed':'ok';
  const head=el('span',null,'journey-time-head');
  head.append(el('strong',c.headline,'journey-time-total'));
  if(info.fareText)head.append(el('span',info.fareText,'journey-time-fare'));
  if(info.childText)head.append(el('span',info.childText,'journey-time-child'));
  box.append(head);
  if(c.arrive)box.append(el('span',c.arrive,'journey-time-arrive'));
  if(c.split)box.append(el('small',c.split,'journey-time-split'));
  if(c.facts.length)box.append(el('small',c.facts.join(' · '),'journey-time-facts'));
  if(withGauge&&!c.missed){const g=gauge(r,c.x,t,s=>minutesText(Math.max(1,Math.round(s/60)),t));if(g)box.append(g);}
  if(c.warn)box.append(el('small','⚠ '+c.warn,'journey-time-warn'));
  if(extra)box.append(...extra(c));
  if(c.start)box.append(el('small',c.start,'journey-time-start'));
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
