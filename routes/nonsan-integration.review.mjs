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
