// Merchants for courses. Only real, approved merchants with coordinates are ever suggested: demo
// (fictional) shops, unapproved or hidden rows and rows without a location are never shown as course
// stops or suggestions. When none qualify the UI hides the merchant section entirely. No carbon or
// economic-impact figures are computed here.
import {metres} from './visit-adapter.js?v=p07f';

const finite = v => v !== null && v !== '' && Number.isFinite(Number(v));
export const MEAL_CATEGORIES = ['meal', 'restaurant', 'food'];
export const BREAK_CATEGORIES = ['cafe', 'dessert', 'bakery'];

export function merchantEligible(s) {
  if (!s || s.is_demo !== false) return false; // missing flag counts as not verified
  if (s.status && s.status !== 'approved') return false;
  if (s.deleted_at || s.is_active === false || s.hidden === true) return false;
  return finite(s.latitude) && finite(s.longitude) && !!(s.shop_id || s.id);
}

// kind: 'meal' | 'break' | null (any). Returns nearest first within radius metres.
export function merchantsNear(point, shops, {region, kind = null, radius = 1500, limit = 3} = {}) {
  if (!point) return [];
  const cats = kind === 'meal' ? MEAL_CATEGORIES : kind === 'break' ? BREAK_CATEGORIES : null;
  return (shops || []).filter(s => merchantEligible(s) && (!region || s.region === region) && (!cats || cats.includes(s.category)))
    .map(s => ({id: s.shop_id || s.id, name: s.name, names: {ko: s.name, ja: s.translations?.ja?.name || '', en: s.translations?.en?.name || ''},
      category: s.category, hours: s.business_hours || null,
      metres: Math.round(metres(point, {lat: Number(s.latitude), lng: Number(s.longitude)})),
      // Links the host page can open (story / reviews / voucher); the course never issues vouchers itself.
      links: {story: !!s.story_key, review: true, voucher: !!s.voucher}}))
    .filter(s => s.metres <= radius).sort((a, b) => a.metres - b.metres).slice(0, limit);
}

export const hasMerchants = (shops, region) => (shops || []).some(s => merchantEligible(s) && (!region || s.region === region));
