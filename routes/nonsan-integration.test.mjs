import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNetwork} from './nonsan-network.js';
import {createNonsanPlanner,planScheduled} from './nonsan-transit.js';
import {matchBus,referenceForFailure,reviewIndependentLayers} from './nonsan-integration.js';
import {nonsanBusSegments} from './nonsan-walk-stops.js';
import {nonsanWalkJobs,resolveNonsanWalk} from './nonsan-walk-overlay.js';
import {createRouteCache} from './route-cache.js';

const data=JSON.parse(readFileSync(new URL('./data/nonsan/catalog.json',import.meta.url)));
const network=createNetwork(data);
const search=createNonsanPlanner(data,{network});
const load=async()=>({network,search,checked:data.checked});
const q={region:'nonsan',mode:'transit',lang:'ko',origin:{lat:36.207272,lng:127.0925,stationType:'train'},
  destination:{lat:36.1839972,lng:127.1568266,id:'96403b1b-e074-412f-8f9a-eb3cc8864b97'},
  departureTime:'2026-12-12T08:00:00+09:00'};
const xy=p=>[p.lng,p.lat];
function pair(number,from,to){
  const [routeId,r]=Object.entries(data.routes).find(([,r])=>r.number===number);
  const start=network.stops.get(r.stops[from]),end=network.stops.get(r.stops[to]);
  return {line:number,boardName:start.name,alightName:end.name,board:xy(start),alight:xy(end),count:to-from,routeId};
}

test('six historical pairs resolve through the catalog in each locale without manual fallback',()=>{
  assert.equal(nonsanBusSegments.length,6);
  nonsanBusSegments.forEach(({line,routeId,board,alight},i)=>{
    const bus={line,board:xy(board),alight:xy(alight),count:[23,10,15,3,7,1][i]};
    for(const lang of ['ko','ja','en']){
      const result=matchBus(network,{...bus,boardName:lang==='ko'?board.name:'A',alightName:lang==='ko'?alight.name:'B'},lang);
      assert.equal(result?.routeId,routeId);
      assert.equal(result.board,board.id);
      assert.equal(result.alight,alight.id);
      assert.equal(result.stops.length,bus.count+1);
    }
  });
});

test('new matches, count disagreement, wrong direction, branch, weekend order, and distance limit',()=>{
  for(const bus of [pair('408-3',56,64),pair('407',41,49),pair('419-1',1,27),pair('422',1,27)]){
    assert.equal(matchBus(network,bus,'ko')?.routeId,bus.routeId);
    assert.equal(matchBus(network,{...bus,count:undefined},'ko'),null);
    assert.equal(matchBus(network,{...bus,routeId:'TSB000'},'ko'),null);
  }
  assert.equal(matchBus(network,{...pair('318-1',7,34),count:26},'ko'),null);
  assert.equal(matchBus(network,pair('409',1,16),'ko'),null);
  assert.equal(matchBus(network,pair('802',1,4),'ko'),null);
  const x=pair('419',16,26);
  assert.ok(matchBus(network,{...x,boardName:'건양대학교 · 와야리'},'ko'));
  assert.equal(matchBus(network,{...x,board:[x.board[0],x.board[1]+0.00042]},'ko'),null);
  assert.equal(matchBus(network,{...x,boardName:'다른 정류장'},'ko'),null);
});

test('a second eligible direction with the same count is not resolved by proximity alone',()=>{
  const catalog=structuredClone(data);
  catalog.routes.duplicate=catalog.routes.TSB290000151;
  const x=pair('419',16,26);
  assert.equal(matchBus(createNetwork(catalog),{...x,routeId:null},'ko'),null);
});

const walk={mode:'walk',durationS:100,distanceM:100};
function ride(b,departAt,arriveAt){
  return {mode:'bus',label:b.line,board:b.boardName,alight:b.alightName,boardPoint:b.board,
    alightPoint:b.alight,stops:b.count,departAt,arriveAt};
}
const route={provider:'google',legs:[walk,ride(pair('402',1,16),'2026-12-12T08:02:00+09:00','2026-12-12T08:30:00+09:00'),
  walk,ride(pair('420',22,23),'2026-12-12T09:00:00+09:00','2026-12-12T09:03:00+09:00'),walk]};
test('only missing selected walking legs are queried, with official coordinates and untouched schedules',async()=>{
  const original=structuredClone(route);
  const jobs=nonsanWalkJobs(q,route,network);
  assert.deepEqual(jobs.map(j=>[j.role,j.from.name,j.to.name]),[
    ['access',undefined,'논산역'],['transfer','두월1리','종연리'],['egress','종연3리',undefined]]);
  const run=async f=>f();
  let calls=0;
  const failed=await resolveNonsanWalk(q,route,{catalog:network,run,walk:async()=>{calls++;return {ok:false,reason:'quota'};}});
  assert.equal(failed.unresolved,3);
  assert.equal(calls,1);
  assert.deepEqual(route,original);
  assert.equal(reviewIndependentLayers,false);
  const detailed={...route,legs:route.legs.map(l=>l.mode==='walk'?{...l,geometry:[[0,0],[0,1],[0,2]]}:l)};
  assert.deepEqual(nonsanWalkJobs(q,detailed,network),[]);
});

test('failures yield labelled references with terminal hours but no passenger timeline',async()=>{
  let loads=0;
  const opts={load:()=>{loads++;return load();}};
  for(const result of [{ok:true},{reason:'private_origin'},{reason:'address'}])
    assert.equal(await referenceForFailure(q,result,opts),null);
  assert.equal(await referenceForFailure({...q,region:'fukuoka'},{reason:'quota'},opts),null);
  assert.equal(await referenceForFailure({...q,mode:'walk'},{reason:'quota'},opts),null);
  assert.equal(loads,0);
  for(const reason of ['quota','visitor_quota','no_route','upstream','unavailable','provider_auth']){
    const ref=await referenceForFailure(q,{ok:false,reason},opts);
    assert.equal(ref.items[0][0].windows[0].name,'논산시내버스정류장.덕성여객');
    assert.equal(ref.items[0][0].windows[0].first,'10:45');
    assert.ok(!/arrivalAt|fare|departAt|durationS|geometry/.test(JSON.stringify(ref)));
  }
  assert.equal(await referenceForFailure(q,{reason:'quota'},{load:async()=>{throw Error('offline');}}),null);
});

test('two changes use two exact platform IDs and require verified service times for an ETA',async()=>{
  const req={...q,origin:{stopId:'TSB290001323'},destination:{stopId:'TSB290001286'}};
  assert.equal(network.reference(req).length,0);
  const ref=await referenceForFailure(req,{reason:'quota'},{load});
  const rides=ref.items[0];
  assert.equal(rides.length,3);
  assert.deepEqual(rides.map(r=>r.number),['102','104','801']);
  const trips=rides.map((leg,i)=>{
    const p=network.patterns.get(leg.pattern);
    const calls=[leg.from,leg.to].map((order,j)=>{
      const time=8*3600+i*900+j*600;
      return {stopId:p.stops[order],order,arrival:time,departure:time};
    });
    return {id:'mock-'+i,pattern:p.id,calls,verified:true,source:'test',service:{add:['2026-12-12']}};
  });
  assert.equal(trips[0].calls[1].stopId,trips[1].calls[0].stopId);
  assert.equal(trips[1].calls[1].stopId,trips[2].calls[0].stopId);
  assert.equal(planScheduled(network,req,{trips,maxTransfers:1}).length,0);
  const [r]=planScheduled(network,req,{trips});
  assert.equal(r.transfers,2);
  assert.equal(r.movementS,1800);
  assert.equal(r.durationS,2400);
  assert.equal(planScheduled(network,{...req,departureTime:'2026-12-12T23:59:00+09:00'},{trips}).length,0);
});

test('explicit departure times do not share an in-flight journey and external transit is not stored',async()=>{
  const cache=createRouteCache();
  let runs=0;
  const fire=departureTime=>cache.fetch({...q,departureTime,timeMode:'depart'},async()=>{
    runs++;return {ok:true,provider:'google',departureTime};
  });
  const a=q.departureTime,b='2026-12-12T10:00:00+09:00';
  const responses=await Promise.all([fire(a),fire(b),fire(a)]);
  assert.equal(runs,2);
  assert.deepEqual(responses.map(x=>x.r.departureTime),[a,b,a]);
  assert.equal(cache.size,0);
});
