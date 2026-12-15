// Only reviewed, redistributable facts. No search strings, GPS fixes or keys leave this page.
const normalize=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase():'';
function secure(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
export function officialMatch({name,address,region,point},rows,now=Date.now()){
 if(!normalize(name)||!normalize(address)||!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lng)||!Array.isArray(rows))return null;
 const matches=rows.filter(p=>p?.region===region&&normalize(p.name)===normalize(name)&&normalize(p.address)===normalize(address)&&
  Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&
  Math.hypot(point.lat-p.latitude,(point.lng-p.longitude)*Math.cos(point.lat*Math.PI/180))*111320<=60);
 if(matches.length!==1)return null;
 const p=matches[0],stamp=Date.parse(p.checked);
 if(p.reviewed!==true||!secure(p.url)||!Number.isFinite(stamp)||stamp>now||
   new Date(stamp).toISOString().slice(0,10)!==p.checked||now-stamp>90*86400000)return null;
 const values={};
 for(const key of ['hours','closed','fee','phone','parking','category','website']){
  const value=p[key];
  if(!normalize(value)||value.length>200||/[<>]/.test(value))continue;
  if(key==='website'&&!secure(value))continue;
  values[key]=value.trim();
 }
 return Object.keys(values).length?{name:p.name,values,sources:[{url:secure(p.url),checked:p.checked}],official:true}:null;
}
let feed;
export function officialFeed(){
 return feed??=fetch('./visit/official-facts.json',{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4000)})
  .then(r=>r.ok?r.json():[]).catch(()=>[]);
}
