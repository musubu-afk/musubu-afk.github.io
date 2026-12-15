// Planner: user conditions → a plan (inputs only). Times are computed by itinerary.js.
import {TRIP_TYPES, STYLES, targetCount, recommend, modesFor} from './recommendations.js?v=p07f';
import {orderStops, splitDays} from './optimizer.js?v=p07f';
import {emptyPlan, uid, itemsByDay} from './itinerary.js?v=p07f';
import {buildRegistry} from './places.js?v=p07f';
import {solarTimes} from './solar.js?v=p07f';
import {parseClock, isDate, DAY, ZONES, addDays, dayState} from './constraints.js?v=p07f';
import {anchors} from './data/anchors.js?v=p07f';

// Context over the live place list. `source` is the array of place rows or a function returning it
// (window.MUSUBU_EXPLORE.places in production, the snapshot only in the dev preview and tests).
// refresh() re-reads the source, so a place approved after page load appears without code changes.
// Options: includeUserPlaces (approved resident places as candidates), solar(date, point, region)
// (defaults to the astronomical calculation), weather(date) → course/weather.js summary or null.
export function createContext(source, {includeUserPlaces = false, solar = null, weather = null} = {}) {
  const read = () => (typeof source === 'function' ? source() : source) || [];
  let registry = buildRegistry(read(), {includeUserPlaces});
  const info = id => registry.byId.get(id) || null;
  // ref forms: place:<id>, st:/lm:<anchor id>, pt:<key> (a custom point stored in plan.points).
  const resolve = (ref, plan = null) => {
    if (!ref) return null;
    const [kind, ...rest] = String(ref).split(':'), id = rest.join(':');
    if (kind === 'place') { const i = info(id); return i?.point ? {id: ref, placeId: i.id, names: i.names, point: i.point, kind: 'place'} : null; }
    if (kind === 'pt') {
      const p = plan?.points?.[id];
      return p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
        ? {id: ref, placeId: null, names: {ko: p.name || '', ja: p.name || '', en: p.name || '', original: p.name || ''}, point: {lat: p.lat, lng: p.lng}, kind: 'custom'} : null;
    }
    const a = anchors.find(x => x.id === ref);
    return a ? {id: a.id, placeId: null, names: a.names, point: a.point, kind: a.kind} : null;
  };
  const sun = solar || ((date, point, region) => point ? solarTimes(date, point.lat, point.lng, ZONES[region] || ZONES.nonsan) : null);
  return {
    get registry() { return registry; },
    places: {get size() { return registry.all.length; }}, info, resolve, solar: sun, weather,
    refresh() { registry = buildRegistry(read(), {includeUserPlaces}); return registry; },
    candidates: region => registry.candidates(region),
    unroutable: region => registry.unroutable(region),
    anchors: region => anchors.filter(a => a.region === region)
  };
}

export const DEFAULT_OPTIONS = {region: 'nonsan', tripType: 'day', intensity: 'normal', mode: 'car', purposes: [],
  must: [], exclude: [], origin: null, destination: null, lodging: null, lang: 'ko', days: null, start: null, end: null, lunch: true,
  style: 'balanced', entranceMax: null, points: null, party: null};

export function validateOptions(o) {
  const errors = [];
  if (!['nonsan', 'fukuoka'].includes(o.region)) errors.push('region');
  if (!isDate(o.date)) errors.push('date');
  if (!TRIP_TYPES[o.tripType]) errors.push('tripType');
  if (!modesFor(o.region).includes(o.mode)) errors.push('mode');
  if (o.start && parseClock(o.start) == null) errors.push('start');
  if (o.end && parseClock(o.end) == null) errors.push('end');
  if (o.tripType === 'custom' && !(o.days >= 1 && o.days <= 5)) errors.push('days');
  if (o.style && !STYLES[o.style]) errors.push('style');
  return errors;
}

// Returns {plan, recommendation, errors}. Same inputs → same plan items (deterministic order).
export function createPlan(input, ctx) {
  const o = {...DEFAULT_OPTIONS, ...input};
  const errors = validateOptions(o);
  if (errors.length) return {plan: null, recommendation: null, errors};
  const type = TRIP_TYPES[o.tripType];
  const nDays = o.tripType === 'custom' ? o.days : type.days;
  const start = o.start || type.start, end = o.end || type.end;
  const plan = emptyPlan({region: o.region, date: o.date, mode: o.mode, lang: o.lang,
    days: Array.from({length: nDays}, () => ({start, end}))});
  Object.assign(plan, {origin: o.origin, destination: o.destination, lodging: nDays > 1 ? o.lodging : null,
    points: o.points && typeof o.points === 'object' ? {...o.points} : {},
    options: {tripType: o.tripType, intensity: o.intensity, purposes: [...o.purposes], must: [...o.must], exclude: [...o.exclude],
      style: o.style || 'balanced', entranceMax: Number.isFinite(o.entranceMax) ? o.entranceMax : null}});
  if (o.party) plan.party = {adults: Math.max(1, o.party.adults | 0 || 1), children: Math.max(0, o.party.children | 0)};

  const originPoint = ctx.resolve(o.origin, plan)?.point || null;
  const destPoint = (o.destination === 'origin' ? originPoint : ctx.resolve(o.destination, plan)?.point) || null;
  const count = targetCount(o.tripType, o.intensity, nDays);
  const span = (parseClock(end) > parseClock(start) ? parseClock(end) : parseClock(end) + DAY) - parseClock(start);
  const rec = recommend(ctx.candidates(o.region), {date: o.date, days: nDays, purposes: o.purposes, must: o.must,
    exclude: o.exclude, origin: originPoint, count, weather: date => ctx.weather?.(date, o.region), style: o.style, entranceMax: o.entranceMax,
    capacityMinutes: Math.round(span * 0.6 * nDays)});
  // Must-visits that are not regular candidates (e.g. a user place) are still honoured if they exist.
  for (const id of o.must) if (!rec.selected.some(s => s.id === id)) { const i = ctx.info(id); if (i?.point) rec.selected.push(i); }

  const ordered = orderStops(rec.selected, {start: originPoint, end: destPoint});
  const perDay = rebalanceHolidays(splitDays(ordered, nDays, span), o.date);
  perDay.forEach((stops, d) => {
    if (d > 0) plan.items.push({uid: uid(), type: 'dayEnd'});
    const visits = stops.map(s => ({uid: uid(), type: 'visit', placeId: s.id}));
    // Lunch when the day window covers 12:00–13:00: after the first visit expected to end at or
    // after 11:30 (stays + a 20-minute placeholder per move, for placement only), else at the end.
    if (o.lunch && parseClock(start) <= 720 && (parseClock(end) >= 810 || parseClock(end) < parseClock(start)) && visits.length) {
      let t = parseClock(start), at = visits.length;
      for (let i = 0; i < stops.length; i++) {
        t += (i || originPoint ? 20 : 0) + (stops[i].stay?.minutes || 0);
        if (t >= 690) { at = i + 1; break; }
      }
      // A short morning (stops expected to end before 11:00) gets no automatic lunch: no idle gap.
      if (at === visits.length && t < 660) return plan.items.push(...visits);
      visits.splice(at, 0, {uid: uid(), type: 'meal', minutes: 60, auto: true, notBefore: '11:30'});
    }
    // Relaxed course: a 20-minute break after the second visit when three or more follow each other.
    if (o.style === 'relaxed' && visits.filter(v => v.type === 'visit').length >= 3) {
      const second = visits.findIndex((v, k) => v.type === 'visit' && visits.slice(0, k).filter(x => x.type === 'visit').length === 1);
      if (second >= 0 && visits[second + 1]?.type === 'visit') visits.splice(second + 1, 0, {uid: uid(), type: 'break', minutes: 20, auto: true});
    }
    plan.items.push(...visits);
  });
  return {plan, recommendation: rec, errors: []};
}

// Re-optimise the visit order of every day in place, keeping meals/breaks at their relative slot.
export function reorderPlan(plan, ctx) {
  const days = itemsByDay(plan), origin = ctx.resolve(plan.origin, plan)?.point || null;
  const dest = (plan.destination === 'origin' ? origin : ctx.resolve(plan.destination, plan)?.point) || null;
  const lodging = ctx.resolve(plan.lodging, plan)?.point || null, items = [];
  days.forEach((list, d) => {
    if (d > 0) items.push(plan.items.find(i => i.type === 'dayEnd' && !items.includes(i)) || {uid: uid(), type: 'dayEnd'});
    const visits = list.filter(i => i.type === 'visit'), infos = visits.map(v => ctx.info(v.placeId)).filter(Boolean);
    const ordered = orderStops(infos, {start: d === 0 ? origin : lodging, end: d === days.length - 1 ? dest : lodging});
    const queue = ordered.map(i => visits.find(v => v.placeId === i.id));
    list.forEach(it => items.push(it.type === 'visit' ? queue.shift() || it : it));
  });
  return {...plan, items: items.filter(Boolean)};
}

// After splitting by days: a place closed on its assigned day is swapped with a place of another day
// that is open on both days. Nothing is added or removed; when no swap exists the conflict stays and
// is reported by the itinerary (with fix suggestions).
export function rebalanceHolidays(perDay, date) {
  const days = perDay.map(d => d.slice()), dateOf = d => addDays(date, d);
  const closed = (s, d) => dayState(s.schedule, dateOf(d)) === 'holiday';
  for (let d = 0; d < days.length; d++) for (let i = 0; i < days[d].length; i++) {
    const s = days[d][i];
    if (!closed(s, d)) continue;
    let done = false;
    for (let e = 0; e < days.length && !done; e++) {
      if (e === d || closed(s, e)) continue;
      for (let j = 0; j < days[e].length; j++) if (!closed(days[e][j], d)) {
        [days[d][i], days[e][j]] = [days[e][j], s]; done = true; break;
      }
    }
  }
  return days;
}
