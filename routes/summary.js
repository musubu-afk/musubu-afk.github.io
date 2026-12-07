import {estimates} from './estimates.js?v=fukuoka-access2';
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
export function timeText(seconds,t){if(!number(seconds))return '—';const minutes=Math.ceil(seconds/60);return minutes<60?minutes+t('minute'):Math.floor(minutes/60)+t('hour')+(minutes%60?' '+minutes%60+t('minute'):'');}
export function distanceText(m,lang){return number(m)?new Intl.NumberFormat(lang,{minimumFractionDigits:1,maximumFractionDigits:1}).format(m/1000)+' km':'—';}
const travelModes = new Set(['walk', 'bus', 'rail', 'transit']);
export function transitTravelSeconds(legs) {
  const movement = legs?.filter(leg => travelModes.has(leg.mode));
  if (!movement?.length || movement.some(leg => !number(leg.durationS))) return null;
  return movement.reduce((seconds, leg) => seconds + leg.durationS, 0);
}
export function routeInfo(r,q,t){
  r={...r,...estimates(q,r)};
  const legs=r.legs||[],cost=[],roads=[],names=new Set();
  function money(label,amount,currency){if(!number(amount)||!currency)return;try{cost.push(t(label)+' '+new Intl.NumberFormat(q.lang,{style:'currency',currency}).format(amount));}catch{}}
  const currency=r.currency||(q.country==='JP'?'JPY':'KRW');
  if(q.mode==='car'){money('taxiEstimate',r.taxiFare,currency);money('toll',r.tollFare,currency);
    // usesTolls comes from the routing provider: true = toll road on the route, false = none, null/absent = unknown.
    // The amount is not known, so it is never added to the taxi or fuel estimate. Shown for Fukuoka only.
    if(r.usesTolls===true&&!number(r.tollFare)&&q.country==='JP')cost.push(t('tollUnknown'));
    money('fuelEstimate',r.fuelCost,currency);}
  if(q.mode==='transit'){money('fare',r.fare,currency);if(r.fareIncludesCharge===true&&number(r.fare))cost.push(t('fareCharge'));if(number(r.transfers))cost.push(t('transfers')+' '+r.transfers+t('times'));const walks=legs.filter(l=>l.mode==='walk');if(walks.length&&walks.every(l=>number(l.durationS)))cost.push(t('walk')+' '+timeText(walks.reduce((a,l)=>a+l.durationS,0),t));}
  if(q.mode==='transit')for(const l of legs){const name=[t(l.mode),l.label?.split(/[（(]/)[0].trim()].filter(Boolean).join(' ');if(roads.at(-1)!==name)roads.push(name);}
  else if(r.provider==='fossgis')for(const l of legs){if(l.label&&!names.has(l.label)){names.add(l.label);roads.push(l.label);}}
  const routeText=roads.slice(0,5).join(' → ')+(roads.length>5?' …':'');
  const duration = q.mode === "transit" ? r.travelDurationS : r.durationS;
  const timeNote = q.mode === "transit" && number(duration) ? t(r.timing === "average" ? "averageTotal" : "excludesWait") : "";
  return {time:timeText(duration,t),timeNote,distance:distanceText(r.distanceM,q.lang),cost:cost.join(' · '),routeText};
}
export function routeBadges(routes,index,t){const r=routes[index];return [index===0?t('primaryRoute'):null,...['durationS','distanceM','transfers'].flatMap((key,i)=>routes.length>1&&number(r[key])&&r[key]===Math.min(...routes.map(x=>number(x[key])?x[key]:Infinity))?[t(['fast','short','few'][i])]:[])].filter(Boolean);}
export function sortedIndices(routes,key){return routes.map((r,i)=>i).sort((a,b)=>{const x=routes[a][key],y=routes[b][key];return (number(x)?x:Infinity)-(number(y)?y:Infinity)||a-b;});}
