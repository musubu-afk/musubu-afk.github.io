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

// lots: parking lots of the place; a lot flagged carAccess with coordinates is the car destination.
export function accessTarget(placeId,mode,lots=[]){
  if(mode==='car'){
    const lot=(lots||[]).find(l=>l?.carAccess&&Number.isFinite(l.lat)&&Number.isFinite(l.lng));
    if(lot)return {type:'lot',lot};
    return carUnverified.has(placeId)?{type:'unverified'}:null;
  }
  const point=walkPoints[placeId];
  return point?{type:'point',...point}:null;
}
