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
// Cache only public timetable identifiers and stop sequences, never live arrivals or personal locations.
const catalog=new Map();
async function catalogRows(service,op,params,key,reserve){
  const id=JSON.stringify([service,op,params]),entry=catalog.get(id);
  if(entry && entry.until>Date.now())return entry.value;
  if(catalog.size>=128)catalog.delete(catalog.keys().next().value);
  const value=rows(service,op,params,key,reserve);
  catalog.set(id,{value,until:Date.now()+300000});
  try{return await value;}catch(error){if(catalog.get(id)?.value===value)catalog.delete(id);throw error;}
}
const routes='BusRouteInfoInqireService';
const arrivalService='ArvlInfoInqireService';
export async function localBus(query,key,reserve,showStops=false){
  const city=(await catalogRows(routes,'getCtyCodeList',{},key,reserve)).find(c=>c.cityname==='논산시');
  if(!city)return {ok:false,reason:'no_city',provider:'tago'};
  const cityCode=String(city.citycode);
  const lines=await catalogRows(routes,'getRouteNoList',{cityCode,routeNo:query.line},key,reserve);
  const matched=lines.filter(l=>String(l.routeno)===query.line);
  if(!matched.length||matched.length>3)return {ok:false,reason:'no_match',provider:'tago'};
  const distance=(p,s)=>Math.hypot((Number(s.gpslong)-p[0])*90000,(Number(s.gpslati)-p[1])*111000);
  const norm=s=>String(s??'').normalize('NFKC').replace(/[\s.·()]/g,'');
  const near=(p,s,name)=>distance(p,s)<70 || norm(name)===norm(s.nodenm)&&distance(p,s)<160;
  const candidates=[],evidence=[];
  for(const line of matched){
    const stops=await catalogRows(routes,'getRouteAcctoThrghSttnList',{cityCode,routeId:line.routeid},key,reserve);
    const ordered = stops.filter(s => s.nodeord != null && Number.isInteger(Number(s.nodeord)))
      .sort((a,b) => Number(a.nodeord) - Number(b.nodeord));
    const boards = ordered.filter(s => near(query.board,s,query.boardName));
    const ends = ordered.filter(s => near(query.alight,s,query.alightName));

    const nearest=(point,name)=>ordered.filter(s=>norm(s.nodenm)===norm(name)).map(s=>({order:Number(s.nodeord),meters:Math.round(distance(point,s))})).sort((a,b)=>a.meters-b.meters).slice(0,3);
    evidence.push({routeId:line.routeid,duplicateOrders:ordered.filter((s,i)=>i>0&&Number(s.nodeord)===Number(ordered[i-1].nodeord)).map(s=>s.nodeord).slice(0,10),board:nearest(query.board,query.boardName),alight:nearest(query.alight,query.alightName)});
    for (const board of boards) for (const end of ends) {
      if (Number(board.nodeord) >= Number(end.nodeord)) continue;
      const segment = ordered.filter(s => Number(s.nodeord) >= Number(board.nodeord) && Number(s.nodeord) <= Number(end.nodeord));
      if (new Set(segment.map(s => Number(s.nodeord))).size !== segment.length) continue;
      candidates.push({cityCode,nodeId:board.nodeid,routeId:line.routeid,segment});
    }
  }
  if(candidates.length>1){
    const normalize=name=>String(name??'').normalize('NFKC').replace(/[\s.·()]/g,'');
    const exact=candidates.filter(({segment})=>segment.length-1===query.count &&
      normalize(segment[0].nodenm)===normalize(query.boardName) &&
      normalize(segment.at(-1).nodenm)===normalize(query.alightName));
    if(exact.length===1)candidates.splice(0,candidates.length,exact[0]);
  }
  if(candidates.length>1 && Number.isInteger(query.count)){
    const ranked=candidates.map(c=>{
      const first=c.segment[0],last=c.segment.at(-1);
      return {c,meters:distance(query.board,first)+distance(query.alight,last),
        gap:Math.abs(c.segment.length-1-query.count),
        names:norm(first.nodenm)===norm(query.boardName)&&norm(last.nodenm)===norm(query.alightName)};
    }).filter(x=>x.names&&x.gap<=2).sort((a,b)=>a.meters-b.meters);
    if(ranked.length===1||ranked.length>1&&ranked[0].meters+25<ranked[1].meters&&ranked[0].gap<=ranked[1].gap){
      candidates.splice(0,candidates.length,ranked[0].c);
    }
  }
  if(candidates.length!==1)return {ok:false,candidateCount:candidates.length,evidence,reason:'no_match',provider:'tago'};
  const {segment,...match}=candidates[0];
  if(showStops){
    if(segment.some(s=>!s.nodenm||!s.nodeid))return {ok:false,reason:'incomplete',provider:'tago'};
    const stops=segment.map((s,i)=>({
      name:s.nodenm,id:s.nodeid,order:i,routeOrder:Number(s.nodeord),
      lat:s.gpslati && Number.isFinite(Number(s.gpslati)) ? Number(s.gpslati) : null,
      lng:s.gpslong && Number.isFinite(Number(s.gpslong)) ? Number(s.gpslong) : null
    }));
    return {ok:true,provider:'tago',cityCode,routeId:match.routeId,stops};
  }
  if(!await reserve())throw Error('quota');
  return arrivals(match,rawKey(key));
}
export async function coverage(key,reserve){
  const cities=await rows(arrivalService,'getCtyCodeList',{},key,reserve);
  const city=cities.find(c=>c.cityname==='논산시');
  if(!city)return {routeCoverage:null,arrivalCoverage:false};
  const lines=await catalogRows(routes,'getRouteNoList',{cityCode:String(city.citycode),routeNo:'419'},key,reserve).then(items=>items.length).catch(e=>e.message);
  return {routeMatches:lines,arrivalCoverage:true};
}
