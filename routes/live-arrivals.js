import {serviceTime} from './route-map-style.js?v=journey-detail2';
import {busQuery} from './stops.js?v=journey-detail2';

const copy={
  ko:['출발 예정','내일','분 후 도착','개 정류장 전','실시간 도착정보 확인 불가'],
  ja:['出発予定','明日','分後に到着','停留所手前','リアルタイム情報を確認できません'],
  en:['scheduled departure','Tomorrow',' min until arrival',' stops away','Live arrivals unavailable']
};
const day=(time,region)=>new Intl.DateTimeFormat('sv-SE',{timeZone:region==='nonsan'?'Asia/Seoul':'Asia/Tokyo',dateStyle:'short'}).format(time);
export function scheduled(leg,q,now=Date.now()){
  const date=Date.parse(leg.departAt);if(!Number.isFinite(date))return '';
  const words=copy[q.lang]||copy.en;
  const tomorrow=day(date,q.region)===day(now+86400000,q.region);
  const stamp=tomorrow?new Intl.DateTimeFormat(q.lang,{timeZone:q.region==='nonsan'?'Asia/Seoul':'Asia/Tokyo',hour:'2-digit',minute:'2-digit'}).format(date):serviceTime(leg.departAt,q);
  return [tomorrow?words[1]:'',stamp,words[0]].filter(Boolean).join(' ');
}
export function recommendedOrder(routes,q){
  if(q.mode!=='transit')return routes;
  const now=Date.parse(q.departureTime);
  function arrival(r){
    const legs=r.legs||[],first=legs.findIndex(l=>l.mode!=='walk');
    if(first<0)return Number.isFinite(r.travelDurationS)?now+r.travelDurationS*1000:Infinity;
    const board=Date.parse(legs[first].departAt),walk=legs.slice(0,first).reduce((n,l)=>n+(l.durationS??0),0);
    if(Number.isFinite(board)&&board+60000<now+walk*1000)return Infinity;
    const last=legs.findLastIndex(l=>l.mode!=='walk'),end=Date.parse(legs[last].arriveAt);
    if(Number.isFinite(end))return end+legs.slice(last+1).reduce((n,l)=>n+(l.durationS??0)*1000,0);
    return Number.isFinite(r.durationS)?now+r.durationS*1000:Infinity;
  }
  return [...routes].sort((a,b)=>arrival(a)-arrival(b));
}
export function trackArrivals(entries,q,cache){
  const controller=new AbortController(),words=copy[q.lang]||copy.en;
  let timer;
  async function refresh(){
    if(document.hidden||controller.signal.aborted)return;
    for(const {leg,element} of entries){
      if(controller.signal.aborted||document.hidden)return;
      const fallback=scheduled(leg,q)||words[4],bus=busQuery(leg);
      const date=Date.parse(leg.departAt);
      const supported=q.region==='nonsan'&&leg.mode==='bus'&&bus.line&&bus.board&&bus.alight;
      if(!supported||Number.isFinite(date)&&day(date,q.region)!==day(Date.now(),q.region)){element.textContent=fallback;continue;}
      const id=JSON.stringify(bus);let cached=cache.get(id);
      if(!cached||cached.until<=Date.now()){
        const {data}=await window.MUSUBU_ACCOUNT.db.functions.invoke('travel-route',{body:{operation:'bus-arrivals',region:q.region,bus},signal:controller.signal}).catch(()=>({}));
        if(controller.signal.aborted)return;
        cached={data,until:Date.now()+(data?.reason==='provider_auth'?300000:90000)};cache.set(id,cached);
      }
      const eta=cached.data?.arrivals?.filter(a=>Number.isFinite(a.seconds)).sort((a,b)=>a.seconds-b.seconds)[0];
      const remaining=eta?eta.seconds-(Date.now()-Date.parse(cached.data.queriedAt))/1000:NaN;
      element.textContent=remaining>=0?[Math.ceil(remaining/60)+words[2],String(eta.remainingStops??'').match(/^\d+$/)?eta.remainingStops+words[3]:''].filter(Boolean).join(' · '):fallback;
      element.dataset.live=String(remaining>=0);
      if(remaining>=0){
        const source=element.closest('.travel-card')?.querySelector('.journey-source-body');
        if(source&&!source.querySelector('[data-arrival-source]')){
          const link=document.createElement('a');link.href='https://www.data.go.kr/data/15098530/openapi.do';link.textContent='TAGO';link.target='_blank';link.rel='noopener noreferrer';link.dataset.arrivalSource='';source.append(' · ',link);
        }
      }
      element.dispatchEvent(new Event('arrival-update'));
    }
  }
  let busy=false;
  async function tick(){if(busy||controller.signal.aborted)return;busy=true;clearTimeout(timer);try{await refresh();}finally{busy=false;if(!controller.signal.aborted)timer=setTimeout(tick,90000);}}
  document.addEventListener('visibilitychange',tick,{signal:controller.signal});tick();
  return ()=>{controller.abort();clearTimeout(timer);};
}
