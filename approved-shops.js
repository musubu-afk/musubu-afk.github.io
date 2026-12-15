// Only consume the reviewed projection. A resident recommendation is never a shop ID.
const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const kinds=new Set(['meal','dessert','gift','stay']);
const label=s=>typeof s==='string'?s.trim():'';
const https=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
function same(a,b){
  if(a.region!==b.region||normalize(a.name)!==normalize(b.name))return false;
  return (normalize(a.address)&&normalize(a.address)===normalize(b.address))||
    Math.hypot((a.latitude-b.latitude)*111320,(a.longitude-b.longitude)*91000)<60;
}
export function approvedShops(rows,places,existing,regions){
  const ids=new Set(existing.map(x=>x.shop_id)),duplicates=new Set();
  for(const x of rows){
    if(ids.has(x.shop_id))duplicates.add(x.shop_id);
    ids.add(x.shop_id);
  }
  const clean=[];
  for(const x of rows){
    const {shop_id,latitude,longitude,region,category}=x;
    const bounds=regions[region]?.bounds;
    if(x.name==='시험용'||x.is_test||x.is_example||x.status!=='approved'||x.is_demo!==false||duplicates.has(shop_id)||!label(shop_id)||
       !label(x.name)||!label(x.address)||!kinds.has(category)||!bounds||
       !Number.isFinite(latitude)||!Number.isFinite(longitude)||
       latitude<bounds[0][0]||latitude>bounds[1][0]||longitude<bounds[0][1]||longitude>bounds[1][1]||
       places.some(p=>!p.is_example&&same(p,x))||clean.some(p=>same(p,x)))continue;
    const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(latitude+','+longitude);
    clean.push({shop_id,latitude,longitude,region,category,status:'approved',is_demo:false,
      directory:true,name:label(x.name),address:label(x.address),description:label(x.description),
      phone:label(x.phone),business_hours:label(x.business_hours),accommodation_type:label(x.accommodation_type),
      external_url:https(x.external_url),map_url:map,image_url:'assets/shop-placeholder.svg',
      products:(Array.isArray(x.products)?x.products:[]).filter(p=>label(p?.name)).map(p=>({name:label(p.name),price:label(p.price)}))});
  }
  return clean;
}
export async function refreshShops(db,shops,places,regions,current){
  const base=shops.filter(s=>!s.directory);
  let fresh=[];
  try{
    const {data,error}=await db.rpc('approved_shop_directory').abortSignal(AbortSignal.timeout(4500));
    if(!error&&Array.isArray(data))fresh=approvedShops(data,places,base,regions);
  }catch{/* A failed refresh must not keep approvals that may have been revoked. */}
  if(!current())return;
  shops.splice(0,shops.length,...base,...fresh);
  document.dispatchEvent(new Event('musubu:shops-loaded'));
}
