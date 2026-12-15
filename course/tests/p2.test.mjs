// PHASE 03-B P2: cost, storage, merchants, i18n.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createContext} from '../planner.js';
import {emptyPlan, addVisit, addMeal, computeItinerary, PLAN_VERSION} from '../itinerary.js';
import {createRouteAdapter, mockProvider} from '../route-adapter.js';
import {computeBudget, formatMoney} from '../budget.js';
import {createStore, sanitizePlan, exportJson, importJson, missingPlaces, NAMESPACE} from '../storage.js';
import {merchantEligible, merchantsNear, hasMerchants} from '../merchants.js';
import {labels, LANGS} from '../labels.js';
import {places, ID, MON, memoryStorage} from './fixtures.mjs';

const ctx = createContext(places);
const kst = s => '2026-12-14T' + s + ':00+09:00';

async function transitPlan(fare, {children = 0, adults = 2} = {}) {
  let p = emptyPlan({region: 'nonsan', date: MON, mode: 'transit'}); p.origin = 'st:Q623739';
  p = addVisit(p, ID.tapjeong, {stay: 60}); p.party = {adults, children};
  const a = createRouteAdapter({provider: mockProvider(() => ({status: 'provider', leaveAt: kst('09:10'), arriveAt: kst('09:40'), totalMinutes: 40, fare})), production: false});
  return computeItinerary(p, ctx, a);
}

test('cost: per-person fares × party, child fare only when provided, provider fares are estimates', async () => {
  let b = computeBudget(await transitPlan({amount: 1500, currency: 'KRW', basis: 'provider'}));
  const t = b.items.find(i => i.kind === 'transport');
  assert.equal(t.amount, 3000); assert.equal(t.cost, 'estimated'); assert.equal(t.unit, 1500);
  assert.equal(b.byCost.estimated.KRW, 3000); assert.equal(b.perPerson.KRW, 1500);
  b = computeBudget(await transitPlan({amount: 1500, currency: 'KRW', basis: 'official'}, {children: 1}));
  assert.equal(b.items.find(i => i.kind === 'transport').reason, 'childFare', 'child fare unknown → unknown, never 0');
  assert.equal(b.complete, false); assert.equal(b.atLeast, true);
  b = computeBudget(await transitPlan({amount: 1500, currency: 'KRW', basis: 'official', child: 750}, {children: 1}));
  const c = b.items.find(i => i.kind === 'transport');
  assert.equal(c.amount, 1500 * 2 + 750); assert.equal(c.cost, 'confirmed');
});

test('cost: vehicle costs are per vehicle, never per person; user amounts are "user"; budget limit', async () => {
  let p = emptyPlan({region: 'nonsan', date: MON, mode: 'car'}); p.origin = 'st:Q623739';
  p = addVisit(p, ID.tapjeong); p = addMeal(p, {minutes: 60, amount: 30000}); p.party = {adults: 4, children: 0};
  p.budget = {other: [{kind: 'vehicle', label: '주차', amount: 3000}], limit: 20000};
  const a = createRouteAdapter({provider: mockProvider(() => ({status: 'estimated', totalMinutes: 15, vehicleCosts: {toll: 1200}})), production: false});
  const b = computeBudget(await computeItinerary(p, ctx, a));
  const toll = b.items.find(i => i.kind === 'vehicle' && i.label === 'toll');
  assert.equal(toll.per, 'vehicle'); assert.equal(toll.amount, 1200, 'not × 4 people');
  assert.equal(b.items.find(i => i.kind === 'vehicle' && i.userInput).amount, 3000);
  assert.equal(b.byCost.user.KRW, 33000);
  assert.equal(b.overLimit, true); assert.equal(b.limit, 20000);
  assert.equal(b.perPerson.KRW, Math.round(b.totals.KRW / 4));
  // No vehicle costs provided → unknown (never estimated here).
  const none = computeBudget(await computeItinerary(p, ctx, createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 10}), production: false})));
  assert.ok(none.unknown.some(i => i.reason === 'carCosts'));
  assert.ok(!none.items.some(i => i.kind === 'vehicle' && i.label === 'fuel'));
});

test('cost: per-day totals; KRW and JPY formats; no exchange', async () => {
  let p = emptyPlan({region: 'nonsan', date: MON, mode: 'walk', days: [{start: '09:00', end: '18:00'}, {start: '09:00', end: '18:00'}]});
  p = addMeal(p, {day: 0, amount: 10000}); p.items.push({uid: 'd', type: 'dayEnd'}); p = addMeal(p, {day: 1, amount: 20000});
  const b = computeBudget(await computeItinerary(p, ctx, createRouteAdapter()));
  assert.deepEqual(b.byDay.map(d => d.KRW), [10000, 20000]);
  assert.deepEqual(Object.keys(b.totals), ['KRW']);
  assert.match(formatMoney(1500, 'KRW', 'ko'), /1,500/);
  assert.match(formatMoney(250, 'JPY', 'en'), /¥250/);
});

test('storage: v1 plans migrate, newer versions are refused, created/updated times, rename, per date', () => {
  const v1 = {version: 1, id: 'old1', name: 'old', region: 'nonsan', date: MON, days: [{start: '09:00', end: '18:00'}], items: [{uid: 'a', type: 'visit', placeId: ID.tapjeong}]};
  const m = sanitizePlan(v1);
  assert.equal(m.version, PLAN_VERSION); assert.deepEqual(m.points, {}); assert.equal(m.budget.limit, null);
  assert.equal(sanitizePlan({...v1, version: undefined}).version, PLAN_VERSION, 'missing version = 1');
  assert.throws(() => sanitizePlan({...v1, version: PLAN_VERSION + 1}), /version/);
  let t = 0; const clock = () => new Date(Date.UTC(2026, 11, 14, 0, t++)).toISOString();
  const store = createStore(memoryStorage(), {now: clock});
  const s1 = store.save(v1);
  const s2 = store.rename(s1.id, 'renamed');
  assert.equal(s2.createdAt, s1.createdAt); assert.notEqual(s2.updatedAt, s1.updatedAt);
  store.save({...v1, id: 'other', date: '2026-12-20'});
  assert.deepEqual(Object.keys(store.byDate()).sort(), [MON, '2026-12-20']);
  assert.equal(store.list()[0].id, 'other', 'newest first');
});

test('storage: corrupted entries are listed (not hidden); realtime and results never stored; custom points validated', () => {
  const mem = memoryStorage(), store = createStore(mem);
  const ok = store.save({version: 2, region: 'fukuoka', date: MON, days: [{start: '09:00', end: '18:00'}], items: []});
  mem.setItem(NAMESPACE + 'index', JSON.stringify([...JSON.parse(mem.getItem(NAMESPACE + 'index')), {id: 'broken', name: 'x', region: 'nonsan', date: MON}]));
  mem.setItem(NAMESPACE + 'plan.broken', '{not json');
  const list = store.list();
  assert.equal(list.find(e => e.id === 'broken').corrupted, true);
  assert.ok(!list.find(e => e.id === ok.id).corrupted);
  assert.equal(store.load('broken'), null);
  const p = sanitizePlan({version: 2, region: 'nonsan', date: MON, days: [{start: '09:00', end: '18:00'}], items: [],
    legs: [{realtime: true}], arrivals: [1], points: {hotel: {lat: 36.2, lng: 127.1, name: 'h'}, bad: {lat: 999, lng: 0}},
    origin: 'pt:hotel', lodging: 'pt:bad', destination: 'origin'});
  assert.equal(p.legs, undefined); assert.equal(p.arrivals, undefined);
  assert.deepEqual(Object.keys(p.points), ['hotel']); assert.equal(p.origin, 'pt:hotel'); assert.equal(p.lodging, null); assert.equal(p.destination, 'origin');
  const back = importJson(exportJson(p));
  assert.equal(back.origin, 'pt:hotel'); assert.equal(back.points.hotel.lat, 36.2);
  assert.throws(() => importJson(JSON.stringify({format: 'musubu-course'})));
});

test('saved course referring to a deleted place: listed as missing; itinerary warns, does not break', async () => {
  let p = emptyPlan({region: 'nonsan', date: MON}); p.origin = 'st:Q623739';
  p = addVisit(p, ID.tapjeong); p.items.push({uid: 'gone', type: 'visit', placeId: 'deleted-place-0001'});
  assert.deepEqual(missingPlaces(p, ctx), ['deleted-place-0001']);
  const it = await computeItinerary(p, ctx, createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 10}), production: false}));
  assert.ok(it.warnings.some(w => w.type === 'missingPlace'));
  assert.equal(it.summary.visits, 1);
});

test('merchants: demo, unapproved and location-less shops are never suggested; categories by meal/break', () => {
  globalThis.window = globalThis.window || {};
  const src = fs.readFileSync(fileURLToPath(new URL('../../shops.js', import.meta.url)), 'utf8');
  new Function('window', src)(globalThis.window);
  const demo = globalThis.window.MUSUBU_SHOPS;
  assert.ok(demo.length > 0 && demo.every(s => !merchantEligible(s)), 'all current shops are demo');
  assert.equal(hasMerchants(demo, 'nonsan'), false);
  // TEST OBJECTS ONLY
  const real = [{shop_id: 't1', name: 'T1', category: 'meal', is_demo: false, region: 'nonsan', latitude: 36.2, longitude: 127.09},
    {shop_id: 't2', name: 'T2', category: 'cafe', is_demo: false, region: 'nonsan', latitude: 36.201, longitude: 127.09},
    {shop_id: 't3', name: 'T3', category: 'meal', is_demo: false, status: 'pending', region: 'nonsan', latitude: 36.2, longitude: 127.09},
    {shop_id: 't4', name: 'T4', category: 'meal', region: 'nonsan', latitude: 36.2, longitude: 127.09},
    {shop_id: 't5', name: 'T5', category: 'meal', is_demo: false, region: 'nonsan'}];
  const pt = {lat: 36.2, lng: 127.09};
  assert.deepEqual(merchantsNear(pt, real, {region: 'nonsan', kind: 'meal'}).map(s => s.id), ['t1']);
  assert.deepEqual(merchantsNear(pt, real, {region: 'nonsan', kind: 'break'}).map(s => s.id), ['t2']);
  assert.deepEqual(merchantsNear(pt, real, {region: 'fukuoka'}), []);
});

test('i18n: ja/en strings contain no Korean; functions render in every language', () => {
  const sample = v => typeof v === 'function' ? String(v(3, 5, 7, 9)) : v;
  const walk = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? walk(v, pre + k + '.') : [[pre + k, sample(v)]]);
  for (const l of ['ja', 'en']) {
    const bad = walk(labels[l]).filter(([, v]) => /[가-힣]/.test(String(v)));
    assert.deepEqual(bad, [], l + ' has Korean text');
  }
  for (const l of LANGS) for (const [k, v] of walk(labels[l])) assert.ok(v !== undefined && v !== '' || /legBasis|weather/.test(k), l + ':' + k);
  // Every label the UI uses exists in all languages.
  const ui = fs.readFileSync(fileURLToPath(new URL('../interface.js', import.meta.url)), 'utf8');
  const used = new Set([...ui.matchAll(/(?:Lx|L\(\))\.(\w+)/g)].map(m => m[1]));
  for (const l of LANGS) for (const k of used) assert.ok(k in labels[l], `${l}.${k}`);
});
