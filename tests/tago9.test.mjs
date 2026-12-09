// 9단계: TAGO failures carry a non-sensitive diagnostic (stage, status, code, timing; never the key) so the cause of
// a "live data unavailable" can be told apart: an empty TAGO answer, predictions for other routes only, a TAGO error
// code, a timeout or a network failure.
import test from 'node:test';
import assert from 'node:assert/strict';
import {arrivals} from '../supabase/functions/travel-route/arrivals.js';
import {localBus,TagoError} from '../supabase/functions/travel-route/tago.js';

const mapping={cityCode:'34040',nodeId:'NSN1',routeId:'R407'};
const body=items=>({response:{header:{resultCode:'00'},body:{items:items===null?'':{item:items},totalCount:Array.isArray(items)?items.length:items?1:0}}});
const KEY='secret-test-key';

test('empty answer vs other routes at the stop vs a match: told apart by the diagnostic', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json(body(null)));
  let r=await arrivals(mapping,KEY);
  assert.equal(r.reason,'no_arrivals');assert.equal(r.diagnostic.rawCount,0);assert.equal(r.diagnostic.stage,'done');
  t.mock.restoreAll();
  t.mock.method(globalThis,'fetch',async()=>Response.json(body([{nodeid:'NSN1',routeid:'R999',routeno:'201',arrtime:120}])));
  r=await arrivals(mapping,KEY);
  assert.equal(r.reason,'no_arrivals');assert.deepEqual([r.diagnostic.rawCount,r.diagnostic.stopMatched,r.diagnostic.routeMatched],[1,1,0]);
  t.mock.restoreAll();
  t.mock.method(globalThis,'fetch',async()=>Response.json(body([{nodeid:'NSN1',routeid:'R407',routeno:'407',arrtime:180,arrprevstationcnt:2}])));
  r=await arrivals(mapping,KEY);
  assert.equal(r.ok,true);assert.equal(r.arrivals[0].seconds,180);assert.equal(r.diagnostic.routeMatched,1);
  assert.doesNotMatch(JSON.stringify(r),new RegExp(KEY),'the key never appears in a result');
});

test('arrival failures: TAGO error code, non-JSON, HTTP error, timeout — each with its stage', async t => {
  const cases=[
    [async()=>Response.json({response:{header:{resultCode:'99'}}}),'upstream','code','99'],
    [async()=>Response.json({response:{header:{resultCode:'22'}}}),'quota','code','22'],
    [async()=>new Response('<OpenAPI_ServiceResponse><returnReasonCode>30</returnReasonCode></OpenAPI_ServiceResponse>'),'upstream','parse','30'],
    [async()=>new Response('busy',{status:503}),'upstream','http',null],
    [async()=>{throw Object.assign(new Error('t'),{name:'TimeoutError'});},'upstream','timeout',null],
    [async()=>{throw new TypeError('network');},'upstream','network',null]];
  for(const [impl,reason,stage,code] of cases){
    t.mock.method(globalThis,'fetch',impl);
    const e=await arrivals(mapping,KEY).catch(e=>e);
    assert.equal(e.message,reason);assert.equal(e.diagnostic.stage,stage);assert.equal(e.diagnostic.code,code);
    assert.ok(Number.isFinite(e.diagnostic.ms));assert.doesNotMatch(JSON.stringify(e.diagnostic),new RegExp(KEY));
    t.mock.restoreAll();
  }
});

test('catalog failures (city / route list) are TagoErrors with stage and timing instead of a bare "upstream"', async t => {
  const reserve=async()=>true;
  t.mock.method(globalThis,'fetch',async()=>{throw Object.assign(new Error('t'),{name:'TimeoutError'});});
  let e=await localBus({line:'407',board:[127.1,36.2],alight:[127.2,36.21]},'k-diag-1',reserve).catch(e=>e);
  assert.ok(e instanceof TagoError);assert.equal(e.diagnostic.stage,'timeout');assert.equal(e.diagnostic.operation,'getCtyCodeList');
  t.mock.restoreAll();
  t.mock.method(globalThis,'fetch',async()=>Response.json({response:{header:{resultCode:'00'},body:{items:{item:[{citycode:1,cityname:'x'}]},totalCount:5,pageNo:1}}}));
  e=await localBus({line:'408',board:[127.1,36.2],alight:[127.2,36.21]},'k-diag-2',reserve).catch(e=>e);
  assert.ok(e instanceof TagoError);assert.equal(e.message,'incomplete');assert.equal(e.diagnostic.stage,'incomplete');
});

test('catalog resultCode 99 (HTTP 200) is asked once more; a second 99 or any other code is not retried', async t => {
  let n=0,reserved=0;const reserve=async()=>{reserved++;return true;};
  const city={response:{header:{resultCode:'00'},body:{items:{item:[{citycode:34040,cityname:'논산시'}]},totalCount:1,pageNo:1}}};
  const route={response:{header:{resultCode:'00'},body:{items:'',totalCount:0,pageNo:1}}};
  t.mock.method(globalThis,'fetch',async url=>{n++;const op=String(url).split('?')[0].split('/').pop();
    if(op==='getCtyCodeList')return Response.json(city);
    return n===2?Response.json({response:{header:{resultCode:'99'}}}):Response.json(route);});
  let r=await localBus({line:'901',board:[127.1,36.2],alight:[127.2,36.21]},'k-retry-1',reserve);
  assert.equal(r.reason,'no_match');assert.equal(n,3,'city + 99 + retried route list');assert.equal(reserved,3,'the retry is counted against the limit');
  t.mock.restoreAll();
  n=0;t.mock.method(globalThis,'fetch',async url=>{n++;return String(url).includes('getCtyCodeList')?Response.json(city):Response.json({response:{header:{resultCode:'99'}}});});
  const e=await localBus({line:'902',board:[127.1,36.2],alight:[127.2,36.21]},'k-retry-2',reserve).catch(e=>e);
  assert.ok(e instanceof TagoError);assert.equal(e.diagnostic.code,'99');assert.equal(e.diagnostic.retried,true);assert.equal(n,2,'one retry only (city list cached)');
  t.mock.restoreAll();
  n=0;t.mock.method(globalThis,'fetch',async url=>{n++;return String(url).includes('getCtyCodeList')?Response.json(city):Response.json({response:{header:{resultCode:'12'}}});});
  const e2=await localBus({line:'903',board:[127.1,36.2],alight:[127.2,36.21]},'k-retry-3',reserve).catch(e=>e);
  assert.equal(e2.diagnostic.code,'12');assert.equal(n,1,'other codes are not retried');
});
