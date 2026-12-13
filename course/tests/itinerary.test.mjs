import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext} from '../planner.js';
import {emptyPlan, computeItinerary, addVisit, removeItem, moveBy, setStay, addMeal, addBreak, setDayTimes,
  CourseEditError, itemsByDay} from '../itinerary.js';
import {createRouteAdapter, mockProvider} from '../route-adapter.js';
import {clock} from '../constraints.js';
import {places, ID, WED, MON} from './fixtures.mjs';
const ctx = createContext(places);

// Builds a plan with visits (and optional overrides) in order.
function plan(ids, opts = {}) {
  let p = emptyPlan({region: opts.region || 'nonsan', date: opts.date || MON, mode: opts.mode || 'car', days: opts.days});
  Object.assign(p, {origin: opts.origin || null, destination: opts.destination || null});
  for (const id of ids) p = addVisit(p, id, opts.stays?.[id] ? {stay: opts.stays[id]} : {});
  return p;
}
const testAdapter = (table, o = {}) => createRouteAdapter({provider: mockProvider(table, o), production: false, maxCalls: 50});
const visits = it => it.days.flatMap(d => d.entries.filter(e => e.type === 'visit'));

test('no route engine: legs are unknown, later times are not invented, status is draft', async () => {
  const it = await computeItinerary(plan([ID.gaetae, ID.tapjeong]), ctx, createRouteAdapter());
  const [a, b] = visits(it);
  assert.equal(clock(a.start), '09:00');
  assert.equal(b.start, null, 'no time after an unknown leg');
  assert.equal(it.legs[0].leg.status, 'unknown');
  assert.equal(it.legs[0].leg.reason, 'engine_pending');
  assert.equal(it.status, 'draft');
  assert.equal(it.days[0].finish, null);
});

test('mock providers are refused by a production adapter', async () => {
  const prod = createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 10})});
  const it = await computeItinerary(plan([ID.gaetae, ID.tapjeong]), ctx, prod);
  assert.equal(it.legs[0].leg.reason, 'mock_blocked');
  assert.equal(prod.stats.blocked, 1);
});

test('known legs give a timetable; changing a stay moves later items only', async () => {
  const adapter = testAdapter({[ID.gaetae + '>' + ID.tapjeong + '|car']: {status: 'estimated', totalMinutes: 25}});
  let p = plan([ID.gaetae, ID.tapjeong]);
  let it = await computeItinerary(p, ctx, adapter);
  let [a, b] = visits(it);
  assert.deepEqual([clock(a.start), clock(a.end), clock(b.start), clock(b.end)], ['09:00', '09:45', '10:10', '11:40']);
  assert.equal(it.status, 'conditional');
  p = setStay(p, p.items[0].uid, 75);
  it = await computeItinerary(p, ctx, adapter);
  [a, b] = visits(it);
  assert.deepEqual([clock(a.end), clock(b.start)], ['10:15', '10:40']);
  assert.equal(a.stay.basis, 'user');
  assert.equal(adapter.stats.calls, 1, 'car leg reused from cache: only changed legs are requested');
  assert.equal(adapter.stats.hits, 1);
});

test('timetable legs give a conditional schedule; only individually verified legs give verified', async () => {
  // 03-B §5: a timetable alone must not promote the itinerary to verified.
  const sched = {status: 'scheduled', totalMinutes: 30, departAt: '2026-12-14T10:00:00+09:00', arriveAt: '2026-12-14T10:30:00+09:00'};
  const s = await computeItinerary(plan([ID.gaetae, ID.tapjeong], {mode: 'transit', stays: {[ID.gaetae]: 45, [ID.tapjeong]: 60}}), ctx,
    testAdapter({[ID.gaetae + '>' + ID.tapjeong + '|transit']: sched}));
  assert.equal(s.status, 'conditional');
  const leg = {status: 'verified', totalMinutes: 30, departAt: '2026-12-14T10:00:00+09:00', arriveAt: '2026-12-14T10:30:00+09:00'};
  const first = {status: 'verified', totalMinutes: 15, departAt: '2026-12-14T08:45:00+09:00', arriveAt: '2026-12-14T09:00:00+09:00'};
  const adapter = testAdapter({['origin>' + ID.gaetae + '|transit']: first, [ID.gaetae + '>' + ID.tapjeong + '|transit']: leg});
  const p = plan([ID.gaetae, ID.tapjeong], {mode: 'transit', origin: 'st:Q623739', days: [{start: '08:45', end: '18:00'}],
    stays: {[ID.gaetae]: 45, [ID.tapjeong]: 60}});
  const it = await computeItinerary(p, ctx, adapter);
  const [a, b] = visits(it);
  assert.equal(clock(a.end), '09:45');
  assert.equal(it.legs[1].wait, 15, 'wait for the 10:00 departure');
  assert.equal(clock(b.start), '10:30');
  assert.equal(it.status, 'verified');
  // Without an origin the first move is unknown: never verified (03-B §9).
  const noOrigin = await computeItinerary({...p, origin: null}, ctx, adapter);
  assert.equal(noOrigin.status, 'conditional');
  assert.ok(noOrigin.warnings.some(w => w.type === 'originMissing'));
});

test('a departure earlier than the previous arrival is rejected (needs refresh)', async () => {
  const leg = {status: 'scheduled', totalMinutes: 30, departAt: '2026-12-14T09:30:00+09:00', arriveAt: '2026-12-14T10:00:00+09:00'};
  const it = await computeItinerary(plan([ID.gaetae, ID.tapjeong], {mode: 'transit'}), ctx,
    testAdapter({[ID.gaetae + '>' + ID.tapjeong + '|transit']: leg}));
  assert.equal(it.legs[0].issue, 'departBeforeReady');
  assert.equal(visits(it)[1].start, null);
  // 03-B §13: a conflict makes the schedule 'review' (재검토 필요); 03-A had no separate status.
  assert.equal(it.status, 'review');
  assert.ok(it.conflicts.some(c => c.type === 'departBeforeReady'));
});

test('no service: leg is not running and the plan needs review (never confirmed)', async () => {
  const it = await computeItinerary(plan([ID.gaetae, ID.tapjeong], {mode: 'transit'}), ctx,
    testAdapter({[ID.gaetae + '>' + ID.tapjeong + '|transit']: {status: 'not_running', running: false}}));
  assert.equal(it.legs[0].leg.status, 'not_running');
  assert.ok(it.conflicts.some(c => c.type === 'notRunning'));
  // 03-B §13: conflicts → 'review'. Still not verified/conditional, as in 03-A.
  assert.equal(it.status, 'review');
  assert.equal(visits(it)[1].start, null);
});

test('holiday, last entry and end-time overrun are reported', async () => {
  const hol = await computeItinerary(plan([ID.sunshine], {date: WED}), ctx, testAdapter({}));
  assert.ok(hol.conflicts.some(c => c.type === 'holiday' && c.place === ID.sunshine));
  const late = await computeItinerary(plan([ID.tapjeong], {days: [{start: '16:40', end: '18:00'}]}), ctx, testAdapter({}));
  assert.equal(visits(late)[0].issue, 'lastEntry');
  const long = await computeItinerary(plan([ID.onbit], {stays: {[ID.onbit]: 240}, days: [{start: '09:00', end: '12:00'}]}), ctx, testAdapter({}));
  assert.equal(long.days[0].overrun, 60);
  assert.ok(long.conflicts.some(c => c.type === 'overrun' && c.minutes === 60));
});

test('a holiday is still shown when travel time is unknown', async () => {
  const it = await computeItinerary(plan([ID.gaetae, ID.sunshine], {date: WED}), ctx, createRouteAdapter());
  assert.equal(visits(it)[1].start, null);
  assert.ok(it.conflicts.some(c => c.type === 'holiday'));
});

test('meals and breaks take time; lunch waits until notBefore', async () => {
  const adapter = testAdapter({}, {defaultMinutes: 10});
  let p = plan([ID.gaetae, ID.tapjeong]);
  p = addMeal(p, {index: 1, minutes: 60, notBefore: '11:30'});
  p = addBreak(p, {minutes: 20});
  const it = await computeItinerary(p, ctx, adapter);
  const e = it.days[0].entries;
  assert.deepEqual(e.map(x => x.type), ['visit', 'meal', 'visit', 'break']);
  assert.equal(clock(e[1].start), '11:30');
  assert.equal(e[1].wait, 105, 'free time 09:45–11:30 is recorded');
  assert.equal(clock(e[1].end), '12:30');
  assert.equal(clock(e[2].start), '12:40');
  assert.equal(clock(e[3].end), clock(e[2].end + 20));
});

test('add, remove, move; duplicates are refused', () => {
  let p = plan([ID.gaetae, ID.tapjeong]);
  assert.throws(() => addVisit(p, ID.gaetae), e => e instanceof CourseEditError && e.code === 'duplicate');
  p = addVisit(p, ID.donam);
  assert.deepEqual(p.items.map(i => i.placeId), [ID.gaetae, ID.tapjeong, ID.donam]);
  p = moveBy(p, p.items[2].uid, -2);
  assert.deepEqual(p.items.map(i => i.placeId), [ID.donam, ID.gaetae, ID.tapjeong]);
  p = removeItem(p, p.items[1].uid);
  assert.deepEqual(p.items.map(i => i.placeId), [ID.donam, ID.tapjeong]);
  assert.throws(() => setStay(p, p.items[0].uid, 2), e => e.code === 'range');
  const before = JSON.stringify(p); moveBy(p, p.items[0].uid, 1);
  assert.equal(JSON.stringify(p), before, 'edits never mutate the input plan');
});

test('multi-day: day markers split days; day 2 starts at its own start time', async () => {
  let p = plan([ID.gaetae], {days: [{start: '09:00', end: '18:00'}, {start: '10:00', end: '18:00'}]});
  p = {...p, items: [...p.items, {uid: 'd1', type: 'dayEnd'}]};
  p = addVisit(p, ID.tapjeong);
  assert.deepEqual(itemsByDay(p).map(d => d.length), [1, 1]);
  const it = await computeItinerary(p, ctx, testAdapter({}, {defaultMinutes: 15}));
  const second = it.days[1].entries[0];
  assert.equal(it.days[1].date, '2026-12-15');
  assert.equal(second.start - 1440, 10 * 60 + 15);
});

test('midnight crossing: a late day runs past 00:00 on the next date', async () => {
  let p = plan([ID.onbit, ID.gyeonhwon], {days: [{start: '22:00', end: '01:00'}], stays: {[ID.onbit]: 120, [ID.gyeonhwon]: 30}});
  const it = await computeItinerary(p, ctx, testAdapter({}, {defaultMinutes: 20}));
  const [, b] = visits(it);
  assert.equal(b.start, 1440 + 20); // 22:00 +120 +20 → 00:20 next day
  assert.equal(it.days[0].overrun, null);
  p = setDayTimes(p, 0, '22:00', '00:00');
  const over = await computeItinerary(p, ctx, testAdapter({}, {defaultMinutes: 20}));
  assert.equal(over.days[0].overrun, 50);
});

test('Fukuoka itineraries use JST request times', async () => {
  const seen = [];
  const provider = async req => { seen.push(req.departAt); return {status: 'estimated', available: true, totalMinutes: 30}; };
  provider.mock = true;
  const adapter = createRouteAdapter({provider, production: false});
  await computeItinerary(plan([ID.ohori], {region: 'fukuoka', origin: 'lm:lm-nest-hotel-hakata'}), ctx, adapter);
  assert.equal(seen[0], '2026-12-14T09:00:00+09:00');
});
