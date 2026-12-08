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
  assert.deepEqual(bikeDetails(undefined,legs,[[0,1]]).bike,{wayTypesM:{},footwayM:0,stepsM:0,stateRoadM:0,cyclewayM:0,steepM:0,undergroundM:0,undergroundNames:[],pushM:0,checked:false});
  assert.deepEqual(bikeDetails({waytype:{values:[[0,1]],summary:'x'}},legs,[[0,1]]).legs,legs);
  const steps=bikeDetails({waytype:{values:[[0,1,8]],summary:[{value:8,distance:12}]},waycategory:{values:[[0,1,2]]}},legs,[[0,1]]);
  assert.deepEqual(steps.legs[0].cautions,['steps']);
  assert.equal(steps.bike.stepsM,12);
});

// Underground pedestrian ways: geometry along 天神地下街 (OSM way 210342323) as ORS would return it.
import {undergroundWays,undergroundSegments} from '../supabase/functions/travel-route/underground.js';
const wayLine=id=>{const flat=undergroundWays.find(w=>w[0]===id)[2],pts=[];for(let i=0;i<flat.length;i+=2)pts.push([flat[i],flat[i+1]]);return pts;};

test('underground data: OSM-sourced, bicycle-permitted ways left out, Tenjin passages present', () => {
  const names=new Set(undergroundWays.map(w=>w[1]));
  assert.ok(names.has('天神地下街'));assert.ok(names.has('きらめき通り地下通路'));
  assert.ok(undergroundWays.length>50);
  assert.ok(undergroundWays.every(w=>Number.isInteger(w[0])&&w[2].length>=4&&w[2].length%2===0));
});

test('segments on an underground way are found; a parallel line 15 m away and a surface route are not', () => {
  const line=wayLine(210342323);
  const hits=undergroundSegments(line);
  assert.equal(hits.length,line.length-1);
  assert.equal(hits[0].name,'天神地下街');
  // 渡辺通り, the street above the mall (OSM ways 366459037 and 42762533, 2026-12-08): riding it is not flagged.
  const street=[[130.3991983,33.5903847],[130.3990775,33.5906751],[130.3990659,33.5907047],[130.398912,33.5911173],[130.3989053,33.5911347],
    [130.3988213,33.5913537],[130.3987524,33.5915213],[130.398743,33.5915442],[130.3984914,33.5921601],[130.3984142,33.5922432],[130.3982646,33.5923276]];
  assert.equal(undergroundSegments(street).length,0);
  assert.deepEqual(undergroundSegments([[130.4206,33.59],[130.41,33.589]]),[]);
  assert.deepEqual(undergroundSegments([[131.35,33.26],[131.36,33.27]]),[],'outside the covered area');
  assert.deepEqual(undergroundSegments(null),[]);
});

test('a route through 天神地下街 is flagged (metres, names, leg caution); walking-speed footways are marked push', async () => {
  const line=wayLine(210342323),n=line.length,rest=[[130.3985,33.5905],[130.39,33.592],[130.3515,33.5933]];
  const geometry=[...line,...rest];
  const body={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:geometry},
    properties:{summary:{distance:5600,duration:1380},segments:[{steps:[
      {distance:200,duration:120,type:11,name:'天神地下街',instruction:'Head south on 天神地下街',way_points:[0,n-1]},
      {distance:5400,duration:1260,type:1,name:'-',instruction:'Turn right',way_points:[n-1,geometry.length-1]}]}],
    extras:{waytype:{values:[[0,n-1,7],[n-1,geometry.length-1,2]],summary:[{value:7,distance:200},{value:2,distance:5400}]}}}}]};
  const {result}=await withResponse(body,()=>road(q('bike'),'ors','k'));
  assert.ok(result.bike.undergroundM>100);
  assert.deepEqual(result.bike.undergroundNames,['天神地下街']);
  assert.deepEqual(result.legs[0].cautions.sort(),['footway','underground']);
  assert.equal(result.legs[0].push,true,'6 km/h on a footway = pushing (ORS timing)');
  assert.equal(result.legs[1].cautions,undefined);
  assert.equal(result.bike.pushM,200);
});

test('car and walk responses never get bike or underground fields', async () => {
  const line=wayLine(210342323);
  const body={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:line},
    properties:{summary:{distance:200,duration:150},segments:[{steps:[{distance:200,duration:150,type:11,name:'x',instruction:'x',way_points:[0,line.length-1]}]}]}}]};
  for(const mode of ['walk','car']){const {result}=await withResponse(body,()=>road(q(mode),'ors','k'));
    assert.equal(result.bike,undefined);assert.ok(result.legs.every(l=>!l.cautions));}
});
