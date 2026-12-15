// PHASE 04-B: four-item menu (코스 · 사용자 추천 · 돌림판 · 나만의 여행코스), names in ko/ja/en,
// Fukuoka first, host events (places / region / language) and approved places that come and go
// without a new snapshot. No network, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MENU, MENU_SCREEN, COURSE_KINDS, FEATURES} from '../features-ui.js';
import {connectHost, createHostOptions, coursePlaces, PLACE_FIELDS} from '../integration/host.js';
import {createContext} from '../planner.js';
import {rouletteItems} from '../roulette.js';
import {labels, LANGS} from '../labels.js';

const snap = JSON.parse(readFileSync(new URL('../data/places-snapshot.json', import.meta.url)));

test('menu: fixed order 코스 → 사용자 추천 → 돌림판 → 나만의 여행코스; 코스 holds recommend and walk', () => {
  assert.deepEqual(MENU, ['course', 'community', 'roulette', 'custom']);
  assert.deepEqual(MENU.map(k => MENU_SCREEN[k]), ['recommend', 'community', 'roulette', 'custom']);
  assert.deepEqual(COURSE_KINDS, ['recommend', 'walk']);
  for (const s of [...Object.values(MENU_SCREEN), ...COURSE_KINDS]) assert.ok(FEATURES.includes(s), s);
  // every existing feature is still reachable: walk through 코스, the rest through the menu
  assert.deepEqual([...new Set([...Object.values(MENU_SCREEN), ...COURSE_KINDS])].sort(), [...FEATURES].sort());
});

test('menu: names exactly as specified in ko/ja/en', () => {
  const want = {
    ko: ['코스', '사용자 추천', '돌림판', '나만의 여행코스', '추천 코스', '산책 코스'],
    ja: ['観光コース', 'みんなのおすすめコース', 'ルーレット', '自分だけの旅行プラン', 'おすすめコース', '散策コース'],
    en: ['Courses', 'Community Picks', 'Roulette', 'My Travel Plan', 'Recommended Courses', 'Walking Courses']
  };
  for (const l of LANGS) {
    const L = labels[l];
    assert.deepEqual([...MENU.map(k => L.menu[k].title), L.feat.recommend.title, L.feat.walk.title], want[l], l);
    for (const k of MENU) assert.ok(L.menu[k].desc.length > 0 && L.menu[k].desc.length <= (l === "en" ? 32 : 20), `${l}.${k} desc short`);
  }
});

test('labels: PHASE 04-B keys in ko/ja/en with the same shape', () => {
  const keys = ['menu', 'courseTabs', 'kindDesc', 'menuLabel', 'heroKickerN', 'photoOf', 'spotsTitle', 'seeAllN', 'seeLess',
    'stepWhen', 'stepHow', 'stepWhat', 'stepWhere', 'stepHowLong', 'stepTheme', 'moreConditions', 'communityEmptyTitle',
    'communityEmptyBody', 'communityGoCustom', 'localFood', 'localFoodNote', 'residentPick', 'addSpot', 'snapshotAt',
    'nearArea', 'emptyPlanHint'];
  for (const k of keys) {
    const types = LANGS.map(l => typeof labels[l][k]);
    assert.ok(types.every(t => t === types[0] && t !== 'undefined'), `${k}: ${types}`);
  }
  for (const l of LANGS) {
    assert.match(labels[l].heroKickerN('fukuoka', 11), /11/);
    assert.match(labels[l].seeAllN(11), /11/);
    assert.ok(labels[l].snapshotAt('2026-12-15').includes('2026-12-15'));
  }
  // resident food is never called a MUSUBU partner
  assert.match(labels.ko.localFoodNote, /가맹점이 아닌/);
});

test('host options: Fukuoka unless the visitor chose a region; design C; approved residents included', () => {
  assert.equal(createHostOptions({}).region, null, 'no region → the planner opens on Fukuoka');
  assert.equal(createHostOptions({region: 'nonsan'}).region, 'nonsan');
  assert.equal(createHostOptions({region: 'fukuoka'}).region, 'fukuoka');
  assert.equal(createHostOptions({region: 'seoul'}).region, null, 'unknown regions are ignored');
  const o = createHostOptions({});
  assert.equal(o.hub, 'c');
  assert.equal(o.includeUserPlaces, true);
  assert.deepEqual(o.communityCourses, [], 'no traveller courses before the shared-course DB exists');
});

test('connectHost: places-loaded refreshes, region and language follow the host; unsubscribe stops it', () => {
  const calls = [];
  const planner = {refreshPlaces: () => calls.push(['refresh']), setRegion: r => calls.push(['region', r]), setLanguage: l => calls.push(['lang', l])};
  const target = new EventTarget();
  const ev = (type, detail) => { const e = new Event(type); e.detail = detail; target.dispatchEvent(e); };
  const off = connectHost(planner, {target});
  ev('musubu:places-loaded');
  ev('musubu:regionchange', {region: 'nonsan'});
  ev('musubu:languagechange', {lang: 'ja'});
  ev('musubu:regionchange');
  assert.deepEqual(calls, [['refresh'], ['region', 'nonsan'], ['lang', 'ja'], ['region', undefined]]);
  off();
  ev('musubu:places-loaded'); ev('musubu:languagechange', {lang: 'en'});
  assert.equal(calls.length, 4, 'no calls after unsubscribe');
  assert.equal(typeof connectHost(null, {target})(), 'undefined');
  assert.equal(typeof connectHost(planner, {target: null}), 'function');
});

// 2026-12-15 read-only snapshot (preview/test only). Production reads explore.js's list instead.
test('snapshot: course fields only (no author, visitor or moderation data)', () => {
  const bad = ['author_id', 'visitor_id', 'moderation_note', 'reviewed_at', 'audio_urls'];
  for (const p of snap.places) for (const k of bad) assert.ok(!(k in p), `${p.id} has ${k}`);
  assert.ok(snap.places.every(p => p.status === 'approved'));
  assert.equal(snap.checkedAt, '2026-12-15T04:23:58Z');
  assert.deepEqual(coursePlaces(snap.places).map(p => p.id), snap.places.map(p => p.id));
  for (const p of coursePlaces(snap.places)) for (const k of Object.keys(p)) assert.ok(PLACE_FIELDS.includes(k), k);
});

test('snapshot: Fukuoka course places = approved, non-example, deduplicated; wheel leaves out 由布院', () => {
  const ctx = createContext(snap.places, {includeUserPlaces: true});
  const fk = ctx.candidates('fukuoka');
  assert.equal(fk.length, 11);
  assert.ok(!fk.some(p => p.origin === 'example'), 'examples never');
  // the resident 오호리공원 (same name, same spot as the official one) merges into 大濠公園
  assert.equal(fk.filter(p => p.names.original === '오호리공원').length, 1);
  const wheel = rouletteItems(fk);
  assert.equal(wheel.length, 10);
  assert.ok(!wheel.some(p => p.outOfArea));
  // without residents the course shows only the two official Fukuoka places
  assert.equal(createContext(snap.places).candidates('fukuoka').length, 2);
  assert.equal(ctx.candidates('nonsan').length, 9);
});

test('auto-refresh: a place approved later appears, a withdrawn one disappears, without a new snapshot', () => {
  const rows = snap.places.map(p => ({...p}));
  const ctx = createContext(() => coursePlaces(rows), {includeUserPlaces: true});
  const before = ctx.candidates('fukuoka').length;
  const added = {...rows.find(p => p.name === 'HOSHINO COFFEE'), id: 'new-approved-test', name: '테스트 신규 장소',
    latitude: 33.5902, longitude: 130.4017, created_at: '2026-12-16T00:00:00Z'};
  rows.push(added);
  assert.equal(ctx.candidates('fukuoka').length, before, 'nothing changes until the host says the list reloaded');
  ctx.refresh();
  assert.equal(ctx.candidates('fukuoka').length, before + 1);
  assert.ok(ctx.info('new-approved-test'));
  // pending rows never enter, even after refresh
  rows.push({...added, id: 'pending-test', status: 'pending', latitude: 33.6, longitude: 130.41});
  ctx.refresh();
  assert.equal(ctx.info('pending-test'), null);
  // withdrawn (deletion approved → status rejected) or removed from the list
  rows.find(p => p.id === 'new-approved-test').status = 'rejected';
  const castle = rows.findIndex(p => p.name === '후쿠오카 성터');
  const castleId = rows[castle].id;
  rows.splice(castle, 1);
  ctx.refresh();
  assert.equal(ctx.info('new-approved-test'), null);
  assert.equal(ctx.info(castleId), null);
  assert.equal(ctx.candidates('fukuoka').length, before - 1);
  assert.equal(rouletteItems(ctx.candidates('fukuoka')).length, 9);
});
