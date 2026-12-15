// PHASE 04: mock integration with the main page's services (no network, no browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import {coursePlaces, locateOnce, directionsRequest, createHostOptions, PLACE_FIELDS} from '../integration/host.js';
import {createLeafletCourseMap} from '../integration/leaflet-map.js';
import {createContext} from '../planner.js';
import {places, ID} from './fixtures.mjs';

// A row shaped like explore.js selects it on main (RELEASE 02-F), with account fields that must not pass.
const liveRow = {...places.find(p => p.id === ID.tapjeong), reason: '', tip: 't', language: 'ko', address: '충남 논산시', pin_color: '#000',
  created_at: '2026-12-01T00:00:00Z', route_points: null, distance_m: null, duration_minutes: null, author_id: 'SECRET-AUTHOR', visitor_id: 'SECRET-VISITOR',
  translations: {ja: {name: 'タプチョン湖', reason: 'x'}, xx: {name: 'bad'}}};

test('host: place rows keep only course fields (no author or visitor ids), approved only', () => {
  const rows = coursePlaces([liveRow, {...liveRow, id: 'p2', status: 'pending'}, null]);
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), PLACE_FIELDS.filter(k => liveRow[k] !== undefined).sort());
  assert.ok(!JSON.stringify(rows).includes('SECRET'));
  assert.deepEqual(rows[0].translations, {ja: {name: 'タプチョン湖'}});
  const c = createContext(rows);
  assert.equal(c.info(ID.tapjeong).names.ja, 'タプチョン湖');
});

test('host: current position once, with main\'s fix() rules; refusal and bad fixes give null', async () => {
  let asked = 0, opts = null;
  const geo = ok => ({getCurrentPosition: (s, f, o) => { asked++; opts = o; ok ? s(ok) : f({code: 1}); }});
  const good = {coords: {latitude: 33.589, longitude: 130.383, accuracy: 20}, timestamp: 1000};
  const fix = (p, now) => p.coords.accuracy <= 100 && now - p.timestamp <= 15000 ? {lat: p.coords.latitude, lng: p.coords.longitude} : null;
  assert.deepEqual(await locateOnce({geolocation: geo(good), fix, now: () => 2000, options: {timeout: 5}})(), {lat: 33.589, lng: 130.383});
  assert.deepEqual(opts, {timeout: 5});
  assert.equal(await locateOnce({geolocation: geo({...good, coords: {...good.coords, accuracy: 900}}), fix, now: () => 2000})(), null);
  assert.equal(await locateOnce({geolocation: geo(null)})(), null);
  assert.equal(await locateOnce({})(), null);
  assert.equal(asked, 3, 'asked only when called');
});

test('host: directions request carries the registered destination and an optional start; nothing estimated', () => {
  const info = createContext(places).info(ID.ohori);
  const r = directionsRequest(info, {origin: {lat: 33.59, lng: 130.38, name: 'TEST'}, mode: 'transit'});
  assert.deepEqual(r, {source: 'course', region: 'fukuoka', mode: 'transit', destination: {placeId: ID.ohori, lat: info.point.lat, lng: info.point.lng, name: info.names.ko},
    origin: {lat: 33.59, lng: 130.38, name: 'TEST'}});
  assert.equal(directionsRequest(info, {origin: {lat: 'x'}}).origin, null);
  assert.equal(directionsRequest({id: 'x'}), null);
  assert.ok(!('minutes' in r) && !('distance' in r));
});

test('host: options wire the services; community stays empty; directions resolve through the planner context', () => {
  const calls = [];
  const o = createHostOptions({explore: {places: [liveRow]}, routes: {provider: () => null}, geolocation: {getCurrentPosition() {}},
    open: {place: id => calls.push(['place', id]), directions: req => calls.push(['dir', req])}, account: {signedIn: true, email: 'x'}});
  assert.equal(o.production, true); assert.equal(o.designSwitch, false); assert.deepEqual(o.communityCourses, []);
  assert.deepEqual(o.account, {signedIn: true});
  assert.equal(typeof o.locate, 'function'); assert.equal(o.mountMap, null);
  const ctx = createContext(o.places);
  o.bindContext(ctx);
  o.onDirections(ID.tapjeong, {lat: 1, lng: 2, region: 'nonsan'});
  assert.equal(calls[0][0], 'dir'); assert.equal(calls[0][1].destination.placeId, ID.tapjeong);
  assert.equal(calls[0][1].destination.lat, ctx.info(ID.tapjeong).point.lat, 'registered coordinates, not the click point');
});

// Leaflet fake with popups.
function fakeL() {
  const log = {markers: [], popups: []};
  const group = () => ({items: [], addTo() { return this; }, remove() {}});
  const L = {map: () => ({getZoom: () => 10, fitBounds() {}, setView() {}, panTo() {}, getBounds: () => ({contains: () => true}), invalidateSize() {}, remove() {}}),
    tileLayer: () => ({addTo() {}}), layerGroup: group, divIcon: o => o, polyline: () => ({addTo() {}}),
    marker: (ll, o) => { const mk = {ll, o, h: {}, on(e, f) { mk.h[e] = f; return mk; }, bindPopup(c, opt) { log.popups.push({c, opt}); mk.popup = c; return mk; }, addTo() { return mk; }}; log.markers.push(mk); return mk; }};
  return {L, log};
}
const el = tag => { const e = {tag, children: [], className: '', textContent: '', listeners: {}, append(...k) { e.children.push(...k); }, addEventListener(t, f) { e.listeners[t] = f; }}; return e; };
const doc = {createElement: el};

test('map: photo markers with a number badge, numbered marker without a photo; preview card selects the stop', () => {
  const {L, log} = fakeL();
  const api = createLeafletCourseMap({L, map: L.map(), doc, photos: true, preview: true, labels: {open: 'OPEN'}})(null);
  let picked = null;
  api.update({pins: [
    {kind: 'start', point: {lat: 36.2, lng: 127.08}, label: 'S', name: 'start', image: 'assets/x.jpg'},
    {kind: 'visit', uid: 'a', point: {lat: 36.18, lng: 127.11}, label: '1', name: '탑정호', image: 'assets/tapjeongho.jpg', time: '09:00–10:30'},
    {kind: 'visit', uid: 'b', point: {lat: 36.21, lng: 127.18}, label: '2', name: 'no photo', image: null},
    {kind: 'visit', uid: 'c', point: {lat: 36.22, lng: 127.19}, label: '3', name: 'bad url', image: 'javascript:alert(1)'}],
  onSelect: u => { picked = u; }});
  const [s, a, b, c] = log.markers.map(m => m.o.icon);
  assert.equal(s.html.textContent, 'S'); assert.ok(!/photo/.test(s.html.className), 'start stays a plain marker');
  assert.match(a.html.className, /cp-lm-photo/); assert.deepEqual(a.iconSize, [44, 44]);
  assert.equal(a.html.children[0].src, 'assets/tapjeongho.jpg'); assert.equal(a.html.children[1].textContent, '1');
  assert.equal(b.html.textContent, '2'); assert.equal(c.html.textContent, '3', 'unsafe image url ignored');
  assert.equal(log.popups.length, 3, 'a preview card for each stop');
  const cardA = log.popups[0].c;
  assert.deepEqual(cardA.children.map(k => k.tag), ['img', 'b', 'small', 'button']);
  assert.equal(cardA.children[1].textContent, '1 탑정호'); assert.equal(cardA.children[2].textContent, '09:00–10:30');
  cardA.children[3].listeners.click(); assert.equal(picked, 'a');
  assert.equal(log.popups[2].c.children[0].tag, 'b', 'no image element for an unsafe url');
});
