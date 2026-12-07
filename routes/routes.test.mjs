import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateRoute,externalLinks} from './service.js';
import {road,koreanTransit,japaneseTransit} from '../supabase/functions/travel-route/providers.js';
import {arrivals} from '../supabase/functions/travel-route/arrivals.js';
const q={origin:{lat:36.21,lng:127.09,name:'역'},destination:{lat:36.20,lng:127.18,name:'서원'},via:[],country:'KR',lang:'ko',mode:'walk',departureTime:'2026-12-02T00:00:00Z'};
function fixture(t,data){return t.mock.method(globalThis,'fetch',async()=>Response.json(data));}
test('typed address goes to the correct external mode without authorizing a provider call',async()=>{
  const r=await calculateRoute({...q,origin:{name:'駅 & 港'}},{account:null});
  assert.equal(r.reason,'address');assert.equal(r.fare,null);
  const url=new URL(r.externalLinks[0].url);assert.equal(url.searchParams.get('origin'),'駅 & 港');assert.equal(url.searchParams.get('travelmode'),'walking');
  assert.ok(externalLinks({...q,country:'JP',mode:'transit'}).some(l=>l.url==='https://jik.nishitetsu.jp/'));
});
test('ORS segments retain actual geometry and units',async t=>{
  const geometry={type:'LineString',coordinates:[[127,36],[127.1,36.1]]};
  const f=fixture(t,{features:[{geometry,properties:{summary:{distance:130,duration:98},segments:[{steps:[{distance:130,duration:98,way_points:[0,1]}]}]}}]});
  const r=await road(q,'ors','test');assert.deepEqual(r.legs[0].geometry,geometry.coordinates);assert.equal(r.durationS,98);
  assert.match(f.mock.calls[0].arguments[0],/^https:\/\/api\.heigit\.org\/openrouteservice\/v2\/directions\/foot-walking/);
});
test('absent Korean fares and non-geometry stop sequences remain unknown',async t=>{
  fixture(t,{result:{searchType:0,path:[{info:{totalTime:18},subPath:[{trafficType:3,sectionTime:3},{trafficType:2,lane:[{busNo:'fixture'}],startName:'A',endName:'B',stationCount:4}]}]}});
  const r=await koreanTransit(q,'test');assert.equal(r.fare,null);assert.equal(r.geometry,null);assert.equal(r.durationS,1080);assert.equal(r.legs[1].board,'A');
});
test('NAVITIME Basic uses averages, original labels, no route shapes',async t=>{
  const f=fixture(t,{items:[{summary:{move:{time:18,transit_count:1,fare:{unit_0:300}}},sections:[{type:'point',name:'A'},{type:'move',move:'local_train',line_name:'テスト'},{type:'point',name:'B'}]}]});
  const r=await japaneseTransit(q,'test',{lat:33.5864,lng:130.3764});assert.equal(r.timing,'average');assert.equal(r.legs[0].label,'テスト');assert.equal(r.currency,'JPY');
  assert.equal(r.geometry,null);assert.equal(f.mock.calls[0].arguments[0].searchParams.get('bus_data'),'none');
});
test('TAGO only reports measured arrivals with both exact identifiers',async t=>{
  fixture(t,{response:{header:{resultCode:'00'},body:{items:{item:[{nodeid:'A',routeid:'B',arrtime:290,routeno:'fixture'},{nodeid:'A',routeid:'C',arrtime:14}]}}}});
  const r=await arrivals({nodeId:'A',routeId:'B',cityCode:'fixture'},'test');assert.equal(r.arrivals.length,1);assert.equal(r.arrivals[0].seconds,290);
});
test('OSRM reports a destination outside the road network as no route',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({code:'NoSegment'},{status:400}));
  await assert.rejects(road(q,'fossgis'),/no_route/);
});
import {googleTransit} from '../supabase/functions/travel-route/google.js';
import {estimates} from './estimates.js';
test('Google transit distinguishes walking, scheduled boarding, unknown fare and alternatives',async t=>{
  const step={travelMode:'TRANSIT',staticDuration:'90s',transitDetails:{headsign:'B',stopDetails:{departureStop:{name:'A'},arrivalStop:{name:'B'}},transitLine:{nameShort:'7',vehicle:{type:'BUS'}}}};
  const route={duration:'180s',distanceMeters:500,legs:[{steps:[{travelMode:'WALK',staticDuration:'40s'},step]}]};
  fixture(t,{routes:[route,{...route,duration:'240s'}]});
  const r=await googleTransit(q,'test');
  assert.equal(r.legs[1].board,'A');assert.equal(r.legs[1].mode,'bus');assert.equal(r.fare,null);assert.equal(r.transfers,0);assert.equal(r.alternatives[0].durationS,240);
});
test('cost assumptions apply only to driving and the local taxi rate area',()=>{
  const opt={distanceM:20200,geometry:[[127.09,36.20],[127.18,36.21]]};
  assert.equal(estimates(q,opt).fuelCost,undefined);assert.equal(estimates({...q,mode:'car'},opt).fuelCost,1855);
  assert.ok(estimates({...q,mode:'car'},opt).taxiFare>4000);
  assert.equal(estimates({...q,mode:'car'},{...opt,geometry:[[127,37]]}).taxiFare,undefined);
});
