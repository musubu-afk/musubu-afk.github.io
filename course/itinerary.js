// Itinerary: the plan (user inputs and edits) → a timed schedule.
// Times are derived, never stored: changing a stay or the order and recomputing moves everything
// after it. Legs come only from the route adapter; an unusable leg leaves every later time of that
// day unknown instead of guessing (straight-line distance is never turned into a time).
import {ZONES, DAY, dayWindow, toIso, fromIso, toLocal, fitVisit, parseClock, clock} from './constraints.js?v=p07f';
import {usable} from './route-adapter.js?v=p07f';

// 1: PHASE 03-A. 2: PHASE 03-B (custom points, style, budget limit, created/updated times); v1 loads as v2.
export const PLAN_VERSION = 2;
// verified: every move individually verified and nothing left to check (never a guarantee of future service)
// conditional: every time known, but some rest on planned/estimated values (listed in `basis`)
// draft: order and visits are set, but some travel time or the day's starting point is unknown
// review: a conflict was found (closed, last entry passed, no service, end time exceeded …)
export const ITINERARY_STATUS = Object.freeze({VERIFIED: 'verified', CONDITIONAL: 'conditional', DRAFT: 'draft', REVIEW: 'review'});
// Hard conflicts make a schedule unworkable as shown; warnings need checking before the trip.
export const HARD = ['holiday', 'closed', 'lastEntry', 'closesDuring', 'overrun', 'notRunning', 'departBeforeReady'];
const SOFT_FOR_VERIFIED = ['confirm', 'unknown', 'stayEstimate', 'outOfArea', 'originMissing', 'dayStartUnknown', 'returnUnknown',
  'needsRefresh', 'noLocation', 'missingPlace', 'weatherOutdoor'];

let seq = 0;
export const uid = () => 'i' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

export class CourseEditError extends Error {
  constructor(code) { super(code); this.code = code; }
}

// ---------- plan shape ----------
// {version, id, name, region, date, days:[{start,end}], origin, destination, lodging (refs or null),
//  mode, lang, items:[{uid,type:'visit',placeId,stay?} | {uid,type:'meal',minutes,amount?} |
//  {uid,type:'break',minutes} | {uid,type:'dayEnd'}], budget:{meals, other:[]}, party:{adults, children}}
export function emptyPlan({region = 'nonsan', date, days = [{start: '09:00', end: '18:00'}], mode = 'car', lang = 'ko'} = {}) {
  return {version: PLAN_VERSION, id: uid(), name: '', region, date, days: days.map(d => ({...d})),
    origin: null, destination: null, lodging: null, points: {}, mode, lang, items: [], budget: {other: [], limit: null},
    party: {adults: 1, children: 0}};
}

// Items grouped by day (dayEnd markers split days). Extra markers beyond days.length are ignored.
export function itemsByDay(plan) {
  const out = plan.days.map(() => []);
  let d = 0;
  for (const it of plan.items) {
    if (it.type === 'dayEnd') { if (d < out.length - 1) d++; continue; }
    out[d].push(it);
  }
  return out;
}
const visitIds = plan => plan.items.filter(i => i.type === 'visit').map(i => i.placeId);
const clone = plan => ({...plan, days: plan.days.map(d => ({...d})), items: plan.items.map(i => ({...i}))});

// ---------- edit operations (pure; each returns a new plan) ----------
export function moveItem(plan, itemUid, toIndex) {
  const next = clone(plan), from = next.items.findIndex(i => i.uid === itemUid);
  if (from < 0) throw new CourseEditError('notFound');
  const [it] = next.items.splice(from, 1);
  next.items.splice(Math.max(0, Math.min(next.items.length, toIndex)), 0, it);
  return next;
}
export const moveBy = (plan, itemUid, delta) => moveItem(plan, itemUid, plan.items.findIndex(i => i.uid === itemUid) + delta);
export function addVisit(plan, placeId, {index = null, stay = null} = {}) {
  if (!placeId) throw new CourseEditError('notFound');
  if (visitIds(plan).includes(placeId)) throw new CourseEditError('duplicate');
  const next = clone(plan), item = {uid: uid(), type: 'visit', placeId};
  if (Number.isFinite(stay)) item.stay = Math.max(5, Math.round(stay));
  next.items.splice(index == null ? lastIndexOfDay(next, next.days.length - 1) : index, 0, item);
  return next;
}
export function removeItem(plan, itemUid) {
  const next = clone(plan), i = next.items.findIndex(x => x.uid === itemUid);
  if (i < 0) throw new CourseEditError('notFound');
  if (next.items[i].type === 'dayEnd') throw new CourseEditError('dayEnd');
  next.items.splice(i, 1);
  return next;
}
export function setStay(plan, itemUid, minutes) {
  const next = clone(plan), it = next.items.find(x => x.uid === itemUid);
  if (!it || !['visit', 'meal', 'break'].includes(it.type)) throw new CourseEditError('notFound');
  const v = Math.round(Number(minutes));
  if (!Number.isFinite(v) || v < 5 || v > 720) throw new CourseEditError('range');
  if (it.type === 'visit') { it.stay = v; delete it.stayBasis; } else it.minutes = v;
  return next;
}
export function resetStay(plan, itemUid) {
  const next = clone(plan), it = next.items.find(x => x.uid === itemUid);
  if (it) { delete it.stay; delete it.stayBasis; }
  return next;
}
const addPause = type => (plan, {index = null, day = null, minutes = type === 'meal' ? 60 : 20, amount = null, notBefore = null, shopId = null} = {}) => {
  const next = clone(plan), item = {uid: uid(), type, minutes};
  if (typeof shopId === 'string' && shopId) item.shopId = shopId; // PHASE 04: a real merchant chosen for the pause
  if (parseClock(notBefore) != null) item.notBefore = notBefore;
  if (type === 'meal' && Number.isFinite(amount)) item.amount = amount;
  const at = index ?? lastIndexOfDay(next, day ?? next.days.length - 1);
  next.items.splice(at, 0, item);
  return next;
};
export const addMeal = addPause('meal');
export const addBreak = addPause('break');
export function setMealAmount(plan, itemUid, amount) {
  const next = clone(plan), it = next.items.find(x => x.uid === itemUid && x.type === 'meal');
  if (!it) throw new CourseEditError('notFound');
  if (amount === null || amount === '') delete it.amount;
  else { const v = Number(amount); if (!Number.isFinite(v) || v < 0) throw new CourseEditError('range'); it.amount = Math.round(v); }
  return next;
}
export function replaceVisit(plan, itemUid, placeId) {
  if (visitIds(plan).includes(placeId)) throw new CourseEditError('duplicate');
  const next = clone(plan), it = next.items.find(x => x.uid === itemUid && x.type === 'visit');
  if (!it) throw new CourseEditError('notFound');
  it.placeId = placeId; delete it.stay;
  return next;
}
// Move an item to the end of another day.
export function moveToDay(plan, itemUid, day) {
  if (!plan.days[day]) throw new CourseEditError('range');
  const next = clone(plan), from = next.items.findIndex(i => i.uid === itemUid);
  if (from < 0) throw new CourseEditError('notFound');
  const [it] = next.items.splice(from, 1);
  next.items.splice(lastIndexOfDay(next, day), 0, it);
  return next;
}
// Shift a day's start (and end, when keepLength) by minutes.
export function shiftDay(plan, dayIndex, minutes, {keepEnd = true} = {}) {
  const d = plan.days[dayIndex]; if (!d) throw new CourseEditError('range');
  const s = parseClock(d.start) + minutes, e = parseClock(d.end) + (keepEnd ? 0 : minutes);
  if (s < 0 || s >= DAY) throw new CourseEditError('range');
  const c = m => clock(((m % DAY) + DAY) % DAY);
  return setDayTimes(plan, dayIndex, c(s), c(e));
}
export function setDayTimes(plan, dayIndex, start, end) {
  if (!plan.days[dayIndex] || parseClock(start) == null || parseClock(end) == null) throw new CourseEditError('range');
  const next = clone(plan);
  next.days[dayIndex] = {start, end};
  return next;
}
// Index just before the dayEnd marker that closes `day` (or the end of the list).
function lastIndexOfDay(plan, day) {
  let d = 0;
  for (let i = 0; i < plan.items.length; i++) if (plan.items[i].type === 'dayEnd') { if (d === day) return i; d++; }
  return plan.items.length;
}

// ---------- computation ----------
// ctx: {info(placeId) → VisitInfo|null, resolve(ref, plan) → {id, names, point, placeId?}|null,
//       solar?(date, point) → {sunrise, sunset}, weather?(date) → day summary|null}
// adapter: createRouteAdapter(); options: {signal, onProgress}
export async function computeItinerary(plan, ctx, adapter, {signal = null, onProgress = null} = {}) {
  const tz = ZONES[plan.region], date = plan.date, days = itemsByDay(plan), out = [], legs = [], conflicts = [], warnings = [];
  const resolve = ref => ref ? ctx.resolve(ref, plan) : null;
  const origin = resolve(plan.origin), lodging = resolve(plan.lodging);
  const destination = plan.destination === 'origin' ? origin : resolve(plan.destination);
  const seen = new Set();
  let aborted = false, lastPoint = null;
  if (!origin) warnings.push({type: 'originMissing', day: 0});

  for (let d = 0; d < days.length; d++) {
    const win = dayWindow(plan.days[d].start, plan.days[d].end, d);
    const dateD = toLocal(date, d * DAY).date;
    const day = {index: d, date: dateD, start: win.start, end: win.end, entries: [], known: true, finish: null, overrun: null,
      weather: ctx.weather?.(dateD, plan.region) || null, startPoint: null, endLeg: null, endTarget: null};
    let cursor = win.start;
    // Day 1 starts at the origin; later days at the lodging. Without lodging the starting point of a
    // later day is unknown: it is assumed to be the previous day's last place (shown as an assumption)
    // and the day cannot be confirmed.
    let prev = d === 0 ? origin : lodging || lastPoint;
    if (d > 0 && !lodging) { warnings.push({type: 'dayStartUnknown', day: d}); day.startUnknown = true; day.assumedStart = !!lastPoint; }
    day.startPoint = prev;

    const legTo = async (target, entry) => {
      if (!prev) return null;
      if (prev.point && target.point && samePoint(prev, target)) return null;
      const request = {region: plan.region, mode: plan.mode, lang: plan.lang,
        origin: endpoint(prev, plan.lang), destination: endpoint(target, plan.lang),
        departAt: cursor == null ? null : toIso(date, cursor, tz)};
      if (signal?.aborted) aborted = true;
      const leg = aborted ? {status: 'unknown', available: false, reason: 'aborted'} : await adapter.get(request, {signal});
      if (signal?.aborted) aborted = true; // cancelled while this leg was being looked up
      const rec = {day: d, from: prev.id, to: target.id, item: entry?.uid || null, request, leg, ready: cursor, depart: null, arrive: null, wait: 0, issue: null};
      if (cursor != null && usable(leg)) {
        const timed = leg.leaveAt && leg.arriveAt;
        const dep = timed ? fromIso(date, leg.leaveAt, tz) : null, arr = timed ? fromIso(date, leg.arriveAt, tz) : null;
        if (timed && (dep == null || arr == null || arr < dep)) rec.issue = 'needsRefresh';
        else if (timed && dep < cursor) rec.issue = 'departBeforeReady';       // never board before being ready
        else if (timed) Object.assign(rec, {depart: dep, arrive: arr, wait: dep - cursor});
        else { const m = leg.moveMinutes ?? leg.totalMinutes; Object.assign(rec, {depart: cursor, arrive: cursor + m}); }
      } else if (leg?.status === 'not_running') rec.issue = 'notRunning';
      else if (leg?.status === 'needs_refresh') rec.issue = 'needsRefresh';
      if (rec.arrive == null) { cursor = null; day.known = false; } else cursor = rec.arrive;
      if (rec.issue) (HARD.includes(rec.issue) ? conflicts : warnings).push({type: rec.issue, day: d, item: rec.item, from: rec.from, to: rec.to});
      legs.push(rec);
      onProgress?.(legs.length);
      return rec;
    };

    let streak = 0, streakStay = 0;
    for (const it of days[d]) {
      if (it.type === 'visit') {
        const info = ctx.info(it.placeId);
        if (!info) { warnings.push({type: 'missingPlace', day: d, item: it.uid, place: it.placeId}); continue; }
        if (seen.has(info.id)) { warnings.push({type: 'duplicate', day: d, item: it.uid}); continue; }
        seen.add(info.id);
        const target = {id: info.id, placeId: info.id, names: info.names, point: info.point};
        let leg = null;
        if (!info.point) { warnings.push({type: 'noLocation', day: d, item: it.uid, place: info.id}); if (prev) { cursor = null; day.known = false; } }
        else leg = await legTo(target, it);
        const stay = Number.isFinite(it.stay) ? {minutes: it.stay, basis: it.stayBasis === 'walk' ? 'walk' : 'user'} : info.stay;
        const entry = {uid: it.uid, type: 'visit', requested:it.visitAt || null, placeId: info.id, info, stay, leg, arrive: cursor, start: null, end: null, wait: 0, issue: null};
        const solarOn = dt => info.point && ctx.solar ? ctx.solar(dt, info.point, plan.region) : null;
        let solar = solarOn(dateD);
        if (cursor != null) {
          const requested = parseClock(it.visitAt);
          const overnight = win.end > (d+1)*DAY && requested < win.start - d*DAY;
          const desired = requested == null ? null : (d + Number(overnight)) * DAY + requested;
          if (desired != null) cursor = Math.max(cursor, desired);
          const arriveDate = toLocal(date, cursor).date;
          if (arriveDate !== dateD) solar = solarOn(arriveDate); // after midnight
          const fit = fitVisit(info.schedule, date, cursor, stay.minutes, solar);
          Object.assign(entry, {start: fit.start, end: fit.end, wait: fit.wait, issue: fit.issue, close: fit.close ?? null, lastEntry: fit.lastEntry ?? null});
          if (desired != null && fit.start > desired) conflicts.push({type:'lateVisit',day:d,item:it.uid,place:info.id});
          cursor = fit.end;
        } else {
          // Time unknown: still check whole-day closures so a holiday is never hidden.
          const fit = fitVisit(info.schedule, date, d * DAY + parseClock(plan.days[d].start), stay.minutes, solar);
          if (['holiday', 'confirm', 'unknown'].includes(fit.issue)) entry.issue = fit.issue;
        }
        if (solar && info.schedule?.mode === 'daylight') entry.solar = solar;
        if (entry.issue) (HARD.includes(entry.issue) ? conflicts : warnings).push({type: entry.issue, day: d, item: it.uid, place: info.id});
        if (info.outOfArea) warnings.push({type: 'outOfArea', day: d, item: it.uid, place: info.id});
        if (stay.basis === 'musubu' || stay.basis === 'estimate') warnings.push({type: 'stayEstimate', day: d, item: it.uid, place: info.id});
        if (info.outdoor === true && day.weather && (day.weather.rainy || day.weather.windy || day.weather.storm))
          warnings.push({type: 'weatherOutdoor', day: d, item: it.uid, place: info.id, weather: day.weather});
        streak++; streakStay += stay.minutes;
        if (streak === 3 && streakStay >= 180) warnings.push({type: 'noBreak', day: d, item: it.uid});
        day.entries.push(entry);
        if (info.point) prev = lastPoint = target;
      } else if (it.type === 'meal' || it.type === 'break') {
        streak = 0; streakStay = 0;
        // notBefore (e.g. lunch from 11:30): free time until then, shown as waiting.
        const nb = parseClock(it.notBefore), startAt = cursor == null ? null : Math.max(cursor, nb == null ? cursor : d * DAY + nb);
        const entry = {uid: it.uid, type: it.type, minutes: it.minutes, amount: it.amount ?? null, notBefore: it.notBefore || null,
          shopId: it.shopId || null, start: startAt, end: startAt == null ? null : startAt + it.minutes, wait: startAt == null ? 0 : startAt - cursor};
        if (cursor != null) cursor = entry.end;
        day.entries.push(entry);
      }
    }
    // End of day: to the lodging (not the last day) or the final destination (last day).
    const endTarget = d < days.length - 1 ? lodging : destination;
    const endLeg = endTarget?.point ? await legTo(endTarget, null) : null;
    if (endTarget && (!endLeg || !usable(endLeg.leg)) && endLeg !== null) warnings.push({type: 'returnUnknown', day: d});
    Object.assign(day, {endLeg, endTarget, finish: cursor});
    if (cursor != null && cursor > win.end) {
      day.overrun = cursor - win.end;
      conflicts.push({type: 'overrun', day: d, minutes: day.overrun});
    }
    const visits = days[d].filter(i => i.type === 'visit');
    if (!visits.length) warnings.push({type: 'emptyDay', day: d});
    const covers = win.start <= d * DAY + 690 && win.end >= d * DAY + 810;
    if (covers && visits.length >= 2 && !days[d].some(i => i.type === 'meal')) warnings.push({type: 'noMeal', day: d});
    out.push(day);
  }
  const status = statusOf(legs, conflicts, warnings, out);
  return {plan, days: out, legs, conflicts, warnings, status, basis: basisOf(legs, out), summary: summaryOf(out, legs), aborted,
    computedAt: new Date().toISOString(), timezone: tz};
}

const endpoint = (p, lang) => ({placeId: p.placeId || null, lat: p.point?.lat, lng: p.point?.lng, name: p.names?.[lang] || p.names?.ko || p.names?.original || ''});
const samePoint = (a, b) => (a.placeId && a.placeId === b.placeId) ||
  (Math.abs(a.point.lat - b.point.lat) < 1e-5 && Math.abs(a.point.lng - b.point.lng) < 1e-5);

export function statusOf(legs, conflicts, warnings, days = []) {
  if (conflicts.length) return ITINERARY_STATUS.REVIEW;
  if (legs.some(l => !usable(l.leg) || l.issue) || days.some(d => !d.known || d.startUnknown)) return ITINERARY_STATUS.DRAFT;
  const strong = legs.length > 0 && legs.every(l => l.leg.status === 'verified');
  const soft = warnings.some(w => SOFT_FOR_VERIFIED.includes(w.type));
  return strong && !soft ? ITINERARY_STATUS.VERIFIED : ITINERARY_STATUS.CONDITIONAL;
}

// What the times rest on: counts of leg statuses, stay bases and hours states.
export function basisOf(legs, days) {
  const count = (list, f) => list.reduce((m, x) => { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
  const visits = days.flatMap(d => d.entries.filter(e => e.type === 'visit'));
  return {legs: count(legs, l => l.issue || l.leg?.status), legReasons: count(legs.filter(l => !usable(l.leg)), l => l.leg?.reason),
    stays: count(visits, e => e.stay.basis), hours: count(visits, e => e.issue || 'ok'),
    mock: legs.some(l => l.leg?.source?.mock)};
}

export function summaryOf(days, legs) {
  const visits = days.flatMap(d => d.entries.filter(e => e.type === 'visit'));
  const span = days.every(d => d.finish != null) ? days.reduce((a, d) => a + (d.finish - d.start), 0) : null;
  const move = legs.every(l => l.arrive != null) ? legs.reduce((a, l) => a + (l.arrive - l.depart), 0) : null;
  return {visits: visits.length, days: days.length, spanMinutes: span, moveMinutes: legs.length ? move : 0,
    stayMinutes: visits.reduce((a, e) => a + e.stay.minutes, 0)};
}
