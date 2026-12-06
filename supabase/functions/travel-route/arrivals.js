// Keys are ODsay boarding stop ID + line ID. Populate only after matching both official
// identifiers and direction against a live TAGO response. Names/numbers are not keys.
export const verifiedStops=new Map();
export async function arrivals(mapping,key){
  const url=new URL('https://apis.data.go.kr/1613000/ArvlInfoInqireService/getSttnAcctoSpcifyRouteBusArvlPrearngeInfoList');
  url.search=new URLSearchParams({serviceKey:key,cityCode:mapping.cityCode,nodeId:mapping.nodeId,routeId:mapping.routeId,_type:'json',numOfRows:'10'});
  const res=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error([401,403].includes(res.status)?'provider_auth':res.status===429?'quota':'upstream');
  const {response}=await res.json();
  const code=String(response?.header?.resultCode);
  if(!['00','0'].includes(code))throw Error(code==='22'?'quota':['20','30','31','32'].includes(code)?'provider_auth':'upstream');
  const raw=response.body?.items?.item;
  const list=(Array.isArray(raw)?raw:raw?[raw]:[]).filter(v=>v.nodeid===mapping.nodeId&&v.routeid===mapping.routeId&&v.arrtime!=null&&Number.isFinite(Number(v.arrtime))&&Number(v.arrtime)>=0);
  return {ok:list.length>0,reason:list.length?null:'no_arrivals',provider:'tago',timing:'realtime',queriedAt:new Date().toISOString(),
    arrivals:list.map(v=>({routeName:String(v.routeno),seconds:Number(v.arrtime),remainingStops:v.arrprevstationcnt??null}))};
}
