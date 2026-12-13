import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mobileMovement} from './mobile-transit.js';
import {createNetwork, publishedSection} from './nonsan-network.js';
import {createNonsanPlanner, planScheduled} from './nonsan-transit.js';
import {routePaths} from './route-map-style.js';

const load = name => JSON.parse(readFileSync(new URL('./data/nonsan/'+name+'.json',import.meta.url)));
const data = load('catalog');
const city = JSON.parse(readFileSync(new URL('../.github/review/nonsan/municipal.json',import.meta.url)));
const network = createNetwork(data);
const routes = Object.values(data.routes);
const id = suffix => 'TSB29000'+suffix;
const stop = stopId => ({stopId});
const station = id('1311'), market = id('1314'), bridge = id('0880'), source = id('1309');
const query = {region:'nonsan',mode:'transit',origin:stop(station),destination:stop(bridge),
  departureTime:'2026-12-12T08:00:00+09:00'};

test('2026-12-12 source reconciliation and complete ordered stop references', () => {
  assert.equal(data.cityCode,'34060');
  assert.equal(routes.length,132);
  assert.equal(routes.flatMap(r=>r.stops).length,8029);
  assert.equal(new Set(routes.flatMap(r=>r.stops)).size,1520);
  assert.equal(routes.flatMap(r=>r.hours).length,205);
  assert.equal(network.patterns.size,215);
  for (const route of routes) {
    assert.ok(route.shape.vertices > 2);
    assert.equal(route.serviceConfirmed,null);
    for (const key of route.stops) {
      const [name,lng,lat] = data.stops[key];
      assert.ok(name && Number.isFinite(lng) && Number.isFinite(lat));
    }
  }
  for (const key of Object.keys(data.conflicts)) assert.ok(!network.stops.has(key));
  assert.equal(city.special.services.length,5);
  assert.equal(city.conflicts.find(c=>c.number==='314').ts,'22:10');
  assert.deepEqual(planScheduled(network,query),[]);
});

test('each pattern permits forward traversal only, with explicit route and stop identity', () => {
  for (const pattern of network.patterns.values()) {
    const ids = pattern.stops.slice(pattern.start,pattern.end+1);
    const start = ids.find(s=>network.stops.has(s) && ids.indexOf(s)===ids.lastIndexOf(s));
    const end = ids.findLast(s=>network.stops.has(s) && ids.indexOf(s)===ids.lastIndexOf(s));
    const match = network.match({routeId:pattern.routeId,number:pattern.number,board:{id:start},alight:{id:end},
      count:ids.indexOf(end)-ids.indexOf(start)});
    assert.equal(match.pattern,pattern.id);
    assert.ok(match.from < match.to);
  }
});

test('307 and 303-2 reject Digital Plaza in the wrong direction and ambiguous names', () => {
  for (const [number,alight] of [['307',id('0586')],['303-2',id('0508')]]) {
    const q = {number,alight:{id:alight}};
    assert.equal(network.match({...q,board:{id:id('0449')}}).ok,false);
    assert.equal(network.match({...q,board:{name:'논산역'}}).ok,false);
    assert.ok(network.match({...q,board:{id:station}}).ok);
    assert.equal(network.match({...q,board:{id:station},count:1}).ok,false);
  }
  assert.equal(network.match({number:'307',board:{id:station},alight:{id:id('0588')}}).ok,false);
  const {name,lng,lat} = network.stops.get(station);
  assert.equal(network.match({number:'419',board:{name,lng,lat},alight:{id:bridge}}).to,26);
});

test('verified topology has no departure, walking time or invented bus line', () => {
  const paths = network.reference({origin:network.stops.get(station),destination:network.stops.get(bridge),radius:1});
  assert.ok(paths.some(x=>x.rides[0].number==='419'));
  assert.ok(paths.every(x=>!x.arrivalAt && !x.geometry && !x.durationS));
});

// Synthetic clocks only in this test module. Real route IDs and zero-based stop order.
const clock = (h,m) => 3600*h+60*m;
const service = {start:'2026-12-12',end:'2026-12-13',weekdays:[6,0]};
function trip(number, calls, dateRule=service) {
  const pattern = [...network.patterns.values()].find(p=>p.number===number && p.start===0);
  return {pattern:pattern.id,id:'mock-'+number,verified:true,source:'test',service:dateRule,
    calls:calls.map(([order,h,m])=>({order,stopId:pattern.stops[order],arrival:clock(h,m),departure:clock(h,m)}))};
}
const direct = trip('419',[[1,8,20],[26,9,0]]);
const first = trip('307',[[1,8,5],[4,8,12]]);
const second = trip('419-1',[[4,8,15],[27,8,55]]);
const today = {...service,end:service.start};
const walk = (from,to,durationS,distanceM) => ({from,to,durationS,distanceM,verified:true,source:'test'});

test('CSA separates wait from movement, respects route order, changes and next-day runs', () => {
  assert.equal(first.calls[1].stopId,market);
  assert.equal(second.calls[0].stopId,market);
  const trips = [direct,first,second];
  const best = planScheduled(network,query,{trips})[0];
  assert.equal(best.transfers,1);
  assert.equal(best.movementS,47*60);
  assert.equal(mobileMovement(best).minutes,47);
  assert.equal(best.durationS,55*60);
  assert.equal(best.arrivalAt,'2026-12-11T23:55:00.000Z');
  assert.equal(best.timing,'schedule');
  assert.deepEqual(routePaths(query,best),[]);
  assert.equal(planScheduled(network,{...query,sort:'transfers'},{trips})[0].transfers,0);
  assert.equal(planScheduled(network,query,{trips,transferS:181})[0].transfers,0);
  const tomorrow = {...direct,service:{...service,remove:['2026-12-12']}};
  assert.equal(planScheduled(network,query,{trips:[tomorrow]})[0].arrivalAt,'2026-12-13T00:00:00.000Z');
  assert.equal(planScheduled(network,query,{trips:[{...direct,verified:false}]}).length,0);
  const wrong = structuredClone(direct);
  wrong.calls[1].stopId = source;
  assert.deepEqual(planScheduled(network,query,{trips:[wrong]}),[]);
});

test('separate verified walks are required for access, transfer between platforms and exit', () => {
  const q = {...query,origin:{id:'a'},destination:{id:'z'}};
  const transfer = trip('419',[[6,8,16],[26,9,0]],today);
  const trips = [{...first,service:today},transfer];
  const walks = [walk('a',station,120,100),walk(market,transfer.calls[0].stopId,180,150),walk(bridge,'z',300,400)];
  assert.deepEqual(planScheduled(network,q,{trips}),[]);
  const [result] = planScheduled(network,q,{trips,walks});
  assert.deepEqual(result.legs.map(l=>l.mode),['walk','bus','walk','bus','walk']);
  assert.equal(result.walkM,650);
  assert.equal(result.movementS,61*60);
  assert.equal(result.durationS,65*60);
  walks[1].durationS++;
  assert.deepEqual(planScheduled(network,q,{trips,walks}),[]);
});

test('external success is preserved, in-flight requests shared, outage falls back safely',async () => {
  let calls = 0;
  const original = {ok:true,provider:'google'};
  const external = async () => { calls++; return original; };
  const search = createNonsanPlanner(data,{external});
  const pair = await Promise.all([search(query),search(query)]);
  assert.equal(calls,1);
  assert.equal(pair[0],original);
  assert.equal(pair[1],original);
  for (const failed of [async()=>({ok:false,reason:'quota'}),async()=>{throw Error('down');}]) {
    const plan = createNonsanPlanner(data,{external:failed,trips:[direct]});
    assert.equal((await plan(query)).provider,'nonsan-bus');
    const unavailable = await createNonsanPlanner(data,{external:failed})(query);
    assert.equal(unavailable.ok,false);
    assert.ok(!unavailable.arrivalAt);
  }
  assert.equal((await search({...query,offline:true})).ok,false);
  assert.equal(calls,1);
});

test('published terminal windows are day-specific and never projected onto other stops', () => {
  const hours = network.terminalHours('TSB290000072','공휴일');
  assert.equal(hours.count,7);
  assert.equal(hours.start.first,'06:50');
  assert.equal(hours.turnaround.stopId,id('0586'));
  assert.equal(network.terminalHours('TSB290000072','평일').count,8);
  assert.equal(network.terminalHours('TSB290000072'),null);
  assert.equal(network.terminalHours('TSB290000065').turnaround,null);
  assert.equal(network.terminalHours('TSB290000151').start.first,'10:45');
  assert.equal(network.terminalHours('TSB290000151').turnaround.first,'11:35');
});

test('calendar exceptions, previous service day, missing walkers and unverified geometry fail safely', () => {
  const late = trip('419',[[1,24,10],[26,24,55]],today);
  const midnight = {...query,departureTime:'2026-12-13T00:05:00+09:00'};
  assert.equal(planScheduled(network,midnight,{trips:[late]})[0].durationS,3000);
  const cancelled = {...late,service:{...today,remove:['2026-12-12']}};
  assert.deepEqual(planScheduled(network,midnight,{trips:[cancelled]}),[]);
  assert.equal(planScheduled(network,query,{trips:[direct],walks:[]})[0].legs[0].geometry,null);
  assert.deepEqual(planScheduled(network,{...query,origin:{id:'a'}},{trips:[direct],walks:[]}),[]);
});

test('real catalog offline fallback indexes both stop IDs and coordinates',async () => {
  const result = await createNonsanPlanner(data)({...query,offline:true});
  assert.ok(result.reference.some(c=>c.rides.length===1 && c.rides[0].number==='419'));
  assert.equal(result.ok,false);
  assert.equal(result.reason,'unverified_schedule');
});

test('shape clip stays on published links and rejects insufficient or reversed sections', () => {
  const source = {positions:[0.5,1,2.5],shape:[[0,0],[0,2],[4,2],[4,8]]};
  assert.deepEqual(publishedSection(source,0,2),[[0,1],[0,2],[4,2],[4,5]]);
  assert.equal(publishedSection(source,0,1),null);
  assert.equal(publishedSection(source,2,0),null);
  assert.equal(publishedSection(null,0,1),null);
});

test('a verified local trip avoids external calls and receives no guessed live update', async () => {
  let calls = 0;
  const search = createNonsanPlanner(data,{trips:[direct],external:()=>{ calls++; }});
  const result = await search({...query,localFirst:true});
  assert.equal(calls,0);
  assert.equal(result.timing,'schedule');
  assert.equal(result.provider,'nonsan-bus');
  assert.equal(result.fare,null);
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(search(query,{signal:abort.signal}), {name:'AbortError'});
});

test('walking preference and pickup restrictions are enforced on the same service day', () => {
  const origin = {id:'hotel'};
  const walks = [walk(origin.id,station,240,240),walk(origin.id,market,60,60)];
  const trips = [trip('419',[[1,8,5],[26,8,50]],today),{...second,service:today}];
  const q = {...query,origin};
  assert.equal(planScheduled(network,q,{trips,walks})[0].walkM,240);
  assert.equal(planScheduled(network,{...q,sort:'walk'},{trips,walks})[0].walkM,60);
  trips[0].calls[0].pickup = false;
  assert.equal(planScheduled(network,q,{trips,walks})[0].walkM,60);
});

test('municipal discrepancies block timetable use, and a timezone is required', () => {
  for (const number of city.conflicts.flatMap(issue => issue.hold || [])) {
    const routeId = Object.keys(data.routes).find(key => data.routes[key].number === number);
    assert.equal(network.terminalHours(routeId,'평일'),null);
    assert.equal(data.routes[routeId].review,'municipal');
  }
  assert.deepEqual(planScheduled(network,{...query,departureTime:'2026-12-12T08:00:00'},{trips:[direct]}),[]);
});
