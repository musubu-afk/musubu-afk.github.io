import {arrivals} from './arrivals.js';
function rawKey(key){
  const trimmed=key.trim();
  try{return decodeURIComponent(trimmed);}catch{return trimmed;}
}
export class TagoError extends Error{
  constructor(reason,operation,status,code){
    super(reason);
    this.diagnostic={operation,status,code:/^\d{1,3}$/.test(code)?code:null};
  }
}
async function rows(service,op,params,key,reserve){
  const found=[];
  for(let page=1;page<=4;page++){
    if(!await reserve())throw Error('quota');
    const url=new URL('https://apis.data.go.kr/1613000/'+service+'/'+op);
    url.search=new URLSearchParams({...params,serviceKey:rawKey(key),_type:'json',numOfRows:'999',pageNo:String(page)});
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
    const raw=await response.text();
    let doc;
    try{doc=JSON.parse(raw);}catch{}
    const code=String(doc?.response?.header?.resultCode??raw.match(/<returnReasonCode>(\d+)<\/returnReasonCode>/)?.[1]??'');
    if(!response.ok||!['00','0'].includes(code)){
      const reason=response.status===429||code==='22'?'quota':
        [401,403].includes(response.status)||['20','21','30','31','32','33'].includes(code)?'provider_auth':'upstream';
      throw new TagoError(reason,op,response.status,code);
    }
    const body=doc.response.body,items=body?.items?.item;
    const list=Array.isArray(items)?items:items?[items]:[];
    found.push(...list);
    if(!body?.totalCount||found.length>=Number(body.totalCount))return found;
    if(!list.length||Number(body.pageNo)!==page)break;
  }
  throw Error('incomplete');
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
  if(showStops && candidates.length>1){
    const normalize=name=>String(name??'').normalize('NFKC').replace(/[\s.·()]/g,'');
    const exact=candidates.filter(({segment})=>segment.length-1===query.count &&
      normalize(segment[0].nodenm)===normalize(query.boardName) &&
      normalize(segment.at(-1).nodenm)===normalize(query.alightName));
    if(exact.length===1)candidates.splice(0,candidates.length,exact[0]);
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
