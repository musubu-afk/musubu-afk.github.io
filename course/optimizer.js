// Visit order. Minimises straight-line back-and-forth between fixed start/end points and prefers
// visiting places that close earlier first. This decides ORDER only; times come from the route adapter.
import {metres} from './visit-adapter.js?v=p07f';
import {parseClock} from './constraints.js?v=p07f';

// Latest closing minute of a schedule on a typical day (for ordering preference only).
export function closeHint(schedule) {
  if (!schedule || schedule.mode === 'always') return 1440;
  const rules = schedule.rules || [];
  const closes = rules.map(r => parseClock(r.lastEntry || r.close)).filter(v => v != null);
  return closes.length ? Math.max(...closes) : 1440;
}

const pathCost = (order, start, end, inversionM) => {
  let d = 0, prev = start;
  for (const s of order) { if (prev) d += metres(prev, s.point); prev = s.point; }
  if (end && prev) d += metres(prev, end);
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++)
    if (closeHint(order[j].schedule) < closeHint(order[i].schedule)) d += inversionM;
  return d;
};

function* permutations(list) {
  if (list.length <= 1) { yield list.slice(); return; }
  for (let i = 0; i < list.length; i++) {
    const rest = list.slice(0, i).concat(list.slice(i + 1));
    for (const p of permutations(rest)) yield [list[i], ...p];
  }
}

// stops: [{id, point, schedule}] (VisitInfo works). Returns a new array.
export function orderStops(stops, {start = null, end = null, inversionM = 1500} = {}) {
  const unique = [], seen = new Set();
  for (const s of stops) if (s?.point && !seen.has(s.id)) { seen.add(s.id); unique.push(s); }
  if (unique.length <= 1) return unique;
  if (unique.length <= 7) {
    let best = null, bestCost = Infinity;
    for (const p of permutations(unique)) {
      const c = pathCost(p, start, end, inversionM);
      if (c < bestCost - 1e-6) { best = p; bestCost = c; }
    }
    return best;
  }
  // Larger sets: nearest neighbour, then 2-opt.
  const left = unique.slice(), out = [];
  let at = start || left[0].point;
  while (left.length) {
    left.sort((a, b) => metres(at, a.point) - metres(at, b.point));
    const next = left.shift(); out.push(next); at = next.point;
  }
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < out.length - 1; i++) for (let j = i + 1; j < out.length; j++) {
      const cand = out.slice(0, i).concat(out.slice(i, j + 1).reverse(), out.slice(j + 1));
      if (pathCost(cand, start, end, inversionM) < pathCost(out, start, end, inversionM) - 1e-6) { out.splice(0, out.length, ...cand); improved = true; }
    }
  }
  return out;
}

// Split an ordered list over days by stay minutes. Travel time is unknown at this point, so a
// share of each day (reserve) is kept free for it. Draft heuristic, stated as such in the UI.
export function splitDays(ordered, days, dayMinutes, {reserve = 0.4, stayOf = s => s.stay?.minutes || 0} = {}) {
  if (days <= 1) return [ordered.slice()];
  const cap = dayMinutes * (1 - reserve), out = Array.from({length: days}, () => []);
  const even = Math.ceil(ordered.length / days);
  let d = 0, used = 0;
  ordered.forEach((s, i) => {
    const remainingStops = ordered.length - i, remainingDays = days - d;
    if (out[d].length && d < days - 1 && (used + stayOf(s) > cap || out[d].length >= even || remainingStops < remainingDays)) { d++; used = 0; }
    out[d].push(s); used += stayOf(s);
  });
  return out;
}
