import test from 'node:test';
import assert from 'node:assert/strict';
import {trackArrivals} from './live-arrivals.js';
import {prediction} from './nonsan-boarding.js';
import {labels} from './labels.js';

// Only the normalized public timing fields from the 2026-12-13 TAGO sample.
// Other test legs, timestamps, network delays and additional vehicles are synthetic.
const sample={ok:true,provider:'tago',queriedAt:'2026-12-13T13:53:56.690Z',timing:'realtime',
  arrivals:[{routeName:'201',seconds:2748,remainingStops:67}],
  diagnostic:{stage:'done',ms:6496,rawCount:1,totalCount:1,stopMatched:1,routeMatched:1}};
const at=Date.parse(sample.queriedAt),iso=s=>new Date(at+1000*s).toISOString();
const q={lang:'ko',timeMode:'now',region:'nonsan',mode:'transit',searchedAt:iso(0)};
const bus=(label='201')=>({mode:'bus',label,board:'A',alight:'B',boardPoint:[127,36],alightPoint:[127.1,36.1],
  stops:4,departAt:iso(300),arriveAt:iso(900)});
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const element=()=>({dataset:{},replaceChildren(...items){this.text=items.map(i=>i.textContent).join('\n');},
  closest(){return null;},dispatchEvent(){}});
function setup(t){
  const doc=globalThis.document,win=globalThis.window,calls=[],cache=new Map(),stops=[];
  t.mock.timers.enable({apis:['setTimeout','Date'],now:at});
  globalThis.document={hidden:false,createElement:element,addEventListener(){}};
  const invoke=(name,{signal,body})=>new Promise(resolve=>calls.push({name,signal,body,resolve}));
  globalThis.window={MUSUBU_ACCOUNT:{db:{functions:{invoke}}}};
  function start(lines=['201'],lang='ko'){
    const entries=lines.map(line=>({leg:bus(line),element:element()}));
    const stop=trackArrivals(entries,{...q,lang},cache);
    stops.push(stop);
    return {stop,views:entries.map(e=>e.element)};
  }
  t.after(()=>{for(const stop of stops)stop();globalThis.document=doc;globalThis.window=win;});
  return {calls,start,cache};
}

test('real 201 snapshot is an expiring platform estimate, never a trip or destination match',()=>{
  const leg=bus(),route={legs:[leg]};
  const read=(seconds,data=sample)=>prediction(route,leg,data,q,at+seconds*1000);
  const r=read(0);
  assert.equal(r.seconds,2748);
  assert.equal(r.remainingStops,67);
  assert.equal(r.sameTrip,false);
  assert.equal(r.arriveAt,null);
  assert.equal(read(180).kind,'realtime');
  assert.equal(read(181),null);
  assert.equal(read(-1),null);
  assert.equal(read(0,{...sample,arrivals:[{...sample.arrivals[0],routeName:'201-1'}]}),null);
  assert.equal(prediction(route,leg,sample,{...q,timeMode:'depart'},at),null);
});

test('multiple mocked vehicles skip unreachable, expired and wrong-line observations in order',()=>{
  const leg=bus(),route={legs:[{mode:'walk',durationS:70},leg]};
  const data={...sample,arrivals:[530,50,95,280].map(seconds=>({seconds,routeName:'201'}))
    .concat({seconds:120,routeName:'202'})};
  const first=prediction(route,leg,data,q,at);
  assert.equal(first.skipped,1);
  assert.equal(first.seconds,95);
  assert.deepEqual(first.following,[{seconds:280},{seconds:530}]);
  const later=prediction(route,leg,data,q,at+60_000);
  assert.equal(later.skipped,1);
  assert.equal(later.seconds,280);
  assert.deepEqual(later.following,[{seconds:530}]);
});

test('provider schedule paints first and first TAGO leg paints before a slow transfer',async t=>{
  const {start,calls}=setup(t);
  const {views:[a,b]}=start(['201','419']);
  assert.equal(calls.length,1);
  assert.equal(a.dataset.kind,'provider_estimate');
  t.mock.timers.tick(10803);
  calls[0].resolve({data:sample});await flush();
  assert.equal(calls.length,2);
  assert.equal(a.dataset.kind,'realtime');
  assert.equal(b.dataset.kind,'provider_estimate');
  const [log]=window.MUSUBU_ROUTE_STATS.tago;
  assert.equal(log.ms,10803);
  assert.equal(log.remainingMs,4307);
  assert.doesNotMatch(JSON.stringify(log),/boardPoint|alightPoint|127\.1|36\.1/);
  t.mock.timers.tick(15000);
  assert.ok(!b.text.includes(labels('ko')('liveNone')));
  calls[1].resolve({data:{ok:false,reason:'no_arrivals',diagnostic:{stage:'done',rawCount:0}}});await flush();
  assert.ok(b.text.includes(labels('ko')('liveNone')));
  assert.equal(b.dataset.live,'false');
  t.mock.timers.tick(74999);await flush();
  assert.equal(calls.length,2);
  t.mock.timers.tick(1);await flush();
  assert.equal(calls.length,3);
  assert.equal(calls[2].body.bus.line,'201');
});

test('100 concurrent subscribers share one call, including a language remount and cancellation',async t=>{
  const {calls,start}=setup(t);
  const initial=start();
  initial.stop();
  const views=Array.from({length:100},(_,i)=>start(['201'],i%2?'ja':'en'));
  for(const item of views.slice(0,-1))item.stop();
  await flush();
  assert.equal(calls.length,1);
  assert.equal(calls[0].signal.aborted,false);
  calls[0].resolve({data:sample});await flush();
  assert.equal(views.at(-1).views[0].dataset.live,'true');
  assert.equal(initial.views[0].dataset.live,'false');
  assert.equal(window.MUSUBU_ROUTE_STATS.tago.length,1);
});

test('an abandoned lookup is cancelled and its late answer cannot overwrite a new request',async t=>{
  const {start,calls,cache}=setup(t);
  start().stop();await flush();
  assert.equal(calls[0].signal.aborted,true);
  assert.equal(cache.size,0);
  const active=start();
  calls[1].resolve({data:{ok:false,reason:'no_match'}});await flush();
  calls[0].resolve({data:sample});await flush();
  assert.equal(active.views[0].dataset.live,'false');
  assert.equal([...cache.values()][0].until,Infinity);
  assert.equal(window.MUSUBU_ROUTE_STATS.tago.length,1);
});

test('quota backoff covers different trackers and timers resume only after five minutes',async t=>{
  const {start,calls}=setup(t);
  start();start(['101']);
  assert.equal(calls.length,1);
  calls[0].resolve({error:{context:{status:429}}});await flush();
  t.mock.timers.tick(299999);await flush();
  assert.equal(calls.length,1);
  t.mock.timers.tick(1);await flush();
  assert.equal(calls.length,2);
  calls[1].resolve({data:{ok:false,reason:'provider_auth'}});await flush();
  assert.equal(calls.length,2);
});

test('a response filtered out by TAGO or stale at receipt is not an empty upstream list',async t=>{
  const {start,calls}=setup(t);
  const {views}=start(['201','405'],'ja');
  calls[0].resolve({data:{ok:false,reason:'no_arrivals',diagnostic:{stage:'done',rawCount:1,routeMatched:0}}});
  await flush();
  calls[1].resolve({data:{...sample,queriedAt:iso(-181),arrivals:[{routeName:'405',seconds:360}]}});
  await flush();
  for(const view of views){
    assert.equal(view.dataset.kind,'provider_estimate');
    assert.ok(!view.text.includes(labels('ja')('liveNone')));
    assert.match(view.text,/リアルタイム情報を確認できません/);
  }
});
