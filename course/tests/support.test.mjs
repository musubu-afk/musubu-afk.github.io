import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRouteAdapter, mockProvider, fromRouteResult, requestKey, routesServiceProvider, unknownLeg} from '../route-adapter.js';
import {computeBudget, formatMoney} from '../budget.js';
import {createStore, exportJson, importJson, sanitizePlan, NAMESPACE} from '../storage.js';
import {labels, LANGS} from '../labels.js';
import {createContext} from '../planner.js';
import {emptyPlan, addVisit, addMeal, computeItinerary} from '../itinerary.js';
import {places, ID, MON, memoryStorage} from './fixtures.mjs';
const ctx = createContext(places);
const req = (mode = 'car', departAt = '2026-12-14T09:00:00+09:00') => ({region: 'nonsan', mode, lang: 'ko', departAt,
  origin: {placeId: ID.gaetae, lat: 36.1, lng: 127.2}, destination: {placeId: ID.tapjeong, lat: 36.2, lng: 127.1}});

// ---------- route adapter (verifiable now; real engine only after integration) ----------
test('adapter: in-flight sharing, cache, call budget, abort', async () => {
  let calls = 0;
  const provider = async () => { calls++; await new Promise(r => setTimeout(r, 5)); return {status: 'estimated', available: true, totalMinutes: 10}; };
  provider.mock = true;
  const a = createRouteAdapter({provider, production: false, maxCalls: 2});
  const [x, y] = await Promise.all([a.get(req()), a.get(req())]);
  assert.equal(calls, 1); assert.equal(a.stats.shared, 1); assert.equal(x, y);
  await a.get(req()); assert.equal(a.stats.hits, 1);
  await a.get(req('walk')); assert.equal(calls, 2);
  assert.equal((await a.get(req('transit'))).reason, 'budget', 'over budget: no call');
  assert.equal(calls, 2);
  const ctrl = new AbortController(); ctrl.abort();
  const b = createRouteAdapter({provider, production: false});
  assert.equal((await b.get(req(), {signal: ctrl.signal})).reason, 'aborted');
});

test('adapter: car/walk keys ignore time; transit keys use the exact departure minute', () => {
  assert.equal(requestKey(req('car', '2026-12-14T09:00:00+09:00')), requestKey(req('car', '2026-12-14T15:00:00+09:00')));
  // 03-B §4: the 03-A 15-minute bucket could hand a 09:01 search the bus found for 09:14 (or the
  // reverse). Keys are now exact; reuse across times is decided by reusable() (boardability).
  assert.notEqual(requestKey(req('transit', '2026-12-14T09:01:00+09:00')), requestKey(req('transit', '2026-12-14T09:14:00+09:00')));
  assert.notEqual(requestKey(req('transit', '2026-12-14T09:00:00+09:00')), requestKey(req('transit', '2026-12-14T09:20:00+09:00')));
  assert.equal(requestKey(req('transit', '2026-12-14T09:01:10+09:00')), requestKey(req('transit', '2026-12-14T09:01:50+09:00')));
});

test('adapter: provider errors become unknown, never a time', async () => {
  const provider = async () => { throw new Error('boom'); }; provider.mock = true;
  const leg = await createRouteAdapter({provider, production: false}).get(req());
  assert.equal(leg.status, 'unknown'); assert.equal(leg.totalMinutes, null); assert.equal(leg.fare, null);
  assert.equal(unknownLeg(req()).available, false);
});

test('fromRouteResult maps the current calculateRoute shape to statuses', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  const ride = {ok: true, provider: 'google', durationS: 1800, fare: 1500, currency: 'KRW', queriedAt: '2026-12-14T00:00:00Z',
    leaveAt: '2026-12-14T09:50:00+09:00', arrivalAt: '2026-12-14T10:30:00+09:00',
    legs: [{mode: 'walk', durationS: 300}, {mode: 'bus', durationS: 1500, departAt: '2026-12-14T09:55:00+09:00', arriveAt: '2026-12-14T10:25:00+09:00'}, {mode: 'walk', durationS: 300}]};
  const s = fromRouteResult(ride, req('transit'), {now});
  // 03-B §5: a Google timetable is 'provider' (공급자 시간표), not an operator's official timetable.
  // 03-B §4: totalMinutes counts from the ready time (09:00) to the arrival (10:30), pre-departure
  // wait (09:00→09:50) included, as routes' journeyTimes() does; the journey itself is still 40 min.
  assert.equal(s.status, 'provider'); assert.equal(s.totalMinutes, 90); assert.equal(s.preWaitMinutes, 50);
  assert.equal((Date.parse(s.arriveAt) - Date.parse(s.leaveAt)) / 60000, 40); assert.equal(s.walkMinutes, 10);
  assert.equal(s.fare.amount, 1500); assert.equal(s.fare.currency, 'KRW'); assert.equal(s.transfers, 0);
  // 03-B §5: live:true alone is not verification.
  assert.equal(fromRouteResult({...ride, live: true}, req('transit'), {now}).status, 'provider');
  assert.equal(fromRouteResult({...ride, live: true}, req('transit'), {now, serviceVerified: true, arrivalVerified: true}).status, 'verified');
  assert.equal(fromRouteResult({...ride, provider: 'fukuoka-subway'}, req('transit'), {now}).status, 'scheduled');
  assert.equal(fromRouteResult({...ride, timing: 'average'}, req('transit'), {now}).status, 'estimated');
  assert.equal(fromRouteResult(ride, req('transit'), {now: Date.parse('2026-12-14T01:00:00Z')}).status, 'needs_refresh');
  assert.equal(fromRouteResult({ok: false, reason: 'no_service'}, req('transit')).status, 'not_running');
  assert.equal(fromRouteResult({ok: false, reason: 'quota'}, req('transit')).status, 'unknown');
  const car = fromRouteResult({ok: true, provider: 'ors', durationS: 900, distanceM: 8000, legs: []}, req('car'));
  assert.equal(car.status, 'estimated'); assert.equal(car.totalMinutes, 15); assert.equal(car.fare, null);
});

test('routesServiceProvider builds the calculateRoute query without importing routes/', async () => {
  let q;
  const provider = routesServiceProvider(async query => { q = query; return {ok: true, provider: 'ors', durationS: 600, legs: []}; });
  const leg = await provider(req('car'));
  assert.equal(q.country, 'KR'); assert.equal(q.origin.id, ID.gaetae); assert.equal(q.departureTime, '2026-12-14T09:00:00+09:00');
  assert.equal(leg.totalMinutes, 10);
});

test('mock data is marked and only works outside production', async () => {
  const m = mockProvider({}, {defaultMinutes: 5});
  assert.equal(m.mock, true);
  const leg = await m(req());
  assert.equal(leg.source.mock, true); assert.equal(leg.source.label, 'TEST DATA');
});

// ---------- budget ----------
test('budget: confirmed totals and unknown items are separate; unknown is never 0', async () => {
  let p = emptyPlan({region: 'nonsan', date: MON, mode: 'transit'});
  p = addVisit(addVisit(p, ID.tapjeong), ID.gwanchok); // free + conflicting fee
  p = addMeal(p, {amount: 12000});
  p = {...p, budget: {other: [{kind: 'shop', label: '딸기', amount: 5000}, {kind: 'other', label: '기념품', amount: null}]}};
  const it = await computeItinerary(p, ctx, createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 10}), production: false}));
  const b = computeBudget(it);
  assert.equal(b.totals.KRW, 17000);
  assert.equal(b.items.find(i => i.placeId === ID.tapjeong).status, 'free');
  assert.equal(b.items.find(i => i.placeId === ID.gwanchok).status, 'conflict');
  assert.ok(b.unknown.some(i => i.kind === 'transport' && i.reason === 'fareUnknown'));
  assert.ok(b.unknown.every(i => i.amount === null));
  assert.equal(b.complete, false);
});

test('budget: Fukuoka in JPY, optional extras outside the total, car costs unknown', async () => {
  let p = addVisit(emptyPlan({region: 'fukuoka', date: MON, mode: 'car'}), ID.ohori);
  const it = await computeItinerary({...p, origin: 'lm:lm-nest-hotel-hakata'}, ctx,
    createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 10}), production: false}));
  const b = computeBudget(it);
  assert.deepEqual(Object.keys(b.totals), ['JPY']);
  assert.equal(b.totals.JPY, 0);
  assert.equal(b.optional.length, 2);
  assert.ok(b.unknown.some(i => i.reason === 'carCosts'));
  assert.match(formatMoney(250, 'JPY', 'ja'), /250/);
});

// ---------- storage ----------
test('storage: save, list, load, duplicate, remove, reset in its own namespace', () => {
  const mem = memoryStorage(), store = createStore(mem);
  mem.setItem('musubu.language', 'ja'); // a shared key that must survive reset
  const p = {...addVisit(emptyPlan({region: 'nonsan', date: MON}), ID.tapjeong), name: '주말'};
  const saved = store.save(p);
  assert.equal(store.list().length, 1);
  assert.equal(store.load(saved.id).items[0].placeId, ID.tapjeong);
  store.duplicate(saved.id);
  assert.equal(store.list().length, 2);
  store.remove(saved.id);
  assert.equal(store.list().length, 1);
  assert.ok(mem.keys().filter(k => k !== 'musubu.language').every(k => k.startsWith(NAMESPACE)));
  store.reset();
  assert.equal(store.list().length, 0);
  assert.equal(mem.getItem('musubu.language'), 'ja');
});

test('storage: only plan inputs are stored (no leg results); import validates', () => {
  const p = {...addVisit(emptyPlan({region: 'fukuoka', date: MON}), ID.ohori), legs: [{fare: 1}], itinerary: {x: 1}, origin: 'lm:lm-nest-hotel-hakata'};
  const clean = sanitizePlan(p);
  assert.equal(clean.legs, undefined); assert.equal(clean.itinerary, undefined);
  const back = importJson(exportJson(p));
  assert.equal(back.items[0].placeId, ID.ohori); assert.notEqual(back.id, clean.id);
  assert.throws(() => importJson('{"format":"other"}'));
  assert.throws(() => importJson('not json'));
  assert.equal(sanitizePlan({...p, origin: 'javascript:alert(1)'}).origin, null);
  const dup = sanitizePlan({...p, items: [...p.items, {...p.items[0], uid: 'x'}]});
  assert.equal(dup.items.length, 1, 'duplicate visits dropped on load');
});

// ---------- labels ----------
test('labels: ko/ja/en have the same keys (nested too)', () => {
  const keys = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? keys(v, pre + k + '.') : [pre + k]).sort();
  for (const l of LANGS) assert.deepEqual(keys(labels[l]), keys(labels.ko), l);
  for (const l of LANGS) assert.equal(typeof labels[l].dayN(2), 'string');
});

// ---------- boundary: course code stays independent ----------
test('course modules import only course/, visit/ (catalog, planning) and routes/landmarks.js', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(dir, '..');
  const files = fs.readdirSync(root).filter(f => f.endsWith('.js')).map(f => path.join(root, f))
    .concat(fs.readdirSync(path.join(root, 'data')).filter(f => f.endsWith('.js')).map(f => path.join(root, 'data', f)));
  const allowed = ['../visit/catalog.js', '../visit/planning.js', '../../routes/landmarks.js'];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const [, spec] of src.matchAll(/from\s+'([^']+)'/g)) {
      const bare = spec.split('?')[0];
      assert.ok(bare.startsWith('./') || bare.startsWith('../') && allowed.includes(bare), `${path.basename(f)} imports ${spec}`);
      if (bare.startsWith('./')) assert.ok(!bare.includes('routes/'), spec);
    }
    assert.ok(!/supabase|createClient|eyJ[A-Za-z0-9_-]{10,}/.test(src), `${path.basename(f)} has no DB client or keys`);
  }
});
