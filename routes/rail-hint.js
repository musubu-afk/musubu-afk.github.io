// JR Kyushu and Nishitetsu stations near a Fukuoka trip's start and end (国土数値情報 N02, 加工). MUSUBU does not
// search their timetables or fares (no openly licensed data was confirmed): it only names the nearby stations and
// leaves the journey to Google Maps and the operators' official pages.
import {metres} from './fukuoka-subway.js?v=air1';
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
const OPERATOR={ko:{'JR九州':'JR 규슈','西鉄':'니시테츠'},ja:{'JR九州':'JR九州','西鉄':'西鉄'},en:{'JR九州':'JR Kyushu','西鉄':'Nishitetsu'}};
export function railText(s,lang){
  const op=(OPERATOR[lang]||OPERATOR.ja)[s.operator]||s.operator;
  const name=s.name.endsWith('駅')?s.name:s.name+'駅';
  const m=Math.round(s.d/10)*10;
  return op+' '+name+' ('+s.lines.join('・')+') · '+(lang==='ko'?'직선 약 '+m+' m':lang==='en'?'about '+m+' m in a straight line':'直線約'+m+'m');
}
export function railHint(data,q){
  const from=nearestRail(data,q.origin),to=nearestRail(data,q.destination);
  return from.length||to.length?{from,to}:null;
}
