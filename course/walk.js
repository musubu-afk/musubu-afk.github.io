// 산책 코스 (walking course). Picks nearby registered places around a start point and links them on
// foot. Straight-line distance is used ONLY to choose candidates: the walking distance and time shown
// to the visitor come from the route engine's walking legs, and stay unknown when no leg is confirmed.
import {metres} from './visit-adapter.js?v=p07f';
import {emptyPlan, addVisit} from './itinerary.js?v=p07f';

export const WALK = {
  minutes: [30, 60, 90, 120], km: [1, 2, 3, 5], themes: ['nature', 'history', 'photo'],
  stayCap: 20,        // a walk stops briefly; the visitor can change it
  detour: 1.35,       // straight line → street path, for candidate selection only
  pace: 70,           // m per minute, for candidate selection only
  maxStops: 5
};
const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const toClock = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

// Places within reach of `from` (lat/lng), nearest first. Same spot as the start (≤ 40 m) is skipped.
export function walkCandidates(places, from, {km, loop = true, themes = []} = {}) {
  if (!from || !Number.isFinite(from.lat)) return [];
  const reach = km * 1000 / (loop ? 2 : 1) / WALK.detour;
  return places.filter(p => p.point)
    .map(p => ({info: p, d: metres(from, p.point), theme: themes.length ? p.themes.filter(t => themes.includes(t)).length : 0}))
    .filter(x => x.d > 40 && x.d <= reach && !x.info.outOfArea && (!themes.length || x.theme > 0))
    .sort((a, b) => a.d - b.d);
}

// Greedy nearest-neighbour chain under the distance and time budgets (selection estimate only).
// Returns {ids, reason}. reason: 'noFrom' | 'none' | null.
export function chooseWalk(places, from, {minutes = 60, km = 2, loop = true, themes = []} = {}) {
  if (!from || !Number.isFinite(from.lat)) return {ids: [], reason: 'noFrom'};
  const pool = walkCandidates(places, from, {km, loop, themes});
  const ids = [];
  let at = from, used = 0, time = 0;
  while (ids.length < WALK.maxStops) {
    const next = pool.filter(x => !ids.includes(x.info.id)).map(x => {
      const step = metres(at, x.info.point) * WALK.detour;
      const back = loop ? metres(x.info.point, from) * WALK.detour : 0;
      const stay = Math.min(x.info.stay?.minutes || WALK.stayCap, WALK.stayCap);
      return {x, step, back, stay, score: x.theme * 400 - step};
    }).filter(c => used + c.step + c.back <= km * 1000 && time + (c.step + c.back) / WALK.pace + c.stay <= minutes)
      .sort((a, b) => b.score - a.score)[0];
    if (!next) break;
    ids.push(next.x.info.id);
    used += next.step; time += next.step / WALK.pace + next.stay; at = next.x.info.point;
  }
  return {ids, reason: ids.length ? null : 'none'};
}

// planWalk(ctx, {region, date, start, from: ref, point, minutes, km, loop, themes, places}) → {plan, ids, reason}
export function planWalk(ctx, o) {
  const places = o.places || ctx.candidates(o.region);
  const {ids, reason} = chooseWalk(places, o.point, o);
  if (reason) return {plan: null, ids, reason};
  const start = toMin(o.start || '10:00');
  let plan = emptyPlan({region: o.region, date: o.date, mode: 'walk', lang: o.lang || 'ko',
    days: [{start: toClock(start), end: toClock(Math.min(start + o.minutes, 23 * 60 + 59))}]});
  plan.kind = 'walk';
  plan.origin = o.from;
  if (o.points) plan.points = {...o.points};
  plan.destination = o.loop ? 'origin' : null;
  plan.options = {walk: {minutes: o.minutes, km: o.km, loop: !!o.loop, themes: [...(o.themes || [])]}};
  for (const id of ids) {
    const info = places.find(p => p.id === id);
    plan = addVisit(plan, id, {stay: Math.min(info?.stay?.minutes || WALK.stayCap, WALK.stayCap)});
    plan.items.at(-1).stayBasis = 'walk';
  }
  return {plan, ids, reason: null};
}

// Confirmed walking totals from the computed itinerary. Only engine walking legs count.
export function walkTotals(itinerary) {
  const legs = [...(itinerary?.legs || []), ...(itinerary?.days || []).map(d => d.endLeg).filter(Boolean)];
  const ok = legs.filter(l => l.leg?.available && Number.isFinite(l.leg.distanceMetres) && Number.isFinite(l.leg.moveMinutes ?? l.leg.totalMinutes));
  return {legs: legs.length, confirmed: ok.length, complete: legs.length > 0 && ok.length === legs.length,
    metres: ok.length === legs.length ? ok.reduce((s, l) => s + l.leg.distanceMetres, 0) : null,
    minutes: ok.length === legs.length ? ok.reduce((s, l) => s + (l.leg.moveMinutes ?? l.leg.totalMinutes), 0) : null};
}

// PHASE 04: the walk, hop by hop, with the two kinds of distance kept apart. straightM is the
// straight line between the registered coordinates (never shown as a walking distance); routeM and
// routeMin come only from an available engine walking leg. basis: 'route' | 'straight'.
export function walkHops(itinerary) {
  const recs = [];
  for (const d of itinerary?.days || []) {
    for (const l of (itinerary.legs || []).filter(x => x.day === d.index && x !== d.endLeg)) recs.push(l);
    if (d.endLeg) recs.push(d.endLeg);
  }
  return recs.map(l => {
    const a = l.request?.origin, b = l.request?.destination;
    const straightM = a && b && Number.isFinite(a.lat) && Number.isFinite(b.lat) ? Math.round(metres(a, b)) : null;
    const ok = l.leg?.available && Number.isFinite(l.leg.distanceMetres) && Number.isFinite(l.leg.moveMinutes ?? l.leg.totalMinutes);
    return {from: a?.name || '', to: b?.name || '', toPlace: a ? b?.placeId || null : null, straightM,
      routeM: ok ? Math.round(l.leg.distanceMetres) : null, routeMin: ok ? (l.leg.moveMinutes ?? l.leg.totalMinutes) : null,
      basis: ok ? 'route' : 'straight', mock: !!l.leg?.source?.mock};
  });
}
// Visible estimate of the walk: stays are known, the walking part is either confirmed or unknown.
export function walkEstimate(itinerary) {
  const hops = walkHops(itinerary), stays = (itinerary?.days || []).flatMap(d => d.entries.filter(e => e.type === 'visit')).reduce((s, e) => s + (e.stay?.minutes || 0), 0);
  const confirmed = hops.length > 0 && hops.every(h => h.basis === 'route');
  return {hops, stays, straightM: hops.reduce((s, h) => s + (h.straightM || 0), 0),
    routeM: confirmed ? hops.reduce((s, h) => s + h.routeM, 0) : null, routeMin: confirmed ? hops.reduce((s, h) => s + h.routeMin, 0) : null,
    totalMin: confirmed ? stays + hops.reduce((s, h) => s + h.routeMin, 0) : null, confirmed};
}
