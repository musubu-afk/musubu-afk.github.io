// Deterministic local simulations. Does not request credentials, maps or external routes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRouteCache} from '../../routes/route-cache.js';
import {createNetwork} from '../../routes/nonsan-network.js';
import {createNonsanPlanner} from '../../routes/nonsan-transit.js';
import {referenceForFailure} from '../../routes/nonsan-integration.js';

const data=JSON.parse(readFileSync(new URL('../../routes/data/nonsan/catalog.json',import.meta.url)));
const network=createNetwork(data);
let retries=0;
const search=createNonsanPlanner(data,{network,external:async()=>{retries++;throw Error('blocked');}});
const load=async()=>({network,search,checked:data.checked});
const q={region:'nonsan',mode:'transit',origin:{lat:36.207272,lng:127.0925},
  destination:{lat:36.1839972,lng:127.1568266}};
const start=performance.now();
for(let i=0;i<100;i++){
  const ref=await referenceForFailure(q,{ok:false,reason:['quota','visitor_quota','upstream','network'][i%4]},{load});
  assert.ok(ref?.items.length && ref.items.length<=3);
  assert.doesNotMatch(JSON.stringify(ref),/arrivalAt|durationS|fare/);
}
assert.equal(retries,0);
console.log('100 fallback searches in ms',Math.round(performance.now()-start),'retries',retries);
const mock=provider=>async()=>({provider,ok:true});
const burst=createRouteCache(),walk=createRouteCache(),transit=createRouteCache();
await Promise.all(Array.from({length:100},()=>burst.fetch(q,mock('google'))));
for(let i=0;i<100;i++){
  await walk.fetch({...q,mode:'walk'},mock('ors'));
  await transit.fetch({...q,timeMode:'depart',departureTime:new Date(Date.UTC(2026,11,12,0,i)).toISOString()},mock('google'));
}
assert.deepEqual([burst.stats.shared,walk.stats.cached,transit.stats.network],[99,99,100]);
console.log('100 requests per group (mock)',{burst:burst.stats,walk:walk.stats,transit:transit.stats});
