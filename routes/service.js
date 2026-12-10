import {subwayRoute} from './subway-route.js?v=u15';
import {busGtfsOn,loadBusGtfs} from './bus-gtfs.js?v=u15';
import {planBusSubway} from './bus-route.js?v=u15';
import {loadSubway} from './fukuoka-subway.js?v=u15';
// Bus options join the subway result by arrival time; a bus failure never hides the subway result.
async function withBus(q,r){
  try{
    const [bus,sub]=await Promise.all([loadBusGtfs(),loadSubway()]);
    const b=planBusSubway(bus,sub,{origin:q.origin,destination:q.destination,departAt:Date.parse(q.departureTime),lang:q.lang});
    if(!b.ok)return r;
    const all=[...(r.ok?[{...r,alternatives:undefined},...(r.alternatives||[])]:[]),...b.options];
    all.sort((x,y)=>Date.parse(x.arrivalAt)-Date.parse(y.arrivalAt)||x.transfers-y.transfers);
    const [main,...alts]=all.slice(0,4);
    return {...main,ok:true,alternatives:alts,walkUnconfirmed:all.some(o=>o.legs?.some(l=>l.mode==='walk'&&l.estimated)),queriedAt:new Date().toISOString()};
  }catch{return r;}
}
export const stations = [
  {id:'Q623739',region:'nonsan',lat:36.207272,lng:127.0925,names:['논산역','論山駅','Nonsan Station'],stationType:'train'},
  {id:'Q137752767',region:'fukuoka',lat:33.589995,lng:130.42056,names:['하카타역','博多駅','Hakata Station'],stationType:'train'},
  {id:'osm-11889150036',region:'fukuoka',lat:33.26245,lng:131.355,names:['유후인역','由布院駅','Yufuin Station'],stationType:'train',aliases:['유후인','由布院','湯布院','Yufuin']},
  {id:'osm-7712171234',region:'fukuoka',lat:33.59732,lng:130.44818,names:['후쿠오카공항역 (국내선)','福岡空港駅（国内線）','Fukuoka Airport Station (domestic)'],stationType:'subway',aliases:['후쿠오카공항역','福岡空港駅','Fukuoka Airport Station']}
];
export function externalLinks(q){
  const {origin,destination,mode}=q;
  const coordinate=p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)?[p.lat,p.lng].join(','):p.name;
  const google=new URL('https://www.google.com/maps/dir/');
  google.search=new URLSearchParams({api:'1',origin:coordinate(origin),destination:coordinate(destination),
    travelmode:{transit:'transit',car:'driving',walk:'walking',bike:'bicycling'}[mode]});
  // In Fukuoka the Google Maps link is where JR, Nishitetsu and buses are searched: its label says so.
  const links=[{label:'Google Maps',labelKey:q.country==='JP'&&mode==='transit'?'googleTransitAll':undefined,url:google.href}];
  // The Fukuoka City Subway is searched in MUSUBU; JR, Nishitetsu and buses stay with the operators and Google Maps.
  // Only official top pages: no operator URL scheme that accepts origin/destination was verified.
  if(q.country==='JP' && mode==='transit')links.push({label:'西鉄時刻表',url:'https://jik.nishitetsu.jp/'},
    {label:'福岡市地下鉄',url:'https://subway.city.fukuoka.lg.jp/'},{label:'JR九州',url:'https://www.jrkyushu.co.jp/'});
  // Shared bikes: official Charichari pages only (no availability data or deep link with coordinates is used).
  if(q.country==='JP' && mode==='bike')links.push({label:'チャリチャリ · ポートマップ',labelKey:'chariMapLink',url:'https://charichari.bike/map?region=FUK'},
    {label:'チャリチャリ',labelKey:'chariAppLink',url:'https://charichari.bike/'});
  if(q.country==='KR' && Number.isFinite(origin.lat)) {
    const naver=new URL('nmap://route/'+{transit:'public',car:'car',walk:'walk'}[mode]);
    naver.search=new URLSearchParams({slat:origin.lat,slng:origin.lng,sname:origin.name||'',dlat:destination.lat,
      dlng:destination.lng,dname:destination.name||'',appname:'https://musubu-afk.github.io'});
    links.push({label:'NAVER Map (App)',url:naver.href});
  }
  return links;
}
// Geometry uses GeoJSON [longitude,latitude]; distances in metres, durations in seconds.
export async function calculateRoute(q,{account=window.MUSUBU_ACCOUNT,signal,walk}={}) {
  const fallback={ok:false,provider:null,distanceM:null,durationS:null,fare:null,currency:null,transfers:null,
    arrivalAt:null,geometry:null,legs:[],queriedAt:null,timing:null,externalLinks:externalLinks(q)};
  if(!Number.isFinite(q.origin.lat))return {...fallback,reason:'address'};
  // Fukuoka transit: official subway timetable in the browser; ORS confirms only the walking parts.
  if(q.region==='fukuoka'&&q.mode==='transit'){
    try{
      const r=await subwayRoute(q,{signal,walk:walk||((w,s)=>calculateRoute(w,{account,signal:s}))});
      // 2차 C-2 (?busgtfs=1 only): add the official-GTFS bus and bus+subway options, computed in the browser.
      if(busGtfsOn())return {...fallback,...await withBus(q,r)};
      return {...fallback,...r};}
    catch(e){if(signal?.aborted)throw e;return {...fallback,reason:'unavailable'};}
  }
  try{
    await account.ensure();
    if(signal?.aborted)throw new DOMException('Aborted','AbortError');
    const point=({id,lat,lng,kind})=>({id,lat,lng,kind});
    const {data,error}=await account.db.functions.invoke('travel-route',{signal,body:{
      origin:point(q.origin),destination:point(q.destination),region:q.region,country:q.country,mode:q.mode,
      avoidTolls:q.avoidTolls===true,allowLoggedOrigin:q.allowLoggedOrigin===true,lang:q.lang,departureTime:q.departureTime,via:q.via?.map(point),arrivalId:q.arrivalId
    }});
    if(error||!data)return {...fallback,reason:'unavailable'};
    return {...fallback,...data};
  }catch(e){if(signal?.aborted)throw e;return {...fallback,reason:'unavailable'};}
}
