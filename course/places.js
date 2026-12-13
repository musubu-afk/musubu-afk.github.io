// Place registry: turns the live MUSUBU place list (window.MUSUBU_EXPLORE.places, Supabase `places`
// rows) into course candidates. No place list or UUID is hard-coded: a place registered and approved
// tomorrow appears here with no code change. Supplement data (course/data/supplement.js) only enriches
// places it knows; everything else falls back to what the row itself says.
import {visitInfo, metres} from './visit-adapter.js';

// Rows that are never course stops.
const HIDDEN_STATUS = ['pending', 'rejected', 'deleted', 'hidden', 'archived', 'draft'];
export function eligibility(row) {
  if (!row || !row.id) return 'invalid';
  if (row.status && (HIDDEN_STATUS.includes(row.status) || row.status !== 'approved')) return 'notApproved';
  if (row.deleted_at || row.is_active === false || row.hidden === true) return 'inactive';
  if (row.is_example) return 'example';
  if (!['official', 'resident'].includes(row.kind)) return 'kind';
  if (!['nonsan', 'fukuoka'].includes(row.region)) return 'region';
  return 'ok';
}
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s·・,.()（）\-_'"]/g, '');

// Two rows describe the same place when their names match (in any language) and they are within
// 300 m, or when they are within 25 m of each other. The kept row: official first, then the older one.
export function sameSpot(a, b) {
  if (a.region !== b.region || !a.point || !b.point) return false;
  const d = metres(a.point, b.point);
  if (d <= 25) return true;
  const names = x => [x.names.ko, x.names.ja, x.names.en].map(norm).filter(Boolean);
  return d <= 300 && names(a).some(n => names(b).includes(n));
}
const rank = x => (x.origin === 'official' ? 0 : 1) * 1e13 + (Date.parse(x.createdAt || '') || 9e12);

// buildRegistry(rows, {includeUserPlaces}) → {all, byId, candidates(region), excluded, duplicates}
export function buildRegistry(rows, {includeUserPlaces = false} = {}) {
  const excluded = [], duplicates = [], kept = [];
  for (const row of rows || []) {
    const why = eligibility(row);
    if (why !== 'ok') { excluded.push({id: row?.id || null, reason: why}); continue; }
    const info = visitInfo(row);
    if (!info) { excluded.push({id: row.id, reason: 'invalid'}); continue; }
    info.createdAt = row.created_at || null;
    if (!info.point) info.issues = [...(info.issues || []), 'noLocation'];
    const twin = kept.find(k => sameSpot(k, info));
    if (twin) {
      const [keep, drop] = rank(twin) <= rank(info) ? [twin, info] : [info, twin];
      if (keep !== twin) kept[kept.indexOf(twin)] = keep;
      duplicates.push({kept: keep.id, dropped: drop.id});
      continue;
    }
    kept.push(info);
  }
  const byId = new Map(kept.map(i => [i.id, i]));
  for (const d of duplicates) byId.set(d.dropped, byId.get(d.kept)); // saved plans pointing at a duplicate still resolve
  const allowed = i => i.origin === 'official' || (includeUserPlaces && i.origin === 'user');
  return {
    all: kept, byId, excluded, duplicates,
    // Routable candidates only (a place without coordinates cannot be ordered or routed).
    candidates: region => kept.filter(i => i.region === region && allowed(i) && i.point),
    unroutable: region => kept.filter(i => i.region === region && allowed(i) && !i.point)
  };
}
