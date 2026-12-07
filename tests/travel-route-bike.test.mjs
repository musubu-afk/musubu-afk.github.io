import test from 'node:test';
import assert from 'node:assert/strict';
import {road,routeProvider,validMode,orsProfile,orsBody,bikeDetails} from '../supabase/functions/travel-route/providers.js';

// ORS GeoJSON shaped as documented in the extra info reference
// (https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/extra-info/).
// Geometry index space: 0..4. Step 1 covers 0-2, step 2 covers 2-4.
const coords=[[130.4206,33.59],[130.41,33.589],[130.40,33.588],[130.39,33.587],[130.376,33.586]];
const feature=(extras,distance=5200,duration=1411)=>({type:'Feature',geometry:{type:'LineString',coordinates:coords},
  properties:{summary:{distance,duration},segments:[{steps:[
    {distance:2600,duration:700,type:11,name:'Taihaku-dori',instruction:'Head west on Taihaku-dori',way_points:[0,2]},
    {distance:2600,duration:711,type:1,name:'-',instruction:'Turn right',way_points:[2,4]}]}],...(extras?{extras}:{})}});
async function withResponse(body,run,status=200){
  const original=globalThis.fetch;const calls=[];
  globalThis.fetch=async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options.body)});
    return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});};
  try{return {result:await run(),calls};}finally{globalThis.fetch=original;}
}
const hakata={lat:33.59,lng:130.4206},ohori={lat:33.586,lng:130.376};
const q=mode=>({mode,lang:'ja',region:'fukuoka',country:'JP',origin:hakata,destination:ohori});
const extras={
  waytype:{values:[[0,1,3],[1,2,7],[2,4,6]],summary:[{value:3,distance:1300},{value:7,distance:1300},{value:6,distance:2600}]},
  steepness:{values:[[0,4,0]],summary:[{value:0,distance:5000},{value:-3,distance:200}]},
  waycategory:{values:[[0,3,0],[3,4,8]],summary:[{value:0,distance:4000},{value:8,distance:1200}]}
};

test('bike is valid only in Fukuoka; Nonsan keeps transit, car and walk', () => {
  for(const m of ['transit','car','walk'])for(const r of ['nonsan','fukuoka'])assert.equal(validMode(m,r),true);
  assert.equal(validMode('bike','fukuoka'),true);
  assert.equal(validMode('bike','nonsan'),false);
  assert.equal(validMode('bicycle','fukuoka'),false);
  assert.equal(validMode('cycling-electric','fukuoka'),false,'e-bike profile is not exposed');
});

test('bike uses ORS cycling-regular only: no FOSSGIS fallback, no car or walking profile', () => {
  assert.equal(orsProfile('bike'),'cycling-regular');
  assert.equal(orsProfile('car'),'driving-car');
  assert.equal(orsProfile('walk'),'foot-walking');
  assert.equal(orsProfile('transit'),null);
  assert.equal(routeProvider({mode:'bike',country:'JP',ors:true}),'ors');
  assert.equal(routeProvider({mode:'bike',country:'JP',ors:false}),'ors','missing key -> not_configured, never fossgis');
  assert.equal(routeProvider({mode:'walk',country:'JP',ors:false}),'fossgis','walk fallback unchanged');
  assert.equal(routeProvider({mode:'transit',country:'JP',jpTransit:'off'}),'off','NAVITIME kill switch unchanged');
});

test('request bodies: bike avoids steps and asks for way type extras; car and walk unchanged', () => {
  const pts=[[130.4206,33.59],[130.376,33.586]];
  const bike=orsBody(q('bike'),pts),car=orsBody(q('car'),pts),walk=orsBody(q('walk'),pts);
  assert.deepEqual(bike.extra_info,['waytype','steepness','waycategory']);
  assert.deepEqual(bike.options,{avoid_features:['steps']});
  assert.deepEqual(bike.alternative_routes,{target_count:2});
  assert.deepEqual(car.extra_info,['tollways']);
  assert.equal(car.options,undefined);
  assert.equal(walk.extra_info,undefined);
  assert.equal(walk.options,undefined);
  for(const b of [bike,car,walk]){assert.equal(b.instructions,true);assert.deepEqual(b.radiuses,[250,250]);}
});

test('one ORS call returns the bike route, alternatives, step geometry and cautions', async () => {
  const {result,calls}=await withResponse({type:'FeatureCollection',features:[feature(extras),feature(null,5600,1500)]},()=>road(q('bike'),'ors','test-key'));
  assert.equal(calls.length,1,'alternatives come from the same call');
  assert.match(calls[0].url,/\/v2\/directions\/cycling-regular\/geojson$/);
  assert.equal(result.profile,'cycling-regular');
  assert.equal(result.durationS,1411);
  assert.equal(result.distanceM,5200);
  assert.equal(result.geometry.length,5);
  assert.equal(result.legs.length,2);
  assert.ok(result.legs.every(l=>l.mode==='bike'),'legs keep the bike mode');
  assert.equal(result.legs[0].label,'Taihaku-dori');
  assert.deepEqual(result.legs[0].cautions,['footway']);
  assert.deepEqual(result.legs[1].cautions,['water']);
  assert.equal(result.bike.footwayM,1300);
  assert.equal(result.bike.cyclewayM,2600);
  assert.equal(result.bike.steepM,200);
  assert.equal(result.bike.checked,true);
  assert.equal(result.usesTolls,null);
  assert.equal(result.alternatives.length,1);
  assert.equal(result.alternatives[0].bike.checked,false,'no extras = not checked, never "no cautions"');
});

test('provider errors and empty results are not replaced by another mode', async () => {
  await assert.rejects(withResponse({type:'FeatureCollection',features:[]},()=>road(q('bike'),'ors','k')),/no_route/);
  await assert.rejects(withResponse({error:{code:2009,message:'Route could not be found'}},()=>road(q('bike'),'ors','k'),404));
  await assert.rejects(withResponse({error:'Rate limit exceeded'},()=>road(q('bike'),'ors','k'),429));
});

test('bikeDetails tolerates missing or malformed extras', () => {
  const legs=[{mode:'bike'}];
  assert.deepEqual(bikeDetails(undefined,legs,[[0,1]]).bike,{wayTypesM:{},footwayM:0,stepsM:0,stateRoadM:0,cyclewayM:0,steepM:0,checked:false});
  assert.deepEqual(bikeDetails({waytype:{values:[[0,1]],summary:'x'}},legs,[[0,1]]).legs,legs);
  const steps=bikeDetails({waytype:{values:[[0,1,8]],summary:[{value:8,distance:12}]},waycategory:{values:[[0,1,2]]}},legs,[[0,1]]);
  assert.deepEqual(steps.legs[0].cautions,['steps']);
  assert.equal(steps.bike.stepsM,12);
});
