// Fukuoka bike routes: shared-bike rental estimate, route cautions and official service links.
// Route geometry, time and distance come only from ORS cycling-regular (travel-route Edge function).
import {fukuokaTaxiArea,insideRing} from './taxi-areas.js?v=fukuoka-access2';

// チャリチャリ (Charichari) official homepage fee table, first checked 2026-12-07 and rechecked 2026-12-08: ベーシック 6.5 円/分, 電動アシスト 20.5 円/分.
// The homepage and terms (第17条, revised 2024-07-26) publish no billing unit or rounding rule, so the estimate assumes
// every started minute is billed and rounds yen up: an upper estimate, never a quoted price.
export const charichari={
  standardYenPerMinute:6.5,electricYenPerMinute:20.5,checked:'2026-12-08',
  site:'https://charichari.bike/',map:'https://charichari.bike/map?region=FUK',terms:'https://charichari.bike/tos',
  // Fukuoka service area as listed on the homepage (展開エリア).
  areas:['福岡市','粕屋町','志免町','那珂川市','春日市','糸島市']
};
// Official traffic-rule sources, checked 2026-12-07.
export const bikeRuleSources=[
  {label:'警察庁 · 自転車は車のなかま',url:'https://www.npa.go.jp/bureau/traffic/bicycle/info.html'},
  {label:'NPA · Traffic (English)',url:'https://www.npa.go.jp/english/bureau/traffic/index.html'},
  {label:'福岡県警察 · 自転車指導啓発重点地区・路線',url:'https://www.police.pref.fukuoka.jp/kotsu/kotsukikaku/anzenkyoiku/jitenshajuutenntiku.html'}
];
const point=p=>[p?.lng,p?.lat];
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
// The estimate is shown only when both ends are inside the Fukuoka urban area outline (the city taxi block, which
// contains every listed service municipality). It is a screen for far trips (e.g. Yufuin), not the service boundary.
export function inRentalArea(q){
  return [q?.origin,q?.destination].every(p=>valid(p)&&insideRing(fukuokaTaxiArea,point(p)));
}
export function rentalEstimate(durationS){
  if(typeof durationS!=='number'||!Number.isFinite(durationS)||durationS<=0)return null;
  const minutes=Math.ceil(durationS/60);
  return {minutes,standard:Math.ceil(minutes*charichari.standardYenPerMinute),electric:Math.ceil(minutes*charichari.electricYenPerMinute)};
}
// Route cautions from the ORS extras summarised by the Edge function (metres). Order: strongest first.
// 'push': footway legs that ORS itself timed at walking speed (no bicycle permission in OSM).
export function bikeCautions(r){
  const b=r?.bike;if(!b)return [];
  const out=[];
  const add=(key,m)=>{if(typeof m==='number'&&m>=1)out.push({key,metres:m});};
  add('underground',b.undergroundM);add('steps',b.stepsM);
  // Footways ORS timed at riding speed (the rest of the footway total); push sections are listed on their own.
  const ridden=typeof b.pushM==='number'?b.footwayM-b.pushM:b.footwayM;add('footway',typeof b.pushM==='number'&&ridden<10?0:ridden); // under 10 m: step vs extras rounding
  add('push',b.pushM);add('stateRoad',b.stateRoadM);add('steep',b.steepM);
  if(r.legs?.some(l=>l.cautions?.includes('water')))out.push({key:'water',metres:null});
  return out;
}
export function metresText(m){return m>=1000?(m/1000).toFixed(1)+' km':Math.round(m)+' m';}
// Bicycle parking (駐輪場) per place: only facts from an official source. Ohori Park: the official access page lists
// car parking only. An empty entry is shown as "not confirmed", never as "none".
// city: Fukuoka City's official page on municipal bicycle parking (fees, link to the city parking map), for places
// inside Fukuoka City. It lists no lot at Ohori Park; it is shown as a general reference, not as a lot at the place.
// Rechecked 2026-12-08: the Ohori Park official access page still lists car parking only.
export const cityBicycleParking={url:'https://www.city.fukuoka.lg.jp/doro-gesuido/cycle/hp/parking.html',checked:'2026-12-08'};
export const bikeParking={
  'ceb3134d-f2f8-4203-b3ac-4df8a935edd0':{lots:[],source:'https://www.ohorikouen.jp/access/',checked:'2026-12-08',city:true}
};
// A bike route through an underground pedestrian way (OSM tunnel/layer, found by the Edge function) is never
// recommended: ORS ignores those tags, and riding there is not confirmed as allowed. Such routes are left out.
export const isUnderground=r=>typeof r?.bike?.undergroundM==='number'&&r.bike.undergroundM>0;
export function splitUnderground(options){
  const kept=options.filter(o=>!isUnderground(o)),excluded=options.filter(isUnderground);
  return {kept,excluded,names:[...new Set(excluded.flatMap(o=>o.bike.undergroundNames||[]))]};
}
