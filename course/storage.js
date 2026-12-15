// Saved courses in this browser only (localStorage, own namespace). Only the plan (inputs and
// edits) is stored — never route-provider responses, times or fares, which are recomputed.
import {PLAN_VERSION, uid} from './itinerary.js?v=p07f';
import {isDate, parseClock} from './constraints.js?v=p07f';
import {validCode} from './reasons.js?v=p07f';
// PHASE 04: recommendation reasons kept with the plan, fixed codes only (reasons.js).
const whyOf = w => { if (!w || typeof w !== 'object') return undefined; const o = {};
  for (const [k, v] of Object.entries(w).slice(0, 40)) if (/^[\w-]{8,64}$/.test(k) && Array.isArray(v)) o[k] = v.filter(validCode).slice(0, 12);
  return Object.keys(o).length ? o : undefined; };

export const NAMESPACE = 'musubu.course.v1.';
const INDEX = NAMESPACE + 'index';
const MAX_SAVED = 30, MAX_ITEMS = 60;
const strs = (a, n) => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.length <= 80).slice(0, n);

const memory = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const safeStorage = () => { try { const s = globalThis.localStorage; s.setItem(NAMESPACE + 't', '1'); s.removeItem(NAMESPACE + 't'); return s; } catch { return memory(); } };

// Strict whitelist of plan fields; anything else (e.g. leg results, realtime arrivals, fares) is dropped.
// Old versions are migrated (missing version = 1); a newer version than this code knows is refused.
export function sanitizePlan(input) {
  if (!input || typeof input !== 'object') throw new Error('invalid');
  const v = input.version == null ? 1 : input.version;
  if (!Number.isInteger(v) || v < 1 || v > PLAN_VERSION) throw new Error('version');
  if (!['nonsan', 'fukuoka'].includes(input.region) || !isDate(input.date)) throw new Error('invalid');
  const days = Array.isArray(input.days) ? input.days.slice(0, 5).filter(d => parseClock(d?.start) != null && parseClock(d?.end) != null)
    .map(d => ({start: d.start, end: d.end})) : [];
  if (!days.length) throw new Error('invalid');
  const points = {};
  for (const [k, p] of Object.entries(input.points && typeof input.points === 'object' ? input.points : {}).slice(0, 10)) {
    if (k === 'here') continue; // PHASE 04-C: the device position is used in memory only, never stored or shared
    const lat = Number(p?.lat), lng = Number(p?.lng);
    if (/^[\w-]{1,24}$/.test(k) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && Number.isFinite(lat) && Number.isFinite(lng))
      points[k] = {lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, name: String(p.name || '').slice(0, 40)};
  }
  const ref = r => typeof r === 'string' && (/^(place|st|lm):[\w.-]{1,80}$/.test(r) || (/^pt:[\w-]{1,24}$/.test(r) && points[r.slice(3)])) ? r : null;
  const iso = t => typeof t === 'string' && Number.isFinite(Date.parse(t)) ? t : undefined;
  const int = (v, lo, hi) => Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : null;
  const items = (Array.isArray(input.items) ? input.items : []).slice(0, MAX_ITEMS).map(it => {
    const id = typeof it?.uid === 'string' && it.uid.length <= 40 ? it.uid : uid();
    if (it?.type === 'visit' && typeof it.placeId === 'string' && /^[\w-]{8,64}$/.test(it.placeId)) {
      const o = {uid: id, type: 'visit', placeId: it.placeId};
      if (parseClock(it.visitAt) != null) o.visitAt = it.visitAt;
      const s = int(it.stay, 5, 720); if (s != null && it.stay != null) { o.stay = s; if (it.stayBasis === 'walk') o.stayBasis = 'walk'; } return o;
    }
    if (it?.type === 'meal' || it?.type === 'break') {
      const o = {uid: id, type: it.type, minutes: int(it.minutes, 5, 720) ?? 30};
      if (it.type === 'meal' && it.amount != null && int(it.amount, 0, 1e7) != null) o.amount = int(it.amount, 0, 1e7);
      if (parseClock(it.notBefore) != null) o.notBefore = it.notBefore;
      if (it.auto) o.auto = true;
      if (typeof it.shopId === 'string' && /^[\w-]{1,64}$/.test(it.shopId)) o.shopId = it.shopId;
      return o;
    }
    if (it?.type === 'dayEnd') return {uid: id, type: 'dayEnd'};
    return null;
  }).filter(Boolean);
  const seen = new Set();
  const unique = items.filter(i => i.type !== 'visit' || (!seen.has(i.placeId) && seen.add(i.placeId)));
  return {version: PLAN_VERSION, id: typeof input.id === 'string' && input.id.length <= 40 ? input.id : uid(),
    name: String(input.name || '').slice(0, 60), ...(input.notes ? {notes:String(input.notes).slice(0,400)} : {}), region: input.region, date: input.date, days,
    origin: ref(input.origin), destination: input.destination === 'origin' ? 'origin' : ref(input.destination), lodging: ref(input.lodging), points,
    mode: ['transit', 'car', 'walk', 'bike'].includes(input.mode) ? input.mode : 'car',
    lang: ['ko', 'ja', 'en'].includes(input.lang) ? input.lang : 'ko', items: unique,
    budget: {other: (Array.isArray(input.budget?.other) ? input.budget.other : []).slice(0, 20).map(o => ({kind: ['shop', 'vehicle'].includes(o?.kind) ? o.kind : 'other',
      label: String(o?.label || '').slice(0, 40), amount: o?.amount == null || o.amount === '' ? null : int(o.amount, 0, 1e8)})),
      limit: input.budget?.limit == null || input.budget.limit === '' ? null : int(input.budget.limit, 0, 1e9)},
    party: {adults: int(input.party?.adults, 1, 20) ?? 1, children: int(input.party?.children, 0, 20) ?? 0},
    options: input.options && typeof input.options === 'object' ? {
      tripType: String(input.options.tripType || '').slice(0, 16), intensity: String(input.options.intensity || '').slice(0, 16),
      style: String(input.options.style || 'balanced').slice(0, 16),
      purposes: strs(input.options.purposes, 8), must: strs(input.options.must, 20), exclude: strs(input.options.exclude, 40),
      entranceMax: input.options.entranceMax == null ? null : int(input.options.entranceMax, 0, 1e7),
      ...(input.options.walk && typeof input.options.walk === 'object' ? {walk: {minutes: int(input.options.walk.minutes, 10, 600) ?? 60,
        km: Number.isFinite(input.options.walk.km) ? Math.min(20, Math.max(0.5, input.options.walk.km)) : 2, loop: input.options.walk.loop === true,
        themes: strs(input.options.walk.themes, 4)}} : {})} : undefined,
    kind: ['recommend', 'custom', 'walk'].includes(input.kind) ? input.kind : undefined,
    why: whyOf(input.why),
    from: input.from?.type === 'community' && typeof input.from.id === 'string' ? {type: 'community', id: input.from.id.slice(0, 64)} : undefined,
    createdAt: iso(input.createdAt), updatedAt: iso(input.updatedAt), savedAt: iso(input.savedAt)};
}

// Local store. Account sync later: a remote adapter with the same list/load/save/remove methods
// (async) can mirror this one; the plan format is the same (see INTEGRATION.md), no DB change here.
export function createStore(storage = safeStorage(), {now = () => new Date().toISOString()} = {}) {
  const read = k => { try { return JSON.parse(storage.getItem(k) || 'null'); } catch { return undefined; } };
  const index = () => { const v = read(INDEX); return (Array.isArray(v) ? v : []).filter(e => e && typeof e.id === 'string'); };
  const writeIndex = list => storage.setItem(INDEX, JSON.stringify(list));
  const entry = clean => ({id: clean.id, name: clean.name, region: clean.region, date: clean.date, days: clean.days.length,
    visits: clean.items.filter(i => i.type === 'visit').length, createdAt: clean.createdAt, updatedAt: clean.updatedAt, savedAt: clean.savedAt});
  const api = {
    // Newest first. Entries whose stored plan is missing or unreadable are marked corrupted (not hidden).
    list() {
      return index().map(e => {
        const raw = read(NAMESPACE + 'plan.' + e.id);
        let ok = false; try { ok = !!raw && !!sanitizePlan(raw); } catch { ok = false; }
        return ok ? e : {...e, corrupted: true};
      }).sort((a, b) => String(b.updatedAt || b.savedAt).localeCompare(String(a.updatedAt || a.savedAt)));
    },
    byDate() { const out = {}; for (const e of api.list()) (out[e.date] ||= []).push(e); return out; },
    save(plan) {
      const t = now(), prev = api.load(plan.id);
      const clean = sanitizePlan({...plan, createdAt: prev?.createdAt || plan.createdAt || t, updatedAt: t, savedAt: t});
      const list = index().filter(e => e.id !== clean.id);
      if (list.length >= MAX_SAVED) throw new Error('full');
      storage.setItem(NAMESPACE + 'plan.' + clean.id, JSON.stringify(clean));
      list.push(entry(clean));
      writeIndex(list);
      return clean;
    },
    load(id) { const raw = read(NAMESPACE + 'plan.' + id); if (!raw) return null; try { return sanitizePlan(raw); } catch { return null; } },
    rename(id, name) { const p = api.load(id); if (!p) return null; return api.save({...p, name}); },
    remove(id) { storage.removeItem(NAMESPACE + 'plan.' + id); writeIndex(index().filter(e => e.id !== id)); },
    duplicate(id, suffix = ' (2)') {
      const p = api.load(id); if (!p) return null;
      return api.save({...p, id: uid(), name: (p.name || '').slice(0, 56) + suffix, createdAt: undefined});
    },
    // Removes every saved course of this feature (and nothing outside the namespace).
    reset() { for (const e of index()) storage.removeItem(NAMESPACE + 'plan.' + e.id); storage.removeItem(INDEX); storage.removeItem(NAMESPACE + 'draft'); },
    saveDraft(plan) { try { storage.setItem(NAMESPACE + 'draft', JSON.stringify(sanitizePlan({...plan, updatedAt: now()}))); return true; } catch { return false; } },
    loadDraft() { const raw = read(NAMESPACE + 'draft'); try { return raw ? sanitizePlan(raw) : null; } catch { return null; } },
    clearDraft() { storage.removeItem(NAMESPACE + 'draft'); }
  };
  return api;
}

// Places a saved plan refers to that no longer exist (deleted, unapproved, hidden). ctx: planner context.
export function missingPlaces(plan, ctx) {
  return plan.items.filter(i => i.type === 'visit' && !ctx.info(i.placeId)).map(i => i.placeId);
}

export const exportJson = plan => JSON.stringify({format: 'musubu-course', version: PLAN_VERSION, plan: sanitizePlan(plan)}, null, 2);
export function importJson(text) {
  if (typeof text !== 'string' || text.length > 200000) throw new Error('invalid');
  let data; try { data = JSON.parse(text); } catch { throw new Error('invalid'); }
  if (data?.format !== 'musubu-course' || !data.plan) throw new Error('invalid');
  return sanitizePlan({...data.plan, id: uid()});
}
