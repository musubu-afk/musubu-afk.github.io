// PHASE 03-B P0: transit cache accuracy, courseTiming compatibility, live place list, sun times.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRouteAdapter, mockProvider, fromRouteResult, fromCourseTiming, transferWaitSeconds, reusable, usable} from '../route-adapter.js';
import {buildRegistry, eligibility} from '../places.js';
import {createContext} from '../planner.js';
import {emptyPlan, addVisit, computeItinerary} from '../itinerary.js';
import {solarTimes} from '../solar.js';
import {clock} from '../constraints.js';
import {places, ID, MON} from './fixtures.mjs';

const A = {placeId: ID.gaetae, lat: 36.1, lng: 127.2}, B = {placeId: ID.tapjeong, lat: 36.2, lng: 127.1};
const tr = departAt => ({region: 'nonsan', mode: 'transit', lang: 'ko', departAt, origin: A, destination: B});
const at = s => Date.parse('2026-12-14T' + s + ':00+09:00');
const kst = s => '2026-12-14T' + s + ':00+09:00';

// A timetable provider: buses leave at the listed times, 30-minute ride; returns the first catchable.
function busProvider(times, calls) {
  const fn = async req => {
    calls.push(req.departAt);
    const t = Date.parse(req.departAt), dep = times.map(at).find(x => x >= t);
    if (!dep) return {status: 'not_running', running: false};
    return {status: 'scheduled', mode: 'transit', leaveAt: new Date(dep).toISOString(), arriveAt: new Date(dep + 30 * 60000).toISOString(),
      totalMinutes: Math.round((dep + 30 * 60000 - t) / 60000), moveMinutes: 30, preWaitMinutes: Math.round((dep - t) / 60000),
      waitMinutes: Math.round((dep - t) / 60000), source: {provider: 'mock', kind: 'test', mock: true}};
  };
  fn.mock = true;
  return fn;
}

test('same 15 minutes, different buses: a 09:10 search never gets the 09:05 bus found at 09:01', async () => {
  const calls = [];
  const clockNow = {t: at('08:00')};
  const a = createRouteAdapter({provider: busProvider(['09:05', '09:12'], calls), production: false, now: () => clockNow.t});
  const first = await a.get(tr(kst('09:01')));
  assert.equal(new Date(first.leaveAt).getTime(), at('09:05'));
  const later = await a.get(tr(kst('09:10')));
  assert.equal(new Date(later.leaveAt).getTime(), at('09:12'), 'the 09:05 bus has left by 09:10');
  assert.equal(calls.length, 2, 'not served from the 09:01 result');
  // 09:03 is between the first search and that bus: the stored journey is still the best → reused.
  const mid = await a.get(tr(kst('09:03')));
  assert.equal(calls.length, 2); assert.equal(mid.reused, true);
  assert.equal(new Date(mid.leaveAt).getTime(), at('09:05'));
  assert.equal(mid.preWaitMinutes, 2, 'pre-departure wait follows the new ready time');
  assert.equal(mid.totalMinutes, 32);
  // An earlier time than the stored search is never served from it (an earlier bus may exist).
  await a.get(tr(kst('08:55')));
  assert.equal(calls.length, 3);
});

test('a departed vehicle is never reused, even for the same requested time', async () => {
  const calls = [], clockNow = {t: at('08:00')};
  const a = createRouteAdapter({provider: busProvider(['09:05', '09:40'], calls), production: false, now: () => clockNow.t});
  await a.get(tr(kst('09:01')));
  clockNow.t = at('09:06'); // the 09:05 bus has gone in the real world
  const again = await a.get(tr(kst('09:01')));
  assert.equal(calls.length, 2, 'requeried');
  assert.notEqual(again.reused, true);
  // reusable() directly
  const entry = {request: tr(kst('09:01')), leg: {status: 'scheduled', leaveAt: kst('09:05')}, at: at('08:58')};
  assert.equal(reusable(entry, tr(kst('09:01')), at('09:06')), false);
  assert.equal(reusable(entry, tr(kst('09:04')), at('09:00')), true);
  assert.equal(reusable(entry, tr(kst('09:06')), at('09:00')), false, 'after the leave time');
});

test('now and future searches are told apart; transit without a departure time is not queried', async () => {
  const calls = [], now = at('08:00');
  const a = createRouteAdapter({provider: busProvider(['09:05', '12:00'], calls), production: false, now: () => now});
  assert.equal((await a.get(tr(kst('08:02')))).when, 'now');
  assert.equal((await a.get(tr(kst('11:50')))).when, 'future');
  const none = await a.get({...tr(null)});
  assert.equal(none.reason, 'departure_unknown'); assert.equal(none.available, false);
  assert.equal(a.stats.skipped, 1); assert.equal(calls.length, 2);
});

test('realtime is never stored, and an old realtime result is never shown as current', async () => {
  let n = 0;
  const provider = async req => { n++; return {status: 'provider', realtime: true, leaveAt: kst('09:05'), arriveAt: kst('09:35'), totalMinutes: 34,
    source: {provider: 'tago', kind: 'realtime'}, queriedAt: new Date(at('08:00')).toISOString()}; };
  const a = createRouteAdapter({provider, production: false, now: () => at('08:00')});
  await a.get(tr(kst('09:01'))); await a.get(tr(kst('09:01')));
  assert.equal(n, 2, 'realtime results are not cached');
  const ride = {ok: true, provider: 'google', live: true, queriedAt: new Date(at('08:00')).toISOString(), durationS: 1800,
    legs: [{mode: 'bus', durationS: 1800, departAt: kst('09:05'), arriveAt: kst('09:35')}]};
  const fresh = fromRouteResult(ride, {...tr(kst('09:01')), when: 'now'}, {now: at('08:01')});
  assert.equal(fresh.realtime, true); assert.notEqual(fresh.status, 'needs_refresh');
  const stale = fromRouteResult(ride, {...tr(kst('09:01')), when: 'now'}, {now: at('08:04')});
  assert.equal(stale.status, 'needs_refresh'); assert.equal(stale.reason, 'stale_realtime');
  // A future search is never labelled realtime.
  assert.equal(fromRouteResult(ride, {...tr(kst('09:01')), when: 'future'}, {now: at('08:01')}).realtime, false);
});

test('car/walk/bike results are reused for 5 minutes regardless of time', async () => {
  let n = 0, t = at('08:00');
  const p = async () => { n++; return {status: 'estimated', totalMinutes: 12, moveMinutes: 12}; }; p.mock = true;
  const a = createRouteAdapter({provider: p, production: false, now: () => t});
  const car = d => ({...tr(kst(d)), mode: 'car'});
  await a.get(car('09:00')); await a.get(car('15:00'));
  assert.equal(n, 1);
  t += 5 * 60000; await a.get(car('09:00'));
  assert.equal(n, 2, 'expired after 5 minutes');
});

test('per-mode budget and cancellation: no calls past the budget, aborted legs are unknown', async () => {
  const calls = [];
  const a = createRouteAdapter({provider: busProvider(['10:00'], calls), production: false, maxCalls: 10, maxCallsByMode: {transit: 1}, now: () => at('08:00')});
  await a.get(tr(kst('09:00')));
  const over = await a.get({...tr(kst('09:00')), destination: {placeId: ID.donam, lat: 36.3, lng: 127.2}});
  assert.equal(over.reason, 'budget'); assert.equal(a.stats.overBudget, 1); assert.equal(calls.length, 1);
  let release;
  const slow = async () => { await new Promise(r => { release = r; }); return {status: 'estimated', totalMinutes: 5}; }; slow.mock = true;
  const b = createRouteAdapter({provider: slow, production: false});
  const ctrl = new AbortController();
  const pending = b.get({...tr(kst('09:00')), mode: 'car'}, {signal: ctrl.signal});
  ctrl.abort();
  assert.equal((await pending).reason, 'aborted');
  release();
});

test('transfer wait is vehicle gaps minus walking between them; the first platform wait is not a transfer', () => {
  const legs = [{mode: 'walk', durationS: 300}, {mode: 'subway', departAt: kst('09:10'), arriveAt: kst('09:20')},
    {mode: 'walk', durationS: 240}, {mode: 'subway', departAt: kst('09:30'), arriveAt: kst('09:40')}];
  assert.equal(transferWaitSeconds(legs), 600 - 240);
  const r = fromRouteResult({ok: true, provider: 'fukuoka-subway', durationS: 2400, legs: [...legs, {mode: 'walk', durationS: 120}]},
    {...tr(kst('09:00')), when: 'future'}, {now: at('08:00')});
  assert.equal(r.status, 'scheduled');
  assert.equal(r.leaveAt, new Date(at('09:05')).toISOString());
  assert.equal(r.arriveAt, new Date(at('09:42')).toISOString(), 'final walk to the entrance included');
  assert.equal(r.preWaitMinutes, 5);
  assert.equal(r.transferWaitMinutes, 6); assert.equal(r.transferWalkMinutes, 4);
  // waiting = pre-wait + in-route waiting; never double-counted with walking
  assert.equal(r.waitMinutes, 5 + 6);
  assert.equal(r.totalMinutes, 42);
});

test('courseTiming (PR #67) output: verified only with valid, recheck → needs refresh, timetable → planned', () => {
  const base = {searchAt: kst('09:00'), source: 'fukuoka-subway', leaveAt: kst('09:05'), arrivalAt: kst('09:42'), durationS: 2520,
    movementS: 1800, walkS: 600, waitS: 660, transferWaitS: 360, transferWalkS: 240, requiresRequery: false};
  const route = {provider: 'fukuoka-subway', legs: [{mode: 'subway', departAt: kst('09:10')}]};
  const m = t => fromCourseTiming({...base, ...t}, route, tr(kst('09:00')));
  assert.equal(m({verification: 'verified', valid: false}).status, 'scheduled', 'live/timetable alone is not verified');
  assert.equal(m({verification: 'verified', valid: true}).status, 'verified');
  assert.equal(m({verification: 'scheduled'}).status, 'scheduled');
  assert.equal(m({verification: 'recheck'}).status, 'needs_refresh');
  assert.equal(m({verification: 'reference'}).status, 'reference');
  assert.equal(m({verification: 'unknown'}).status, 'unknown');
  assert.equal(m({verification: 'scheduled', requiresRequery: true}).status, 'needs_refresh');
  const g = fromCourseTiming({...base, source: 'google', verification: 'verified', valid: false}, {provider: 'google'}, tr(kst('09:00')));
  assert.equal(g.status, 'provider');
  assert.equal(usable(m({verification: 'reference'})), false);
  const noTimes = m({verification: 'scheduled', leaveAt: null});
  assert.equal(noTimes.status, 'unknown', 'no times → never a usable leg');
  const mapped = m({verification: 'scheduled'});
  assert.equal(mapped.preWaitMinutes, 5); assert.equal(mapped.transferWaitMinutes, 6); assert.equal(mapped.totalMinutes, 42);
});

test('itinerary: never leaves before ready; a changed departure re-requests only the affected legs', async () => {
  const calls = [];
  const adapter = createRouteAdapter({provider: busProvider(['09:50', '10:20', '11:20'], calls), production: false, now: () => at('07:00')});
  let p = emptyPlan({region: 'nonsan', date: MON, mode: 'transit', days: [{start: '09:00', end: '18:00'}]});
  p = addVisit(p, ID.gaetae, {stay: 45}); p = addVisit(p, ID.tapjeong, {stay: 60});
  p.origin = 'st:Q623739';
  const ctx = createContext(places);
  const it = await computeItinerary(p, ctx, adapter);
  const [g, t] = it.days[0].entries;
  assert.equal(clock(it.legs[0].depart), '09:50'); assert.equal(it.legs[0].wait, 50);
  assert.equal(clock(g.start), '10:20'); assert.equal(clock(g.end), '11:05');
  assert.ok(it.legs[1].depart >= g.end, 'not before the previous place ends');
  assert.equal(clock(it.legs[1].depart), '11:20');
  assert.equal(clock(t.start), '11:50');
  const n = calls.length;
  await computeItinerary(p, ctx, adapter);
  assert.equal(calls.length, n, 'unchanged plan: all legs reused (still boardable)');
});

test('places: only approved, active, non-example rows; duplicates merged; new places appear without code changes', () => {
  assert.equal(eligibility({id: 'x', status: 'pending', kind: 'official', region: 'nonsan'}), 'notApproved');
  assert.equal(eligibility({id: 'x', status: 'approved', kind: 'official', region: 'nonsan', deleted_at: '2026-01-01'}), 'inactive');
  assert.equal(eligibility({id: 'x', status: 'approved', kind: 'official', region: 'nonsan', is_example: true}), 'example');
  assert.equal(eligibility({id: 'x', status: 'approved', kind: 'official', region: 'seoul'}), 'region');
  // TEST OBJECTS ONLY — not real places.
  const fresh = {id: 'test-new-0001', status: 'approved', kind: 'official', region: 'nonsan', name: '테스트 신규 장소', latitude: 36.2, longitude: 127.09,
    category: 'scenery', translations: {ja: {name: 'テスト新規'}}, created_at: '2026-12-14T00:00:00Z'};
  const twin = {...fresh, id: 'test-new-0002', kind: 'resident', latitude: 36.20001, created_at: '2026-12-14T01:00:00Z'};
  const noCoord = {...fresh, id: 'test-new-0003', name: '좌표 없음', latitude: null, longitude: null};
  const pending = {...fresh, id: 'test-new-0004', name: '대기', status: 'pending', latitude: 36.0};
  const rows = [...places];
  const ctx = createContext(() => rows, {includeUserPlaces: true});
  const before = ctx.candidates('nonsan').length;
  rows.push(fresh, twin, noCoord, pending);
  ctx.refresh();
  const ids = ctx.candidates('nonsan').map(i => i.id);
  assert.ok(ids.includes('test-new-0001'));
  assert.ok(!ids.includes('test-new-0002'), 'same spot → merged into the official one');
  assert.equal(ctx.info('test-new-0002').id, 'test-new-0001', 'a saved plan pointing at the duplicate still resolves');
  assert.ok(!ids.includes('test-new-0003')); assert.ok(ctx.unroutable('nonsan').some(i => i.id === 'test-new-0003'));
  assert.ok(!ids.includes('test-new-0004')); assert.equal(ctx.info('test-new-0004'), null);
  assert.equal(ctx.candidates('nonsan').length, before + 1);
  const info = ctx.info('test-new-0001');
  assert.equal(info.names.ja, 'テスト新規'); assert.equal(info.names.en, '', 'no invented translation');
  assert.equal(info.stay.basis, 'musubu'); assert.equal(info.hours, 'unknown'); assert.equal(info.fee.status, 'unknown');
  assert.deepEqual(info.themes, ['nature', 'photo']); assert.equal(info.themeBasis, 'category');
  const reg = buildRegistry(rows);
  assert.ok(reg.excluded.some(e => e.id === 'test-new-0004' && e.reason === 'notApproved'));
  assert.ok(reg.duplicates.some(d => d.kept === 'test-new-0001' && d.dropped === 'test-new-0002'));
});

test('a new place without hours or coordinates does not break the itinerary', async () => {
  const rows = [...places, {id: 'test-new-0005', status: 'approved', kind: 'official', region: 'nonsan', name: '좌표 없는 장소', latitude: null, longitude: null}];
  const ctx = createContext(rows);
  let p = emptyPlan({region: 'nonsan', date: MON, mode: 'car'}); p.origin = 'st:Q623739';
  p = addVisit(p, 'test-new-0005'); p = addVisit(p, ID.tapjeong);
  const it = await computeItinerary(p, ctx, createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 10}), production: false}));
  assert.ok(it.warnings.some(w => w.type === 'noLocation'));
  assert.equal(it.days[0].entries[0].start, null);
  assert.equal(it.status, 'draft');
});

test('sun times: astronomical calculation for any date (쌍계사 area, KST)', () => {
  const dec = solarTimes('2026-12-14', 36.1688, 127.2177, 'Asia/Seoul');
  assert.match(dec.sunrise, /^2026-12-14T07:(3\d|4\d)$/);
  assert.match(dec.sunset, /^2026-12-14T17:1\d$/);
  const jun = solarTimes('2026-06-21', 36.1688, 127.2177, 'Asia/Seoul');
  assert.match(jun.sunrise, /^2026-06-21T05:1\d$/);
  assert.match(jun.sunset, /^2026-06-21T19:5\d$/);
  assert.equal(dec.basis, 'astronomical');
  assert.equal(solarTimes('bad', 36, 127, 'Asia/Seoul'), null);
});
