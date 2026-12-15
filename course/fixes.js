// Conflict → fix suggestions. Every suggestion is a pure plan edit the user applies explicitly;
// nothing is applied automatically. Removing or replacing a must-visit is marked needsConsent and
// the UI asks before applying. previewFix() recomputes the plan to show before/after.
import {removeItem, setStay, moveBy, replaceVisit, moveToDay, shiftDay, setDayTimes, addMeal, addBreak,
  itemsByDay, computeItinerary, CourseEditError} from './itinerary.js?v=p07f';
import {parseClock, clock, dayState, addDays, DAY} from './constraints.js?v=p07f';
import {metres} from './visit-adapter.js?v=p07f';

const roundUp = (m, step = 10) => Math.ceil(m / step) * step;
const isMust = (plan, placeId) => (plan.options?.must || []).includes(placeId);

// Alternatives for a place on a date: registered candidates of the region, not in the plan, open
// that day, same theme first, then nearest. Never a place that is not in the live list.
export function alternatives(itinerary, ctx, placeId, date, {indoor = false, limit = 3} = {}) {
  const plan = itinerary.plan, used = new Set(plan.items.filter(i => i.type === 'visit').map(i => i.placeId));
  const base = ctx.info(placeId);
  return ctx.candidates(plan.region).filter(c => !used.has(c.id) && !c.outOfArea && dayState(c.schedule, date) !== 'holiday' &&
      (!indoor || c.outdoor === false))
    .map(c => ({info: c, shared: base ? c.themes.filter(t => base.themes.includes(t)).length : 0,
      km: base?.point && c.point ? metres(base.point, c.point) / 1000 : 99}))
    .sort((a, b) => b.shared - a.shared || a.km - b.km).slice(0, limit).map(x => x.info);
}

const fix = (type, target, apply, extra = {}) => ({id: type + ':' + (target.item || target.day), type, target, apply, needsConsent: false, ...extra});

// suggestFixes(itinerary, ctx) → [{id, type, target, apply(plan) → plan, needsConsent, place?, minutes?}]
export function suggestFixes(itinerary, ctx) {
  const plan = itinerary.plan, out = [], days = itinerary.days;
  const entryOf = uid => { for (const d of days) { const e = d.entries.find(x => x.uid === uid); if (e) return {e, d}; } return {}; };
  const dayVisits = d => itemsByDay(plan)[d].filter(i => i.type === 'visit');
  const all = [...itinerary.conflicts, ...itinerary.warnings];
  for (const c of all) {
    const {e, d} = c.item ? entryOf(c.item) : {};
    const must = e?.placeId ? isMust(plan, e.placeId) : false;
    switch (c.type) {
      case 'holiday': {
        const date = days[c.day].date;
        for (const alt of alternatives(itinerary, ctx, c.place, date))
          out.push(fix('replace', c, p => replaceVisit(p, c.item, alt.id), {id: 'replace:' + c.item + ':' + alt.id, place: alt.id, needsConsent: must}));
        for (let k = 0; k < plan.days.length; k++) if (k !== c.day && dayState(ctx.info(c.place)?.schedule, addDays(plan.date, k)) !== 'holiday')
          out.push(fix('moveDay', c, p => moveToDay(p, c.item, k), {id: 'moveDay:' + c.item + ':' + k, day: k}));
        out.push(fix('remove', c, p => removeItem(p, c.item), {needsConsent: must}));
        break;
      }
      case 'lastEntry': case 'closesDuring': case 'closed': {
        const limit = c.type === 'closesDuring' ? e?.close : e?.lastEntry;
        const late = Number.isFinite(limit) && Number.isFinite(e?.arrive) ? e.arrive - limit : null;
        const vs = dayVisits(c.day), pos = vs.findIndex(v => v.uid === c.item);
        if (pos > 0) out.push(fix('moveEarlier', c, p => moveBy(p, c.item, -(p.items.findIndex(i => i.uid === c.item) - p.items.findIndex(i => i.uid === vs[pos - 1].uid)))));
        if (late > 0) {
          const m = roundUp(late), start = parseClock(plan.days[c.day].start);
          if (start - m >= 5 * 60) out.push(fix('startEarlier', c, p => shiftDay(p, c.day, -m), {minutes: m}));
        }
        if (c.type === 'closesDuring' && Number.isFinite(e?.close) && Number.isFinite(e?.start) && e.close - e.start >= 15)
          out.push(fix('shortenStay', c, p => setStay(p, c.item, e.close - e.start), {minutes: e.close - e.start}));
        if (c.type === 'closed') for (const alt of alternatives(itinerary, ctx, c.place, days[c.day].date))
          out.push(fix('replace', c, p => replaceVisit(p, c.item, alt.id), {id: 'replace:' + c.item + ':' + alt.id, place: alt.id, needsConsent: must}));
        if (plan.days.length > 1) for (let k = c.day + 1; k < plan.days.length; k++)
          out.push(fix('moveDay', c, p => moveToDay(p, c.item, k), {id: 'moveDay:' + c.item + ':' + k, day: k}));
        out.push(fix('remove', c, p => removeItem(p, c.item), {needsConsent: must}));
        break;
      }
      case 'overrun': {
        const m = roundUp(c.minutes), day = plan.days[c.day];
        out.push(fix('extendEnd', c, p => setDayTimes(p, c.day, day.start, clock(((parseClock(day.end) + m) % DAY))), {minutes: m}));
        if (parseClock(day.start) - m >= 5 * 60) out.push(fix('startEarlier', c, p => shiftDay(p, c.day, -m), {minutes: m}));
        // The last visit that is not a must: removed (or moved to the next day) only when the user applies it.
        const last = [...dayVisits(c.day)].reverse().find(v => !isMust(plan, v.placeId));
        if (last) {
          if (c.day < plan.days.length - 1) out.push(fix('moveDay', {...c, item: last.uid}, p => moveToDay(p, last.uid, c.day + 1), {id: 'moveDay:' + last.uid + ':' + (c.day + 1), day: c.day + 1, place: last.placeId}));
          out.push(fix('remove', {...c, item: last.uid}, p => removeItem(p, last.uid), {place: last.placeId}));
        }
        // Long MUSUBU-default stays can be shortened (never an official or user-set stay).
        const shrink = days[c.day].entries.filter(x => x.type === 'visit' && x.stay.basis === 'musubu' && x.stay.minutes >= 45);
        if (shrink.length) out.push(fix('shortenStays', c, p => shrink.reduce((q, x) => setStay(q, x.uid, Math.max(30, x.stay.minutes - roundUp(c.minutes / shrink.length))), p),
          {minutes: roundUp(c.minutes / shrink.length)}));
        break;
      }
      case 'notRunning': case 'departBeforeReady': case 'needsRefresh':
        out.push(fix('research', c, p => ({...p}), {research: true}));
        if (plan.mode !== 'car') out.push(fix('changeMode', c, p => ({...p, mode: 'car'}), {mode: 'car'}));
        if (c.item) out.push(fix('remove', c, p => removeItem(p, c.item), {needsConsent: e?.placeId ? isMust(plan, e.placeId) : false}));
        break;
      case 'noMeal': {
        const vs = days[c.day].entries;
        const k = vs.findIndex(x => x.type === 'visit' && Number.isFinite(x.end) && x.end - c.day * DAY >= 690);
        const after = k >= 0 ? vs[k] : vs.filter(x => x.type === 'visit')[0];
        if (after) out.push(fix('addMeal', c, p => addMeal(p, {index: p.items.findIndex(i => i.uid === after.uid) + 1, minutes: 60, notBefore: '11:30'})));
        break;
      }
      case 'noBreak':
        out.push(fix('addBreak', c, p => addBreak(p, {index: p.items.findIndex(i => i.uid === c.item), minutes: 20})));
        break;
      case 'weatherOutdoor': {
        for (const alt of alternatives(itinerary, ctx, c.place, days[c.day].date, {indoor: true}))
          out.push(fix('replace', c, p => replaceVisit(p, c.item, alt.id), {id: 'replace:' + c.item + ':' + alt.id, place: alt.id, needsConsent: must}));
        break;
      }
      case 'missingPlace':
        out.push(fix('remove', c, p => removeItem(p, c.item)));
        break;
      case 'originMissing': out.push(fix('setOrigin', c, null, {manual: true})); break;
      case 'dayStartUnknown': out.push(fix('setLodging', c, null, {manual: true})); break;
      default: break;
    }
  }
  // Unknown travel (draft) with no conflict: research or a mode with an engine estimate.
  if (!out.some(f => f.type === 'research') && itinerary.legs.some(l => !l.leg?.available && l.leg?.reason !== 'engine_pending'))
    out.push(fix('research', {type: 'unknownLeg', day: 0}, p => ({...p}), {research: true}));
  const seen = new Set();
  return out.filter(f => !seen.has(f.id) && seen.add(f.id));
}

// Before/after for one fix. Returns {ok, plan, itinerary, before, after, removed, added} or {ok:false, error}.
// With the same adapter, unchanged legs come from its cache (no new calls); only changed legs are requested.
export async function previewFix(fix, itinerary, ctx, adapter, options = {}) {
  if (!fix.apply) return {ok: false, error: 'manual'};
  let next;
  try { next = fix.apply(itinerary.plan); } catch (e) { return {ok: false, error: e instanceof CourseEditError ? e.code : 'error'}; }
  if (fix.research) adapter.invalidate?.(() => true);
  const after = await computeItinerary(next, ctx, adapter, options);
  const ids = p => new Set(p.items.filter(i => i.type === 'visit').map(i => i.placeId));
  const a = ids(itinerary.plan), b = ids(next);
  const sum = it => ({status: it.status, conflicts: it.conflicts.length, warnings: it.warnings.length,
    finish: it.days.map(d => d.finish == null ? null : clock(d.finish)), visits: it.summary.visits});
  return {ok: true, plan: next, itinerary: after, before: sum(itinerary), after: sum(after),
    removed: [...a].filter(x => !b.has(x)), added: [...b].filter(x => !a.has(x))};
}
