// PHASE 03-C P0: place identity, transit cache edge cases, PR #70 service hookup, cancel detection.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRegistry, sameSpot} from '../places.js';
import {createRouteAdapter, courseServiceAdapter, reusable} from '../route-adapter.js';
import {computeItinerary, emptyPlan, addVisit} from '../itinerary.js';
import {createContext} from '../planner.js';
import {places, ID} from './fixtures.mjs';

const row = (id, name, lat, lng, extra = {}) => ({id, name, region: 'fukuoka', kind: 'official', status: 'approved',
  category: 'scenery', latitude: lat, longitude: lng, created_at: '2026-01-0' + (extra.n || 1) + 'T00:00:00Z', ...extra});
// About 10 m apart.
const A = [33.5860, 130.3760], B = [33.58609, 130.37600];

test('places: distinct facilities 10 m apart are both kept (distance alone never merges)', () => {
  const reg = buildRegistry([row('a', '오호리공원 보트하우스', ...A), row('b', '오호리공원 카페', ...B, {n: 2})]);
  assert.equal(reg.all.length, 2);
  assert.equal(reg.duplicates.length, 0);
  assert.equal(reg.nearby.length, 1); // reported for review, not merged
  assert.ok(reg.nearby[0].metres <= 25);
});

test('places: same name in another language within 300 m merges; official and older row kept', () => {
  const official = row('o', '오호리공원', ...A, {translations: {ja: {name: '大濠公園'}}});
  const resident = {...row('r', '大濠公園', 33.5870, 130.3760, {n: 2}), kind: 'resident'};
  const reg = buildRegistry([resident, official], {includeUserPlaces: true});
  assert.equal(reg.all.length, 1);
  assert.equal(reg.all[0].id, 'o');
  assert.equal(reg.byId.get('r').id, 'o');
});

test('places: a verified same-place relation merges even with different names; transitive aliases resolve', () => {
  const reg = buildRegistry([
    row('x', '구 명칭', ...A, {n: 3}),
    row('y', '새 명칭', 33.5900, 130.3800, {n: 2, same_place_id: 'x'}),
    row('z', '새 명칭', 33.5901, 130.3800, {n: 1})
  ]);
  assert.equal(reg.all.length, 1);
  assert.equal(reg.all[0].id, 'z'); // oldest of the merged group
  for (const id of ['x', 'y', 'z']) assert.equal(reg.byId.get(id).id, 'z');
});

test('places: one-letter names never match; far rows with the same name stay separate', () => {
  assert.equal(sameSpot({id: 1, region: 'fukuoka', point: {lat: A[0], lng: A[1]}, names: {ko: 'A'}},
    {id: 2, region: 'fukuoka', point: {lat: B[0], lng: B[1]}, names: {ko: 'A'}}), false);
  const reg = buildRegistry([row('p', '공원 입구', ...A), row('q', '공원 입구', 33.60, 130.40, {n: 2})]);
  assert.equal(reg.all.length, 2);
});

test('places: a newly approved resident place appears without code change; pending, no-coordinate and unknown-hours rows are handled', () => {
  const rows = [...places];
  const ctx = createContext(() => rows, {includeUserPlaces: true});
  const before = ctx.registry.candidates('fukuoka').length;
  rows.push({id: 'new-1', name: '새 승인 장소', region: 'fukuoka', kind: 'resident', status: 'approved', category: 'photo', latitude: 33.59, longitude: 130.39});
  rows.push({id: 'new-2', name: '승인 대기 장소', region: 'fukuoka', kind: 'resident', status: 'pending', category: 'photo', latitude: 33.59, longitude: 130.38});
  rows.push({id: 'new-3', name: '좌표 없는 장소', region: 'fukuoka', kind: 'resident', status: 'approved', category: 'photo'});
  ctx.refresh();
  const reg = ctx.registry;
  assert.equal(reg.candidates('fukuoka').length, before + 1);
  assert.ok(reg.candidates('fukuoka').some(p => p.id === 'new-1'));
  assert.ok(reg.excluded.some(e => e.id === 'new-2' && e.reason === 'notApproved'));
  assert.ok(reg.unroutable('fukuoka').some(p => p.id === 'new-3'));
  const fresh = reg.byId.get('new-1');
  assert.equal(fresh.hours, 'unknown'); // no official hours: never invented
});

const req = (departAt, extra = {}) => ({region: 'fukuoka', mode: 'transit', lang: 'ko', departAt,
  origin: {placeId: 'o', lat: 33.59, lng: 130.42}, destination: {placeId: 'd', lat: 33.586, lng: 130.376}, ...extra});
const leg = (leaveAt, extra = {}) => ({status: 'scheduled', leaveAt, boardAt: leaveAt, arriveAt: '2026-12-15T09:30:00+09:00',
  totalMinutes: 30, moveMinutes: 25, waitMinutes: 0, preWaitMinutes: 0, source: {provider: 'fukuoka-subway', kind: 'official'}, ...extra});

test('cache: requests seconds apart within the same minute do not share an in-flight search', async () => {
  const seen = [];
  let release; const gate = new Promise(r => { release = r; });
  const provider = async r => { seen.push(r.departAt); await gate; return leg('2026-12-15T09:00:20+09:00'); };
  const a = createRouteAdapter({provider, now: () => Date.parse('2026-12-15T08:00:00+09:00')});
  const p1 = a.get(req('2026-12-15T09:00:00+09:00')), p2 = a.get(req('2026-12-15T09:00:40+09:00'));
  release();
  await Promise.all([p1, p2]);
  assert.equal(seen.length, 2);
  assert.equal(a.stats.shared, 0);
  // and a stored 09:00:20 train is not offered to a 09:00:40 request
  assert.equal(reusable({request: req('2026-12-15T09:00:00+09:00'), leg: leg('2026-12-15T09:00:20+09:00'), at: 0},
    req('2026-12-15T09:00:40+09:00'), 0), false);
});

test('cache: a vehicle that leaves while the shared search runs is returned as needs_refresh and not stored', async () => {
  let clock = Date.parse('2026-12-15T09:00:00+09:00');
  let release; const gate = new Promise(r => { release = r; });
  const provider = async () => { await gate; return leg('2026-12-15T09:01:00+09:00'); };
  const a = createRouteAdapter({provider, now: () => clock});
  const r = req('2026-12-15T09:00:00+09:00');
  const p1 = a.get(r), p2 = a.get(r);
  clock = Date.parse('2026-12-15T09:02:00+09:00');
  release();
  const [x, y] = await Promise.all([p1, p2]);
  for (const v of [x, y]) { assert.equal(v.status, 'needs_refresh'); assert.equal(v.reason, 'departed'); }
  assert.equal(a.stats.shared, 1);
  assert.equal(a.stats.hits, 0);
});

test('cache: one caller cancelling does not cancel the other; all cancelling aborts the provider', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const signals = [];
  const provider = async (r, {signal}) => { signals.push(signal); await gate; return leg('2026-12-15T09:10:00+09:00'); };
  const a = createRouteAdapter({provider, now: () => Date.parse('2026-12-15T08:00:00+09:00')});
  const c1 = new AbortController();
  const p1 = a.get(req('2026-12-15T09:00:00+09:00'), {signal: c1.signal});
  const p2 = a.get(req('2026-12-15T09:00:00+09:00'));
  c1.abort();
  assert.equal(signals[0].aborted, false);
  release();
  assert.equal((await p1).reason, 'aborted');
  assert.equal((await p2).status, 'scheduled');

  let release2; const gate2 = new Promise(r => { release2 = r; });
  const b = createRouteAdapter({provider: async (r, {signal}) => { signals.push(signal); await gate2; return leg('2026-12-15T09:10:00+09:00'); },
    now: () => Date.parse('2026-12-15T08:00:00+09:00')});
  const c2 = new AbortController(), c3 = new AbortController();
  const q1 = b.get(req('2026-12-15T09:00:00+09:00'), {signal: c2.signal}), q2 = b.get(req('2026-12-15T09:00:00+09:00'), {signal: c3.signal});
  c2.abort(); c3.abort();
  assert.equal(signals.at(-1).aborted, true);
  release2();
  await Promise.all([q1, q2]);
  // the aborted search is not stored: a fresh request calls the provider again
  const before = b.stats.calls;
  await b.get(req('2026-12-15T09:00:00+09:00'));
  assert.equal(b.stats.calls, before + 1);
});

test('cache: a road leg past its validUntil is not reused', () => {
  const r = {...req(null), mode: 'car'};
  const entry = {request: r, leg: {status: 'estimated', moveMinutes: 20, validUntil: '2026-12-15T09:00:00Z', source: {kind: 'engine'}}, at: Date.parse('2026-12-15T08:58:00Z')};
  assert.equal(reusable(entry, r, Date.parse('2026-12-15T08:59:00Z')), true);
  assert.equal(reusable(entry, r, Date.parse('2026-12-15T09:00:30Z')), false);
});

test('PR #70 service: provider used as is, outer budget unlimited, Edge stats exposed, remaining from the service', async () => {
  const service = {provider: async () => leg('2026-12-15T09:10:00+09:00'), stats: {calls: 0, remaining: 3}, get remaining() { return 3; }};
  const a = courseServiceAdapter(service, {now: () => Date.parse('2026-12-15T08:00:00+09:00')});
  assert.equal(a.stats.budget, Infinity);
  assert.equal(a.stats.edge, service.stats);
  assert.equal(a.remaining, 3);
  for (let i = 0; i < 30; i++) await a.get(req(new Date(Date.parse('2026-12-15T09:00:00+09:00') + i * 1000).toISOString()));
  assert.equal(a.stats.overBudget, 0);
});

test('itinerary: a cancel that arrives during a leg lookup marks the result aborted', async () => {
  const ctx = createContext(places);
  const c = new AbortController();
  const adapter = {get: async () => { c.abort(); return {status: 'unknown', available: false, reason: 'aborted'}; }, stats: {}};
  const p = emptyPlan({date: '2026-12-15', region: 'fukuoka', mode: 'car'});
  p.origin = 'st:Q137752767';
  const it = await computeItinerary(addVisit(p, ID.ohori), ctx, adapter, {signal: c.signal});
  assert.equal(it.aborted, true);
});
