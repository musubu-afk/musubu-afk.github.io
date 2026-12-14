import {readFileSync} from 'node:fs';
import {createNetwork} from '../../routes/nonsan-network.js';
import {createNonsanPlanner} from '../../routes/nonsan-transit.js';

const catalog = JSON.parse(readFileSync(new URL('../../routes/data/nonsan/catalog.json',import.meta.url)));
const network = createNetwork(catalog);
// Public MUSUBU locations. The search radius is a spatial filter, not a walking guarantee.
import {checks} from './places.mjs';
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
