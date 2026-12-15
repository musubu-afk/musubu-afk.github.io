// PHASE 03-C P2: course map adapter for the host's Leaflet, with a fake L (no browser, no tiles).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createLeafletCourseMap, routeLines, validGeometry} from '../integration/leaflet-map.js';

function fakeL() {
  const log = {markers: [], lines: [], groups: [], maps: [], tiles: [], fit: [], view: [], pan: []};
  const layerGroup = () => { const g = {items: [], removed: false, addTo(m) { g.on = m; return g; }, remove() { g.removed = true; }}; log.groups.push(g); return g; };
  const map = () => { const m = {removed: false, getZoom: () => 10, fitBounds: (b, o) => log.fit.push(b), setView: (p, z) => log.view.push([p, z]), panTo: p => log.pan.push(p),
    getBounds: () => ({contains: () => false}), invalidateSize() {}, remove() { m.removed = true; }}; log.maps.push(m); return m; };
  const L = {
    map: () => map(),
    tileLayer: (url, o) => ({addTo() { log.tiles.push({url, o}); }}),
    layerGroup,
    divIcon: o => o,
    marker: (ll, o) => { const mk = {ll, o, handlers: {}, on(e, f) { mk.handlers[e] = f; return mk; }, addTo(g) { g.items.push(mk); return mk; }}; log.markers.push(mk); return mk; },
    polyline: (pts, o) => { const pl = {pts, o, addTo(g) { g.items.push(pl); return pl; }}; log.lines.push(pl); return pl; }
  };
  return {L, log, map};
}
const doc = {createElement: () => ({className: '', textContent: ''})};
const pins = [{kind: 'start', point: {lat: 36.2, lng: 127.08}, label: 'S', name: '논산역'},
  {kind: 'visit', uid: 'a', point: {lat: 36.18, lng: 127.11}, label: '1', name: '관촉사'},
  {kind: 'visit', uid: 'b', point: {lat: 36.21, lng: 127.18}, label: '2', name: '돈암서원', issue: 'closed'},
  {kind: 'visit', uid: 'c', point: {lat: null, lng: 1}, label: '3', name: 'no coords'}];

test('map: reuses the host map object (no second map, no tiles), numbered markers, selection, click', () => {
  const {L, log, map} = fakeL(), host = map();
  const api = createLeafletCourseMap({L, map: host, doc})(null);
  let picked = null;
  api.update({pins, selected: 'b', onSelect: u => { picked = u; }});
  assert.equal(log.maps.length, 1, 'only the host map exists');
  assert.equal(log.tiles.length, 0);
  assert.equal(log.markers.length, 3, 'a pin without coordinates is skipped');
  assert.deepEqual(log.markers.map(m => m.o.icon.html.textContent), ['S', '1', '2']);
  assert.match(log.markers[2].o.icon.html.className, /sel/);
  assert.match(log.markers[2].o.icon.html.className, /bad/);
  assert.equal(log.markers[2].o.zIndexOffset, 1000);
  assert.equal(log.markers[0].handlers.click, undefined, 'start marker is not a stop');
  log.markers[1].handlers.click(); assert.equal(picked, 'a');
  assert.equal(log.fit.length, 1);
  api.update({pins, selected: 'a'}); // same stops: no refit, old layer removed
  assert.equal(log.fit.length, 1);
  assert.equal(log.groups[0].removed, true);
  api.destroy();
  assert.equal(log.groups[1].removed, true);
  assert.equal(host.removed, false, 'the host map is never removed');
});

test('map: no straight lines between stops; a line only for legs with real geometry', () => {
  const {L, log, map} = fakeL();
  const api = createLeafletCourseMap({L, map: map(), doc})(null);
  const it = {legs: [{day: 0, item: 'a', leg: {available: true, status: 'estimated', geometry: [[36.2, 127.08], [36.19, 127.1], [36.18, 127.11]]}},
    {day: 0, item: 'b', leg: {available: true, status: 'estimated'}},
    {day: 0, item: 'x', leg: {available: false, geometry: [[1, 1], [2, 2]]}},
    {day: 0, item: 'y', leg: {available: true, geometry: [[1, 1], ['bad', 2]]}}], days: [{endLeg: null}]};
  const lines = routeLines(it);
  assert.equal(lines.length, 1);
  api.update({pins, lines});
  assert.equal(log.lines.length, 1);
  assert.deepEqual(log.lines[0].pts, it.legs[0].leg.geometry);
  api.update({pins, lines: []});
  assert.equal(log.lines.length, 1, 'nothing new drawn without geometry');
  assert.equal(validGeometry([[0, 0]]), false);
  assert.equal(validGeometry([[91, 0], [0, 0]]), false);
  assert.deepEqual(routeLines(null), []);
});

test('map: own map only with the host tile settings; required L', () => {
  const {L, log} = fakeL();
  assert.throws(() => createLeafletCourseMap({}), /Leaflet/);
  assert.throws(() => createLeafletCourseMap({L, doc})({}).update({pins}), /tiles.url/);
  const api = createLeafletCourseMap({L, doc, tiles: {url: 'https://tile.example/{z}/{x}/{y}.png', attribution: '© OSM'}})({});
  api.update({pins: pins.slice(1, 2)});
  assert.equal(log.tiles.length, 1);
  assert.equal(log.view.length, 1, 'single stop: centred, not fitted');
  api.destroy();
  assert.equal(log.maps.at(-1).removed, true);
});

test('a hidden course map fits once after the viewport switches to the desktop layout', t => {
  const {L, log} = fakeL();
  let resize, disconnected = false;
  const prev = globalThis.ResizeObserver;
  t.after(() => { if (prev) globalThis.ResizeObserver = prev; else delete globalThis.ResizeObserver; });
  globalThis.ResizeObserver = class {
    constructor(handler) { resize = handler; }
    observe() {}
    disconnect() { disconnected = true; }
  };
  const div = {clientWidth: 0, clientHeight: 0};
  const api = createLeafletCourseMap({L, doc, tiles: {url: 'https://tile.example/{z}/{x}/{y}.png'}})(div);
  api.update({pins});
  api.update({pins: pins.slice(1, 3), selected: 'b'});
  assert.equal(log.fit.length, 0);
  assert.equal(log.pan.length, 0);
  Object.assign(div, {clientWidth: 400, clientHeight: 300});
  resize();
  resize();
  assert.equal(log.fit.length, 1);
  assert.equal(log.fit[0].length, 2);
  assert.equal(log.pan.length, 1);
  api.destroy();
  assert.ok(disconnected);
});
