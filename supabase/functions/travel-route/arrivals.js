// Keys are ODsay boarding stop ID + line ID. Populate only after matching both official
// identifiers and direction against a live TAGO response. Names/numbers are not keys.
export const verifiedStops=new Map();
// diagnostic (no key, no user, no coordinates): rawCount = items TAGO returned for the stop before filtering,
// stopMatched / routeMatched = items whose nodeid / routeid equal the matched ones, ms = upstream time. It tells an
// empty TAGO answer apart from predictions that exist for the stop but not for this route.
export async function arrivals(mapping,key){
  const url=new URL('https://apis.data.go.kr/1613000/ArvlInfoInqireService/getSttnAcctoSpcifyRouteBusArvlPrearngeInfoList');
  url.search=new URLSearchParams({serviceKey:key,cityCode:mapping.cityCode,nodeId:mapping.nodeId,routeId:mapping.routeId,_type:'json',numOfRows:'10'});
  const op='getSttnAcctoSpcifyRouteBusArvlPrearngeInfoList',started=Date.now();
  let res,text;
  try{res=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});text=await res.text();}
  catch(error){const timeout=error?.name==='TimeoutError'||error?.name==='AbortError';
    throw Object.assign(Error('upstream'),{diagnostic:{operation:op,status:0,code:null,stage:timeout?'timeout':'network',ms:Date.now()-started}});}
  const ms=Date.now()-started;
  const fail=(reason,stage,code=null)=>Object.assign(Error(reason),{diagnostic:{operation:op,status:res.status,code:/^\d{1,3}$/.test(String(code??''))?String(code):null,stage,ms}});
  if(!res.ok)throw fail([401,403].includes(res.status)?'provider_auth':res.status===429?'quota':'upstream','http');
  let doc;try{doc=JSON.parse(text);}catch{throw fail('upstream','parse',text.match(/<returnReasonCode>(\d+)<\/returnReasonCode>/)?.[1]);}
  const {response}=doc;
  const code=String(response?.header?.resultCode);
  if(!['00','0'].includes(code))throw fail(code==='22'?'quota':['20','30','31','32'].includes(code)?'provider_auth':'upstream','code',code);
  const raw=response.body?.items?.item;
  const all=Array.isArray(raw)?raw:raw?[raw]:[];
  const list=all.filter(v=>v.nodeid===mapping.nodeId&&v.routeid===mapping.routeId&&v.arrtime!=null&&Number.isFinite(Number(v.arrtime))&&Number(v.arrtime)>=0);
  const diagnostic={operation:op,stage:'done',ms,rawCount:all.length,totalCount:Number(response.body?.totalCount)||0,
    stopMatched:all.filter(v=>v.nodeid===mapping.nodeId).length,routeMatched:all.filter(v=>v.routeid===mapping.routeId).length};
  return {ok:list.length>0,reason:list.length?null:'no_arrivals',provider:'tago',timing:'realtime',queriedAt:new Date().toISOString(),
    arrivals:list.map(v=>({routeName:String(v.routeno),seconds:Number(v.arrtime),remainingStops:v.arrprevstationcnt??null})),diagnostic};
}
