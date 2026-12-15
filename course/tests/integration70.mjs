// PR #70 engine integration check (PHASE 03-C). NOT part of `node --test course/tests/*.test.mjs`:
// it needs PR #70's routes/ next to this course/ folder, i.e. a throwaway combined checkout:
//   git archive c60b021 | tar -x -C /tmp/x && cp -r course /tmp/x/ && node /tmp/x/course/tests/integration70.mjs
// No network: maxCalls 0 (local Fukuoka engine only) or an injected fake road result labelled FAKE.
// Prints one JSON line per scenario and exits non-zero on the first failed assertion.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const here = p => new URL(p, import.meta.url);
const {createCourseRoutes} = await import(here('../../routes/course-service.js'));
const {loadSubway} = await import(here('../../routes/fukuoka-subway.js?v=tf1'));
const {loadBusGtfs} = await import(here('../../routes/bus-gtfs.js?v=final1'));
const read = async url => ({ok: true, json: () => JSON.parse(readFileSync(url))});
await Promise.all([loadSubway(read), loadBusGtfs(read)]);

const {computeItinerary, emptyPlan, addVisit} = await import(here('../itinerary.js'));
const {createContext} = await import(here('../planner.js'));
const {courseServiceAdapter, createRouteAdapter} = await import(here('../route-adapter.js'));
const {computeBudget} = await import(here('../budget.js'));
const {places, ID} = await import(here('./fixtures.mjs'));

const NOW = Date.parse('2026-12-14T23:00:00Z'); // 2026-12-15 08:00 JST / KST
const now = () => NOW;
const ctx = createContext(places);
const results = [];
const log = (name, data) => { results.push({name, ...data}); console.log(JSON.stringify({name, ...data})); };
const plan = (region, mode, origin, start = '09:00', extra = {}) => {
  const p = emptyPlan({date: '2026-12-15', region, mode});
  p.origin = origin; p.days[0].start = start;
  return Object.assign(p, extra);
};
const legInfo = r => ({status: r.leg.status, kind: r.leg.source?.kind || null, provider: r.leg.source?.provider || null,
  leaveAt: r.leg.leaveAt, boardAt: r.leg.boardAt, arriveAt: r.leg.arriveAt, preWait: r.leg.preWaitMinutes,
  wait: r.leg.waitMinutes, transferWait: r.leg.transferWaitMinutes, transfers: r.leg.transfers,
  fare: r.leg.fare ? {amount: r.leg.fare.amount, currency: r.leg.fare.currency, child: r.leg.fare.child ?? null} : null,
  reason: r.leg.reason || null});

// 1. Hakata → Ohori by subway (official timetable, local engine, 0 Edge calls).
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const it = await computeItinerary(addVisit(plan('fukuoka', 'transit', 'st:Q137752767'), ID.ohori), ctx, adapter);
  const rec = it.legs[0];
  assert.equal(it.status, 'conditional');
  assert.ok(['scheduled', 'estimated'].includes(rec.leg.status)); // PR #70: station walks are estimates → estimated
  assert.ok(rec.leg.preWaitMinutes >= 0 && rec.wait === rec.leg.preWaitMinutes);
  const fare = computeBudget(it, {party: {adults: 2, children: 1}}).items.find(x => x.kind === 'transport');
  assert.equal(fare.cost, 'confirmed');
  assert.equal(fare.amount, 650);
  const again = await computeItinerary(addVisit(plan('fukuoka', 'transit', 'st:Q137752767'), ID.ohori), ctx, adapter);
  assert.equal(again.legs[0].arrive, rec.arrive);
  assert.equal(adapter.stats.hits, 1);
  assert.equal(routes.stats.calls, 0);
  log('hakata-ohori-subway', {status: it.status, leg: legInfo(rec), fare2a1c: fare.amount, outerCalls: adapter.stats.calls, edgeCalls: routes.stats.calls, hits: adapter.stats.hits});
}

// 2. Airport international terminal → Ohori (free connecting bus + subway).
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const it = await computeItinerary(addVisit(plan('fukuoka', 'transit', 'lm:lm-fukuoka-airport-international'), ID.ohori), ctx, adapter);
  const rec = it.legs[0];
  assert.ok(['conditional', 'draft'].includes(it.status));
  if (rec.leg.available) assert.ok(Date.parse(rec.leg.arriveAt) > Date.parse(rec.leg.leaveAt));
  else assert.equal(rec.arrive, null);
  assert.equal(routes.stats.calls, 0);
  log('airport-intl-ohori', {status: it.status, leg: legInfo(rec), edgeCalls: routes.stats.calls});
}

// 3. Imajuku (Nagisa stop, custom point) → Ohori: Nagisa bus + subway at Meinohama.
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const p = plan('fukuoka', 'transit', 'pt:imajuku', '09:00', {points: {imajuku: {lat: 33.579508, lng: 130.273576, name: 'TEST 今宿駅 정류장'}}});
  const it = await computeItinerary(addVisit(p, ID.ohori), ctx, adapter);
  const rec = it.legs[0];
  if (rec.leg.available) assert.ok(rec.leg.transfers >= 1);
  else assert.equal(rec.arrive, null);
  log('nagisa-subway-ohori', {status: it.status, leg: legInfo(rec), edgeCalls: routes.stats.calls});
}

// 4. Nonsan bus with no confirmed timetable and no Edge budget → unknown, later times empty, draft.
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const it = await computeItinerary(addVisit(addVisit(plan('nonsan', 'transit', 'st:Q623739'), ID.tapjeong), ID.donam), ctx, adapter);
  assert.equal(it.status, 'draft');
  assert.equal(it.legs[0].leg.available, false);
  assert.ok(it.legs.every(l => l.arrive == null));
  log('nonsan-bus-unknown', {status: it.status, reasons: it.legs.map(l => l.leg.reason), edgeCalls: routes.stats.calls});
}

// 5. Car / walk / bike with an injected FAKE road result (not a real API response).
for (const mode of ['car', 'walk', 'bike']) {
  const fake = async () => ({ok: true, durationS: 1500, provider: 'ors', distanceM: 4200, legs: []});
  const routes = createCourseRoutes({now, route: fake, maxCalls: 6});
  const adapter = courseServiceAdapter(routes, {now});
  const it = await computeItinerary(addVisit(plan('fukuoka', mode, 'st:Q137752767'), ID.ohori), ctx, adapter);
  const rec = it.legs[0];
  assert.equal(rec.leg.status, 'estimated');
  assert.equal(rec.leg.leaveAt, null); // road legs carry durations, not absolute times
  assert.equal(rec.arrive - rec.depart, 25);
  log('road-' + mode + '-FAKE', {status: it.status, move: rec.leg.moveMinutes, arrive: rec.arrive, edgeCalls: routes.stats.calls,
    fuel: rec.leg.vehicleCosts?.fuel ?? null});
}

// 6. Several stops in a row: Hakata → Ohori → back to Hakata (transit, return to origin).
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const p = addVisit(plan('fukuoka', 'transit', 'st:Q137752767'), ID.ohori);
  p.destination = 'origin';
  const it = await computeItinerary(p, ctx, adapter);
  const legs = it.legs;
  assert.ok(legs.length >= 2);
  const first = it.legs[0], back = it.days[0].endLeg;
  if (back?.leg.available) assert.ok(Date.parse(back.leg.leaveAt) >= Date.parse(first.leg.arriveAt));
  log('multi-stop-return', {status: it.status, legs: legs.map(legInfo), finish: it.days[0].finish, edgeCalls: routes.stats.calls});
}

// 7. Leg with no route information in the middle (KSU: JR only) → draft, nothing invented after it.
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const it = await computeItinerary(addVisit(plan('fukuoka', 'transit', 'lm:lm-kyushu-sangyo-university'), ID.ohori), ctx, adapter);
  assert.equal(it.status, 'draft');
  assert.equal(it.legs[0].arrive, null);
  log('no-route-info', {status: it.status, leg: legInfo(it.legs[0])});
}

// 8. Budget exhausted: Edge budget 0 for a Nonsan car leg → unknown('budget'), no call.
{
  let called = 0;
  const routes = createCourseRoutes({now, maxCalls: 0, route: async () => { called++; return {ok: true, durationS: 600, provider: 'ors', distanceM: 1}; }});
  const adapter = courseServiceAdapter(routes, {now});
  const it = await computeItinerary(addVisit(plan('nonsan', 'car', 'st:Q623739'), ID.donam), ctx, adapter);
  assert.equal(it.legs[0].leg.reason, 'budget');
  assert.equal(called, 0);
  assert.equal(it.status, 'draft');
  log('budget-exhausted', {status: it.status, reason: it.legs[0].leg.reason, providerCalls: called, remaining: adapter.remaining});
}

// 9. Cancel: one aborted computation does not cancel a parallel one for the same leg.
{
  let release; const gate = new Promise(r => { release = r; });
  const slow = async (q, {signal}) => { await gate; signal?.throwIfAborted?.(); return {ok: true, durationS: 900, provider: 'ors', distanceM: 3000, legs: []}; };
  const routes = createCourseRoutes({now, route: slow, maxCalls: 6});
  const adapter = courseServiceAdapter(routes, {now});
  const p = addVisit(plan('fukuoka', 'car', 'st:Q137752767'), ID.ohori);
  const c1 = new AbortController();
  const a = computeItinerary(p, ctx, adapter, {signal: c1.signal});
  const b = computeItinerary(p, ctx, adapter);
  c1.abort();
  release();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.aborted, true);
  assert.equal(rb.legs[0].leg.status, 'estimated');
  log('cancel-isolated', {aborted: ra.aborted, other: rb.legs[0].leg.status, shared: adapter.stats.shared, edgeCalls: routes.stats.calls});
}

// 10. Departure time change: 09:00 vs 10:30 — the later plan never reuses an earlier train.
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  const early = await computeItinerary(addVisit(plan('fukuoka', 'transit', 'st:Q137752767', '09:00'), ID.ohori), ctx, adapter);
  const late = await computeItinerary(addVisit(plan('fukuoka', 'transit', 'st:Q137752767', '10:30'), ID.ohori), ctx, adapter);
  assert.ok(Date.parse(late.legs[0].leg.leaveAt) >= Date.parse('2026-12-15T10:30:00+09:00'));
  assert.notEqual(late.legs[0].leg.leaveAt, early.legs[0].leg.leaveAt);
  log('departure-change', {early: early.legs[0].leg.leaveAt, late: late.legs[0].leg.leaveAt, hits: adapter.stats.hits});
}

// 11. No duplicate wrapper: the outer adapter's call budget does not double-count the Edge budget.
{
  const routes = createCourseRoutes({maxCalls: 0, now});
  const adapter = courseServiceAdapter(routes, {now});
  assert.equal(adapter.stats.budget, Infinity);
  assert.equal(adapter.stats.edge, routes.stats);
  const legacy = createRouteAdapter({provider: routes.provider, now});
  assert.equal(legacy.stats.budget, 24);
  log('single-budget', {outerBudget: String(adapter.stats.budget), edgeRemaining: routes.stats.remaining});
}
console.log(`integration70: ${results.length} scenarios passed`);
