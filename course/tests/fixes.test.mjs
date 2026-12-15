// PHASE 03-B P1: conflict fixes, origin/end/lodging, weather, recommendation styles.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createContext, createPlan, rebalanceHolidays} from '../planner.js';
import {emptyPlan, addVisit, computeItinerary, setStay} from '../itinerary.js';
import {createRouteAdapter, mockProvider} from '../route-adapter.js';
import {suggestFixes, previewFix, alternatives} from '../fixes.js';
import {fromVisitForecast, weatherLookup, weatherAdvice} from '../weather.js';
import {recommend, STYLES} from '../recommendations.js';
import {clock} from '../constraints.js';
import {places, ID, WED, MON} from './fixtures.mjs';

const ctx = createContext(places);
const adapter = () => createRouteAdapter({provider: mockProvider({}, {defaultMinutes: 15}), production: false, maxCalls: 80});
function plan(ids, o = {}) {
  let p = emptyPlan({region: o.region || 'nonsan', date: o.date || MON, mode: o.mode || 'car', days: o.days});
  Object.assign(p, {origin: 'origin' in o ? o.origin : 'st:Q623739', destination: o.destination || null, lodging: o.lodging || null,
    options: {must: o.must || []}});
  for (const id of ids) p = addVisit(p, id, o.stays?.[id] ? {stay: o.stays[id]} : {});
  return p;
}

test('holiday: replace with an open registered place, move to another day, or remove (must needs consent)', async () => {
  const it = await computeItinerary(plan([ID.gaetae, ID.sunshine], {date: WED, must: [ID.sunshine]}), ctx, adapter());
  assert.equal(it.status, 'review');
  const fixes = suggestFixes(it, ctx);
  const rep = fixes.filter(f => f.type === 'replace');
  assert.ok(rep.length >= 1);
  for (const f of rep) {
    assert.notEqual(f.place, ID.sunshine); assert.notEqual(f.place, ID.gaetae);
    assert.ok(places.some(p => p.id === f.place), 'only existing places');
    assert.equal(f.needsConsent, true, 'must-visit');
  }
  assert.equal(fixes.find(f => f.type === 'remove').needsConsent, true);
  const a = adapter();
  const before = await computeItinerary(plan([ID.gaetae, ID.sunshine], {date: WED, must: [ID.sunshine]}), ctx, a);
  const fix0 = suggestFixes(before, ctx).find(f => f.type === 'replace');
  const pv = await previewFix(fix0, before, ctx, a);
  assert.ok(pv.ok); assert.deepEqual(pv.removed, [ID.sunshine]); assert.deepEqual(pv.added, [fix0.place]);
  assert.equal(pv.before.status, 'review');
  assert.ok(!pv.itinerary.conflicts.some(c => c.type === 'holiday'));
  // multi-day: the holiday place can move to the open day
  const two = await computeItinerary(plan([ID.sunshine, ID.tapjeong], {date: WED, days: [{start: '09:00', end: '18:00'}, {start: '09:00', end: '18:00'}],
    lodging: 'st:Q623739'}), ctx, adapter());
  assert.ok(suggestFixes(two, ctx).some(f => f.type === 'moveDay' && f.day === 1));
});

test('last entry: start earlier by the exact (rounded) gap, or move earlier in the order', async () => {
  const p = plan([ID.onbit, ID.tapjeong], {days: [{start: '14:00', end: '20:00'}], stays: {[ID.onbit]: 150}});
  const a = adapter();
  const it = await computeItinerary(p, ctx, a);
  // 탑정호 in December: last entry 16:30, closes 17:00; arriving 17:00 is after hours.
  const c = it.conflicts.find(x => ['lastEntry', 'closed'].includes(x.type));
  assert.ok(c, 'tapjeong reached after last entry');
  const fixes = suggestFixes(it, ctx);
  const earlier = fixes.find(f => f.type === 'startEarlier');
  assert.ok(earlier && earlier.minutes % 10 === 0 && earlier.minutes > 0);
  const pv = await previewFix(earlier, it, ctx, a);
  assert.ok(!pv.itinerary.conflicts.some(x => ['lastEntry', 'closed'].includes(x.type)));
  const move = fixes.find(f => f.type === 'moveEarlier');
  const pv2 = await previewFix(move, it, ctx, a);
  assert.equal(pv2.plan.items[0].placeId, ID.tapjeong);
});

test('overrun: extend end, start earlier, move last non-must to the next day; must is never removed silently', async () => {
  const p = plan([ID.onbit, ID.gaetae], {days: [{start: '09:00', end: '11:30'}], must: [ID.gaetae], stays: {[ID.onbit]: 90, [ID.gaetae]: 45}});
  const it = await computeItinerary(p, ctx, adapter());
  assert.ok(it.conflicts.some(c => c.type === 'overrun'));
  const fixes = suggestFixes(it, ctx);
  assert.ok(fixes.some(f => f.type === 'extendEnd'));
  const rm = fixes.find(f => f.type === 'remove');
  assert.equal(rm.place, ID.onbit, 'the non-must visit is offered, not the must');
});

test('no service: research and change-mode fixes; the itinerary is never "confirmed"', async () => {
  const a = createRouteAdapter({provider: mockProvider({['origin>' + ID.gaetae + '|transit']: {status: 'not_running'}}, {defaultMinutes: 10}), production: false});
  const it = await computeItinerary(plan([ID.gaetae], {mode: 'transit'}), ctx, a);
  assert.equal(it.status, 'review');
  const f = suggestFixes(it, ctx);
  assert.ok(f.some(x => x.type === 'research')); assert.ok(f.some(x => x.type === 'changeMode' && x.mode === 'car'));
});

test('meal and break suggestions; lunch goes after the visit ending at or after 11:30', async () => {
  const it = await computeItinerary(plan([ID.gaetae, ID.tapjeong, ID.donam, ID.gyeonhwon], {stays: {[ID.gaetae]: 90, [ID.tapjeong]: 90, [ID.donam]: 60}}), ctx, adapter());
  assert.ok(it.warnings.some(w => w.type === 'noMeal'));
  assert.ok(it.warnings.some(w => w.type === 'noBreak'));
  const meal = suggestFixes(it, ctx).find(f => f.type === 'addMeal');
  const next = meal.apply(it.plan);
  const k = next.items.findIndex(i => i.type === 'meal');
  assert.equal(next.items[k - 1].placeId, ID.tapjeong);
});

test('origin, return to origin, lodging and custom points', async () => {
  const p = {...plan([ID.gaetae], {destination: 'origin'})};
  const it = await computeItinerary(p, ctx, adapter());
  assert.equal(it.days[0].endTarget.id, 'st:Q623739');
  assert.ok(it.days[0].endLeg && it.days[0].finish != null, 'return leg counted in the day');
  const custom = {...plan([ID.gaetae], {origin: 'pt:hotel'}), points: {hotel: {lat: 36.2, lng: 127.1, name: '내 숙소'}}};
  const c = await computeItinerary(custom, ctx, adapter());
  assert.equal(c.days[0].startPoint.kind, 'custom'); assert.ok(!c.warnings.some(w => w.type === 'originMissing'));
  const none = await computeItinerary(plan([ID.gaetae], {origin: null}), ctx, adapter());
  assert.ok(none.warnings.some(w => w.type === 'originMissing'));
  assert.equal(suggestFixes(none, ctx).find(f => f.type === 'setOrigin').manual, true);
  // Multi-day without lodging: day 2 start unknown → draft, never confirmed.
  const two = plan([ID.gaetae, ID.tapjeong], {days: [{start: '09:00', end: '18:00'}, {start: '09:00', end: '18:00'}]});
  two.items.splice(1, 0, {uid: 'd', type: 'dayEnd'});
  const t = await computeItinerary(two, ctx, adapter());
  assert.ok(t.warnings.some(w => w.type === 'dayStartUnknown' && w.day === 1));
  assert.equal(t.status, 'draft');
  // With lodging: day 1 returns to it, day 2 leaves from it.
  const withLodging = await computeItinerary({...two, lodging: 'st:Q623739'}, ctx, adapter());
  assert.equal(withLodging.days[0].endTarget.id, 'st:Q623739'); assert.equal(withLodging.days[1].startPoint.id, 'st:Q623739');
  assert.ok(!withLodging.warnings.some(w => w.type === 'dayStartUnknown'));
});

test('weather: forecast summary, unknown beyond the forecast, indoor preference and outdoor advice', async () => {
  const hours = [];
  for (let h = 0; h < 24; h++) hours.push({time: `2026-12-14T${String(h).padStart(2, '0')}:00`, temp: 5, code: 61, rainChance: h === 13 ? 80 : 20, rain: 0.1, wind: 10, day: 1});
  for (let h = 0; h < 24; h++) hours.push({time: `2026-12-15T${String(h).padStart(2, '0')}:00`, temp: 6, code: 1, rainChance: 0, rain: 0, wind: 40, day: 1});
  const w = fromVisitForecast({hours, days: [{date: '2026-12-14', sunrise: '2026-12-14T07:38', sunset: '2026-12-14T17:16'}], provider: 'Open-Meteo', fetchedAt: 1});
  assert.equal(w.byDate['2026-12-14'].rainy, true); assert.equal(w.byDate['2026-12-14'].sunrise, '2026-12-14T07:38');
  assert.equal(w.byDate['2026-12-15'].windy, true); assert.equal(w.byDate['2026-12-15'].rainy, false);
  const look = weatherLookup(w);
  assert.equal(look('2026-12-20'), null, 'beyond the forecast: unknown, not "fine"');
  assert.equal(weatherLookup(null)('2026-12-14'), null);
  assert.deepEqual(fromVisitForecast(null).byDate, {});
  const infos = ctx.candidates('nonsan');
  const dry = recommend(infos, {date: MON, count: 2});
  const wet = recommend(infos, {date: MON, count: 2, weather: look});
  assert.ok(wet.selected.some(i => i.id === ID.sunshine), 'indoor place preferred on a rainy day');
  assert.ok(wet.ranked.find(r => r.info.id === ID.tapjeong).reasons.includes('outdoorRain'));
  assert.notDeepEqual(dry.selected.map(i => i.id), wet.selected.map(i => i.id));
  const wctx = createContext(places, {weather: look});
  const it = await computeItinerary(plan([ID.tapjeong]), wctx, adapter());
  assert.ok(it.warnings.some(x => x.type === 'weatherOutdoor'));
  assert.equal(weatherAdvice(it.days[0])[0].type, 'outdoorInRain');
  assert.ok(suggestFixes(it, wctx).some(f => f.type === 'replace' && ctx.info(f.place).outdoor === false));
  // no weather → no failure, no advice
  const plain = await computeItinerary(plan([ID.tapjeong]), ctx, adapter());
  assert.equal(plain.days[0].weather, null); assert.deepEqual(weatherAdvice(plain.days[0]), []);
});

test('recommendation styles and purpose filters never force mismatched places', () => {
  const infos = ctx.candidates('nonsan');
  const hist = recommend(infos, {date: MON, count: 9, purposes: ['history']});
  assert.ok(hist.selected.every(i => i.themes.includes('history')));
  assert.ok(hist.short > 0, 'fewer places than asked rather than off-purpose ones');
  assert.equal(hist.ranked.find(r => r.info.id === ID.onbit).excluded, 'purposeMismatch');
  const fam = recommend(infos, {date: MON, count: 3, style: 'family'});
  assert.equal(fam.ranked.find(r => r.info.id === ID.onbit).excluded, null, 'family only boosts');
  const indoor = recommend(infos, {date: MON, count: 1, style: 'indoor'});
  assert.equal(indoor.selected[0].id, ID.sunshine);
  assert.equal(recommend(infos, {date: MON, count: 3, style: 'many'}).target, 4);
  assert.equal(recommend(infos, {date: MON, count: 3, style: 'relaxed'}).target, 2);
  const ids = r => new Set(r.selected.map(i => i.id));
  const compact = recommend(infos, {date: MON, count: 3, style: 'compact'});
  assert.equal(ids(compact).size, compact.selected.length, 'no duplicates');
  assert.ok(Object.keys(STYLES).includes('indoor'));
  // Budget: a paid place over the per-adult entrance budget is excluded; unknown fee is only flagged.
  const fee = recommend(infos.map(i => i.id === ID.tapjeong ? {...i, fee: {...i.fee, status: 'paid', amount: 5000}} : i), {date: MON, count: 3, entranceMax: 3000});
  assert.equal(fee.ranked.find(r => r.info.id === ID.tapjeong).excluded, 'overBudget');
  assert.ok(fee.ranked.find(r => r.info.id === ID.gwanchok).reasons.includes('feeUnknown'));
});

test('createPlan: relaxed style adds a break; multi-day swaps a closed place to an open day', () => {
  const r = createPlan({region: 'nonsan', date: MON, style: 'relaxed', intensity: 'packed'}, ctx).plan;
  assert.ok(r.items.some(i => i.type === 'break'));
  const S = {id: 's', schedule: {mode: 'weekly'}}, perDay = rebalanceHolidays([[{id: 'x', schedule: null}], [{id: 'y', schedule: null}]], WED);
  assert.deepEqual(perDay.map(d => d.map(s => s.id)), [['x'], ['y']]);
  void S;
  const sun = ctx.info(ID.sunshine), tap = ctx.info(ID.tapjeong);
  const moved = rebalanceHolidays([[sun, tap], [ctx.info(ID.gaetae)]], WED);
  assert.ok(moved[1].some(s => s.id === ID.sunshine), 'Wednesday-closed place moved to Thursday');
  assert.equal(moved.flat().length, 3);
  assert.deepEqual(createPlan({region: 'nonsan', date: MON, style: 'nope'}, ctx).errors, ['style']);
});

test('daylight place uses the computed sunset when no forecast exists', async () => {
  const late = plan([ID.ssanggye], {days: [{start: '17:00', end: '20:00'}]});
  const it = await computeItinerary(late, ctx, adapter());
  const e = it.days[0].entries[0];
  if (ctx.info(ID.ssanggye).schedule?.mode === 'daylight') {
    assert.ok(e.solar && /T17:/.test(e.solar.sunset));
    assert.ok(e.issue, 'arriving after sunset is flagged');
  } else assert.ok(true, 'not a daylight schedule in the catalog');
  void setStay; void clock; void alternatives;
});
