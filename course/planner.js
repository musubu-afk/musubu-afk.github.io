// Planner: user conditions → a plan (inputs only). Times are computed by itinerary.js.
import {TRIP_TYPES, targetCount, recommend, modesFor} from './recommendations.js';
import {orderStops, splitDays} from './optimizer.js';
import {emptyPlan, uid, itemsByDay} from './itinerary.js';
import {regionPlaces, visitInfo} from './visit-adapter.js';
import {parseClock, isDate, DAY} from './constraints.js';
import {anchors} from './data/anchors.js';

// Context built once from the live place list (window.MUSUBU_EXPLORE.places) or the preview snapshot.
// stays: {placeId: minutes} user overrides are applied by itinerary items, not here.
export function createContext(places, {includeUserPlaces = false, solar = null} = {}) {
  const byId = new Map((places || []).map(p => [p.id, p]));
  const infoCache = new Map();
  const info = id => {
    if (!infoCache.has(id)) {
      const p = byId.get(id);
      // Only approved, non-example places can ever be stops.
      const ok = p && (!p.status || p.status === 'approved') && !p.is_example && (p.kind === 'official' || p.kind === 'resident');
      infoCache.set(id, ok ? visitInfo(p) : null);
    }
    return infoCache.get(id);
  };
  const resolve = ref => {
    if (!ref) return null;
    const [kind, ...rest] = String(ref).split(':'), id = rest.join(':');
    if (kind === 'place') { const i = info(id); return i?.point ? {id: ref, placeId: i.id, names: i.names, point: i.point, kind: 'place'} : null; }
    const a = anchors.find(x => x.id === ref);
    return a ? {id: a.id, placeId: null, names: a.names, point: a.point, kind: a.kind} : null;
  };
  return {
    places: byId, info, resolve, solar,
    candidates: region => regionPlaces(places, region, {includeUserPlaces}),
    anchors: region => anchors.filter(a => a.region === region)
  };
}

export const DEFAULT_OPTIONS = {region: 'nonsan', tripType: 'day', intensity: 'normal', mode: 'car', purposes: [],
  must: [], exclude: [], origin: null, destination: null, lodging: null, lang: 'ko', days: null, start: null, end: null, lunch: true};

export function validateOptions(o) {
  const errors = [];
  if (!['nonsan', 'fukuoka'].includes(o.region)) errors.push('region');
  if (!isDate(o.date)) errors.push('date');
  if (!TRIP_TYPES[o.tripType]) errors.push('tripType');
  if (!modesFor(o.region).includes(o.mode)) errors.push('mode');
  if (o.start && parseClock(o.start) == null) errors.push('start');
  if (o.end && parseClock(o.end) == null) errors.push('end');
  if (o.tripType === 'custom' && !(o.days >= 1 && o.days <= 5)) errors.push('days');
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
    options: {tripType: o.tripType, intensity: o.intensity, purposes: [...o.purposes], must: [...o.must], exclude: [...o.exclude]}});

  const originPoint = ctx.resolve(o.origin)?.point || null, destPoint = ctx.resolve(o.destination)?.point || null;
  const count = targetCount(o.tripType, o.intensity, nDays);
  const rec = recommend(ctx.candidates(o.region), {date: o.date, days: nDays, purposes: o.purposes, must: o.must,
    exclude: o.exclude, origin: originPoint, count});
  // Must-visits that are not regular candidates (e.g. a user place) are still honoured if they exist.
  for (const id of o.must) if (!rec.selected.some(s => s.id === id)) { const i = ctx.info(id); if (i?.point) rec.selected.push(i); }

  const ordered = orderStops(rec.selected, {start: originPoint, end: destPoint});
  const span = (parseClock(end) > parseClock(start) ? parseClock(end) : parseClock(end) + DAY) - parseClock(start);
  const perDay = splitDays(ordered, nDays, span);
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
    plan.items.push(...visits);
  });
  return {plan, recommendation: rec, errors: []};
}

// Re-optimise the visit order of every day in place, keeping meals/breaks at their relative slot.
export function reorderPlan(plan, ctx) {
  const days = itemsByDay(plan), origin = ctx.resolve(plan.origin)?.point || null, dest = ctx.resolve(plan.destination)?.point || null;
  const lodging = ctx.resolve(plan.lodging)?.point || null, items = [];
  days.forEach((list, d) => {
    if (d > 0) items.push(plan.items.find(i => i.type === 'dayEnd' && !items.includes(i)) || {uid: uid(), type: 'dayEnd'});
    const visits = list.filter(i => i.type === 'visit'), infos = visits.map(v => ctx.info(v.placeId)).filter(Boolean);
    const ordered = orderStops(infos, {start: d === 0 ? origin : lodging, end: d === days.length - 1 ? dest : lodging});
    const queue = ordered.map(i => visits.find(v => v.placeId === i.id));
    list.forEach(it => items.push(it.type === 'visit' ? queue.shift() || it : it));
  });
  return {...plan, items: items.filter(Boolean)};
}
