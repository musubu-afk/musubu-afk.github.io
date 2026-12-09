import {localBus,coverage,TagoError} from './tago.js';
import {googleTransit} from './google.js';
import {createClient} from 'npm:@supabase/supabase-js@2.49.8';
import {road,japaneseTransit,routeProvider,registeredGoal,validMode} from './providers.js';
import {verifiedStops,arrivals} from './arrivals.js';
const site='https://musubu-afk.github.io';
const headers={'Access-Control-Allow-Origin':site,'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-musubu-visitor','Cache-Control':'no-store','Vary':'Origin'};
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers});
const unavailable=(reason:string,provider:string|null=null)=>respond({ok:false,reason,provider});
type Point={lat:number,lng:number,id?:string,kind?:string};
type RequestBody={allowLoggedOrigin?:boolean,operation?:string,origin:Point,destination:Point,via?:Point[],region:string,country:string,mode:string,lang:string,departureTime:string,arrivalId?:string};
function inRegion(p:Point,region:string) {
  if(!p || !Number.isFinite(p.lat)||!Number.isFinite(p.lng))return false;
  return region==='nonsan'?p.lat>=35.4&&p.lat<=37&&p.lng>=126.4&&p.lng<=128:
    p.lat>=32.7&&p.lat<=34.2&&p.lng>=129.7&&p.lng<=132;
}
async function body(req:Request):Promise<RequestBody>{
  const reader=req.body?.getReader();if(!reader)throw Error();
  const bytes=new Uint8Array(4096);let n=0;
  for(;;){const {done,value}=await reader.read();if(done)break;
    if(n+value.length>bytes.length){await reader.cancel();throw Error();}
    bytes.set(value,n);n+=value.length;}
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0,n)));
}
Deno.serve(async req=>{
  if(req.headers.has('origin')&&req.headers.get('origin')!==site)return respond({ok:false,reason:'origin'},403);
  if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
  if(req.method!=='POST')return respond({ok:false,reason:'method'},405);
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return respond({ok:false,reason:'invalid'},415);
  const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return respond({ok:false,reason:'auth'},401);
  try{
    let q:RequestBody;
    try{q=await body(req);}catch{return respond({ok:false,reason:'invalid'},400);}
    // The existing origin-restricted address-search client sends the text directly to Geoapify.
    // This service reserves its call without receiving the user's search text.
    if(q?.operation==='bus-stops'||q?.operation==='bus-arrivals'||q?.operation==='bus-coverage'){
      const {data:{user}}=await db.auth.getUser(token);
      if(!user)return respond({ok:false,reason:'auth'},401);
      const key=Deno.env.get('TAGO_API_KEY');
      if(!key)return unavailable('not_configured','tago');
      const reserve=async()=>{const slot=await db.rpc('reserve_travel_route',{p_provider:'tago',p_actor:user.id});return slot.data===true;};
      if(q.operation==='bus-coverage')return respond(await coverage(key,reserve));
      const bus=(q as any).bus;
      if(q.region!=='nonsan'||!bus||typeof bus.line!=='string'||!/^.{1,15}$/u.test(bus.line)||![bus.board,bus.alight].every(c=>Array.isArray(c)&&inRegion({lng:c[0],lat:c[1]},'nonsan')))return unavailable('invalid');
      // One structured log line per TAGO request: operation, result and the non-sensitive diagnostic only
      // (no key, user id or coordinates; the line number is public).
      const started=Date.now();
      const log=(out:any)=>{console.log(JSON.stringify({tago:q.operation,line:bus.line,ok:out?.ok===true,reason:out?.reason??null,ms:Date.now()-started,
        count:Array.isArray(out?.arrivals)?out.arrivals.length:Array.isArray(out?.stops)?out.stops.length:null,diagnostic:out?.diagnostic??null}));return out;};
      try{return respond(log(await localBus(bus,key,reserve,q.operation==='bus-stops')));}catch(e){
        if(e instanceof TagoError)return respond(log({ok:false,provider:'tago',reason:e.message,diagnostic:e.diagnostic}));
        const reason=e instanceof Error&&['quota','incomplete','provider_auth'].includes(e.message)?e.message:'upstream';
        const diagnostic=(e as any)?.diagnostic??{stage:'other',kind:e instanceof Error&&/^[A-Za-z]{1,30}$/.test(e.name)?e.name:null};
        log({ok:false,reason,diagnostic});
        return respond({ok:false,reason,provider:'tago',diagnostic});
      }
    }
    if(q?.operation==='map-config'){
      const {data:{user}}=await db.auth.getUser(token);
      if(!user)return respond({ok:false,reason:'auth'},401);
      return respond({browserKey:Deno.env.get('GOOGLE_MAPS_BROWSER_KEY')||null});
    }
    if(q?.operation==='address-permit'){
      if(!['nonsan','fukuoka'].includes(q.region))return respond({ok:false,reason:'invalid'},400);
      const {data:{user},error}=await db.auth.getUser(token);
      if(error||!user)return respond({ok:false,reason:'auth'},401);
      const slot=await db.rpc('reserve_travel_route',{p_provider:'geocode',p_actor:user.id});
      if(slot.error)return unavailable('unavailable','geoapify');
      return slot.data===true?respond({ok:true}):unavailable('quota','geoapify');
    }
    if(!q||!['nonsan','fukuoka'].includes(q.region)||q.country!==(q.region==='nonsan'?'KR':'JP')||
      !validMode(q.mode,q.region)||!['ko','ja','en'].includes(q.lang)||
      typeof q.departureTime!=='string'||!Number.isFinite(Date.parse(q.departureTime))||
      !inRegion(q.origin,q.region)||!inRegion(q.destination,q.region)||
      !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(q.destination.id||'')||
      (q.via!==undefined&&(!Array.isArray(q.via)||q.via.length>3||q.via.some(p=>!inRegion(p,q.region))||
      (q.mode==='transit'&&q.via.length>0))))return respond({ok:false,reason:'invalid'},400);
    const {data:{user},error}=await db.auth.getUser(token);
    if(error||!user)return respond({ok:false,reason:'auth'},401);
    const ors=Deno.env.get('ORS_API_KEY');
    const mapping=q.arrivalId && q.mode==='transit' && q.country==='KR'?verifiedStops.get(q.arrivalId):null;
    if(q.arrivalId!==undefined&&!mapping)return unavailable('unsupported','tago');
    const provider=routeProvider({mapping,mode:q.mode,country:q.country,ors,jpTransit:Deno.env.get('JP_TRANSIT_PROVIDER')});
    if(provider==='off')return unavailable('not_configured','navitime');
    const key=provider==='tago'?Deno.env.get('TAGO_API_KEY'):provider==='google'?Deno.env.get('GOOGLE_ROUTES_API_KEY'):provider==='navitime'?Deno.env.get('NAVITIME_RAPIDAPI_KEY'):ors;
    if(provider!=='fossgis'&&!key)return unavailable('not_configured',provider);
    // The community server logs routing URLs. Require explicit per-search consent before forwarding a GPS origin.
    if(provider==='fossgis'&&q.origin.kind==='gps'&&q.allowLoggedOrigin!==true)return unavailable('private_origin',provider);
    const {data:place,error:readError}=await db.from('places').select('latitude,longitude,kind,is_example,category')
      .eq('id',q.destination.id).eq('region',q.region).eq('status','approved').maybeSingle();
    if(readError)return unavailable('unavailable');
    if(!place||place.is_example||(!(q.destination.kind==='pin')&&(place.latitude!==q.destination.lat||place.longitude!==q.destination.lng))||
      !['official','resident'].includes(place.kind))return unavailable('destination');
    // NAVITIME terms art. 4: the goal is the official place's stored coordinate, read here by ID (resident and example
    // places excluded). A destination moved more than 300 m from it is not that place, so no call is made.
    const goal=provider==='navitime'?registeredGoal(place,q.destination):null;
    if(provider==='navitime'&&!goal)return unavailable('destination',provider);
    const reservation=await db.rpc('reserve_travel_route',{p_provider:provider,p_actor:user.id});
    if(reservation.error)return unavailable('unavailable',provider);
    if(reservation.data!==true){
      // Tell the visitor's own 24 h cap apart from the shared limits (both refuse the call; the wording differs).
      if(provider==='navitime'){
        const used=await db.rpc('navitime_visitor_searches',{p_actor:user.id});
        if(!used.error&&used.data>=6)return unavailable('visitor_quota',provider);
      }
      return unavailable('quota',provider);
    }
    try{
      if(mapping)return respond(await arrivals(mapping,key));
      const result=provider==='google'?await googleTransit(q,key):provider==='navitime'?await japaneseTransit(q,key,goal):await road(q,provider,key);
      return respond({...result,provider,ok:true,queriedAt:new Date().toISOString()});
    }catch(e){return unavailable(e instanceof Error&&['quota','no_route','provider_auth'].includes(e.message)?e.message:'upstream',provider);}
  }catch{return unavailable('unavailable');}
});
