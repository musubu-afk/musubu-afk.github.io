// 사용자 추천 코스 (courses shared by travellers). Structure only: there is no server table yet, so
// the host passes published courses (options.communityCourses) and nothing is published from here.
// A course only references registered place ids; it never carries place data of its own, so a deleted
// or hidden place simply drops out when the course is imported. No fake "user" course is ever shown:
// a sample must carry test: true and is labelled as TEST DATA.
import {emptyPlan, addVisit, uid} from './itinerary.js?v=p06a';
import {MODES, PURPOSES} from './recommendations.js?v=p06a';

export const COMMUNITY_VERSION = 1;
const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b ? v : null;

// Whitelist a course row. Returns null when it cannot be shown.
export function sanitizeCommunityCourse(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = str(raw.id, 64), title = str(raw.title, 60);
  if (!id || !title || !['nonsan', 'fukuoka'].includes(raw.region)) return null;
  const days = int(raw.days, 1, 5) || 1;
  const stops = (Array.isArray(raw.stops) ? raw.stops : []).slice(0, 30)
    .map(s => ({placeId: str(s?.placeId, 64), day: Math.min(int(s?.day, 0, 4) ?? 0, days - 1)})).filter(s => s.placeId);
  if (!stops.length) return null;
  return {
    version: COMMUNITY_VERSION, id, title, description: str(raw.description, 400), region: raw.region, days,
    mode: MODES.includes(raw.mode) ? raw.mode : 'car',
    purposes: (Array.isArray(raw.purposes) ? raw.purposes : []).filter(p => PURPOSES.includes(p)).slice(0, 6),
    stops, author: raw.author && str(raw.author.name, 30) ? {name: str(raw.author.name, 30)} : null,
    createdAt: Number.isFinite(Date.parse(raw.createdAt)) ? new Date(raw.createdAt).toISOString() : null,
    status: ['published', 'draft', 'hidden'].includes(raw.status) ? raw.status : 'draft',
    test: raw.test === true
  };
}

// Published courses of a region. source: array or () => array.
export function communityList(source, {region} = {}) {
  const rows = (typeof source === 'function' ? source() : source) || [];
  return rows.map(sanitizeCommunityCourse).filter(c => c && c.status === 'published' && (!region || c.region === region));
}

// Stops that resolve to registered places now (ctx.info), and the ones that no longer do.
export function resolveStops(course, ctx) {
  const ok = [], missing = [];
  for (const s of course.stops) { const info = ctx.info(s.placeId); (info && info.point && !info.outOfArea && info.region===course.region ? ok : missing).push({...s, info}); }
  return {ok, missing};
}

// Import a course as an editable plan of the visitor's own. Missing places are left out and reported.
export function toPlan(course, ctx, {date, lang = 'ko'} = {}) {
  const {ok, missing} = resolveStops(course, ctx);
  let plan = emptyPlan({region: course.region, date, mode: course.mode, lang,
    days: Array.from({length: course.days}, () => ({start: '09:00', end: '18:00'}))});
  plan.kind = 'custom';
  plan.name = course.title;
  plan.from = {type: 'community', id: course.id};
  plan.options = {purposes: [...course.purposes]};
  // Day boundaries are dayEnd markers between days (itinerary.js).
  for (let d = 0; d < course.days; d++) {
    if (d > 0) plan.items.push({uid: uid(), type: 'dayEnd'});
    for (const s of ok.filter(x => x.day === d)) { if (!plan.items.some(i => i.placeId === s.info.id)) plan = addVisit(plan, s.info.id); }
  }
  return {plan, missing: missing.map(m => m.placeId)};
}

// A local draft for a future "share" action (nothing is sent anywhere).
export function shareDraft(plan, {title, description} = {}) {
  const stops = [];
  let day = 0;
  for (const it of plan.items || []) {
    if (it.type === 'dayEnd') day++;
    else if (it.type === 'visit') stops.push({placeId: it.placeId, day});
  }
  return sanitizeCommunityCourse({id: 'draft-' + (plan.id || 'local'), title: title || plan.name || '', description, region: plan.region,
    days: plan.days?.length || 1, mode: plan.mode, purposes: plan.options?.purposes || [], stops, status: 'draft'});
}

// PHASE 04: sorting and search for the course list. Search looks at the title, the description and
// the names (every language) of the places a course contains; nothing is fetched.
export const COMMUNITY_SORTS = ['recent', 'places', 'days'];
const norm = v => String(v || '').normalize('NFKC').toLowerCase();
export function findCourses(list, {query = '', sort = 'recent', ctx = null} = {}) {
  const q = norm(query).trim();
  const names = c => c.stops.flatMap(s => Object.values(ctx?.info(s.placeId)?.names || {}));
  const hit = c => !q || [c.title, c.description, ...names(c)].some(v => norm(v).includes(q));
  const count = c => ctx ? resolveStops(c, ctx).ok.length : c.stops.length;
  const time = c => Date.parse(c.createdAt || '') || 0;
  const by = {recent: (a, b) => time(b) - time(a), places: (a, b) => count(b) - count(a), days: (a, b) => a.days - b.days}[sort] || (() => 0);
  return list.filter(hit).map((c, k) => ({c, k})).sort((a, b) => by(a.c, b.c) || a.k - b.k).map(x => x.c);
}

// Only explicit public fields travel with a copy. Never export personal itinerary metadata.
export function publicCopy(course,ctx) {
  const {title,description,region,days,mode,purposes}=course;
  const stops=resolveStops(course,ctx).ok.map(({placeId,day})=>({placeId,day}));
  return {format:'musubu-shared-course',course:{title,description,region,days,mode,purposes,stops}};
}
