// 사용자 검수 1.1: Charichari ports MUSUBU may name. Only ports whose position and name were confirmed from a source
// that allows it are listed here (with the source and the date checked). Charichari publishes no open port data or
// licence for reuse (checked 2026-12-10: homepage, 利用規約, 特定商取引法表記), and the official map is an app view, so
// nothing is copied from it: the list stays empty and the planner shows "not confirmed" with the official map link.
// A port is never inferred from a place name or guessed from a map tile.
export const VERIFIED_PORTS=[];
const R=6371008.8,rad=d=>d*Math.PI/180;
export function straightMetres(a,b){const x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);return Math.round(Math.hypot(x,y)*R);}
// The nearest verified port within maxM of a point, by straight-line distance (not walking distance).
export function verifiedPortNear(p,lang='ko',maxM=500,ports=VERIFIED_PORTS){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))return null;
  let best=null;
  for(const port of ports){const m=straightMetres(p,port);if(m<=maxM&&(!best||m<best.metres))best={...port,name:port.names?.[lang]||port.names?.ja||port.name,metres:m};}
  return best;
}
