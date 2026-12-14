// PHASE 03-C P1: walking course, random wheel, traveller courses, my own course, home screen labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {WALK, walkCandidates, chooseWalk, planWalk, walkTotals} from '../walk.js';
import {rouletteItems, pickIndex, landingAngle, segmentAt, createVisitedStore, VISITED_KEY, ROULETTE_TYPES} from '../roulette.js';
import {sanitizeCommunityCourse, communityList, resolveStops, toPlan, shareDraft} from '../community.js';
import {emptyPlan, addVisit, itemsByDay, computeItinerary, setStay, resetStay, uid} from '../itinerary.js';
import {createContext, reorderPlan} from '../planner.js';
import {previewFix} from '../fixes.js';
import {createRouteAdapter, mockProvider} from '../route-adapter.js';
import {createStore, sanitizePlan} from '../storage.js';
import {labels, LANGS} from '../labels.js';
import {metres} from '../visit-adapter.js';
import {places, ID, MON, memoryStorage} from './fixtures.mjs';

const ctx = () => createContext(places);
const P = {lat: 36.1880, lng: 127.1100}; // TEST point near 관촉사 (≈ 340 m)

// ---------- walking course ----------
test('walk: candidates by straight line only for selection; start spot (≤ 40 m) and far places skipped', () => {
  const c = ctx(), list = c.candidates('nonsan');
  const near = walkCandidates(list, P, {km: 2, loop: true});
  assert.deepEqual(near.map(x => x.info.id), [ID.gwanchok]);
  const onTop = walkCandidates(list, c.info(ID.gwanchok).point, {km: 5});
  assert.ok(!onTop.some(x => x.info.id === ID.gwanchok));
  for (const x of walkCandidates(list, P, {km: 5, loop: false})) assert.ok(x.d <= 5000 / WALK.detour);
});

test('walk: distance and time budgets hold; theme filter; no start → noFrom; nothing near → none', () => {
  const c = ctx(), list = c.candidates('nonsan');
  const r = chooseWalk(list, P, {minutes: 120, km: 5, loop: true});
  assert.equal(r.reason, null);
  let at = P, used = 0;
  for (const id of r.ids) { const pt = c.info(id).point; used += metres(at, pt) * WALK.detour; at = pt; }
  used += metres(at, P) * WALK.detour;
  assert.ok(used <= 5000, 'selection stays inside the distance budget');
  assert.ok(r.ids.length <= WALK.maxStops);
  assert.equal(chooseWalk(list, null, {}).reason, 'noFrom');
  assert.equal(chooseWalk(list, {lat: 36.0, lng: 126.8}, {km: 1}).reason, 'none');
  const hist = chooseWalk(list, P, {minutes: 120, km: 5, themes: ['history']});
  for (const id of hist.ids) assert.ok(c.info(id).themes.includes('history'));
});

test('walk: plan is kind walk, on foot, ends at the start when looping, short stays marked walk-basis', () => {
  const c = ctx();
  const {plan, reason} = planWalk(c, {region: 'nonsan', date: MON, start: '10:00', from: 'pt:here', points: {here: {lat: P.lat, lng: P.lng, name: 'TEST'}},
    point: P, minutes: 90, km: 3, loop: true, themes: [], lang: 'ko'});
  assert.equal(reason, null);
  assert.equal(plan.kind, 'walk');
  assert.equal(plan.mode, 'walk');
  assert.equal(plan.destination, 'origin');
  assert.deepEqual(plan.days, [{start: '10:00', end: '11:30'}]);
  for (const it of plan.items.filter(i => i.type === 'visit')) { assert.ok(it.stay <= WALK.stayCap); assert.equal(it.stayBasis, 'walk'); }
  assert.deepEqual(plan.options.walk, {minutes: 90, km: 3, loop: true, themes: []});
  // Saved and loaded unchanged (kind, walk options, walk stay basis).
  const back = sanitizePlan(JSON.parse(JSON.stringify(plan)));
  assert.equal(back.kind, 'walk');
  assert.deepEqual(back.options.walk, plan.options.walk);
  assert.ok(back.items.filter(i => i.type === 'visit').every(i => i.stayBasis === 'walk'));
});

test('walk: real distance/time only from engine walking legs; unknown legs never become a total', async () => {
  const c = ctx();
  const {plan} = planWalk(c, {region: 'nonsan', date: MON, start: '10:00', from: 'pt:here', points: {here: {lat: P.lat, lng: P.lng}},
    point: P, minutes: 90, km: 3, loop: true});
  // No engine: nothing confirmed.
  const none = await computeItinerary(plan, c, createRouteAdapter({provider: null}));
  const t0 = walkTotals(none);
  assert.equal(t0.confirmed, 0); assert.equal(t0.metres, null); assert.equal(t0.minutes, null); assert.equal(t0.complete, false);
  // Engine with distances on every leg: totals add up.
  const engine = async req => ({available: true, status: 'estimated', mode: 'walk', moveMinutes: 7, totalMinutes: 7, distanceMetres: 480,
    source: {kind: 'engine', name: 'TEST'}, request: req});
  const full = await computeItinerary(plan, c, createRouteAdapter({provider: engine}));
  const t1 = walkTotals(full);
  assert.equal(t1.complete, true);
  assert.equal(t1.metres, 480 * t1.legs);
  assert.equal(t1.minutes, 7 * t1.legs);
  assert.equal(walkTotals(null).legs, 0);
});

test('walk: the visitor can change a walk stay, and resetting it drops the walk basis', () => {
  const c = ctx();
  const {plan} = planWalk(c, {region: 'nonsan', date: MON, from: 'pt:h', points: {h: P}, point: P, minutes: 60, km: 2, loop: true});
  const id = plan.items.find(i => i.type === 'visit').uid;
  const set = setStay(plan, id, 45), it = set.items.find(i => i.uid === id);
  assert.equal(it.stay, 45); assert.equal(it.stayBasis, undefined);
  const reset = resetStay(plan, id).items.find(i => i.uid === id);
  assert.equal(reset.stay, undefined); assert.equal(reset.stayBasis, undefined);
});

// ---------- random wheel ----------
test('roulette: registered routable places only; type, exclude and visited filters; stable order', () => {
  const c = ctx(), list = c.candidates('nonsan');
  const all = rouletteItems(list);
  assert.equal(all.length, list.length);
  assert.deepEqual(all.map(p => p.id), [...all.map(p => p.id)].sort());
  for (const p of rouletteItems(list, {type: 'history'})) assert.ok(p.themes.includes('history'));
  assert.ok(!rouletteItems(list, {exclude: [ID.donam]}).some(p => p.id === ID.donam));
  assert.ok(rouletteItems(list, {visited: [ID.donam]}).some(p => p.id === ID.donam), 'visited stays unless the visitor skips it');
  assert.ok(!rouletteItems(list, {visited: [ID.donam], skipVisited: true}).some(p => p.id === ID.donam));
  // Out-of-area (유후인) and coordinate-less rows never land on the wheel.
  assert.ok(!rouletteItems(c.candidates('fukuoka')).some(p => p.id === ID.yufuin));
  assert.equal(rouletteItems([{id: 'x', point: null}, {id: 'y'}]).length, 0);
  assert.deepEqual(ROULETTE_TYPES, ['all', 'nature', 'history', 'photo', 'food']);
});

test('roulette: example/fake rows never appear; a newly approved place joins after refresh', () => {
  const rows = [...places];
  const c = createContext(() => rows);
  const before = rouletteItems(c.candidates('nonsan')).length;
  assert.ok(!c.candidates('fukuoka').some(p => /벤치|쉼터/.test(p.names.ko)), 'demo example rows are excluded');
  rows.push({id: 'new-approved', name: '새 전망대', region: 'nonsan', kind: 'official', status: 'approved', category: 'scenery',
    latitude: 36.2, longitude: 127.12, created_at: '2026-12-14T00:00:00Z'});
  rows.push({id: 'new-pending', name: '대기 장소', region: 'nonsan', kind: 'official', status: 'pending', category: 'scenery',
    latitude: 36.21, longitude: 127.13, created_at: '2026-12-14T00:00:00Z'});
  c.refresh();
  const after = rouletteItems(c.candidates('nonsan'));
  assert.equal(after.length, before + 1);
  assert.ok(after.some(p => p.id === 'new-approved'));
  assert.ok(!after.some(p => p.id === 'new-pending'));
});

test('roulette: pick is in range and uniform-ish; landing angle puts the picked segment under the pointer', () => {
  assert.equal(pickIndex(0), -1);
  for (let i = 0; i < 200; i++) { const k = pickIndex(7); assert.ok(k >= 0 && k < 7); }
  assert.equal(pickIndex(5, () => 0), 0);
  assert.equal(pickIndex(5, () => 0.9999999), 4);
  for (let n = 2; n <= 12; n++) for (let k = 0; k < n; k++) for (const from of [0, 123, 2000]) {
    const a = landingAngle(k, n, {turns: 5, from});
    assert.ok(a >= from, 'always turns forward');
    assert.equal(segmentAt(a, n), k, `n=${n} k=${k} from=${from}`);
    assert.equal(segmentAt(landingAngle(k, n, {turns: 0, from}), n), k, 'reduced motion lands on the same segment');
  }
});

test('roulette: visited places stay in this browser only (ids), survive bad storage', () => {
  const s = memoryStorage(), v = createVisitedStore(s);
  assert.deepEqual(v.list(), []);
  assert.equal(v.toggle('a'), true); assert.equal(v.has('a'), true);
  assert.equal(v.toggle('a'), false); assert.deepEqual(v.list(), []);
  s.setItem(VISITED_KEY, '{broken'); assert.deepEqual(v.list(), []);
  s.setItem(VISITED_KEY, JSON.stringify(['ok', 3, null])); assert.deepEqual(v.list(), ['ok']);
  const dead = createVisitedStore(null); assert.deepEqual(dead.list(), []); assert.equal(dead.toggle('x'), false);
});

// ---------- traveller courses ----------
const course = (extra = {}) => ({id: 'c1', title: '호수와 서원', region: 'nonsan', days: 2, mode: 'car', purposes: ['history', 'bogus'], status: 'published',
  stops: [{placeId: ID.tapjeong, day: 0}, {placeId: ID.donam, day: 0}, {placeId: ID.gwanchok, day: 1}, {placeId: 'gone', day: 1}], ...extra});

test('community: whitelist only; drafts, hidden and broken rows are not shown; TEST samples stay marked', () => {
  const c = sanitizeCommunityCourse({...course(), author_id: 'secret', visitor_id: 'v', email: 'x@y', author: {name: '여행자', id: 'u1'}, html: '<b>'});
  assert.deepEqual(Object.keys(c).sort(), ['author', 'createdAt', 'days', 'description', 'id', 'mode', 'purposes', 'region', 'status', 'stops', 'test', 'title', 'version']);
  assert.deepEqual(c.author, {name: '여행자'});
  assert.deepEqual(c.purposes, ['history']);
  assert.equal(c.test, false);
  assert.equal(sanitizeCommunityCourse({...course(), region: 'seoul'}), null);
  assert.equal(sanitizeCommunityCourse({...course(), stops: []}), null);
  assert.equal(sanitizeCommunityCourse({...course(), title: '  '}), null);
  const list = communityList([course(), course({id: 'd', status: 'draft'}), course({id: 'h', status: 'hidden'}), {junk: 1}, course({id: 't', test: true})], {region: 'nonsan'});
  assert.deepEqual(list.map(x => x.id), ['c1', 't']);
  assert.equal(list[1].test, true);
  assert.deepEqual(communityList([], {}), []);
  assert.deepEqual(communityList(() => [course()], {region: 'fukuoka'}), []);
});

test('community: import keeps days and order, drops places that are no longer registered', () => {
  const c = ctx(), co = sanitizeCommunityCourse(course());
  const {ok, missing} = resolveStops(co, c);
  assert.equal(ok.length, 3); assert.deepEqual(missing.map(m => m.placeId), ['gone']);
  const {plan, missing: gone} = toPlan(co, c, {date: MON, lang: 'ja'});
  assert.deepEqual(gone, ['gone']);
  assert.equal(plan.kind, 'custom');
  assert.deepEqual(plan.from, {type: 'community', id: 'c1'});
  assert.equal(plan.days.length, 2);
  assert.deepEqual(itemsByDay(plan).map(d => d.map(i => i.placeId)), [[ID.tapjeong, ID.donam], [ID.gwanchok]]);
  // Share draft (local only) reproduces the same stops by day.
  const d = shareDraft(plan, {title: 'x'});
  assert.equal(d.status, 'draft');
  assert.deepEqual(d.stops, [{placeId: ID.tapjeong, day: 0}, {placeId: ID.donam, day: 0}, {placeId: ID.gwanchok, day: 1}]);
  const saved = sanitizePlan(JSON.parse(JSON.stringify(plan)));
  assert.deepEqual(saved.from, plan.from);
});

// ---------- my own course ----------
test('custom: an empty multi-day course has day markers; places go to the chosen day', () => {
  let plan = emptyPlan({region: 'nonsan', date: MON, mode: 'car', days: [{start: '09:00', end: '18:00'}, {start: '09:00', end: '18:00'}]});
  plan.kind = 'custom';
  plan.items.push({uid: uid(), type: 'dayEnd'});
  const endOf = (p, d) => { let k = 0; for (let i = 0; i < p.items.length; i++) if (p.items[i].type === 'dayEnd') { if (k === d) return i; k++; } return p.items.length; };
  plan = addVisit(plan, ID.tapjeong, {index: endOf(plan, 0)});
  plan = addVisit(plan, ID.donam, {index: endOf(plan, 1)});
  plan = addVisit(plan, ID.gwanchok, {index: endOf(plan, 0)});
  assert.deepEqual(itemsByDay(plan).map(d => d.map(i => i.placeId)), [[ID.tapjeong, ID.gwanchok], [ID.donam]]);
  assert.equal(plan.kind, 'custom');
  assert.throws(() => addVisit(plan, ID.donam), /duplicate/);
});

test('custom: order suggestion is a preview (same places, applied only on accept)', async () => {
  const c = ctx(), adapter = createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 20})});
  let plan = emptyPlan({region: 'nonsan', date: MON, mode: 'car'}); plan.kind = 'custom'; plan.origin = 'place:' + ID.gwanchok;
  for (const id of [ID.sunshine, ID.donam, ID.gyeonhwon]) plan = addVisit(plan, id);
  const it = await computeItinerary(plan, c, adapter);
  const fix = {id: 'reorder', type: 'reorder', target: {type: 'reorder', day: 0}, apply: p => reorderPlan(p, c)};
  const r = await previewFix(fix, it, c, adapter);
  assert.equal(r.ok, true);
  assert.deepEqual(r.removed, []); assert.deepEqual(r.added, []);
  assert.deepEqual(new Set(r.plan.items.map(i => i.placeId)), new Set(plan.items.map(i => i.placeId)));
  assert.equal(r.plan.kind, 'custom');
  assert.deepEqual(it.plan.items.map(i => i.placeId), [ID.sunshine, ID.donam, ID.gyeonhwon], 'the current plan is untouched');
  assert.ok(labels.ko.fix.reorder && labels.ja.fixReason.reorder && labels.en.fix.reorder);
});

test('custom: saved kind survives the store; unknown kinds are dropped', () => {
  const store = createStore(memoryStorage());
  let plan = emptyPlan({region: 'nonsan', date: MON}); plan.kind = 'custom'; plan = addVisit(plan, ID.donam);
  const saved = store.save({...plan, name: 'mine'});
  assert.equal(store.load(saved.id).kind, 'custom');
  assert.equal(sanitizePlan({...plan, kind: 'evil'}).kind, undefined);
});

// ---------- labels ----------
test('i18n: every label the feature screens use exists in ko/ja/en; ja/en carry no Korean', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../features-ui.js', import.meta.url)), 'utf8');
  const used = new Set([...src.matchAll(/(?:Lx|L\(\))\.(\w+)/g)].map(m => m[1]));
  assert.ok(used.size > 40);
  for (const l of LANGS) for (const k of used) assert.ok(k in labels[l], `${l}.${k}`);
  for (const k of ['recommend', 'walk', 'roulette', 'custom', 'community']) for (const l of LANGS) {
    const f = labels[l].feat[k];
    assert.ok(f.title && f.desc && f.cta, `${l}.feat.${k}`);
    if (l !== 'ko') assert.ok(!/[가-힣]/.test(f.title + f.desc + f.cta));
  }
});

test('home: five features are five different screens (not one generator)', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../interface.js', import.meta.url)), 'utf8');
  assert.match(src, /SCREENS = \['hub', 'recommend', 'walk', 'roulette', 'custom', 'community'\]/);
  const f = fs.readFileSync(fileURLToPath(new URL('../features-ui.js', import.meta.url)), 'utf8');
  for (const fn of ['hub', 'walkForm', 'rouletteScreen', 'customForm', 'communityScreen', 'searchPanel']) assert.match(f, new RegExp('function ' + fn + '\\('));
  // Location is asked only from a button handler, never at load.
  assert.ok(!/getCurrentPosition/.test(f));
  assert.match(src, /function locate\(\)/);
});
