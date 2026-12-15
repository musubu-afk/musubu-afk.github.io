// PHASE 04: recommendation reasons, walk hops (straight vs route), fewer wheel repeats, course search
// and sorting, place introductions, merchant pauses, RELEASE 02-F categories, labels in three languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import {explain, explainSelection, packReasons, unpackReasons, validCode, REASON_CODES} from '../reasons.js';
import {walkHops, walkEstimate, planWalk} from '../walk.js';
import {rouletteItems, freshPool, pickFresh} from '../roulette.js';
import {communityList, findCourses} from '../community.js';
import {createContext, createPlan} from '../planner.js';
import {emptyPlan, addVisit, addMeal, moveToDay, computeItinerary, itemsByDay, uid} from '../itinerary.js';
import {createRouteAdapter, mockProvider} from '../route-adapter.js';
import {sanitizePlan, createStore} from '../storage.js';
import {visitInfo, CATEGORY_THEMES} from '../visit-adapter.js';
import {labels, LANGS} from '../labels.js';
import {places, ID, MON, WED, memoryStorage} from './fixtures.mjs';

const ctx = () => createContext(places);

// ---------- reasons ----------
test('reasons: explain only what the recommender used; cautions apart; never invented', () => {
  const info = createContext(places).info(ID.tapjeong);
  const r = explain({info, reasons: ['purpose:nature,photo', 'story', 'hoursUnknown'], km: 2.4, must: false}, {dates: [MON], origin: true});
  assert.deepEqual(r.why.map(x => x.code), ['purpose', 'story', 'open', 'free', 'near']);
  assert.deepEqual(r.why[0].themes, ['nature', 'photo']);
  assert.deepEqual(r.caution.map(x => x.code), ['hoursUnknown']);
  // No start point → no "near" reason (distance from a centroid is not something to show).
  assert.ok(!explain({info, reasons: [], km: 1}, {dates: [MON], origin: false}).why.some(x => x.code === 'near'));
  // A place closed on the date is not "open".
  const sunshine = createContext(places).info(ID.sunshine);
  assert.ok(!explain({info: sunshine, reasons: []}, {dates: [WED]}).why.some(x => x.code === 'open'));
});

test('reasons: a created plan carries packed reasons for every selected place; pack/unpack round trip', () => {
  const c = ctx();
  const {plan, recommendation} = createPlan({region: 'nonsan', date: MON, tripType: 'day', purposes: ['nature']}, c);
  const map = explainSelection(recommendation, {date: MON, days: 1});
  assert.equal(Object.keys(map).length, recommendation.selected.length);
  for (const v of Object.values(map)) assert.ok(v.why.some(x => x.code === 'purpose'), 'purpose filter → purpose reason');
  const packed = packReasons(map);
  for (const codes of Object.values(packed)) for (const code of codes) assert.ok(validCode(code));
  const back = unpackReasons(packed[recommendation.selected[0].id]);
  assert.deepEqual(back.why.map(x => x.code), map[recommendation.selected[0].id].why.map(x => x.code));
  // Storage keeps only valid codes.
  const kept = sanitizePlan({...plan, why: {[ID.tapjeong]: ['open', 'evil<script>', 'purpose:nature', 'purpose:hack', 'near:99'], bad: ['open']}});
  assert.deepEqual(kept.why, {[ID.tapjeong]: ['open', 'purpose:nature']});
  assert.equal(sanitizePlan({...plan, why: {}}).why, undefined);
});

test('reasons: every code has a label in ko/ja/en', () => {
  for (const l of LANGS) {
    for (const c of REASON_CODES) assert.ok(labels[l].why[c] || labels[l].caution[c], l + ' ' + c);
    assert.equal(typeof labels[l].why.purpose('x'), 'string');
    assert.equal(typeof labels[l].why.near(2), 'string');
  }
});

// ---------- walk ----------
test('walk hops: straight lines are labelled straight; only engine legs with a distance are route', async () => {
  const c = ctx(), P = {lat: 33.5890, lng: 130.3830};
  const {plan} = planWalk(c, {region: 'fukuoka', date: MON, start: '10:00', from: 'pt:here', point: P, points: {here: {...P, name: 'TEST'}}, minutes: 60, km: 2, loop: true, themes: []});
  // Mock legs with time but no distance: not a walking distance.
  const noDist = await computeItinerary(plan, c, createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 12}), production: false}));
  const a = walkEstimate(noDist);
  assert.equal(a.hops.length, 2);
  assert.ok(a.hops.every(h => h.basis === 'straight' && h.straightM > 0 && h.routeM == null));
  assert.equal(a.confirmed, false); assert.equal(a.routeM, null); assert.equal(a.totalMin, null);
  assert.equal(a.stays, 20);
  // Legs with distance and time: route totals; straight line still reported separately.
  const withDist = await computeItinerary(plan, c, createRouteAdapter({provider: mockProvider(() => ({status: 'estimated', totalMinutes: 11, moveMinutes: 11, distanceMetres: 820})), production: false}));
  const b = walkEstimate(withDist);
  assert.ok(b.hops.every(h => h.basis === 'route' && h.routeM === 820 && h.mock));
  assert.equal(b.routeM, 1640); assert.equal(b.routeMin, 22); assert.equal(b.totalMin, 42);
  assert.ok(b.straightM > 0 && b.straightM !== b.routeM);
  // Production adapter without an engine: everything stays straight-line only.
  const none = await computeItinerary(plan, c, createRouteAdapter({provider: null, production: true}));
  assert.ok(walkHops(none).every(h => h.basis === 'straight'));
});

// ---------- wheel ----------
test('wheel: the last pick is not repeated; small wheels avoid only the very last; pool never empty', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map(id => ({id}));
  assert.deepEqual(freshPool(items, ['b']), [0, 2, 3, 4]);
  assert.equal(freshPool(items, ['a', 'b', 'c', 'd']).length, 2, 'keeps at least two choices');
  assert.deepEqual(freshPool([{id: 'x'}, {id: 'y'}], ['x']), [1]);
  assert.deepEqual(freshPool([{id: 'x'}], ['x']), [0]);
  // 300 spins in a row never repeat the previous place.
  let last = null, rng = 7;
  const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647;
  const recent = [];
  for (let i = 0; i < 300; i++) {
    const k = pickFresh(items, recent, rand);
    assert.notEqual(items[k].id, last);
    last = items[k].id; recent.push(last);
  }
  assert.equal(pickFresh([], []), -1);
});

test('wheel: approved registered places only (examples, out-of-area and unlocated never on it)', () => {
  const c = createContext(places, {includeUserPlaces: true});
  const all = rouletteItems([...c.candidates('fukuoka'), {id: 'no-point', names: {}}]);
  assert.ok(!all.some(p => p.id === ID.yufuin || p.id === 'no-point' || p.origin === 'example'));
});

// ---------- custom ----------
test('custom: move between days; merchant pause keeps its shop through storage; order untouched elsewhere', () => {
  let p = emptyPlan({region: 'nonsan', date: MON, days: [{start: '09:00', end: '18:00'}, {start: '09:00', end: '18:00'}]});
  p.kind = 'custom';
  p.items.push({uid: uid(), type: 'dayEnd'});
  p = addVisit(p, ID.tapjeong, {index: 0}); p = addVisit(p, ID.donam, {index: 1});
  const moved = moveToDay(p, p.items[0].uid, 1);
  assert.deepEqual(itemsByDay(moved).map(d => d.map(i => i.placeId)), [[ID.donam], [ID.tapjeong]]);
  const withShop = addMeal(moved, {day: 0, shopId: 'shop-real-1'});
  const meal = withShop.items.find(i => i.type === 'meal');
  assert.equal(meal.shopId, 'shop-real-1');
  const kept = sanitizePlan(withShop);
  assert.equal(kept.items.find(i => i.type === 'meal').shopId, 'shop-real-1');
  assert.equal(sanitizePlan({...withShop, items: [{uid: 'm', type: 'meal', minutes: 30, shopId: '<bad id>'}]}).items[0].shopId, undefined);
  const store = createStore(memoryStorage());
  const saved = store.save({...withShop, name: 'TEST'});
  assert.equal(store.load(saved.id).items.find(i => i.type === 'meal').shopId, 'shop-real-1');
});

// ---------- community ----------
test('community: search by title, description and place names (any language); sort recent/places/days', () => {
  const c = ctx();
  const rows = [
    {id: 't1', test: true, status: 'published', region: 'nonsan', days: 2, title: 'TEST 서원', createdAt: '2026-12-01T00:00:00Z', stops: [{placeId: ID.donam}]},
    {id: 't2', test: true, status: 'published', region: 'nonsan', days: 1, title: 'TEST 호수', description: '노을', createdAt: '2026-12-10T00:00:00Z', stops: [{placeId: ID.tapjeong}, {placeId: ID.gwanchok}, {placeId: 'missing-place-id'}]},
    {id: 't3', test: true, status: 'draft', region: 'nonsan', days: 1, title: 'TEST 비공개', stops: [{placeId: ID.tapjeong}]}
  ];
  const list = communityList(rows, {region: 'nonsan'});
  assert.deepEqual(list.map(x => x.id), ['t1', 't2'], 'published only');
  assert.deepEqual(findCourses(list, {sort: 'recent', ctx: c}).map(x => x.id), ['t2', 't1']);
  assert.deepEqual(findCourses(list, {sort: 'places', ctx: c}).map(x => x.id), ['t2', 't1'], 'counts resolved places only');
  assert.deepEqual(findCourses(list, {sort: 'days', ctx: c}).map(x => x.id), ['t2', 't1']);
  assert.deepEqual(findCourses(list, {query: '노을', ctx: c}).map(x => x.id), ['t2']);
  const ja = c.info(ID.donam).names.ja;
  assert.ok(ja, 'snapshot has a Japanese name');
  assert.deepEqual(findCourses(list, {query: ja, ctx: c}).map(x => x.id), ['t1'], 'Japanese place name finds the course');
  assert.deepEqual(findCourses(list, {query: 'zzz', ctx: c}), []);
});

// ---------- place data ----------
test('place info: intro only from the catalog activity or the resident\'s own words; address from data', () => {
  const c = createContext(places, {includeUserPlaces: true});
  const t = c.info(ID.tapjeong);
  assert.ok(t.intro?.ko && t.intro?.ja && t.intro?.en);
  assert.ok(t.address);
  assert.equal(t.residentNote, null);
  const r = visitInfo({id: 'r-1', region: 'nonsan', kind: 'resident', category: 'dessert', reason: '  주민이 쓴 글  ', latitude: 36.2, longitude: 127.1, name: 'TEST'});
  assert.equal(r.intro, null); assert.equal(r.residentNote, '주민이 쓴 글');
  assert.deepEqual(r.themes, ['food']);
  for (const cat of ['scenery', 'walk', 'photo', 'rest', 'local', 'other', 'meal', 'dessert', 'gift', 'stay']) assert.ok(Array.isArray(CATEGORY_THEMES[cat]), cat);
  assert.deepEqual(visitInfo({id: 'g-1', region: 'nonsan', kind: 'resident', category: 'gift', latitude: 36, longitude: 127}).themes, []);
});

test('labels: PHASE 04 keys exist in ko/ja/en with the same shape', () => {
  const keys = ['designC', 'designNote', 'heroKicker', 'tileCount', 'whyTitle', 'cautionTitle', 'originHere', 'walkPlanTitle', 'hopStraight', 'hopRoute',
    'walkStraightTotal', 'walkTotalOk', 'walkTotalUnknown', 'detail', 'intro', 'directionsSoon', 'noIntro', 'freshNote', 'moveDay', 'moveToDayN',
    'shareThis', 'needSave', 'addAsMeal', 'addAsBreak', 'sortL', 'sort', 'searchCourses', 'courseCount', 'courseOpen'];
  for (const l of LANGS) for (const k of keys) assert.ok(labels[l][k] != null, l + '.' + k);
  for (const l of LANGS) for (const k of ['recent', 'places', 'days']) assert.ok(labels[l].sort[k]);
  for (const l of LANGS) for (const k of ['walk', 'roulette', 'custom', 'community', 'recommend']) assert.equal(typeof labels[l].tileCount[k](3), 'string');
  // Straight-line labels always say they are not a walking distance.
  assert.match(labels.ko.hopStraight('1km'), /실제 도보거리 아님/);
  assert.match(labels.ja.hopStraight('1km'), /実際の徒歩距離ではありません/);
  assert.match(labels.en.hopStraight('1km'), /not a walking distance/);
});
