// Re-ranks Geoapify search results for journey endpoints without dropping any region.
// - Only true duplicates are merged: the same provider place, or the same name and the same category
//   within 400 m. A landmark and a bus stop named after it stay separate choices.
// - Expressway junctions/ramps rarely are a trip endpoint, so they move below other results.
// - A same-named place far from the region centre (e.g. Tenjin in Saga) follows the nearer one.
// - Within that, clearly more prominent places (Geoapify importance, in 0.2 bands) come first.
// Results keep their provider order as the final tie-breaker; nothing is removed except duplicates.
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s・·().（）-]/g,'');
const junction=/(?:^|[\s(（])(?:ic|jct|sa|pa)(?:$|[\s)）])|インターチェンジ|ジャンクション|ランプ|나들목|분기점|interchange|junction|\bramp\b/i;
function meters(a,b){return Math.hypot((a.lng-b.lng)*111320*Math.cos(a.lat*Math.PI/180),(a.lat-b.lat)*110540);}
export function rankResults(results,{farMeters=30000}={}){
  const list=(results||[]).map((r,i)=>({r,i,key:norm(r.name),imp:Number.isFinite(r.importance)?r.importance:0}));
  const same=(a,b)=>a.r.placeId&&a.r.placeId===b.r.placeId||
    a.key&&a.key===b.key&&(a.r.category??null)===(b.r.category??null)&&meters(a.r,b.r)<400;
  const kept=[];
  for(const item of list){
    const twin=kept.find(k=>same(k,item));
    if(!twin){kept.push(item);continue;}
    if(item.imp>twin.imp)kept[kept.indexOf(twin)]=item;
  }
  const near=new Set(kept.filter(k=>!(k.r.distance>farMeters)).map(k=>k.key));
  const score=k=>(junction.test(k.r.name||'')?2:0)+(k.r.distance>farMeters&&near.has(k.key)?1:0);
  const band=k=>Math.floor(k.imp*5);
  return kept.sort((a,b)=>score(a)-score(b)||band(b)-band(a)||a.i-b.i).map(k=>k.r);
}
// Kind of a provider result, shown next to its address so that same-named places can be told apart.
export function resultKind(r){
  const c=String(r?.category||'');
  if(/^public_transport\.bus/.test(c))return 'busStop';
  if(/^public_transport\.(train|subway|light_rail|monorail|tram)/.test(c))return 'railwayStation';
  return null;
}
