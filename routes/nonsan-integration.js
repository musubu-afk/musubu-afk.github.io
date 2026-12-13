import {terminalPlan,dayNote,nextBoarding} from './nonsan-day.js';
// Review builds only. No URL, localStorage or public runtime switch can enable provider mixing.
export const reviewIndependentLayers = false;

let loading;
export function loadNonsan(){
  if (!loading) loading = Promise.all([
    import('./nonsan-network.js?v=ni2'),
    import('./nonsan-transit.js?v=ni2'),
    fetch(new URL('./data/nonsan/catalog.json?v=ni1',import.meta.url)).then(r=>{
      if (!r.ok) throw Error('catalog unavailable');
      return r.json();
    })
  ]).then(([{createNetwork},{createNonsanPlanner},data])=>{
    if (data.cityCode !== '34060') throw Error('wrong catalog');
    const network=createNetwork(data);
    return {network,search:createNonsanPlanner(data,{network}),checked:data.checked,
      boarding:(pattern,instant,options)=>nextBoarding(network,pattern,instant,options),
      departures:(pattern,instant,options)=>terminalPlan(network,pattern,instant,options)};
  }).catch(error=>{loading=null;throw error;});
  return loading;
}

// Never treat a translated label as an official alias. Require a unique forward
// sequence including the exact stop count and two independently close endpoints.
export function matchBus(network,bus,lang){
  if(!bus?.line || !Number.isInteger(bus.count) || bus.count<1) return null;
  function endpoint(xy,name){
    if(!Array.isArray(xy)||!Number.isFinite(xy[0])||!Number.isFinite(xy[1])||typeof name!=='string'||!name.trim())return null;
    const p={lng:xy[0],lat:xy[1]};
    if(lang==='ko'||/[가-힣]/u.test(name))return [{...p,name}];
    if(!['en','ja'].includes(lang))return null;
    const stops=network.nearby(p,45).filter(stop=>network.byLine(stop.id,bus.line));
    return stops.map(s=>({...p,id:s.id}));
  }
  const starts=endpoint(bus.board,bus.boardName),ends=endpoint(bus.alight,bus.alightName);
  if(!starts?.length||!ends?.length)return null;
  let result;
  for(const board of starts)for(const alight of ends){
    const pair=network.match({number:bus.line,routeId:bus.routeId,board,alight,count:bus.count});
    if(pair.reason==='ambiguous'||(pair.ok&&result))return null;
    if(pair.ok)result=pair;
  }
  if(!result)return null;
  const pattern=network.patterns.get(result.pattern);
  // A schedule dispute doesn't reverse an ordered segment. A disputed stop sequence does.
  if(pattern.orderReview)return null;
  const stops=pattern.stops.slice(result.from,result.to+1).map(id=>network.stops.get(id));
  if(stops.some(s=>!s))return null;
  return {...result,stops,provider:'ts-bis'};
}

const copy={
  ko:['노선 연결 후보 · 운행시각 미확인','주변 정류장 기준입니다. 도보 접근과 환승 가능 여부를 확인하세요.','환승','기점 출발','회차지 출발','첫차–막차','매일','평일','토요일','공휴일','노선 자료','순번'],
  ja:['路線候補・運行時刻未確認','周辺の停留所から検索しました。徒歩経路と乗り継ぎをご確認ください。','乗換','始発地発','折返し地点発','始発–最終','毎日','平日','土曜','祝日','路線資料','停留所順'],
  en:['Possible connections · times unverified','Nearby stops only. Check walking access and connections.','Change','Origin departures','Turnaround departures','First–last','Daily','Weekdays','Saturday','Holidays','Route data','Stop order']
};
const days=['매일','평일','토요일','공휴일'];

export async function referenceForFailure(q,result,{signal,load=loadNonsan}={}){
  if(result?.ok||q.region!=='nonsan'||q.mode!=='transit'||q.via?.length||signal?.aborted||
     !['quota','visitor_quota','not_configured','provider_auth','no_route','unavailable','upstream','timeout','network'].includes(result?.reason))return null;
  try{
    const {network,search,checked}=await load();
    if(signal?.aborted)return null;
    const found=await search({...q,offline:true,twoChanges:true},{signal});
    if(signal?.aborted||!found.reference?.length)return null;
    // Keep the reference display bounded even for a large city-centre intersection.
    const items=found.reference.slice(0,3).map(x=>x.rides.map(leg=>{
      const plan=terminalPlan(network,leg.pattern,q.when&&q.timeMode==='depart'?q.when:q.departureTime,
        {stopId:leg.board,order:leg.from});
      const windows=network.schedule.windows(leg.pattern).filter(h=>!(leg.number==='401'&&h.back)).map(h=>({...h,name:network.stops.get(h.stopId).name}));
      // A spatial candidate says nothing about reaching a terminal in time.
      plan.terminal=false;
      return {...leg,plan,board:network.stops.get(leg.board).name,alight:network.stops.get(leg.alight).name,windows};
    }));
    return {items,checked};
  }catch{return null;} // Keep the external failure notice and existing map links.
}

export function referencePanel({items,checked},lang){
  const words=copy[lang]||copy.ko;
  const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('section','');
  panel.className='nonsan-reference';
  panel.append(el('strong',words[0]),el('small',words[1]));
  for(const rides of items){
    const detail=el('details','');
    detail.append(el('summary',rides.map(r=>r.number+' · '+r.board+' → '+r.alight).join(' / '+words[2]+' / ')));
    for(const ride of rides){
      detail.append(el('strong',ride.number+' · '+words[11]+' '+(ride.from+1)+' → '+(ride.to+1)));
      if(ride.plan?.day)detail.append(el('small',dayNote(ride.plan,lang)));
      for(const h of ride.windows){
        const time=h.first===h.last?h.first:words[5]+' '+h.first+'–'+h.last;
        detail.append(el('small',[words[6+days.indexOf(h.day)],h.name,words[h.back?4:3],time].join(' · ')));
      }
    }
    panel.append(detail);
  }
  const source=el('a',words[10]+' · TS-BIS · '+checked);
  source.href='https://www.tsbis.kr/';source.target='_blank';source.rel='noopener noreferrer';
  panel.append(source);
  return panel;
}
