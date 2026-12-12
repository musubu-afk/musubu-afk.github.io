import {readFileSync} from 'node:fs';
import {createNetwork} from '../../routes/nonsan-network.js';
import {createNonsanPlanner} from '../../routes/nonsan-transit.js';

const catalog = JSON.parse(readFileSync(new URL('../../routes/data/nonsan/catalog.json',import.meta.url)));
const network = createNetwork(catalog);
// Public MUSUBU locations. The search radius is a spatial filter, not a walking guarantee.
const station = {lat:36.207272, lng:127.0925};
const hall = {lat:36.181808, lng:127.11054};
const bridge = {lat:36.1839972, lng:127.1568266};
const checks = [
  ['station-bridge',station,bridge],
  ['hall-bridge',hall,bridge],
  ['station-gaetaesa',station,{lat:36.24278,lng:127.23028}],
  ['station-gwanchoksa',station,{lat:36.18832,lng:127.11315}],
  ['station-donam',station,{lat:36.2093,lng:127.1805}],
  ['station-sunshine',station,{lat:36.10237,lng:127.10653}],
  ['station-ssanggyesa',station,{lat:36.105491,lng:127.205845}],
  ['hall-gaetaesa',hall,{lat:36.24278,lng:127.23028}]
];
let calls = 0;
const search = createNonsanPlanner(catalog, {external:async () => { calls++; throw Error('offline'); }});
const start = performance.now();
for (let i = 0; i < 100; i++) {
  const [label,origin,destination] = checks[i % checks.length];
  const result = await search({origin,destination,region:'nonsan',mode:'transit',offline:true});
  if (result.ok || result.arrivalAt) throw Error('Unverified journey');
  if (i >= checks.length) continue;
  const direct = result.reference.filter(x => x.rides.length === 1);
  const changes = result.reference.filter(x => x.rides.length === 2);
  const name = id => network.stops.get(id).name;
  console.log(label, 'direct',direct.map(x => x.rides[0].number).join(',') || '-',
    'one change',changes.length, 'example', (direct[0] || changes[0])?.rides.map(r =>
      [r.number,name(r.board),name(r.alight)].join(' ')).join(' / ') || '-');
}
console.log('100 searches, ms', Math.round(performance.now()-start), 'external', calls);
if (calls) throw Error('External calls while offline');
