// Origin-restricted browser key, without database privileges.
(() => {
 const key='6acea95f9bee41778d0e85fc7818102c',cache=new Map();
 async function query(point,lang,signal){
  const id=[point.lat,point.lng,lang].join(':');if(cache.has(id))return cache.get(id);
  const url=new URL('https://api.geoapify.com/v1/geocode/reverse');
  Object.entries({lat:point.lat,lon:point.lng,lang,format:'json',limit:1,apiKey:key}).forEach(([k,v])=>url.searchParams.set(k,v));
  const r=await fetch(url,{signal,credentials:'omit'});if(!r.ok)throw Error('address_lookup_failed');
  const p=(await r.json()).results?.[0];if(!p)throw Error('address_not_found');cache.set(id,p);return p;
 }
 window.MUSUBU_GEOCODE_SEARCH=async(text,region,lang,signal)=>{
  const r=window.MUSUBU_MAP_CONFIG.regions[region],b=r.bounds,url=new URL('https://api.geoapify.com/v1/geocode/search');
  const params={text,lang,format:'json',limit:6,filter:'rect:'+b[0][1]+','+b[0][0]+','+b[1][1]+','+b[1][0],bias:'proximity:'+r.longitude+','+r.latitude,apiKey:key};
  Object.entries(params).forEach(([k,v])=>url.searchParams.set(k,v));
  const response=await fetch(url,{signal,credentials:'omit'});if(!response.ok)throw Error('search');
  return ((await response.json()).results||[]).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(p=>({lat:p.lat,lng:p.lon,name:p.name||p.address_line1||p.formatted,address:p.formatted||p.address_line1||'',
   // Ranking hints only; callers that ignore them keep the provider order.
   importance:p.rank?.importance??null,confidence:p.rank?.confidence??null,distance:p.distance??null,category:p.category||null,resultType:p.result_type||null,placeId:p.place_id||null}));
 };
 // Return only displayed fields and keep precise device locations out of the address cache.
 // Parking near a destination (never a device location): reused in this page for 10 minutes, so reopening the
 // map or the viewer does not spend another address permit and provider call. Memory only.
 const parkingCache=new Map(),parkingTtl=600000;
 window.MUSUBU_JOURNEY_LOOKUP=async (operation,point,region,lang,signal)=>{
   const parkingKey=operation==='parking'?[region,lang,point.lat.toFixed(5),point.lng.toFixed(5)].join('|'):null,kept=parkingKey&&parkingCache.get(parkingKey);
   if(kept&&Date.now()-kept.at<parkingTtl)return kept.results.map(r=>({...r}));
   const account=window.MUSUBU_ACCOUNT;await account.ensure();
   const {data}=await account.db.functions.invoke('travel-route',{body:{operation:'address-permit',region},signal});
   if(!data?.ok)throw Error(data?.reason||'unavailable');
   const parking=operation==='parking';
   const url=new URL(parking?'https://api.geoapify.com/v2/places':'https://api.geoapify.com/v1/geocode/reverse');
   const params=parking?{categories:'parking',filter:'circle:'+point.lng+','+point.lat+',1000',bias:'proximity:'+point.lng+','+point.lat,limit:12}:{lat:point.lat,lon:point.lng,format:'json',limit:1};
   url.search=new URLSearchParams({...params,lang,apiKey:key});
   const res=await fetch(url,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'origin'});if(!res.ok)throw Error('lookup');
   const body=await res.json();
   if(!parking)return body.results?.[0]?.formatted||null;
   const results=(body.features||[]).map(f=>f.properties).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(p=>({lat:p.lat,lng:p.lon,name:p.name||null,address:p.formatted,distance:p.distance}));
   if(parkingCache.size>=20)parkingCache.delete(parkingCache.keys().next().value);
   parkingCache.set(parkingKey,{at:Date.now(),results});
   return results.map(r=>({...r}));
 };
 const join=p=>[...new Set([p.state,p.county,p.city,p.district,p.suburb,p.quarter,p.street,p.housenumber].filter(Boolean))].join(' ')||p.formatted;
 window.MUSUBU_GEOCODE=async(point,lang,signal)=>{
  const p=await query(point,lang,signal),raw=join(p);if(!raw)throw Error('address_not_found');
  const result=window.MUSUBU_ADDRESS.format(raw,lang);
  // Obtain one coherent native-language address only when translated parts are missing.
  const native=p.country_code==='kr'?'ko':p.country_code==='jp'?'ja':lang;
  if(native!==lang){try{result.original=join(await query(point,native,signal));}catch{/* Keep provider result visibly labelled as original. */}}
  return {address:result.address.slice(0,300),original:result.original.slice(0,300),partial:result.partial};
 };
})();
