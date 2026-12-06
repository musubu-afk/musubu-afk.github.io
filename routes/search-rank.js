// Re-ranks Geoapify search results for journey endpoints without dropping any region.
// - Same name within 400 m (e.g. a landmark and its bus stop) is shown once: the more important one.
// - Expressway junctions/ramps rarely are a trip endpoint, so they move below other results.
// - A same-named place far from the region centre (e.g. Tenjin in Saga) follows the nearer one.
// - Within that, clearly more prominent places (Geoapify importance, in 0.2 bands) come first.
// Results keep their provider order as the final tie-breaker; nothing is removed except duplicates.
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s・·().（）-]/g,'');
const junction=/(?:^|[\s(（])(?:ic|jct|sa|pa)(?:$|[\s)）])|インターチェンジ|ジャンクション|ランプ|나들목|분기점|interchange|junction|\bramp\b/i;
function meters(a,b){return Math.hypot((a.lng-b.lng)*111320*Math.cos(a.lat*Math.PI/180),(a.lat-b.lat)*110540);}
export function rankResults(results,{farMeters=30000}={}){
  const list=(results||[]).map((r,i)=>({r,i,key:norm(r.name),imp:Number.isFinite(r.importance)?r.importance:0}));
  const kept=[];
  for(const item of list){
    const twin=kept.find(k=>k.key&&k.key===item.key&&meters(k.r,item.r)<400);
    if(!twin){kept.push(item);continue;}
    if(item.imp>twin.imp)kept[kept.indexOf(twin)]=item;
  }
  const near=new Set(kept.filter(k=>!(k.r.distance>farMeters)).map(k=>k.key));
  const score=k=>(junction.test(k.r.name||'')?2:0)+(k.r.distance>farMeters&&near.has(k.key)?1:0);
  const band=k=>Math.floor(k.imp*5);
  return kept.sort((a,b)=>score(a)-score(b)||band(b)-band(a)||a.i-b.i).map(k=>k.r);
}
