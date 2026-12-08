import test from 'node:test';
import assert from 'node:assert/strict';
import {createRouteCache,routeKey,cacheable,ROUTE_TTL_MS} from './route-cache.js';

const hakata={id:'Q137752767',lat:33.589995,lng:130.42056,name:'博多駅'};
const ohori={id:'ceb3134d',placeId:'ceb3134d',lat:33.5864,lng:130.3764,name:'大濠公園'};
const q=(extra={})=>({region:'fukuoka',country:'JP',mode:'bike',lang:'ko',origin:hakata,destination:ohori,departureTime:'2026-12-08T07:00:00Z',...extra});
const ors=(distanceM=5000)=>({ok:true,provider:'ors',distanceM,durationS:1200,legs:[],geometry:[[0,0],[1,1]]});
const tick=()=>new Promise(r=>setTimeout(r,5));

test('route key: language and departure time do not split it; places, mode and options do', () => {
  assert.equal(routeKey(q()),routeKey(q({lang:'ja',departureTime:'2026-12-08T08:00:00Z'})));
  assert.equal(routeKey(q()),routeKey(q({origin:{...hakata,name:'Hakata Station'}})),'names follow the UI language');
  for(const other of [q({mode:'walk'}),q({origin:{...hakata,lat:33.59}}),q({destination:{...ohori,lng:130.37}}),q({avoidTolls:true}),
    q({allowLoggedOrigin:true}),q({separateWalk:true}),q({region:'nonsan'}),q({origin:{...hakata,kind:'pin'}})])
    assert.notEqual(routeKey(q()),routeKey(other));
});

test('only successful openrouteservice road routes are kept', () => {
  assert.equal(cacheable(q(),ors()),true);
  assert.equal(cacheable(q({mode:'car'}),ors()),true);
  assert.equal(cacheable(q({mode:'transit'}),{...ors(),provider:'google'}),false,'Google transit is not kept');
  assert.equal(cacheable(q({mode:'transit'}),{...ors(),provider:'navitime'}),false,'NAVITIME is never kept');
  assert.equal(cacheable(q({mode:'car'}),{...ors(),provider:'fossgis'}),false);
  assert.equal(cacheable(q(),{ok:false,provider:'ors',reason:'quota'}),false,'errors are asked again');
});

test('same conditions within 5 minutes reuse the route; after that, or on refresh, ask again', async () => {
  let now=0,runs=0;const cache=createRouteCache({now:()=>now});
  const run=async()=>{runs++;return ors();};
  const a=await cache.fetch(q(),run);assert.equal(a.cached,false);
  const b=await cache.fetch(q({lang:'en'}),run);assert.equal(b.cached,true);assert.equal(b.labelLang,'ko');assert.equal(runs,1);
  now=ROUTE_TTL_MS-1;assert.equal((await cache.fetch(q(),run)).cached,true);
  now=ROUTE_TTL_MS;assert.equal((await cache.fetch(q(),run)).cached,false,'expired');assert.equal(runs,2);
  assert.equal((await cache.fetch(q(),run,{refresh:true})).cached,false,'explicit refresh');assert.equal(runs,3);
  await cache.fetch(q({mode:'walk'}),run);assert.equal(runs,4,'another mode is a new search');
  assert.deepEqual({...cache.stats},{network:4,cached:2,shared:0});
});

test('transit and errors are not reused once they arrived', async () => {
  let runs=0;const cache=createRouteCache();
  const transit=q({mode:'transit'});
  await cache.fetch(transit,async()=>{runs++;return {...ors(),provider:'google'};});
  await cache.fetch(transit,async()=>{runs++;return {...ors(),provider:'google'};});
  assert.equal(runs,2);
  await cache.fetch(q(),async()=>{runs++;return {ok:false,provider:'ors',reason:'unavailable'};});
  await cache.fetch(q(),async()=>{runs++;return ors();});
  assert.equal(runs,4,'a failed search is asked again');
  assert.equal(cache.size,1);
});

test('identical requests on the way are shared (double click, search right after the automatic one)', async () => {
  let runs=0,release;const cache=createRouteCache();
  const run=()=>{runs++;return new Promise(r=>{release=()=>r({...ors(),provider:'google'});});};
  const transit=q({mode:'transit'});
  const a=cache.fetch(transit,run),b=cache.fetch(transit,run);
  await tick();release();
  const [ra,rb]=await Promise.all([a,b]);
  assert.equal(runs,1);assert.equal(ra.r,rb.r);assert.equal(cache.stats.shared,1);
});

test('a caller that stops waiting does not cancel the request others still wait for', async () => {
  let release,signal;const cache=createRouteCache();
  const run=s=>{signal=s;return new Promise(r=>{release=()=>r(ors());});};
  const first=new AbortController();
  const a=cache.fetch(q(),run,{signal:first.signal}),b=cache.fetch(q(),run);
  first.abort();
  await assert.rejects(a,{name:'AbortError'});
  await tick();assert.equal(signal.aborted,false);
  release();assert.equal((await b).r.distanceM,5000);
});

test('when nobody waits any more the request is cancelled; a new search starts afresh', async () => {
  let runs=0,signal;const cache=createRouteCache();
  const run=s=>{runs++;signal=s;return new Promise((r,reject)=>s.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))));};
  const c=new AbortController();const a=cache.fetch(q(),run,{signal:c.signal});
  c.abort();await assert.rejects(a,{name:'AbortError'});
  await tick();assert.equal(signal.aborted,true);
  const again=cache.fetch(q(),async()=>{runs++;return ors();});
  assert.equal((await again).cached,false);assert.equal(runs,2);
});

test('a redraw in the same task joins the request instead of sending it again (language change while loading)', async () => {
  let runs=0,release;const cache=createRouteCache();
  const run=()=>{runs++;return new Promise(r=>{release=()=>r(ors());});};
  const old=new AbortController();const a=cache.fetch(q(),run,{signal:old.signal});
  old.abort();a.catch(()=>{});
  const b=cache.fetch(q({lang:'ja'}),run);
  await tick();release();
  assert.equal((await b).r.distanceM,5000);assert.equal(runs,1);
});

test('an already aborted signal never starts a request', async () => {
  let runs=0;const cache=createRouteCache();const c=new AbortController();c.abort();
  await assert.rejects(cache.fetch(q(),async()=>{runs++;return ors();},{signal:c.signal}),{name:'AbortError'});
  await tick();assert.equal(runs,0);
});
