// Reads existing MUSUBU place records and visit/catalog.js (read-only) into one shape the course
// engine uses. Nothing is copied into new storage: names/coordinates/images come from the place row,
// hours/fees/sourced stays from the catalog, and only gaps come from data/supplement.js.
import {sites,community} from '../visit/catalog.js?v=p07a';
import {supplement, DEFAULT_STAY} from './data/supplement.js?v=p07f';
import {ZONES} from './constraints.js?v=p07f';

export const STAY_BASIS = ['official', 'sourced', 'estimate', 'musubu', 'user', 'unknown'];
const finite = v => v !== null && v !== '' && Number.isFinite(Number(v));
export function metres(a, b) {
  const R = 6371008.8, r = x => x * Math.PI / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Sources run by the operator or the local government count as official; KTO/province guides as sourced.
const OFFICIAL_HOSTS = ['nlms.nonsan.go.kr', 'nonsan.go.kr', 'www.nonsan.go.kr', 'ganggyeong.nonsan.go.kr', 'www.ohorikouen.jp', 'www.city.fukuoka.lg.jp', 'www.pref.fukuoka.lg.jp'];
const host = url => { try { return new URL(url).host; } catch { return ''; } };

function stayOf(site, extra, override) {
  if (finite(override)) return {minutes: Math.max(5, Math.round(Number(override))), basis: 'user', source: null};
  const d = site?.duration;
  if (finite(d?.minutes)) {
    if (d.basis === 'planning-estimate') {
      const src = site.sources?.find(s => s.fields?.some(f => f.startsWith('duration')));
      return {minutes: Number(d.minutes), basis: 'estimate', note: d.scope || null, source: src?.url || null};
    }
    const src = site.sources?.find(s => s.fields?.includes('duration'));
    const basis = src && OFFICIAL_HOSTS.includes(host(src.url)) ? 'official' : 'sourced';
    return {minutes: Number(d.minutes), basis, note: d.scope || null, source: src?.url || null};
  }
  if (extra?.stay) return {...extra.stay, source: null};
  return {...DEFAULT_STAY, source: null};
}

function feeOf(site, region) {
  const currency = region === 'fukuoka' ? 'JPY' : 'KRW';
  const conflict = site?.sources?.some(s => s.fields?.some(f => f.startsWith('fee:conflict')));
  if (conflict) return {currency, amount: null, status: 'conflict', extras: []};
  if (site?.fee && finite(site.fee.amount))
    return {currency: site.fee.currency || currency, amount: Number(site.fee.amount), status: Number(site.fee.amount) === 0 ? 'free' : 'paid',
      extras: (site.fee.extras || []).map(e => ({label: e.label, amount: e.amount, optional: true}))};
  return {currency, amount: null, status: 'unknown', extras: []};
}

// Themes for places without a supplement entry, from the registration category (i18n mapCategory_*).
// MUSUBU classification for recommendations only. 'history' cannot be inferred from a category.
// PHASE 04: the RELEASE 02-F category list (scenery, walk, photo, rest, local, other, meal, dessert, gift,
// stay) is read as it is; dessert counts as food, gift and stay have no theme (never guessed).
export const CATEGORY_THEMES = {scenery: ['nature', 'photo'], walk: ['nature'], photo: ['photo'], rest: ['nature'],
  local: ['food'], meal: ['food'], dessert: ['food'], gift: [], stay: [], other: []};
const text = v => typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : '';

// place: a row like window.MUSUBU_EXPLORE.places[i]; options.stay: user override in minutes.
export function visitInfo(place, options = {}) {
  if (!place?.id) return null;
  const official = place.kind === 'official' && !place.is_example;
  const site = official ? sites[place.id] || null : null, extra = supplement[place.id] || null;
  const resident=place.kind==='resident' && community[place.id];
  // Varying hours, orders and purchases never turn into fixed times or free admission.
  const known=resident && !resident.restricted && !resident.unidentified && resident.schedule?.mode==='scheduled';
  const schedule = site?.schedule || (known ? resident.schedule : null);
  return {
    id: place.id, region: place.region, timezone: ZONES[place.region],
    // Missing translations fall back to the registered name at display time (never invented).
    names: {ko: place.translations?.ko?.name || place.name || '', ja: place.translations?.ja?.name || '', en: place.translations?.en?.name || '',
      original: place.name || ''},
    point: finite(place.latitude) && finite(place.longitude) ? {lat: Number(place.latitude), lng: Number(place.longitude)} : null,
    image: typeof place.image_url === 'string' && place.image_url ? place.image_url : null,
    origin: official ? 'official' : place.is_example ? 'example' : place.kind === 'resident' ? 'user' : 'other',
    category: place.category || null, story: !!place.story_key,
    themes: extra?.themes || CATEGORY_THEMES[place.category] || [], themeBasis: extra?.themes ? 'supplement' : CATEGORY_THEMES[place.category] ? 'category' : 'none',
    outdoor: extra?.outdoor ?? null, outOfArea: !!extra?.outOfArea, entrance: extra?.entrance || null,
    schedule, hours: !schedule ? 'unknown' : schedule.mode,
    scope: site?.scope || null, note: site?.note || null,
    stay: stayOf(site, extra, options.stay), fee: feeOf(site, place.region),
    sources: site?.sources || (known ? resident.sources : []) || [],
    // PHASE 04: a short introduction only from checked data — the catalog's visit activity for official
    // places, or the resident's own words (shown as written, never translated here).
    intro: site?.duration?.activity ? {...site.duration.activity} : null,
    residentNote: !official && place.kind === 'resident' ? text(place.reason) || null : null,
    address: text(site?.address) || text(place.address) || null
  };
}

// Course candidates of a region from the live place list. Examples are never candidates;
// user-registered places only when asked (they are not operator-checked).
export function regionPlaces(places, region, {includeUserPlaces = false} = {}) {
  return (places || []).filter(p => p.region === region && (!p.status || p.status === 'approved') && !p.is_example &&
    (p.kind === 'official' || (includeUserPlaces && p.kind === 'resident')))
    .map(p => visitInfo(p)).filter(v => v?.point);
}

// Merchants near a point. Demo (fictional) shops are reported with demo:true and are never put into a
// plan as a confirmed stop; a shop without coordinates or hours is never a confirmed stop either.
export function nearbyShops(point, shops, {region, radius = 2000, includeDemo = false} = {}) {
  if (!point) return [];
  return (shops || []).filter(s => s.region === region && (includeDemo || !s.is_demo) && finite(s.latitude) && finite(s.longitude))
    .map(s => ({id: s.shop_id, name: s.name, names: {ko: s.name, ja: s.translations?.ja?.name || '', en: s.translations?.en?.name || ''},
      category: s.category, demo: !!s.is_demo, userRegistered: s.registration_source === 'user', hours: s.business_hours || null,
      metres: Math.round(metres(point, {lat: Number(s.latitude), lng: Number(s.longitude)}))}))
    .filter(s => s.metres <= radius).sort((a, b) => a.metres - b.metres);
}
