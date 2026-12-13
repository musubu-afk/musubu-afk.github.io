// Saved courses in this browser only (localStorage, own namespace). Only the plan (inputs and
// edits) is stored — never route-provider responses, times or fares, which are recomputed.
import {PLAN_VERSION, uid} from './itinerary.js';
import {isDate, parseClock} from './constraints.js';

export const NAMESPACE = 'musubu.course.v1.';
const INDEX = NAMESPACE + 'index';
const MAX_SAVED = 30, MAX_ITEMS = 60;

const memory = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const safeStorage = () => { try { const s = globalThis.localStorage; s.setItem(NAMESPACE + 't', '1'); s.removeItem(NAMESPACE + 't'); return s; } catch { return memory(); } };

// Strict whitelist of plan fields; anything else (e.g. leg results) is dropped.
export function sanitizePlan(input) {
  if (!input || typeof input !== 'object') throw new Error('invalid');
  if (input.version !== PLAN_VERSION) throw new Error('version');
  if (!['nonsan', 'fukuoka'].includes(input.region) || !isDate(input.date)) throw new Error('invalid');
  const days = Array.isArray(input.days) ? input.days.slice(0, 5).filter(d => parseClock(d?.start) != null && parseClock(d?.end) != null)
    .map(d => ({start: d.start, end: d.end})) : [];
  if (!days.length) throw new Error('invalid');
  const ref = r => typeof r === 'string' && /^(place|st|lm):[\w.-]{1,80}$/.test(r) ? r : null;
  const int = (v, lo, hi) => Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : null;
  const items = (Array.isArray(input.items) ? input.items : []).slice(0, MAX_ITEMS).map(it => {
    const id = typeof it?.uid === 'string' && it.uid.length <= 40 ? it.uid : uid();
    if (it?.type === 'visit' && typeof it.placeId === 'string' && /^[\w-]{8,64}$/.test(it.placeId)) {
      const o = {uid: id, type: 'visit', placeId: it.placeId}; const s = int(it.stay, 5, 720); if (s != null && it.stay != null) o.stay = s; return o;
    }
    if (it?.type === 'meal' || it?.type === 'break') {
      const o = {uid: id, type: it.type, minutes: int(it.minutes, 5, 720) ?? 30};
      if (it.type === 'meal' && it.amount != null && int(it.amount, 0, 1e7) != null) o.amount = int(it.amount, 0, 1e7);
      if (parseClock(it.notBefore) != null) o.notBefore = it.notBefore;
      if (it.auto) o.auto = true;
      return o;
    }
    if (it?.type === 'dayEnd') return {uid: id, type: 'dayEnd'};
    return null;
  }).filter(Boolean);
  const seen = new Set();
  const unique = items.filter(i => i.type !== 'visit' || (!seen.has(i.placeId) && seen.add(i.placeId)));
  return {version: PLAN_VERSION, id: typeof input.id === 'string' && input.id.length <= 40 ? input.id : uid(),
    name: String(input.name || '').slice(0, 60), region: input.region, date: input.date, days,
    origin: ref(input.origin), destination: ref(input.destination), lodging: ref(input.lodging),
    mode: ['transit', 'car', 'walk', 'bike'].includes(input.mode) ? input.mode : 'car',
    lang: ['ko', 'ja', 'en'].includes(input.lang) ? input.lang : 'ko', items: unique,
    budget: {other: (input.budget?.other || []).slice(0, 20).map(o => ({kind: o?.kind === 'shop' ? 'shop' : 'other',
      label: String(o?.label || '').slice(0, 40), amount: o?.amount == null || o.amount === '' ? null : int(o.amount, 0, 1e8)}))},
    party: {adults: int(input.party?.adults, 1, 20) ?? 1, children: int(input.party?.children, 0, 20) ?? 0},
    options: input.options && typeof input.options === 'object' ? {
      tripType: String(input.options.tripType || ''), intensity: String(input.options.intensity || ''),
      purposes: (input.options.purposes || []).filter(p => typeof p === 'string').slice(0, 8)} : undefined,
    savedAt: typeof input.savedAt === 'string' ? input.savedAt : undefined};
}

export function createStore(storage = safeStorage()) {
  const read = k => { try { return JSON.parse(storage.getItem(k) || 'null'); } catch { return null; } };
  const index = () => (read(INDEX) || []).filter(e => e && typeof e.id === 'string');
  const writeIndex = list => storage.setItem(INDEX, JSON.stringify(list));
  const api = {
    list: () => index().sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt))),
    save(plan) {
      const clean = sanitizePlan({...plan, savedAt: new Date().toISOString()});
      const list = index().filter(e => e.id !== clean.id);
      if (list.length >= MAX_SAVED) throw new Error('full');
      storage.setItem(NAMESPACE + 'plan.' + clean.id, JSON.stringify(clean));
      list.push({id: clean.id, name: clean.name, region: clean.region, date: clean.date, days: clean.days.length, savedAt: clean.savedAt});
      writeIndex(list);
      return clean;
    },
    load(id) { const raw = read(NAMESPACE + 'plan.' + id); if (!raw) return null; try { return sanitizePlan(raw); } catch { return null; } },
    remove(id) { storage.removeItem(NAMESPACE + 'plan.' + id); writeIndex(index().filter(e => e.id !== id)); },
    duplicate(id, suffix = ' (2)') {
      const p = api.load(id); if (!p) return null;
      return api.save({...p, id: uid(), name: (p.name || '').slice(0, 56) + suffix});
    },
    // Removes every saved course of this feature (and nothing outside the namespace).
    reset() { for (const e of index()) storage.removeItem(NAMESPACE + 'plan.' + e.id); storage.removeItem(INDEX); storage.removeItem(NAMESPACE + 'draft'); },
    saveDraft(plan) { try { storage.setItem(NAMESPACE + 'draft', JSON.stringify(sanitizePlan(plan))); } catch {} },
    loadDraft() { const raw = read(NAMESPACE + 'draft'); try { return raw ? sanitizePlan(raw) : null; } catch { return null; } }
  };
  return api;
}

export const exportJson = plan => JSON.stringify({format: 'musubu-course', version: PLAN_VERSION, plan: sanitizePlan(plan)}, null, 2);
export function importJson(text) {
  if (typeof text !== 'string' || text.length > 200000) throw new Error('invalid');
  let data; try { data = JSON.parse(text); } catch { throw new Error('invalid'); }
  if (data?.format !== 'musubu-course') throw new Error('invalid');
  return sanitizePlan({...data.plan, id: uid()});
}
