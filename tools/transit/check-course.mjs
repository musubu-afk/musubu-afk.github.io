// Point to an isolated, read-only archive of Claude's PHASE 03-A checkout.
// No merge, writes to course/, browser credentials, or network calls.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {createCourseRoutes} from '../../routes/course-service.js';
import {loadSubway} from '../../routes/fukuoka-subway.js?v=tf1';
import {loadBusGtfs} from '../../routes/bus-gtfs.js?v=final1';
const read=async url=>({ok:true,json:()=>JSON.parse(readFileSync(url))});
await Promise.all([loadSubway(read),loadBusGtfs(read)]);
const use=name=>import(pathToFileURL(resolve(process.argv[2],'course',name.endsWith('.mjs')?name:name+'.js')));
const {computeItinerary,emptyPlan,addVisit}=await use('itinerary');
const {createContext}=await use('planner');
const {places,ID}=await use('tests/fixtures.mjs');
const ctx=createContext(places);
const route=createCourseRoutes({maxCalls:0,now:()=>Date.parse('2026-12-14T00:00:00Z')});
for(const [origin,status] of [['st:Q137752767','conditional'],['lm:lm-kyushu-sangyo-university','draft']]){
  const plan=emptyPlan({date:'2026-12-15',region:'fukuoka',mode:'transit'});
  plan.origin=origin;
  const result=await computeItinerary(addVisit(plan,ID.ohori),ctx,route);
  assert.equal(result.status,status);
  assert.equal(result.legs.length,1);
  assert.equal(result.legs[0].leg.available,status==='conditional');
  console.log(origin,'-> Ohori',result.status,result.legs[0].leg.status);
}
assert.equal(route.stats.calls,0);
