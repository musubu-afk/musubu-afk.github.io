// PHASE 04-C: live-page integration (course/integration/main.js through host.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {liveRows, withPageNames, createHostOptions, connectHost} from '../integration/host.js';
import {createLeafletCourseMap} from '../integration/leaflet-map.js';
import {sanitizePlan} from '../storage.js';
import {labels} from '../labels.js';

const row = (o = {}) => ({id: 'a1b2c3d4-0000-4000-8000-000000000001', region: 'fukuoka', kind: 'resident', status: 'approved',
  latitude: 33.586, longitude: 130.376, name: '오호리 공원', translations: {}, ...o});

test('liveRows keeps approved real rows only', () => {
  const rows = [row(), row({id: 'x2', status: 'pending'}), row({id: 'x3', is_example: true}), row({id: 'x4', is_demo: true}),
    row({id: 'x5', is_test: true}), row({id: 'x6', latitude: null}), row({id: 'x7', longitude: 999}), row({id: 'x8', region: 'seoul'}),
    row({id: 'x9', deleted_at: '2026-12-01T00:00:00Z'}), row({id: ''}), null, row({id: 'x10', status: undefined})];
  assert.deepEqual(liveRows(rows).map(r => r.id), ['a1b2c3d4-0000-4000-8000-000000000001']);
  assert.deepEqual(liveRows(null), []);
});

test('withPageNames uses the page display name for the current language only, in memory', () => {
  const src = [row(), row({id: 'x2', name: 'Kept'})];
  const out = withPageNames(src, r => r.id === 'x2' ? {name: ''} : {name: ' 大濠公園 '}, 'ja');
  assert.equal(out[0].translations.ja.name, '大濠公園');
  assert.equal(out[1], src[1]); // no name from the page → row unchanged (original name, nothing invented)
  assert.deepEqual(src[0].translations, {}); // the source row is not modified
  assert.equal(withPageNames([row()], () => { throw new Error('x'); }, 'ja')[0].translations.ja, undefined);
});

test('host options: production, no dev banner, no design or language switch, no community posts', () => {
  const o = createHostOptions({explore: () => ({places: [row()]}), lang: 'ja', region: 'fukuoka'});
  assert.equal(o.production, true); assert.equal(o.banner, false); assert.equal(o.designSwitch, false);
  assert.equal(o.languageSwitch, false); assert.deepEqual(o.communityCourses, []); assert.equal(o.hub, 'c');
  assert.equal(o.places().length, 1);
});

test('connectHost follows places, region and language events and can be removed', () => {
  const calls = [], t = new EventTarget();
  const off = connectHost({refreshPlaces: () => calls.push('p'), setRegion: r => calls.push(r), setLanguage: l => calls.push(l)}, {target: t});
  t.dispatchEvent(new Event('musubu:places-loaded'));
  t.dispatchEvent(Object.assign(new Event('musubu:regionchange'), {detail: {region: 'nonsan'}}));
  t.dispatchEvent(Object.assign(new Event('musubu:languagechange'), {detail: {lang: 'en'}}));
  off(); t.dispatchEvent(new Event('musubu:places-loaded'));
  assert.deepEqual(calls, ['p', 'nonsan', 'en']);
});

test('leaflet map: the host marker hook draws stops; start/end keep the course marker', () => {
  const icons = [];
  const L = {divIcon: o => (icons.push(o), o), layerGroup: () => ({addTo() { return this; }, remove() {}}),
    marker: () => ({on() {}, addTo() {}, bindPopup: null}), polyline: () => ({addTo() {}})};
  const map = {getZoom: () => 12, setView() {}, fitBounds() {}, getBounds: () => ({contains: () => true}), panTo() {}};
  const doc = {createElement: () => ({append() {}, className: '', textContent: ''})};
  const own = {tag: 'host'};
  const api = createLeafletCourseMap({L, map, doc, photos: true, marker: pin => pin.id === 'p1' ? own : null})({});
  api.update({pins: [{kind: 'start', point: {lat: 1, lng: 1}, label: 'S'}, {kind: 'visit', id: 'p1', uid: 'u1', point: {lat: 1, lng: 2}, label: '1'},
    {kind: 'visit', id: 'p2', uid: 'u2', point: {lat: 1, lng: 3}, label: '2'}]});
  assert.equal(icons[1].html, own); assert.match(icons[1].className, /cp-lm-host/);
  assert.notEqual(icons[0].html, own); assert.notEqual(icons[2].html, own);
});

test('the device position is never stored with a course', () => {
  const plan = sanitizePlan({version: 1, region: 'fukuoka', date: '2026-12-16', days: [{start: '10:00', end: '18:00'}],
    points: {here: {lat: 33.5, lng: 130.3, name: '現在地'}, map: {lat: 33.6, lng: 130.4, name: 'pick'}}, origin: 'pt:here', items: []});
  assert.equal(plan.points.here, undefined); assert.equal(plan.origin, null);
  assert.deepEqual(plan.points.map, {lat: 33.6, lng: 130.4, name: 'pick'});
});

test('production map note does not promise a later route engine', () => {
  for (const l of ['ko', 'ja', 'en']) assert.doesNotMatch(labels[l].mapNoteHost, /연결 후|接続後|once the route engine/);
});

test('route failure reasons from the live service have words in every language (no raw codes)', () => {
  for (const l of ['ko', 'ja', 'en'])
    for (const r of ['unavailable', 'destination', 'previous_leg_unknown', 'missed', 'quota', 'visitor_quota', 'auth', 'provider_auth', 'address', 'deadline', 'budget', 'error'])
      assert.equal(typeof labels[l].legReason[r], 'string', l + ' ' + r);
});
