import {arrivals} from './arrivals.js';
async function rows(service,op,params,key,reserve){
  if(!await reserve())throw Error('quota');
  const url=new URL('https://apis.data.go.kr/1613000/'+service+'/'+op);
  url.search=new URLSearchParams({...params,serviceKey:key,_type:'json',numOfRows:'999'});
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error(response.status===429?'quota':response.status===403||response.status===401?'provider_auth':'upstream');
  const doc=await response.json(),code=String(doc.response?.header?.resultCode);
  if(!['00','0'].includes(code))throw Error(['30','31','32'].includes(code)?'provider_auth':'upstream');
  const items=doc.response?.body?.items?.item;
  return Array.isArray(items)?items:items?[items]:[];
}
const routes='BusRouteInfoInqireService';
const arrivalService='ArvlInfoInqireService';
export async function localBus(query,key,reserve){
  const city=(await rows(arrivalService,'getCtyCodeList',{},key,reserve)).find(c=>c.cityname==='논산시');
  if(!city)return {ok:false,reason:'no_city',provider:'tago'};
  const cityCode=String(city.citycode);
  const lines=await rows(routes,'getRouteNoList',{cityCode,routeNo:query.line},key,reserve);
  const matched=lines.filter(l=>String(l.routeno)===query.line);
  if(!matched.length||matched.length>3)return {ok:false,reason:'no_match',provider:'tago'};
  const near=(p,s)=>Math.hypot((Number(s.gpslong)-p[0])*90000,(Number(s.gpslati)-p[1])*111000)<70;
  const candidates=[];
  for(const line of matched){
    const stops=await rows(routes,'getRouteAcctoThrghSttnList',{cityCode,routeId:line.routeid},key,reserve);
    const board=stops.filter(s=>near(query.board,s)),end=stops.filter(s=>near(query.alight,s));
    if(board.length===1&&end.length===1&&Number(board[0].nodeord)<Number(end[0].nodeord))
      candidates.push({cityCode,nodeId:board[0].nodeid,routeId:line.routeid});
  }
  if(candidates.length!==1)return {ok:false,reason:'no_match',provider:'tago'};
  if(!await reserve())throw Error('quota');
  return arrivals(candidates[0],key);
}
export async function coverage(key,reserve){
  const cities=await rows(arrivalService,'getCtyCodeList',{},key,reserve);
  const city=cities.find(c=>c.cityname==='논산시');
  if(!city)return {routeCoverage:null,arrivalCoverage:false};
  const lines=await rows(routes,'getRouteNoList',{cityCode:String(city.citycode),routeNo:'419'},key,reserve).then(items=>items.length).catch(e=>e.message);
  return {routeMatches:lines,arrivalCoverage:true};
}
