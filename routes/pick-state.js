// 1.1: choosing a point on the map. A click within PICK_SNAP_M of a registered place picks that place (its own
// coordinates and name); otherwise the clicked coordinates, named only by the coordinates. No address is invented:
// a nearby address is looked up separately and shown as "near".
export const PICK_SNAP_M=30;
export function metersBetween(a,b){return Math.hypot((a.lat-b.lat)*111320,(a.lng-b.lng)*111320*Math.cos(a.lat*Math.PI/180));}
export function nearestKnown(p,places,max=PICK_SNAP_M){
  let best=null,bestM=max;
  for(const k of places||[]){if(!Number.isFinite(k?.lat)||!Number.isFinite(k?.lng))continue;const m=metersBetween(p,k);if(m<=bestM){best=k;bestM=m;}}
  return best;
}
export function pickCandidate(at,places,pinLabel){
  const known=nearestKnown(at,places);
  return known?{place:{...known},known:true}:{place:{lat:at.lat,lng:at.lng,kind:'pin',name:pinLabel+' ('+at.lat.toFixed(5)+', '+at.lng.toFixed(5)+')'},known:false};
}
// The view's state, from its classes: picking wins; a search in flight dims the old route ("updating"); a changed
// search shows only the chosen ends ("editing"); otherwise the result is shown.
export function viewerState(classes,picking){
  if(picking)return 'picking';
  if(classes.contains('journey-updating'))return 'updating';
  if(classes.contains('journey-editing'))return 'editing';
  return 'result';
}
