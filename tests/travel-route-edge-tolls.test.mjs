import test from 'node:test';
import assert from 'node:assert/strict';
import {road,tollUse} from '../supabase/functions/travel-route/providers.js';

// ORS GeoJSON response shaped as documented in the extra info reference
// (https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/extra-info/).
const feature=extras=>({type:'Feature',geometry:{type:'LineString',coordinates:[[130.42,33.59],[130.40,33.59],[130.35,33.593]]},
  properties:{summary:{distance:10000,duration:720},segments:[{steps:[{distance:10000,duration:720,type:11,name:'-',instruction:'Head west',way_points:[0,2]}]}],...(extras?{extras}:{})}});
async function withResponse(body,run){
  const original=globalThis.fetch;let calls=0,sent=null;
  globalThis.fetch=async(url,options)=>{calls++;sent=JSON.parse(options.body);return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});};
  try{return {result:await run(),calls,sent};}finally{globalThis.fetch=original;}
}
const q={mode:'car',lang:'ja',origin:{lat:33.59,lng:130.42},destination:{lat:33.593,lng:130.35}};
const toll={tollways:{values:[[0,1,0],[1,2,1]],summary:[{value:0,distance:4000,amount:40},{value:1,distance:6000,amount:60}]}};
const free={tollways:{values:[[0,2,0]],summary:[{value:0,distance:10000,amount:100}]}};

test('usesTolls is decided per alternative from the same single ORS call', async () => {
  const a=await withResponse({type:'FeatureCollection',features:[feature(free),feature(toll),feature(null)]},()=>road(q,'ors','test-key'));
  assert.equal(a.calls,1,'no extra provider call');
  assert.deepEqual(a.sent.extra_info,['tollways']);
  assert.equal(a.result.usesTolls,false);
  assert.equal(a.result.alternatives[0].usesTolls,true);
  assert.equal(a.result.alternatives[1].usesTolls,null,'missing extras = unknown, not "no toll"');
  for(const r of [a.result,...a.result.alternatives]){
    assert.equal(r.tollFare,undefined,'no toll amount is invented');
  }
});

test('empty, malformed or partial toll data is unknown (null)', () => {
  assert.equal(tollUse({tollways:{summary:[]}},10000),null);
  assert.equal(tollUse({tollways:{}},10000),null);
  assert.equal(tollUse(undefined,10000),null);
  assert.equal(tollUse({tollways:{summary:[{value:0,distance:6000,amount:60}]}},10000),null,'40% of the route not covered');
  assert.equal(tollUse({tollways:{summary:[{value:0,distance:'10000'}]}},10000),null);
  assert.equal(tollUse({tollways:{summary:[{value:2,distance:10000}]}},10000),null,'unknown category');
  assert.equal(tollUse({tollways:{summary:[{value:0,distance:9950,amount:100}]}},10000),false,'rounding tolerated');
  assert.equal(tollUse({tollways:{summary:[{value:1,distance:0},{value:0,distance:10000}]}},10000),false,'zero-length toll entry ignored');
  assert.equal(tollUse({tollways:{summary:[{value:1,distance:300},{value:2,distance:9700}]}},10000),true,'any toll segment is enough');
  assert.equal(tollUse(toll,0),null);
});

test('walking and avoid-toll requests keep their existing request shape', async () => {
  const walk=await withResponse({type:'FeatureCollection',features:[feature(free)]},()=>road({...q,mode:'walk'},'ors','test-key'));
  assert.equal(walk.result.usesTolls,null);
  assert.equal(walk.sent.extra_info,undefined);
  const avoid=await withResponse({type:'FeatureCollection',features:[feature(free)]},()=>road({...q,avoidTolls:true},'ors','test-key'));
  assert.deepEqual(avoid.sent.options,{avoid_features:['tollways']});
  assert.equal(avoid.result.usesTolls,false);
});
