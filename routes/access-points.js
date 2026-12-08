// Mode-specific arrival points. A place keeps its representative coordinate for the map;
// journeys may end at a verified point that the chosen mode can actually reach.
// Add a point only with a source (official page, cadastral or OSM element); never estimate one.
const TAPJEONGHO='96403b1b-e074-412f-8f9a-eb3cc8864b97';
const walkPoints={
  // OSM node 9054780178 joins Tapjeongho Suspension Bridge and approach footway 1249360986.
  [TAPJEONGHO]:{lat:36.1839972,lng:127.1568266,label:'bridgeNorth',bridgeAccess:true}
};
// Places whose representative point is not reachable by car and that have no verified car lot.
const carUnverified=new Set([TAPJEONGHO]);
// Bike arrival points: a verified bicycle parking (駐輪場) entrance with a source. None is verified yet (the Ohori Park
// official access page lists car parking only, checked 2026-12-07), so bike trips keep the representative point and
// never inherit a car lot or a walking-only point.
const bikePoints={};
// Non-car arrival points per mode. Transit trips end on foot, so they share the walking points.
const modePoints={walk:walkPoints,transit:walkPoints,bike:bikePoints};

// lots: parking lots of the place; a lot flagged carAccess with coordinates is the car destination.
export function accessTarget(placeId,mode,lots=[]){
  if(mode==='car'){
    const lot=(lots||[]).find(l=>l?.carAccess&&Number.isFinite(l.lat)&&Number.isFinite(l.lng));
    if(lot)return {type:'lot',lot};
    return carUnverified.has(placeId)?{type:'unverified'}:null;
  }
  const point=modePoints[mode]?.[placeId];
  return point?{type:'point',...point}:null;
}

// A destination picked again from the journey search is the card's own place only when the
// pick carries that registered place id. A nearby, same-named or provider result is a different
// destination even if it looks the same, so it never inherits the place's access points.
export function isHomePlace(pick,homeId){
  return !!pick&&typeof homeId==='string'&&homeId!==''&&pick.registeredId===homeId;
}
// Journey destination for a pick: null means "the card's place" (mode access points apply),
// otherwise an edited destination that keeps the card id for the server check and remembers
// which registered place (if any) was chosen.
export function destinationPick(pick,homeId){
  const registeredId=typeof pick?.id==='string'?pick.id:null;
  if(isHomePlace({registeredId},homeId))return null;
  return {...pick,registeredId,id:homeId,kind:'pin'};
}
// An edited destination saved across a language change. Its id is the card's id (kept for the server
// check), so it is matched again by registeredId: a registered place gets its name in the new language
// with the same coordinates, any other pick (a search result) is kept as it was.
export function restoredDestination(saved,choices,homeId){
  if(!saved)return null;
  const registered=typeof saved.registeredId==='string'&&(choices||[]).find(c=>c.id===saved.registeredId);
  return registered&&destinationPick(registered,homeId)||saved;
}
