// 사용자 검수 1.1 · Project C (behind a flag, not published): Fukuoka bus reference from official open data.
// Data: 国土数値情報 バス停留所 P11 (2022年度, CC BY 4.0, 加工) — stop names, positions, operators and the names of the
// bus systems (系統) named at each stop, as of about August 2022. It has no timetable, no stop order, no direction and
// no route line. So this module never gives a bus time, never says a bus runs now, and never draws a line between
// stops: it only finds systems named at a stop near the start AND at a stop near the end (a direct-bus candidate in
// the 2022 data), with the real stop positions and straight-line distances, to be checked on the operator's timetable.
// Nishitetsu publishes no open GTFS (checked 2026-12-10); no private API or scraped feed is used.
import {metres} from './fukuoka-subway.js?v=dep8';

// Off unless the page URL carries ?busref=1 (development check). Not for visitors until the data is confirmed current.
export const BUS_REFERENCE_DEFAULT=false;
export function busReferenceOn(search=globalThis.location?.search||''){
  return BUS_REFERENCE_DEFAULT||new URLSearchParams(search).get('busref')==='1';
}
let pending;
export function loadBusStops(fetchImpl=globalThis.fetch){
  pending??=fetchImpl(new URL('./data/fukuoka-bus-stops-2022.json?v=bus22',import.meta.url)).then(r=>{if(!r.ok)throw new Error('bus '+r.status);return r.json();})
    .catch(e=>{pending=undefined;throw e;});
  return pending;
}
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
// Stops within max metres (straight line), nearest first.
export function stopsNear(data,p,max=500){
  if(!valid(p))return [];
  const out=[];for(const s of data.stops){const d=metres(p,s);if(d<=max)out.push({...s,d});}
  return out.sort((a,b)=>a.d-b.d);
}
// Direct candidates: a system named at a stop near the start and at a different stop near the end (≥ minApart m
// apart). One entry per stop pair (nearest pair first by total straight-line walk), with every shared system named.
// Nothing about order or direction is known: the entry says only that both stops list the system in 2022.
export function directCandidates(data,q,{max=500,minApart=300,limit=3}={}){
  const from=stopsNear(data,q?.origin,max),to=stopsNear(data,q?.destination,max);
  if(!from.length||!to.length)return [];
  const pairs=new Map();
  for(const a of from)for(const b of to){
    if(metres(a,b)<minApart)continue;
    // A name with an arrow (e.g. 「13・3［桧原営→博多駅］」) states one direction that cannot be checked here: left out.
    const shared=a.s.filter(id=>b.s.includes(id)&&!/→|←/.test(data.systems[id][1]));if(!shared.length)continue;
    const key=a.n+'|'+b.n,walk=a.d+b.d,cur=pairs.get(key);
    if(!cur||walk<cur.walk)pairs.set(key,{board:a,alight:b,walk,systems:shared.map(id=>({operator:data.systems[id][0],name:data.systems[id][1]}))});
  }
  // Keep the closest pair for each set of systems (the same system is usually named at several nearby stops).
  const seen=new Set(),out=[];
  for(const p of [...pairs.values()].sort((x,y)=>x.walk-y.walk)){
    const sig=p.systems.map(s=>s.operator+s.name).sort().join(',');if(seen.has(sig))continue;seen.add(sig);
    out.push({board:{name:p.board.n,lat:p.board.lat,lng:p.board.lng,metres:Math.round(p.board.d)},alight:{name:p.alight.n,lat:p.alight.lat,lng:p.alight.lng,metres:Math.round(p.alight.d)},
      operator:p.systems[0].operator,systems:p.systems.map(s=>s.name)});
    if(out.length>=limit)break;
  }
  return out;
}
export const busSource=data=>({label:data.source.label,url:data.source.url,asOf:data.source.asOf,licence:data.source.licence});
const OPERATOR={'西日本鉄道（株）':['니시테쓰','西鉄','Nishitetsu']};
export function operatorName(o,lang){const ix={ko:0,ja:1,en:2}[lang]??2;return OPERATOR[o]?.[ix]||o;}
