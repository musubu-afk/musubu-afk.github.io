// Itinerary: the plan (user inputs and edits) → a timed schedule.
// Times are derived, never stored: changing a stay or the order and recomputing moves everything
// after it. Legs come only from the route adapter; an unusable leg leaves every later time of that
// day unknown instead of guessing (straight-line distance is never turned into a time).
import {ZONES, DAY, dayWindow, toIso, fromIso, toLocal, fitVisit, parseClock} from './constraints.js';
import {usable} from './route-adapter.js';

export const PLAN_VERSION = 1;
export const ITINERARY_STATUS = Object.freeze({VERIFIED: 'verified', CONDITIONAL: 'conditional', DRAFT: 'draft'});
// Hard conflicts make a schedule unworkable as shown; warnings need checking before the trip.
export const HARD = ['holiday', 'closed', 'lastEntry', 'closesDuring', 'overrun', 'notRunning', 'departBeforeReady'];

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
    origin: null, destination: null, lodging: null, mode, lang, items: [], budget: {other: []}, party: {adults: 1, children: 0}};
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
  if (it.type === 'visit') it.stay = v; else it.minutes = v;
  return next;
}
export function resetStay(plan, itemUid) {
  const next = clone(plan), it = next.items.find(x => x.uid === itemUid);
  if (it) delete it.stay;
  return next;
}
const addPause = type => (plan, {index = null, day = null, minutes = type === 'meal' ? 60 : 20, amount = null, notBefore = null} = {}) => {
  const next = clone(plan), item = {uid: uid(), type, minutes};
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
// ctx: {info(placeId) → VisitInfo|null, resolve(ref) → {id, names, point, placeId?}|null, solar?(date)}
// adapter: createRouteAdapter(); options: {signal, onProgress}
export async function computeItinerary(plan, ctx, adapter, {signal = null, onProgress = null} = {}) {
  const tz = ZONES[plan.region], date = plan.date, days = itemsByDay(plan), out = [], legs = [], conflicts = [], warnings = [];
  const origin = plan.origin ? ctx.resolve(plan.origin) : null, destination = plan.destination ? ctx.resolve(plan.destination) : null;
  const lodging = plan.lodging ? ctx.resolve(plan.lodging) : null;
  const seen = new Set();
  let lastPoint = null, aborted = false;

  for (let d = 0; d < days.length; d++) {
    const win = dayWindow(plan.days[d].start, plan.days[d].end, d);
    const day = {index: d, date: toLocal(date, d * DAY).date, start: win.start, end: win.end, entries: [], known: true,
      finish: null, overrun: null};
    let cursor = win.start;
    let prev = d === 0 ? origin : (lodging || (lastPoint ? {id: lastPoint.id, names: lastPoint.names, point: lastPoint.point, placeId: lastPoint.placeId} : null));
    const legTo = async (target, entry) => {
      if (!prev?.point || !target?.point || samePoint(prev, target)) return null;
      if (signal?.aborted) { aborted = true; }
      const request = {region: plan.region, mode: plan.mode, lang: plan.lang,
        origin: {placeId: prev.placeId || null, lat: prev.point.lat, lng: prev.point.lng, name: prev.names?.[plan.lang] || prev.names?.ko || ''},
        destination: {placeId: target.placeId || null, lat: target.point.lat, lng: target.point.lng, name: target.names?.[plan.lang] || target.names?.ko || ''},
        departAt: cursor == null ? null : toIso(date, cursor, tz)};
      const leg = aborted ? {status: 'unknown', available: false, reason: 'aborted'} : await adapter.get(request, {signal});
      const rec = {day: d, from: prev.id, to: target.id, request, leg, ready: cursor, depart: null, arrive: null, wait: 0, issue: null};
      if (cursor != null && usable(leg)) {
        const dep = leg.departAt ? fromIso(date, leg.departAt, tz) : null;
        const arr = leg.arriveAt ? fromIso(date, leg.arriveAt, tz) : null;
        if (dep != null && dep < cursor) rec.issue = 'departBeforeReady';
        else if (dep != null && arr != null) { rec.depart = dep; rec.arrive = arr; rec.wait = dep - cursor; }
        else { rec.depart = cursor; rec.arrive = cursor + leg.totalMinutes; }
      } else if (leg?.status === 'not_running') rec.issue = 'notRunning';
      if (rec.arrive == null) { cursor = null; day.known = false; }
      else cursor = rec.arrive;
      if (rec.issue) conflicts.push({type: rec.issue, day: d, item: entry?.uid || null, from: rec.from, to: rec.to});
      legs.push(rec);
      onProgress?.(legs.length);
      return rec;
    };

    for (const it of days[d]) {
      if (it.type === 'visit') {
        const info = ctx.info(it.placeId);
        if (!info) { warnings.push({type: 'missingPlace', day: d, item: it.uid}); continue; }
        if (seen.has(info.id)) { warnings.push({type: 'duplicate', day: d, item: it.uid}); continue; }
        seen.add(info.id);
        const target = {id: info.id, placeId: info.id, names: info.names, point: info.point};
        const leg = await legTo(target, it);
        const stay = Number.isFinite(it.stay) ? {minutes: it.stay, basis: 'user'} : info.stay;
        const entry = {uid: it.uid, type: 'visit', placeId: info.id, info, stay, leg, arrive: cursor, start: null, end: null, wait: 0, issue: null};
        if (cursor != null) {
          const fit = fitVisit(info.schedule, date, cursor, stay.minutes, ctx.solar?.(toLocal(date, cursor).date) || null);
          Object.assign(entry, {start: fit.start, end: fit.end, wait: fit.wait, issue: fit.issue, close: fit.close ?? null, lastEntry: fit.lastEntry ?? null});
          cursor = fit.end;
        } else {
          // Time unknown: still check whole-day closures so a holiday is never hidden.
          const fit = fitVisit(info.schedule, date, d * DAY + parseClock(plan.days[d].start), stay.minutes);
          if (['holiday', 'confirm', 'unknown'].includes(fit.issue)) entry.issue = fit.issue;
        }
        if (entry.issue) (HARD.includes(entry.issue) ? conflicts : warnings).push({type: entry.issue, day: d, item: it.uid, place: info.id});
        if (info.outOfArea) warnings.push({type: 'outOfArea', day: d, item: it.uid, place: info.id});
        if (stay.basis === 'musubu' || stay.basis === 'estimate') warnings.push({type: 'stayEstimate', day: d, item: it.uid, place: info.id});
        day.entries.push(entry);
        prev = target; lastPoint = target;
      } else if (it.type === 'meal' || it.type === 'break') {
        // notBefore (e.g. lunch from 11:30): free time until then, shown as waiting.
        const nb = parseClock(it.notBefore), startAt = cursor == null ? null : Math.max(cursor, nb == null ? cursor : d * DAY + nb);
        const entry = {uid: it.uid, type: it.type, minutes: it.minutes, amount: it.amount ?? null, notBefore: it.notBefore || null,
          start: startAt, end: startAt == null ? null : startAt + it.minutes, wait: startAt == null ? 0 : startAt - cursor};
        if (cursor != null) cursor = entry.end;
        day.entries.push(entry);
      }
    }
    // End of day: to lodging (not the last day) or to the destination (last day).
    const endTarget = d < days.length - 1 ? lodging : destination;
    const endLeg = endTarget ? await legTo(endTarget, null) : null;
    day.endLeg = endLeg; day.endTarget = endTarget;
    day.finish = cursor;
    if (cursor != null && cursor > win.end) {
      day.overrun = cursor - win.end;
      conflicts.push({type: 'overrun', day: d, minutes: day.overrun});
    }
    if (!days[d].some(i => i.type === 'visit')) warnings.push({type: 'emptyDay', day: d});
    out.push(day);
  }
  return {plan, days: out, legs, conflicts, warnings, status: statusOf(legs, conflicts, warnings), aborted,
    computedAt: new Date().toISOString(), timezone: tz};
}

const samePoint = (a, b) => (a.placeId && a.placeId === b.placeId) ||
  (Math.abs(a.point.lat - b.point.lat) < 1e-5 && Math.abs(a.point.lng - b.point.lng) < 1e-5);

// 검증된 일정: every leg verified/scheduled (timetable or live) and nothing to check.
// 조건부 추천 일정: every time is known, but some rest on estimates (road engine, MUSUBU stay,
//   hours to confirm) or a conflict exists.
// 교통정보 확인이 필요한 초안: at least one leg has no usable time.
export function statusOf(legs, conflicts, warnings) {
  if (legs.some(l => !usable(l.leg) || l.issue)) return ITINERARY_STATUS.DRAFT;
  const strong = legs.every(l => ['verified', 'scheduled'].includes(l.leg.status));
  const soft = warnings.some(w => ['confirm', 'unknown', 'stayEstimate', 'outOfArea'].includes(w.type));
  return strong && !soft && !conflicts.length ? ITINERARY_STATUS.VERIFIED : ITINERARY_STATUS.CONDITIONAL;
}
