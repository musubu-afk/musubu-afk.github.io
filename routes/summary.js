import {estimates} from './estimates.js?v=fukuoka-access2';
import {rentalEstimate,inRentalArea} from './bike.js?v=opt5';
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
export function timeText(seconds,t){if(!number(seconds))return '—';const minutes=Math.ceil(seconds/60);return minutes<60?minutes+t('minute'):Math.floor(minutes/60)+t('hour')+(minutes%60?' '+minutes%60+t('minute'):'');}
export function distanceText(m,lang){return number(m)?new Intl.NumberFormat(lang,{minimumFractionDigits:1,maximumFractionDigits:1}).format(m/1000)+' km':'—';}
const travelModes = new Set(['walk', 'bus', 'rail', 'transit', 'shuttle']);
export function transitTravelSeconds(legs) {
  const movement = legs?.filter(leg => travelModes.has(leg.mode));
  if (!movement?.length || movement.some(leg => !number(leg.durationS))) return null;
  return movement.reduce((seconds, leg) => seconds + leg.durationS, 0);
}
// Yen is written the same way in every language: ¥1,030 (no JP¥ in Korean, no full-width ￥ in Japanese).
export function moneyText(amount,currency,lang){
  if(currency==='JPY')return '¥'+new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(amount);
  return new Intl.NumberFormat(lang,{style:'currency',currency}).format(amount);
}
// NAVITIME gives one total average time per route plus per-step times. The steps can add up to less than the total.
// Gaps come only from NAVITIME data: a step's transfer_seconds, or the time between one step's end and the next
// step's start (from_time/to_time). Whatever is still unexplained is shown as "other", never as waiting.
export function averageSegments(r){
  const legs=r.legs||[],out=[];
  if(r.timing!=='average'||!legs.length)return legs.map(leg=>({type:'leg',leg,seconds:leg.durationS}));
  const at=v=>typeof v==='string'?Date.parse(v):NaN;
  const timed=legs.every(l=>Number.isFinite(at(l.startAt))&&Number.isFinite(at(l.endAt)));
  let known=0;
  for(const [i,leg] of legs.entries()){
    out.push({type:'leg',leg,seconds:leg.durationS});known+=number(leg.durationS)?leg.durationS:0;
    const next=legs[i+1];if(!next)continue;
    const transfer=number(leg.transferS)?leg.transferS:0;
    const gap=timed?(at(next.startAt)-at(leg.endAt))/1000:transfer;
    // The transfer part is at most NAVITIME's transfer_seconds; the rest of the gap stays "other".
    const shown=Math.min(transfer,Math.max(0,gap));
    if(shown>=60){out.push({type:'transfer',seconds:shown});known+=shown;}
    if(gap-shown>=60){out.push({type:'other',seconds:gap-shown});known+=gap-shown;}
  }
  const rest=number(r.durationS)?r.durationS-known:0;
  if(rest>=60)out.push({type:'other',seconds:rest});
  return out;
}
export function routeInfo(r,q,t){
  r={...r,...estimates(q,r)};
  const legs=r.legs||[],cost=[],roads=[],names=new Set();
  function money(label,amount,currency){if(!number(amount)||!currency)return;try{cost.push(t(label)+' '+moneyText(amount,currency,q.lang));}catch{}}
  const currency=r.currency||(q.country==='JP'?'JPY':'KRW');
  if(q.mode==='car'){money('taxiEstimate',r.taxiFare,currency);money('toll',r.tollFare,currency);
    // usesTolls comes from the routing provider: true = toll road on the route, false = none, null/absent = unknown.
    // The amount is not known, so it is never added to the taxi or fuel estimate. Shown for Fukuoka only.
    if(r.usesTolls===true&&!number(r.tollFare)&&q.country==='JP')cost.push(t('tollUnknown'));
    money('fuelEstimate',r.fuelCost,currency);}
  // Shared-bike rental estimate: its own item, never mixed with taxi or fuel estimates. Yen, upper estimate.
  if(q.mode==='bike'&&q.country==='JP'&&inRentalArea(q)){const fee=rentalEstimate(r.durationS);if(fee)cost.push(t('rentalEstimate')+' '+t('bikeStandard')+' '+moneyText(fee.standard,'JPY',q.lang)+' · '+t('bikeElectric')+' '+moneyText(fee.electric,'JPY',q.lang));}
  if(q.mode==='transit'&&r.provider==='fukuoka-subway'){money('subwayFare',r.fare,currency);if(number(r.childFare))cost.push(t('childFare')+' '+moneyText(r.childFare,currency,q.lang));}
  else if(q.mode==='transit'){money('fare',r.fare,currency);}
  if(q.mode==='transit'){if(r.fareIncludesCharge===true&&number(r.fare))cost.push(t('fareCharge'));if(number(r.transfers)&&r.walkOnly!==true)cost.push(t('transfers')+' '+r.transfers+t('times'));const walks=legs.filter(l=>l.mode==='walk');if(walks.length&&walks.every(l=>number(l.durationS)))cost.push(t('walk')+' '+timeText(walks.reduce((a,l)=>a+(number(l.walkS)?l.walkS:l.durationS),0),t));}
  if(q.mode==='transit')for(const l of legs){const name=[t(l.mode),l.label?.split(/[（(]/)[0].trim()].filter(Boolean).join(' ');if(roads.at(-1)!==name)roads.push(name);}
  else if(r.provider==='fossgis')for(const l of legs){if(l.label&&!names.has(l.label)){names.add(l.label);roads.push(l.label);}}
  const routeText=roads.slice(0,5).join(' → ')+(roads.length>5?' …':'');
  const duration = q.mode === "transit" ? r.travelDurationS : r.durationS;
  const timeNote = q.mode === "transit" && number(duration) ? t(r.timing === "average" ? "averageTotal" : "excludesWait") : "";
  return {time:timeText(duration,t),timeNote,distance:distanceText(r.distanceM,q.lang),cost:cost.join(' · '),routeText};
}
export function routeBadges(routes,index,t){const r=routes[index];return [index===0?t('primaryRoute'):null,...['durationS','distanceM','transfers'].flatMap((key,i)=>routes.length>1&&number(r[key])&&r[key]===Math.min(...routes.map(x=>number(x[key])?x[key]:Infinity))?[t(['fast','short','few'][i])]:[])].filter(Boolean);}
export function sortedIndices(routes,key){return routes.map((r,i)=>i).sort((a,b)=>{const x=routes[a][key],y=routes[b][key];return (number(x)?x:Infinity)-(number(y)?y:Infinity)||a-b;});}
