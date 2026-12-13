// Candidate scoring and selection. Straight-line distance is used ONLY to rank and shortlist
// candidates; it never becomes a travel time.
import {dayState, addDays} from './constraints.js';
import {metres} from './visit-adapter.js';

export const TRIP_TYPES = {
  half: {days: 1, start: '09:00', end: '13:00'},
  day: {days: 1, start: '09:00', end: '18:00'},
  '1n2d': {days: 2, start: '09:00', end: '18:00'},
  '2n3d': {days: 3, start: '09:00', end: '18:00'},
  custom: {days: 1, start: '09:00', end: '18:00'}
};
export const INTENSITY = {relaxed: {day: 2, half: 1}, normal: {day: 3, half: 2}, packed: {day: 4, half: 3}};
export const PURPOSES = ['nature', 'history', 'photo', 'food', 'family', 'friends'];
export const MODES = ['transit', 'car', 'walk', 'bike'];
// Bike routing exists only in Fukuoka (routes: ORS cycling, Fukuoka only).
export const modesFor = region => region === 'fukuoka' ? MODES : MODES.filter(m => m !== 'bike');

export function targetCount(tripType, intensity = 'normal', days = TRIP_TYPES[tripType]?.days || 1) {
  const i = INTENSITY[intensity] || INTENSITY.normal;
  return tripType === 'half' ? i.half : i.day * days;
}

// infos: VisitInfo[] of the region. Returns {selected, ranked} where ranked keeps every candidate
// with its score, reasons, and an exclusion reason when it cannot be used on the trip dates.
export function recommend(infos, {date, days = 1, purposes = [], must = [], exclude = [], origin = null,
  count = 3, weather = null} = {}) {
  const dates = Array.from({length: days}, (_, i) => addDays(date, i));
  const center = origin || centroid(infos.map(i => i.point));
  const ranked = infos.map(info => {
    const reasons = [], isMust = must.includes(info.id);
    let score = 0, excluded = null;
    const match = info.themes.filter(t => purposes.includes(t));
    if (match.length) { score += 3 * match.length; reasons.push('purpose:' + match.join(',')); }
    if (info.story) { score += 1; reasons.push('story'); }
    if (info.image) score += 0.5;
    if (info.origin === 'user') { score -= 1; reasons.push('userRegistered'); }
    const km = center ? metres(center, info.point) / 1000 : 0;
    score -= km / 10;
    const states = dates.map(d => dayState(info.schedule, d));
    if (states.every(s => s === 'holiday')) excluded = 'closedAllDays';
    else if (states.some(s => s === 'holiday')) reasons.push('closedSomeDay');
    if (states.some(s => s === 'confirm')) reasons.push('hoursConflict');
    if (states.some(s => s === 'unknown')) reasons.push('hoursUnknown');
    if (weather?.rainy && info.outdoor) { score -= 2; reasons.push('outdoorRain'); }
    if (info.outOfArea && !isMust) excluded = excluded || 'outOfArea';
    if (exclude.includes(info.id)) excluded = 'userExcluded';
    if (isMust) { score += 100; reasons.push('must'); if (excluded === 'outOfArea') excluded = null; }
    return {info, score: Math.round(score * 100) / 100, km: Math.round(km * 10) / 10, reasons, excluded, must: isMust};
  }).sort((a, b) => b.score - a.score || a.km - b.km);
  const usable = ranked.filter(r => !r.excluded);
  const selected = usable.filter(r => r.must);
  // Greedy fill: each next stop is penalised by its straight distance to the nearest stop already
  // chosen, so the course stays compact (less back-and-forth). Ranking only — never a travel time.
  while (selected.length < count) {
    let best = null, bestScore = -Infinity;
    for (const r of usable) {
      if (selected.includes(r)) continue;
      const near = selected.length ? Math.min(...selected.map(s => metres(s.info.point, r.info.point))) / 1000 : 0;
      const v = r.score - near / 5;
      if (v > bestScore) { best = r; bestScore = v; }
    }
    if (!best) break;
    selected.push(best);
  }
  return {selected: selected.map(r => r.info), ranked, short: Math.max(0, count - selected.length)};
}

export function centroid(points) {
  const ps = points.filter(Boolean);
  if (!ps.length) return null;
  return {lat: ps.reduce((a, p) => a + p.lat, 0) / ps.length, lng: ps.reduce((a, p) => a + p.lng, 0) / ps.length};
}
