// Place registry: turns the live MUSUBU place list (window.MUSUBU_EXPLORE.places, Supabase `places`
// rows) into course candidates. No place list or UUID is hard-coded: a place registered and approved
// tomorrow appears here with no code change. Supplement data (course/data/supplement.js) only enriches
// places it knows; everything else falls back to what the row itself says.
import {visitInfo, metres} from './visit-adapter.js?v=p07b';

// Rows that are never course stops.
const HIDDEN_STATUS = ['pending', 'rejected', 'deleted', 'hidden', 'archived', 'draft'];
export function eligibility(row) {
  if (!row || !row.id) return 'invalid';
  if (row.status && (HIDDEN_STATUS.includes(row.status) || row.status !== 'approved')) return 'notApproved';
  if (row.deleted_at || row.is_active === false || row.hidden === true) return 'inactive';
  if (row.is_example || row.is_demo || row.is_test) return 'example';
  if (!['official', 'resident'].includes(row.kind)) return 'kind';
  if (!['nonsan', 'fukuoka'].includes(row.region)) return 'region';
  return 'ok';
}
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s·・,.()（）\-_'"]/g, '');

// Two rows describe the same place only with evidence: the same id, a verified same-place relation
// carried by the data (same_place_id / duplicate_of / same_as), or the same name in any language
// (ko/ja/en/original) within 300 m. Distance alone never merges rows: a temple gate, a café and a
// car park 20 m apart are distinct places. Close rows with different names go to `nearby` for review.
const relation = row => [row?.same_place_id, row?.duplicate_of, row?.same_as].flat().filter(x => typeof x === 'string' && x);
const nameSet = x => [x.names?.ko, x.names?.ja, x.names?.en, x.names?.original].map(norm).filter(n => n.length >= 2);
export function sameSpot(a, b) {
  if (a.id === b.id) return true;
  if ((a.sameAs || []).includes(b.id) || (b.sameAs || []).includes(a.id)) return true;
  if (a.region !== b.region || !a.point || !b.point) return false;
  const d = metres(a.point, b.point);
  if (d > 300) return false;
  const nb = nameSet(b);
  return nameSet(a).some(n => nb.includes(n));
}
export const NEARBY_REVIEW_METRES = 25;
const rank = x => (x.origin === 'official' ? 0 : 1) * 1e13 + (Date.parse(x.createdAt || '') || 9e12);

// buildRegistry(rows, {includeUserPlaces}) → {all, byId, candidates(region), unroutable(region), excluded, duplicates, nearby}
export function buildRegistry(rows, {includeUserPlaces = false} = {}) {
  const excluded = [], duplicates = [], nearby = [], kept = [];
  const alias = new Map(); // dropped id → id it merged into (resolved transitively below)
  for (const row of rows || []) {
    const why = eligibility(row);
    if (why !== 'ok') { excluded.push({id: row?.id || null, reason: why}); continue; }
    const info = visitInfo(row);
    if (!info) { excluded.push({id: row.id, reason: 'invalid'}); continue; }
    info.createdAt = row.created_at || null;
    info.sameAs = relation(row);
    if (!info.point) info.issues = [...(info.issues || []), 'noLocation'];
    const twin = kept.find(k => sameSpot(k, info));
    if (twin) {
      const [keep, drop] = rank(twin) <= rank(info) ? [twin, info] : [info, twin];
      if (keep !== twin) kept[kept.indexOf(twin)] = keep;
      if (drop.id !== keep.id) { duplicates.push({kept: keep.id, dropped: drop.id}); alias.set(drop.id, keep.id); }
      continue;
    }
    for (const k of kept) if (k.region === info.region && k.point && info.point && metres(k.point, info.point) <= NEARBY_REVIEW_METRES)
      nearby.push({a: k.id, b: info.id, metres: Math.round(metres(k.point, info.point))});
    kept.push(info);
  }
  const byId = new Map(kept.map(i => [i.id, i]));
  // Saved plans pointing at a merged row still resolve, even when the row it merged into was itself
  // replaced later (A dropped for B, then B dropped for C → A resolves to C).
  const root = id => { const seen = new Set(); while (alias.has(id) && !seen.has(id)) { seen.add(id); id = alias.get(id); } return id; };
  for (const id of alias.keys()) { const target = byId.get(root(id)); if (target) byId.set(id, target); }
  const allowed = i => i.origin === 'official' || (includeUserPlaces && i.origin === 'user');
  return {
    all: kept, byId, excluded, duplicates, nearby,
    // Routable candidates only (a place without coordinates cannot be ordered or routed).
    candidates: region => kept.filter(i => i.region === region && allowed(i) && i.point),
    unroutable: region => kept.filter(i => i.region === region && allowed(i) && !i.point)
  };
}
