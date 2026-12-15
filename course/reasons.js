// PHASE 04: why a place was recommended. Derived only from what the recommender already used
// (recommendations.js ranked entries) and from the place's own checked data (hours state, fee). Nothing
// here adds a score or changes the selection; it only explains it. Reasons are stored with the plan as
// short codes from a fixed list (storage.js keeps only these codes), so a saved course keeps them.
import {dayState, addDays} from './constraints.js?v=p07f';

// Positive reasons first (shown as "추천 이유"), cautions after (shown as "확인할 점").
export const WHY = ['must', 'purpose', 'story', 'indoorRain', 'open', 'free', 'near'];
export const CAUTION = ['hoursUnknown', 'hoursConflict', 'closedSomeDay', 'feeUnknown', 'outdoorRain', 'outdoorWind', 'userRegistered'];
export const REASON_CODES = [...WHY, ...CAUTION];
const NEAR_KM = 5; // "near the start" only when a start point was given; straight line, ranking only

// entry: one item of recommend().ranked; dates: ['YYYY-MM-DD', …]; origin: was a start point given.
// Returns {why: [{code, themes?, km?}], caution: [{code}]}.
export function explain(entry, {dates = [], origin = false} = {}) {
  if (!entry?.info) return {why: [], caution: []};
  const i = entry.info, r = entry.reasons || [], why = [], caution = [];
  if (entry.must || r.includes('must')) why.push({code: 'must'});
  const themes = [...new Set(r.filter(x => x.startsWith('purpose:')).flatMap(x => x.slice(8).split(',')).filter(Boolean))];
  if (themes.length) why.push({code: 'purpose', themes});
  if (r.includes('story')) why.push({code: 'story'});
  if (r.includes('indoor')) why.push({code: 'indoorRain'});
  const states = dates.map(d => dayState(i.schedule, d));
  if (states.length && states.every(s => s === 'open' || s === 'always')) why.push({code: 'open'});
  if (i.fee?.status === 'free') why.push({code: 'free'});
  if (origin && Number.isFinite(entry.km) && entry.km <= NEAR_KM) why.push({code: 'near', km: entry.km});
  for (const c of ['hoursUnknown', 'hoursConflict', 'closedSomeDay', 'feeUnknown', 'outdoorRain', 'outdoorWind', 'userRegistered'])
    if (r.includes(c)) caution.push({code: c});
  return {why, caution};
}

// Reasons for every selected place of a recommendation: {placeId: {why, caution}}.
export function explainSelection(rec, {date, days = 1, origin = false} = {}) {
  const dates = Array.from({length: days}, (_, k) => addDays(date, k));
  const out = {};
  for (const s of rec?.selected || []) {
    const entry = rec.ranked?.find(r => r.info.id === s.id) || {info: s, reasons: [], must: false};
    out[s.id] = explain(entry, {dates, origin});
  }
  return out;
}

// Compact form kept in the saved plan: {placeId: ['purpose:nature,photo', 'open', …]} (fixed codes only).
export function packReasons(map) {
  const out = {};
  for (const [id, {why = [], caution = []}] of Object.entries(map || {})) {
    if (!/^[\w-]{8,64}$/.test(id)) continue;
    out[id] = [...why, ...caution].map(x => x.code === 'purpose' ? 'purpose:' + x.themes.join(',') : x.code === 'near' ? 'near:' + x.km : x.code)
      .filter(validCode).slice(0, 12);
  }
  return out;
}
const THEMES = ['nature', 'history', 'photo', 'food', 'cafe', 'shopping', 'family', 'friends'];
export function validCode(c) {
  if (typeof c !== 'string') return false;
  if (c.startsWith('purpose:')) return c.slice(8).split(',').every(t => THEMES.includes(t));
  if (c.startsWith('near:')) return Number.isFinite(Number(c.slice(5))) && Number(c.slice(5)) >= 0 && Number(c.slice(5)) <= NEAR_KM;
  return REASON_CODES.includes(c);
}
export function unpackReasons(codes = []) {
  const why = [], caution = [];
  for (const c of codes.filter(validCode)) {
    if (c.startsWith('purpose:')) why.push({code: 'purpose', themes: c.slice(8).split(',')});
    else if (c.startsWith('near:')) why.push({code: 'near', km: Number(c.slice(5))});
    else (WHY.includes(c) ? why : caution).push({code: c});
  }
  return {why, caution};
}
