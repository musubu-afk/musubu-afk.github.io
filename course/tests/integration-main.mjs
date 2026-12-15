// PHASE 04 mock integration against the LATEST main (RELEASE 02-F, routes/course-service.js read-only).
// NOT part of `node --test course/tests/*.test.mjs`: run in a throwaway combined tree:
//   git archive origin/main | tar -x -C /tmp/x && cp -r course /tmp/x/ && node /tmp/x/course/tests/integration-main.mjs
// No network: Edge budget 0 (the local Fukuoka engine only), no Supabase, no map tiles.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const here = p => new URL(p, import.meta.url);
const {createCourseRoutes} = await import(here('../../routes/course-service.js'));
const {loadSubway} = await import(here('../../routes/fukuoka-subway.js?v=tf1'));
const {loadBusGtfs} = await import(here('../../routes/bus-gtfs.js?v=final1'));
const {geoOptions, fix} = await import(here('../../routes/location.js'));
const read = async url => ({ok: true, json: () => JSON.parse(readFileSync(url))});
await Promise.all([loadSubway(read), loadBusGtfs(read)]);

const {computeItinerary, emptyPlan, addVisit} = await import(here('../itinerary.js'));
const {createContext, createPlan} = await import(here('../planner.js'));
const {courseServiceAdapter} = await import(here('../route-adapter.js'));
const {walkEstimate, planWalk} = await import(here('../walk.js'));
const {explainSelection, packReasons} = await import(here('../reasons.js'));
const {coursePlaces, createHostOptions, locateOnce, directionsRequest} = await import(here('../integration/host.js'));
const {places, ID} = await import(here('./fixtures.mjs'));

const NOW = Date.parse('2026-12-14T23:00:00Z'); // 2026-12-15 08:00 JST / KST
const now = () => NOW;
const out = (name, data) => console.log(JSON.stringify({name, ...data}));

// Main's explore.js field list (read from the file, so a change there shows up here).
const explore = readFileSync(here('../../explore.js'), 'utf8');
const fields = explore.match(/from\('places'\)\.select\('([^']+)'/)[1].split(',');
for (const f of ['id', 'region', 'latitude', 'longitude', 'name', 'kind', 'category', 'translations', 'is_example', 'status', 'image_url', 'reason', 'address', 'story_key'])
  assert.ok(fields.includes(f), 'main still selects ' + f);
assert.ok(!fields.includes('author_id'), 'main does not select author ids for places');
out('explore-fields', {fields: fields.length});

const rows = coursePlaces(places.map(p => ({...p, author_id: 'NOPE'})));
assert.ok(!JSON.stringify(rows).includes('NOPE'));
const ctx = createContext(rows);
const routes = createCourseRoutes({maxCalls: 0, now});
const adapter = courseServiceAdapter(routes, {now});

// 1. My own course in Fukuoka by subway: Hakata → Ohori, timetable leg with fare and boarding time.
{
  const p = emptyPlan({date: '2026-12-15', region: 'fukuoka', mode: 'transit'}); p.kind = 'custom'; p.origin = 'st:Q137752767';
  const it = await computeItinerary(addVisit(p, ID.ohori), ctx, adapter);
  const leg = it.legs[0].leg;
  assert.ok(leg.available && leg.boardAt && leg.fare?.amount === 260);
  out('custom-subway', {status: it.status, boardAt: leg.boardAt, fare: leg.fare.amount, stats: typeof routes.stats === 'function' ? routes.stats() : routes.stats ?? null, remaining: typeof routes.remaining === 'function' ? routes.remaining() : routes.remaining ?? null});
}
// 2. Walk in Fukuoka on the real service with no Edge budget: no walking distance is invented.
{
  const P = {lat: 33.5890, lng: 130.3830};
  const {plan} = planWalk(ctx, {region: 'fukuoka', date: '2026-12-15', start: '10:00', from: 'pt:here', point: P, points: {here: {...P, name: 'TEST'}}, minutes: 60, km: 2, loop: true});
  const est = walkEstimate(await computeItinerary(plan, ctx, adapter));
  assert.ok(est.hops.length && est.hops.every(h => h.basis === 'straight' && h.routeM == null));
  assert.equal(est.totalMin, null);
  out('walk-no-budget', {hops: est.hops.length, straightM: est.straightM, routeM: est.routeM});
}
// 3. Recommended course reasons on the same registry.
{
  const {plan, recommendation} = createPlan({region: 'nonsan', date: '2026-12-15', tripType: 'day', purposes: ['history']}, ctx);
  const why = packReasons(explainSelection(recommendation, {date: plan.date, days: 1}));
  assert.equal(Object.keys(why).length, recommendation.selected.length);
  out('recommend-reasons', {places: Object.keys(why).length, sample: Object.values(why)[0]});
}
// 4. Current position with main's geoOptions and fix() (fake geolocation).
{
  let used = null;
  const geo = {getCurrentPosition: (ok, _e, o) => { used = o; ok({coords: {latitude: 33.59, longitude: 130.38, accuracy: 15, speed: 0, heading: null}, timestamp: Date.now()}); }};
  const p = await locateOnce({geolocation: geo, options: geoOptions, fix})();
  assert.deepEqual(p, {lat: 33.59, lng: 130.38}); assert.deepEqual(used, geoOptions);
  const far = {getCurrentPosition: ok => ok({coords: {latitude: 33.59, longitude: 130.38, accuracy: 500}, timestamp: Date.now()})};
  assert.equal(await locateOnce({geolocation: far, options: geoOptions, fix})(), null, 'main rejects a 500 m fix');
  out('locate-main-rules', {options: geoOptions});
}
// 5. Host options and the directions hand-over.
{
  const o = createHostOptions({explore: {places}, routes});
  assert.equal(o.routes, routes); assert.deepEqual(o.communityCourses, []);
  const req = directionsRequest(ctx.info(ID.ohori), {mode: 'transit'});
  assert.equal(req.destination.placeId, ID.ohori);
  out('host-options', {routes: !!o.routes, directions: req.destination.name});
}
// 6. PHASE 04-B: the host events connectHost() listens to are still sent by main (read from the files), and the
// approved place list is still exposed; a place approved later reaches the course after musubu:places-loaded.
{
  const regions = readFileSync(here('../../regions.js'), 'utf8'), i18n = readFileSync(here('../../i18n.js'), 'utf8');
  assert.ok(/dispatchEvent\(new Event\('musubu:places-loaded'\)\)/.test(explore), 'explore.js sends musubu:places-loaded');
  assert.ok(/get places\(\)\{return places;\}/.test(explore), 'MUSUBU_EXPLORE.places');
  assert.ok(/\.eq\('status','approved'\)/.test(explore), 'explore.js reads approved places only');
  assert.ok(regions.includes('musubu:regionchange'), 'regions.js sends musubu:regionchange');
  assert.ok(i18n.includes('musubu:languagechange'), 'i18n.js sends musubu:languagechange');
  const {connectHost} = await import(here('../integration/host.js'));
  const live = places.map(p => ({...p}));
  const hostCtx = createContext(() => coursePlaces(live), {includeUserPlaces: true});
  const target = new EventTarget(), planner = {refreshPlaces: () => hostCtx.refresh()};
  const off = connectHost(planner, {target});
  const before = hostCtx.candidates('fukuoka').length;
  live.push({...live.find(p => p.id === ID.ohori), id: 'later-approved', name: '나중에 승인된 장소', kind: 'resident', latitude: 33.5900, longitude: 130.3990, category_version: 3});
  target.dispatchEvent(new Event('musubu:places-loaded'));
  assert.equal(hostCtx.candidates('fukuoka').length, before + 1);
  assert.ok(!('category_version' in coursePlaces(live).at(-1)), 'new main fields are not passed on');
  off();
  out('host-events', {regions: true, language: true, placesLoaded: true, added: 1});
}
console.log('integration-main: 7 checks passed');
