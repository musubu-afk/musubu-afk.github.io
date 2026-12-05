import {arrivals} from './arrivals.js';
function rawKey(key){
  const trimmed=key.trim();
  try{return decodeURIComponent(trimmed);}catch{return trimmed;}
}
async function rows(service,op,params,key,reserve){
  if(!await reserve())throw Error('quota');
  const url=new URL('https://apis.data.go.kr/1613000/'+service+'/'+op);
  url.search=new URLSearchParams({...params,serviceKey:rawKey(key),_type:'json',numOfRows:'999',pageNo:'1'});
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error(response.status===429?'quota':response.status===403||response.status===401?'provider_auth':'upstream');
  const doc=await response.json(),code=String(doc.response?.header?.resultCode);
  if(!['00','0'].includes(code))throw Error(['30','31','32'].includes(code)?'provider_auth':'upstream');
  const body=doc.response?.body,items=body?.items?.item;
  const list=Array.isArray(items)?items:items?[items]:[];
  if(Number(body?.totalCount)>list.length)throw Error('incomplete');
  return list;
}
const routes='BusRouteInfoInqireService';
const arrivalService='ArvlInfoInqireService';
export async function localBus(query,key,reserve,showStops=false){
  const city=(await rows(showStops?routes:arrivalService,'getCtyCodeList',{},key,reserve)).find(c=>c.cityname==='논산시');
  if(!city)return {ok:false,reason:'no_city',provider:'tago'};
  const cityCode=String(city.citycode);
  const lines=await rows(routes,'getRouteNoList',{cityCode,routeNo:query.line},key,reserve);
  const matched=lines.filter(l=>String(l.routeno)===query.line);
  if(!matched.length||matched.length>3)return {ok:false,reason:'no_match',provider:'tago'};
  const near=(p,s)=>Math.hypot((Number(s.gpslong)-p[0])*90000,(Number(s.gpslati)-p[1])*111000)<70;
  const candidates=[];
  for(const line of matched){
    const stops=await rows(routes,'getRouteAcctoThrghSttnList',{cityCode,routeId:line.routeid},key,reserve);
    const ordered = stops.filter(s => s.nodeord != null && Number.isInteger(Number(s.nodeord)))
      .sort((a,b) => Number(a.nodeord) - Number(b.nodeord));
    const boards = ordered.filter(s => near(query.board,s));
    const ends = ordered.filter(s => near(query.alight,s));
    if (!showStops && (boards.length !== 1 || ends.length !== 1)) continue;
    for (const board of boards) for (const end of ends) {
      if (Number(board.nodeord) >= Number(end.nodeord)) continue;
      const segment = ordered.filter(s => Number(s.nodeord) >= Number(board.nodeord) && Number(s.nodeord) <= Number(end.nodeord));
      if (new Set(segment.map(s => Number(s.nodeord))).size !== segment.length) continue;
      candidates.push({cityCode,nodeId:board.nodeid,routeId:line.routeid,segment});
    }
  }
  if(candidates.length!==1)return {ok:false,reason:'no_match',provider:'tago'};
  const {segment,...match}=candidates[0];
  if(showStops){
    if(segment.some(s=>!s.nodenm||!s.nodeid))return {ok:false,reason:'incomplete',provider:'tago'};
    const stops=segment.map((s,i)=>({
      name:s.nodenm,id:s.nodeid,order:i,routeOrder:Number(s.nodeord),
      lat:s.gpslati && Number.isFinite(Number(s.gpslati)) ? Number(s.gpslati) : null,
      lng:s.gpslong && Number.isFinite(Number(s.gpslong)) ? Number(s.gpslong) : null
    }));
    return {ok:true,provider:'tago',routeId:match.routeId,stops};
  }
  if(!await reserve())throw Error('quota');
  return arrivals(match,rawKey(key));
}
export async function coverage(key,reserve){
  const cities=await rows(arrivalService,'getCtyCodeList',{},key,reserve);
  const city=cities.find(c=>c.cityname==='논산시');
  if(!city)return {routeCoverage:null,arrivalCoverage:false};
  const lines=await rows(routes,'getRouteNoList',{cityCode:String(city.citycode),routeNo:'419'},key,reserve).then(items=>items.length).catch(e=>e.message);
  return {routeMatches:lines,arrivalCoverage:true};
}
