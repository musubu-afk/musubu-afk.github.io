// JR Kyushu and Nishitetsu stations near a Fukuoka trip's start and end (国土数値情報 N02, 加工). MUSUBU does not
// search their timetables or fares (no openly licensed data was confirmed): it only names the nearby stations and
// leaves the journey to Google Maps and the operators' official pages.
import {metres} from './fukuoka-subway.js?v=dep8';
import {railLine,railStation} from './transit-names.js?v=ux71';
let pending;
export function loadRail(fetchImpl=globalThis.fetch){
  pending??=fetchImpl(new URL('./data/fukuoka-rail-stations.json?v=air1',import.meta.url)).then(r=>{if(!r.ok)throw new Error('rail '+r.status);return r.json();})
    .catch(e=>{pending=undefined;throw e;});
  return pending;
}
// The nearest station of each operator within `max` metres (straight line), nearest first.
export function nearestRail(data,point,max=1000){
  if(!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lng))return [];
  const best=new Map();
  for(const s of data.stations){const d=metres(point,s);if(d<=max&&!(best.get(s.operator)?.d<=d))best.set(s.operator,{...s,d});}
  return [...best.values()].sort((a,b)=>a.d-b.d);
}
const OPERATOR={ko:{'JR九州':'JR 규슈','西鉄':'니시테쓰'},ja:{'JR九州':'JR九州','西鉄':'西鉄'},en:{'JR九州':'JR Kyushu','西鉄':'Nishitetsu'}};
// Parts for the station card: operator, official station and line names, straight-line metres (rounded to 10 m).
export function railParts(s,lang){
  return {operator:(OPERATOR[lang]||OPERATOR.ja)[s.operator]||s.operator,station:railStation(s,lang),
    lines:s.lines.map(l=>railLine(l,lang)).join(' · '),metres:Math.round(s.d/10)*10};
}
export function railText(s,lang){
  const p=railParts(s,lang);
  return p.operator+' '+p.station+' ('+p.lines+') · '+(lang==='ko'?'직선 약 '+p.metres+' m':lang==='en'?'about '+p.metres+' m in a straight line':'直線約'+p.metres+'m');
}
export function railHint(data,q){
  const from=nearestRail(data,q.origin),to=nearestRail(data,q.destination);
  return from.length||to.length?{from,to}:null;
}
