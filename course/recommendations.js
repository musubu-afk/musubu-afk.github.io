// Candidate scoring and selection. Straight-line distance is used ONLY to rank and shortlist
// candidates; it never becomes a travel time.
import {dayState, addDays} from './constraints.js?v=p07f';
import {metres} from './visit-adapter.js?v=p07f';

export const TRIP_TYPES = {
  half: {days: 1, start: '09:00', end: '13:00'},
  day: {days: 1, start: '09:00', end: '18:00'},
  '1n2d': {days: 2, start: '09:00', end: '18:00'},
  '2n3d': {days: 3, start: '09:00', end: '18:00'},
  custom: {days: 1, start: '09:00', end: '18:00'}
};
export const INTENSITY = {relaxed: {day: 2, half: 1}, normal: {day: 3, half: 2}, packed: {day: 4, half: 3}};
export const PURPOSES = ['nature', 'history', 'food', 'cafe', 'shopping', 'photo', 'family', 'friends'];
export const MODES = ['transit', 'car', 'walk', 'bike'];
// Bike routing exists only in Fukuoka (routes: ORS cycling, Fukuoka only).
export const modesFor = region => region === 'fukuoka' ? MODES : MODES.filter(m => m !== 'bike');

export function targetCount(tripType, intensity = 'normal', days = TRIP_TYPES[tripType]?.days || 1) {
  const i = INTENSITY[intensity] || INTENSITY.normal;
  return tripType === 'half' ? i.half : i.day * days;
}

// Course styles. Each only changes weights and counts; none adds a place that does not exist.
//   compact: fewer straight-line kilometres between stops (minimal movement)
//   relaxed: one stop fewer, a break added; many: one stop more
//   history/nature/photo: purpose filters; family/friends: boosts only
//   indoor: rainy-day course — indoor places first, outdoor places strongly penalised
export const STYLES = {
  balanced: {},
  compact: {nearDiv: 2, centerDiv: 4},
  relaxed: {countDelta: -1, breaks: true},
  many: {countDelta: 1},
  history: {purposes: ['history']},
  nature: {purposes: ['nature']},
  photo: {purposes: ['photo']},
  family: {boost: ['family']},
  friends: {boost: ['friends']},
  indoor: {indoor: true}
};
// Purposes that filter (a place must match one); the others only boost the score.
export const FILTER_PURPOSES = ['nature', 'history', 'photo', 'food', 'cafe', 'shopping'];

// infos: VisitInfo[] of the region. Returns {selected, ranked, short, excludedCount}. ranked keeps every
// candidate with its score, reasons and an exclusion reason. weather: date → summary|null (course/weather.js).
// entranceMax: per-adult entrance budget; a place over it is excluded, an unknown fee is only flagged.
export function recommend(infos, {date, days = 1, purposes = [], must = [], exclude = [], origin = null,
  count = 3, weather = null, style = 'balanced', entranceMax = null, capacityMinutes = null} = {}) {
  const st = STYLES[style] || STYLES.balanced;
  const dates = Array.from({length: days}, (_, i) => addDays(date, i));
  const allPurposes = [...new Set([...purposes, ...(st.purposes || [])])];
  const filters = allPurposes.filter(p => FILTER_PURPOSES.includes(p));
  const boosts = [...allPurposes.filter(p => !FILTER_PURPOSES.includes(p)), ...(st.boost || [])];
  const weatherOf = typeof weather === 'function' ? weather : () => weather;
  const days_w = dates.map(d => weatherOf(d)).filter(Boolean);
  const rainy = days_w.length > 0 && days_w.every(w => w.rainy || w.storm), windy = days_w.some(w => w.windy);
  const center = origin || centroid(infos.map(i => i.point));
  const ranked = infos.map(info => {
    const reasons = [], isMust = must.includes(info.id);
    let score = 0, excluded = null;
    const themes = [...info.themes];
    if (info.category === 'dessert') themes.push('cafe');
    if (info.category === 'gift') themes.push('shopping');
    const match = themes.filter(t => filters.includes(t)), boost = info.themes.filter(t => boosts.includes(t));
    if (filters.length && !match.length) excluded = info.themeBasis === 'none' ? 'purposeUnknown' : 'purposeMismatch';
    if (match.length) { score += 3 * match.length; reasons.push('purpose:' + match.join(',')); }
    if (boost.length) { score += 1.5 * boost.length; reasons.push('purpose:' + boost.join(',')); }
    if (info.story) { score += 1; reasons.push('story'); }
    if (info.image) score += 0.5;
    if (info.origin === 'user') { score -= 1; reasons.push('userRegistered'); }
    const km = center ? metres(center, info.point) / 1000 : 0;
    score -= km / (st.centerDiv || 10);
    const states = dates.map(d => dayState(info.schedule, d));
    if (states.every(s => s === 'holiday')) excluded = 'closedAllDays';
    else if (states.some(s => s === 'holiday')) reasons.push('closedSomeDay');
    if (states.some(s => s === 'confirm')) reasons.push('hoursConflict');
    if (states.some(s => s === 'unknown')) reasons.push('hoursUnknown');
    if (st.indoor || rainy) {
      if (info.outdoor === true) { score -= st.indoor ? 4 : 2; reasons.push('outdoorRain'); }
      else if (info.outdoor === false) { score += st.indoor ? 3 : 1; reasons.push('indoor'); }
      else if (st.indoor) score -= 0.5;
    } else if (windy && info.outdoor === true) { score -= 0.5; reasons.push('outdoorWind'); }
    if (Number.isFinite(entranceMax)) {
      if (info.fee.status === 'paid' && info.fee.amount > entranceMax) excluded = excluded || 'overBudget';
      else if (['unknown', 'conflict'].includes(info.fee.status)) reasons.push('feeUnknown');
    }
    if (info.outOfArea && !isMust) excluded = excluded || 'outOfArea';
    if (exclude.includes(info.id)) excluded = 'userExcluded';
    if (isMust) { score += 100; reasons.push('must'); if (excluded && excluded !== 'userExcluded') excluded = null; }
    return {info, score: Math.round(score * 100) / 100, km: Math.round(km * 10) / 10, reasons, excluded, must: isMust};
  }).sort((a, b) => b.score - a.score || a.km - b.km || String(a.info.id).localeCompare(String(b.info.id)));
  const target = Math.max(1, count + (st.countDelta || 0));
  const usable = ranked.filter(r => !r.excluded);
  const selected = usable.filter(r => r.must);
  let stays = selected.reduce((a, r) => a + (r.info.stay?.minutes || 0), 0);
  // Greedy fill: each next stop is penalised by its straight distance to the nearest stop already
  // chosen, so the course stays compact (less back-and-forth). Ranking only — never a travel time.
  while (selected.length < target) {
    let best = null, bestScore = -Infinity;
    for (const r of usable) {
      if (selected.includes(r)) continue;
      if (Number.isFinite(capacityMinutes) && selected.length && stays + (r.info.stay?.minutes || 0) > capacityMinutes) continue;
      const near = selected.length ? Math.min(...selected.map(s => metres(s.info.point, r.info.point))) / 1000 : 0;
      const v = r.score - near / (st.nearDiv || 5);
      if (v > bestScore) { best = r; bestScore = v; }
    }
    if (!best) break;
    selected.push(best); stays += best.info.stay?.minutes || 0;
  }
  return {selected: selected.map(r => r.info), ranked, short: Math.max(0, target - selected.length), target,
    excludedCount: ranked.filter(r => r.excluded).length, rainy, style: STYLES[style] ? style : 'balanced'};
}

export function centroid(points) {
  const ps = points.filter(Boolean);
  if (!ps.length) return null;
  return {lat: ps.reduce((a, p) => a + p.lat, 0) / ps.length, lng: ps.reduce((a, p) => a + p.lng, 0) / ps.length};
}
