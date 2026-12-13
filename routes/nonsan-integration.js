// The city extract is confined to the local review suite. Do not fetch it from Pages.
const checkpointPlan=import.meta.url.startsWith('file:')&&typeof document==='undefined'
  ?(await import('../.github/review/nonsan/nonsan-checkpoints.js')).checkpointPlan:()=>null;
import {terminalPlan,dayNote,nextBoarding} from './nonsan-day.js?v=tf1';
// Review builds only. No URL, localStorage or public runtime switch can enable provider mixing.
export const reviewIndependentLayers = false;

let loading;
export function loadNonsan(){
  if (!loading) loading = Promise.all([
    import('./nonsan-network.js?v=tf1'),
    import('./nonsan-transit.js?v=tf1'),
    fetch(new URL('./data/nonsan/catalog.json?v=ni1',import.meta.url)).then(r=>{
      if (!r.ok) throw Error('catalog unavailable');
      return r.json();
    })
  ]).then(([{createNetwork},{createNonsanPlanner},data])=>{
    if (data.cityCode !== '34060') throw Error('wrong catalog');
    const network=createNetwork(data);
    network.reviewCity=false;
    return {network,search:createNonsanPlanner(data,{network}),checked:data.checked,
      checkpoint:(pattern,instant,options)=>checkpointPlan(network,pattern,instant,options),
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
const timetableCopy={
  ko:['일요일','출발 시간표','기점 시각이며 중간 정류장의 승차시각은 미확인입니다.'],
  ja:['日曜','出発時刻表','始発地の時刻です。途中の停留所の乗車時刻は未確認です。'],
  en:['Sunday','Departures','Terminal times only. Boarding times at intermediate stops are unknown.']
};

export async function referenceForFailure(q,result,{signal,load=loadNonsan}={}){
  if(result?.ok||q.region!=='nonsan'||q.mode!=='transit'||q.via?.length||signal?.aborted||
     !['quota','visitor_quota','not_configured','provider_auth','no_route','unavailable','upstream','timeout','network'].includes(result?.reason))return null;
  try{
    const {network,search,checked}=await load();
    if(signal?.aborted)return null;
    const found=await search({...q,offline:true,twoChanges:true,referenceLimit:3},{signal});
    if(signal?.aborted||!found.reference?.length)return null;
    // Keep the reference display bounded even for a large city-centre intersection.
    const items=[];
    for(const candidate of found.reference){
      const rides=candidate.rides.map(leg=>{
        const plan=terminalPlan(network,leg.pattern,q.when&&q.timeMode==='depart'?q.when:q.departureTime,
          {stopId:leg.board,order:leg.from,alightId:leg.alight,to:leg.to,rules:q.rules,temporary:q.temporary});
        if(plan.status==='off'||plan.pastLast)return null;
        const windows=plan.status==='scheduled'?[{...plan.window,name:network.stops.get(plan.window.stopId).name}]:[];
        // A spatial candidate says nothing about reaching a terminal in time.
        plan.terminal=false;
        plan.next=null;
        const pass=checkpointPlan(network,leg.pattern,q.when&&q.timeMode==='depart'?q.when:q.departureTime,
          {stopId:leg.board,order:leg.from,temporary:q.temporary,rules:q.rules});
        return {...leg,plan,pass,board:network.stops.get(leg.board).name,alight:network.stops.get(leg.alight).name,windows};
      });
      if(rides.every(Boolean))items.push(rides);
      if(items.length===3)break;
    }
    return items.length?{items,checked}:null;
  }catch{return null;} // Keep the external failure notice and existing map links.
}

export function referencePanel({items,checked},lang){
  const words=copy[lang]||copy.ko,notes=timetableCopy[lang]||timetableCopy.ko;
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
      if(ride.pass){
        const note={ko:'통과 예정 · 승차 미확인',ja:'通過予定・乗車未確認',en:'Scheduled pass · boarding unconfirmed'};
        detail.append(el('small',ride.pass.passAt.slice(11,16)+' · '+note[lang]));
      }
      if(ride.plan?.page){
        const source=el('a',words[10]+' · '+({ko:'논산시청',ja:'論山市庁',en:'Nonsan City'})[lang]);
        source.href='https://www.nonsan.go.kr/kor/html/sub05/05070402'+String(ride.plan.page).padStart(2,'0')+'.html';
        source.target='_blank';source.rel='noopener noreferrer';detail.append(source);
      }
      for(const h of ride.windows){
        const time=h.first===h.last?h.first:words[5]+' '+h.first+'–'+h.last;
        const day=ride.plan.day.calendarDay==='sunday'?notes[0]:words[6+days.indexOf(h.day)];
        detail.append(el('small',[day,h.name,words[h.back?4:3],time].join(' · ')));
        if(ride.plan.complete){
          const active=ride.plan.departures.filter(d=>d.status==='scheduled');
          if(active.length>2){
            const clocks=el('details','');
            clocks.append(el('summary',h.name+' · '+notes[1]),el('small',active.map(d=>d.time).join(' · ')),el('small',notes[2]));
            detail.append(clocks);
          }
        }
      }
    }
    panel.append(detail);
  }
  const source=el('a',words[10]+' · TS-BIS · '+checked);
  source.href='https://www.tsbis.kr/';source.target='_blank';source.rel='noopener noreferrer';
  panel.append(source);
  return panel;
}
