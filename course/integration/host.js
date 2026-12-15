import {community} from '../../visit/catalog.js?v=p07a';
// PHASE 04: how the main page (after RELEASE 02-F) hands its existing services to the course planner.
// Nothing here is connected yet: the page calls createHostOptions() once Astra's hand-over confirms the
// interfaces below. Every input is optional; a missing service leaves that part "unknown", never faked.
//
//   explore     window.MUSUBU_EXPLORE (approved place rows as explore.js selects them)
//   shops       shop rows (merchants.js decides which are real merchants; demo shops never become stops)
//   routes      createCourseRoutes({maxCalls}) from routes/course-service.js (its one Edge budget is used)
//   weather     date → summary (course/weather.js fromVisitForecast + weatherLookup)
//   geolocation navigator.geolocation, with geoOptions and fix() from routes/location.js (read, not copied)
//   map         {L, map, tiles} for integration/leaflet-map.js (photo markers and preview cards opt-in)
//   account     {signedIn: boolean} — informational only; publishing stays off until its table and RLS exist
//   open        {place(id), directions(request), shop(id, kind)} host screens
import {createLeafletCourseMap} from './leaflet-map.js?v=p06a';

// Only the fields the course reads. author_id, visitor ids and any other account field are dropped here.
export const PLACE_FIELDS = ['id', 'region', 'kind', 'category', 'is_example', 'status', 'story_key', 'name', 'translations',
  'latitude', 'longitude', 'image_url', 'reason', 'address', 'created_at'];
export function coursePlaces(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && !r.is_demo && !r.is_test && (!r.status || r.status === 'approved'))
    .map(r => Object.fromEntries(PLACE_FIELDS.filter(k => r[k] !== undefined).map(k => [k, k === 'translations' ? onlyNames(r[k]) : r[k]])));
}
// Translations: names (and a resident's own reason in another language, if the page has it) only.
const onlyNames = t => t && typeof t === 'object' ? Object.fromEntries(Object.entries(t).filter(([l]) => ['ko', 'ja', 'en'].includes(l))
  .map(([l, v]) => [l, {...(typeof v?.name === 'string' ? {name: v.name} : {})}])) : undefined;

// PHASE 04-C (live page). Rows the course may use: approved, a valid id and position, never an example, demo or test row.
export function liveRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && !r.is_private && r.visibility !== 'private' && !r.restricted && !community[r.id]?.restricted && !/(?:^|\s)(?:TEST|DEMO|테스트|예시|デモ|テスト)(?:\s|$)/iu.test(r.name||'') && typeof r.id === 'string' && r.id && r.status === 'approved' &&
    !r.is_example && !r.is_demo && !r.is_test && !r.hidden && r.is_active !== false && !r.deleted_at && ['nonsan', 'fukuoka'].includes(r.region) &&
    coord(r.latitude, 90) && coord(r.longitude, 180));
}
const coord = (v, max) => v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max;
// The page's own display name for the current language (explore.js view()); never stored anywhere.
export function withPageNames(rows, view, l) {
  return rows.map(r => {
    let name = null;
    try { name = view?.(r)?.name; } catch { name = null; }
    if (typeof name !== 'string' || !name.trim()) return r;
    return {...r, translations: {...(r.translations || {}), [l]: {...(r.translations?.[l] || {}), name: name.trim()}}};
  });
}

// One position, only when the visitor presses 현재 위치. With main's fix() the same accuracy and
// freshness rules as directions apply; a rejected or late fix gives null (the course then asks to choose).
export function locateOnce({geolocation, options = {enableHighAccuracy: true, timeout: 12000, maximumAge: 0}, fix = null, now = () => Date.now()} = {}) {
  return () => new Promise(resolve => {
    if (!geolocation?.getCurrentPosition) return resolve(null);
    geolocation.getCurrentPosition(p => {
      const f = fix ? fix(p, now()) : (Number.isFinite(p?.coords?.latitude) && Number.isFinite(p?.coords?.longitude)
        ? {lat: p.coords.latitude, lng: p.coords.longitude} : null);
      resolve(f ? {lat: f.lat, lng: f.lng} : null);
    }, () => resolve(null), options);
  });
}

// What the course hands to the directions screen: a registered destination and, if the visitor chose
// one, a start point. The directions screen decides the route itself (no course-side estimate is passed).
export function directionsRequest(info, {origin = null, mode = null} = {}) {
  if (!info?.id || !Number.isFinite(info.point?.lat) || !Number.isFinite(info.point?.lng)) return null;
  const ok = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
  return {source: 'course', region: info.region, mode: ['transit', 'car', 'walk', 'bike'].includes(mode) ? mode : null,
    destination: {placeId: info.id, lat: info.point.lat, lng: info.point.lng, name: info.names?.ko || info.names?.original || ''},
    origin: ok(origin) ? {lat: origin.lat, lng: origin.lng, name: String(origin.name || '').slice(0, 40)} : null};
}

// region: pass the host's region ONLY when the visitor chose it (e.g. ?region= or the region switch);
// without it the course opens on Fukuoka (PHASE 04-B). includeUserPlaces: approved resident places
// (the team's new registrations) are course places; examples, pending and withdrawn rows never are.
export function createHostOptions({explore = null, shops = [], routes = null, weather = null, geolocation = null, geo = {},
  map = null, account = null, open = {}, lang = 'ko', region = null, ...rest} = {}) {
  const places = () => coursePlaces(typeof explore === 'function' ? explore()?.places : explore?.places);
  let ctxInfo = null;
  const options = {
    places, shops, routes, weather, lang, production: true, banner: false, designSwitch: false, languageSwitch: false, hub: 'c', includeUserPlaces: true,
    region: ['nonsan', 'fukuoka'].includes(region) ? region : null,
    locate: geolocation ? locateOnce({geolocation, options: geo.options, fix: geo.fix}) : null,
    mountMap: map?.L ? createLeafletCourseMap({L: map.L, map: map.map || null, tiles: map.tiles || null, photos: map.photos !== false,
      preview: map.preview !== false, labels: map.labels, marker: map.marker || null}) : null,
    onOpenPlace: open.place ? id => open.place(id) : null,
    onDirections: open.directions ? (id, at) => open.directions(directionsRequest(ctxInfo?.(id) || {id, region: at?.region, point: at, names: {}})) : null,
    onOpenShop: open.shop ? (id, kind) => open.shop(id, kind) : null,
    // Traveller courses: none until the shared-course table, RLS and moderation are approved.
    communityCourses: [],
    account: account ? {signedIn: !!account.signedIn} : null,
    ...rest
  };
  // The planner's context resolves ids after mount (mountCoursePlanner(...).ctx.info).
  options.bindContext = ctx => { ctxInfo = id => ctx.info(id); };
  return options;
}

// After mountCoursePlanner(): follow the host page without reloading. musubu:places-loaded (explore.js, after
// every load or registration) re-reads the approved places, so a place approved tomorrow appears with no
// code change or new snapshot; musubu:regionchange / musubu:languagechange (regions.js / i18n.js) follow
// the visitor's choice. Returns a function that removes the listeners.
export function connectHost(planner, {target = typeof document !== 'undefined' ? document : null} = {}) {
  if (!planner || !target?.addEventListener) return () => {};
  const on = {
    'musubu:places-loaded': () => planner.refreshPlaces?.(),
    'musubu:regionchange': e => planner.setRegion?.(e?.detail?.region),
    'musubu:languagechange': e => planner.setLanguage?.(e?.detail?.lang)
  };
  for (const [k, f] of Object.entries(on)) target.addEventListener(k, f);
  return () => { for (const [k, f] of Object.entries(on)) target.removeEventListener(k, f); };
}
