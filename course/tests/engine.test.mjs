import test from 'node:test';
import assert from 'node:assert/strict';
import {recommend, targetCount, modesFor} from '../recommendations.js';
import {orderStops, splitDays} from '../optimizer.js';
import {regionPlaces, visitInfo, nearbyShops, STAY_BASIS} from '../visit-adapter.js';
import {createContext, createPlan, reorderPlan} from '../planner.js';
import {itemsByDay} from '../itinerary.js';
import {supplement} from '../data/supplement.js';
import {places, ID, WED, MON} from './fixtures.mjs';
const ctx = createContext(places);

test('only registered, approved, non-example places are candidates', () => {
  const nonsan = regionPlaces(places, 'nonsan').map(i => i.id);
  assert.equal(nonsan.length, 8);
  assert.ok(!nonsan.includes(ID.resident), 'user-registered place excluded by default');
  assert.ok(regionPlaces(places, 'nonsan', {includeUserPlaces: true}).some(i => i.id === ID.resident));
  const fukuoka = regionPlaces(places, 'fukuoka');
  assert.deepEqual(fukuoka.map(i => i.id).sort(), [ID.ohori, ID.yufuin].sort(), 'examples never become candidates');
  assert.equal(ctx.info('not-a-place'), null);
});

test('stay basis is labelled; MUSUBU values never pass as official', () => {
  for (const id of Object.keys(supplement)) {
    const i = ctx.info(id);
    assert.ok(STAY_BASIS.includes(i.stay.basis));
    if (supplement[id].stay) assert.equal(i.stay.basis, 'musubu');
  }
  assert.equal(ctx.info(ID.tapjeong).stay.basis, 'sourced');
  assert.equal(ctx.info(ID.ohori).stay.basis, 'estimate');
  assert.equal(visitInfo(places.find(p => p.id === ID.gaetae), {stay: 25}).stay.basis, 'user');
});

test('must-visits are kept; closed-all-days and out-of-area are excluded unless must', () => {
  const infos = regionPlaces(places, 'nonsan');
  const r = recommend(infos, {date: WED, purposes: ['history'], must: [ID.onbit], count: 3});
  assert.ok(r.selected.some(i => i.id === ID.onbit));
  assert.equal(r.selected.length, 3);
  assert.ok(!r.selected.some(i => i.id === ID.sunshine), 'Wednesday closure');
  assert.equal(r.ranked.find(x => x.info.id === ID.sunshine).excluded, 'closedAllDays');
  const f = regionPlaces(places, 'fukuoka');
  assert.ok(!recommend(f, {date: MON, count: 2}).selected.some(i => i.id === ID.yufuin));
  assert.ok(recommend(f, {date: MON, count: 2, must: [ID.yufuin]}).selected.some(i => i.id === ID.yufuin));
  assert.equal(recommend(f, {date: MON, count: 3}).short, 2);
});

test('intensity and trip type set the number of stops; bike only in Fukuoka', () => {
  assert.equal(targetCount('half', 'relaxed'), 1);
  assert.equal(targetCount('day', 'packed'), 4);
  assert.equal(targetCount('2n3d', 'normal'), 9);
  assert.ok(!modesFor('nonsan').includes('bike'));
  assert.ok(modesFor('fukuoka').includes('bike'));
});

test('visit order removes duplicates and avoids back-and-forth', () => {
  const p = (id, lat, lng) => ({id, point: {lat, lng}, schedule: null});
  const a = p('a', 0, 0), b = p('b', 0, 0.01), c = p('c', 0, 0.02), d = p('d', 0, 0.03);
  const out = orderStops([c, a, d, b, a], {start: {lat: 0, lng: -0.01}});
  assert.deepEqual(out.map(x => x.id), ['a', 'b', 'c', 'd']);
  const many = Array.from({length: 9}, (_, i) => p('s' + i, 0, (i * 7 % 9) * 0.01));
  assert.deepEqual(orderStops(many, {start: {lat: 0, lng: -0.01}}).map(x => x.point.lng), [0, .01, .02, .03, .04, .05, .06, .07, .08]);
});

test('multi-day split keeps every stop once and fills each day', () => {
  const stops = Array.from({length: 5}, (_, i) => ({id: 's' + i, stay: {minutes: 60}}));
  const days = splitDays(stops, 2, 540);
  assert.equal(days.flat().length, 5);
  assert.ok(days.every(d => d.length));
  assert.deepEqual(days.map(d => d.length), [3, 2]);
});

test('createPlan: basic settings are enough, deterministic, with lunch', () => {
  const a = createPlan({region: 'nonsan', date: MON}, ctx), b = createPlan({region: 'nonsan', date: MON}, ctx);
  assert.deepEqual(a.errors, []);
  const ids = p => p.items.map(i => i.placeId || i.type);
  assert.deepEqual(ids(a.plan), ids(b.plan));
  assert.equal(a.plan.items.filter(i => i.type === 'visit').length, 3);
  assert.equal(a.plan.items.filter(i => i.type === 'meal').length, 1);
  const two = createPlan({region: 'nonsan', date: MON, tripType: '1n2d', lodging: 'st:Q623739'}, ctx).plan;
  assert.equal(itemsByDay(two).length, 2);
  assert.equal(two.lodging, 'st:Q623739');
  assert.deepEqual(createPlan({region: 'nonsan', date: '2026-13-40'}, ctx).errors, ['date']);
  assert.deepEqual(createPlan({region: 'nonsan', date: MON, mode: 'bike'}, ctx).errors, ['mode']);
  const half = createPlan({region: 'nonsan', date: MON, tripType: 'half', start: '14:00', end: '18:00'}, ctx).plan;
  assert.equal(half.items.filter(i => i.type === 'meal').length, 0, 'no lunch outside 12–13');
  const short = createPlan({region: 'fukuoka', date: MON}, ctx).plan; // only 오호리 (30 min): ends ~09:30
  assert.equal(short.items.filter(i => i.type === 'meal').length, 0, 'no idle lunch gap for a short morning');
});

test('reorderPlan keeps the same items', () => {
  const {plan} = createPlan({region: 'nonsan', date: MON, intensity: 'packed', origin: 'st:Q623739'}, ctx);
  const shuffled = {...plan, items: [...plan.items].reverse()};
  const re = reorderPlan(shuffled, ctx);
  assert.deepEqual(re.items.map(i => i.uid).sort(), plan.items.map(i => i.uid).sort());
});

test('demo shops are reported as demo and never as real merchants', () => {
  const point = ctx.info(ID.tapjeong).point;
  const shops = [{shop_id: 'x', name: 'Demo', region: 'nonsan', latitude: point.lat + 0.01, longitude: point.lng, is_demo: true}];
  assert.deepEqual(nearbyShops(point, shops, {region: 'nonsan', radius: 5000}), []);
  assert.equal(nearbyShops(point, shops, {region: 'nonsan', radius: 5000, includeDemo: true})[0].demo, true);
});
