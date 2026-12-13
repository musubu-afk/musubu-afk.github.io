import test from 'node:test';
import assert from 'node:assert/strict';
import {ZONES, dayWindow, toIso, fromIso, toLocal, fitVisit, parseClock, clock, zoneOffset} from '../constraints.js';
import {visitInfo} from '../visit-adapter.js';
import {places, ID, WED, MON} from './fixtures.mjs';
const info = id => visitInfo(places.find(p => p.id === id));

test('KST and JST offsets come from Intl (+09:00 both, no DST)', () => {
  assert.equal(zoneOffset(ZONES.nonsan, new Date('2026-12-14T00:00:00Z')), 540);
  assert.equal(zoneOffset(ZONES.fukuoka, new Date('2026-07-01T00:00:00Z')), 540);
  assert.equal(toIso(MON, 9 * 60 + 30, ZONES.nonsan), '2026-12-14T09:30:00+09:00');
  assert.equal(toIso(MON, 1440 + 60, ZONES.fukuoka), '2026-12-15T01:00:00+09:00');
});

test('ISO instants from any offset map back to trip minutes', () => {
  assert.equal(fromIso(MON, '2026-12-14T09:30:00+09:00', ZONES.nonsan), 570);
  assert.equal(fromIso(MON, '2026-12-14T00:30:00Z', ZONES.fukuoka), 570);
  assert.equal(fromIso(MON, '2026-12-14T15:10:00Z', ZONES.nonsan), 1440 + 10);
  assert.equal(fromIso(MON, 'nope', ZONES.nonsan), null);
});

test('midnight crossing: an end at or before the start is the next day', () => {
  assert.deepEqual(dayWindow('20:00', '01:00', 0), {start: 1200, end: 1500});
  assert.deepEqual(dayWindow('09:00', '18:00', 1), {start: 1440 + 540, end: 1440 + 1080});
  assert.deepEqual(toLocal(MON, 1500), {day: 1, date: '2026-12-15', time: '01:00', minuteOfDay: 60});
  assert.equal(clock(1500), '01:00');
  assert.equal(parseClock('24:00'), 1440);
  assert.equal(parseClock('25:00'), null);
});

test('opening hours: wait for opening, last entry, closes during visit, holiday', () => {
  const tap = info(ID.tapjeong); // December: 09:00–17:00, last entry 16:30 (catalog)
  const early = fitVisit(tap.schedule, MON, 8 * 60, 90);
  assert.equal(early.start, 540); assert.equal(early.wait, 60); assert.equal(early.issue, null);
  assert.equal(fitVisit(tap.schedule, MON, 16 * 60 + 40, 30).issue, 'lastEntry');
  assert.equal(fitVisit(tap.schedule, MON, 16 * 60, 90).issue, 'closesDuring');
  const sun = info(ID.sunshine); // closed on Wednesdays (catalog)
  assert.equal(fitVisit(sun.schedule, WED, 600, 60).issue, 'holiday');
  assert.equal(fitVisit(sun.schedule, MON, 600, 60).issue, null);
});

test('hours that need confirming or are unknown are never shown as open', () => {
  assert.equal(fitVisit(info(ID.donam).schedule, MON, 600, 30).issue, 'confirm');
  assert.equal(fitVisit(info(ID.ssanggye).schedule, MON, 600, 30).issue, 'unknown'); // daylight without sun data
  assert.equal(fitVisit(null, MON, 600, 30).issue, 'unknown');
});
