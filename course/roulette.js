// 랜덤 돌림판 (random place wheel). Only registered, approved, routable places of the chosen region
// (the same registry as every other feature), so a newly approved place joins the wheel by itself.
export const ROULETTE_TYPES = ['all', 'nature', 'history', 'photo', 'food'];
export const WHEEL_FILTERS = ['all','sights','food','cafe','shopping',...ROULETTE_TYPES.slice(1,-1)];
export function categoryOf(p) {
  if (p.category === 'dessert') return 'cafe';
  if (p.category === 'gift') return 'shopping';
  if (p.category === 'meal' || p.themes?.includes('food')) return 'food';
  if (p.origin === 'official' || ['walk','scenery','photo','rest'].includes(p.category)) return 'sights';
  return null;
}
export const VISITED_KEY = 'musubu.course.v1.visited';

// places: ctx.candidates(region) (VisitInfo list). Returns the wheel entries in a stable order.
export function rouletteItems(places, {type = 'all', exclude = [], visited = [], skipVisited = false} = {}) {
  return (places || []).filter(p => p?.id && p.point && !p.outOfArea)
    .filter(p => type === 'all' || categoryOf(p) === type || (p.themes || []).includes(type))
    .filter(p => !exclude.includes(p.id))
    .filter(p => !(skipVisited && visited.includes(p.id)))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

// Uniform pick. rand() ∈ [0, 1). Uses crypto when no generator is given.
export function pickIndex(n, rand = null) {
  if (!Number.isSafeInteger(n) || n < 1) return -1;
  let r = rand ? rand() : null;
  if (r == null) {
    const a = new Uint32Array(1);
    globalThis.crypto?.getRandomValues ? globalThis.crypto.getRandomValues(a) : (a[0] = Math.floor(Math.random() * 2 ** 32));
    r = a[0] / 2 ** 32;
  }
  return Math.min(n - 1, Math.max(0, Math.floor(r * n)));
}

// Clockwise rotation (degrees) that brings the centre of segment `index` under the pointer at the top.
// Segment k spans [k·360/n, (k+1)·360/n) measured clockwise from the top.
export function landingAngle(index, n, {turns = 5, from = 0} = {}) {
  const seg = 360 / n, centre = index * seg + seg / 2;
  const base = Math.ceil(from / 360) * 360 + turns * 360;
  return base + (360 - centre);
}
// Which segment sits under the pointer for a rotation (inverse of landingAngle).
export const segmentAt = (rotation, n) => {
  const a = ((360 - (rotation % 360)) % 360 + 360) % 360;
  return Math.floor(a / (360 / n)) % n;
};

// Places the visitor marked as visited (this browser only, ids only).
export function createVisitedStore(storage = (() => { try { return globalThis.localStorage; } catch { return null; } })()) {
  const read = () => { try { const v = JSON.parse(storage?.getItem(VISITED_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 500) : []; } catch { return []; } };
  const write = list => { try { storage?.setItem(VISITED_KEY, JSON.stringify(list.slice(-500))); } catch { /* storage full or blocked */ } };
  return {
    list: read,
    has: id => read().includes(id),
    toggle(id) { const l = read(); write(l.includes(id) ? l.filter(x => x !== id) : [...l, id]); return read().includes(id); },
    clear() { try { storage?.removeItem(VISITED_KEY); } catch { /* ignore */ } }
  };
}

// PHASE 04: fewer repeats. The last picks of this session (newest last) are left out while at least
// two other places remain, so the same place does not come up twice in a row; with a small wheel only
// the very last pick is avoided. Uniform among the rest (crypto when no generator is given).
export function freshPool(items, recent = []) {
  const n = items.length;
  if (n < 2) return items.map((_, k) => k);
  const keep = Math.min(recent.length, Math.max(1, n - 2));
  const avoid = new Set(recent.slice(-keep));
  const pool = items.map((p, k) => avoid.has(p.id) ? -1 : k).filter(k => k >= 0);
  return pool.length ? pool : items.map((_, k) => k);
}
export function pickFresh(items, recent = [], rand = null) {
  const pool = freshPool(items, recent);
  const k = pickIndex(pool.length, rand);
  return k < 0 ? -1 : pool[k];
}
