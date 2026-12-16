// PHASE 04-C: the travel course inside the live page (index.html → browse-ui.js view "course").
// Mounted once, lazily, the first time the visitor opens 여행 코스; it then follows the page:
//   places   window.MUSUBU_EXPLORE.places (approved rows explore.js loaded) + musubu:places-loaded
//   names    MUSUBU_EXPLORE.view(row) in the page language (translations, community edits, locale data)
//   detail   MUSUBU_EXPLORE.choose(row) + openDetail() with the latest row (photos, reviews, gallery)
//   routes   one createCourseRoutes({account, maxCalls: 6}) for this page's course session
//   weather  visit/weather.js forecast() for the region centre (Asia/Tokyo, Asia/Seoul), once per region
//   location routes/location.js geoOptions + fix(), only when the visitor presses 현재 위치
// No snapshot, no test data, no merchants (none are approved), no community posts, no DB writes.
import {mountCoursePlanner} from '../interface.js?v=p09';
import {createHostOptions, connectHost, liveRows, withPageNames} from './host.js?v=p09';
import {LEAFLET_COURSE_CSS} from './leaflet-map.js?v=p09';
import {fromVisitForecast, weatherLookup} from '../weather.js?v=p09';
import {labels} from '../labels.js?v=p09';
import {createCourseRoutes} from '../../routes/course-service.js';
import {geoOptions, fix} from '../../routes/location.js';
import {forecast} from '../../visit/weather.js';

const doc = document, X = () => window.MUSUBU_EXPLORE, I = () => window.MUSUBU_I18N;
const REGIONS = ['nonsan', 'fukuoka'], ZONE = {nonsan: 'Asia/Seoul', fukuoka: 'Asia/Tokyo'};
const lang = () => ['ko', 'ja', 'en'].includes(I()?.lang) ? I().lang : 'ko';
const region = () => REGIONS.includes(window.MUSUBU_REGION?.current) ? window.MUSUBU_REGION.current : null;
const finite = (v, max) => Number.isFinite(v) && Math.abs(v) <= max;

const latest = id => (X()?.places || []).find(r => r.id === id) || null;

let planner = null, root = null, entered = false, loading = false;

function css() {
  if (doc.querySelector('link[data-course-css]')) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('../course.css?v=p09', import.meta.url).href; link.dataset.courseCss = '';
  const st = doc.createElement('style');
  st.dataset.courseCss = '';
  st.textContent = LEAFLET_COURSE_CSS + '.course-planner .cp-map .leaflet-container{height:100%}' +
    '.cp-lm-host{background:none;border:0}.cp-lm-host .m4-marker{position:relative}' +
    '.cp-lm-num{position:absolute;left:-6px;top:-6px;z-index:2;min-width:20px;height:20px;padding:0 4px;border-radius:10px;background:#0e5c49;color:#fff;font:800 11px/20px system-ui,sans-serif;text-align:center;border:2px solid #fff}';
  doc.head.append(link, st);
}

// Weather: one forecast per region per page, for the region centre, asked only for the region the course form
// uses (PHASE 05 §18: lazy, no both-region prefetch). A failure (Open-Meteo 429 included) is not retried on this
// page and leaves the day "unknown".
const weatherBy = {}, asked = {};
function askWeather(r) {
  if (!REGIONS.includes(r)) return;
  if (asked[r]) return asked[r];
  const c = window.MUSUBU_MAP_CONFIG?.regions?.[r];
  if (!c || !finite(c.latitude, 90) || !finite(c.longitude, 180)) return;
  return asked[r] = forecast({latitude: c.latitude, longitude: c.longitude, timezone: ZONE[r]})
    .then(f => { weatherBy[r] = weatherLookup(fromVisitForecast(f)); })
    .catch(() => { weatherBy[r] = null; })
    .then(() => planner?.refreshWeather(r));
}
const weather = (date, r = planner?.state?.form?.region || region()) => {
  askWeather(r);
  return weatherBy[r]?.(date) || null;
};

// Stop marker: main's round photo marker for the latest row with the stop number as a badge.
function marker(pin, selected) {
  const row = pin.id ? latest(pin.id) : null, M = window.MUSUBU_MAP_PREVIEW;
  if (!row || !M?.markerContent) return null;
  const el = M.markerContent(row, false, !!selected), b = doc.createElement('b');
  b.className = 'cp-lm-num'; b.textContent = pin.label; el.append(b);
  el.title = pin.label + ' ' + (pin.name || '');
  return el;
}

// The profile button sits at the right end of the page header on every course screen (course.css hides it elsewhere).
function profile(fresh = false) {
  const bar = doc.querySelector('.browse-title'), old = bar?.querySelector('.cp-profile');
  if (!bar || !planner || (old && !fresh)) return;
  const button = planner.profile();
  if (!button) return;
  if (old) old.replaceWith(button); else bar.append(button);
}
function announce() {
  if (!planner) return;
  profile();
  doc.dispatchEvent(new Event('musubu:course-nav'));
}

function mount() {
  root = doc.getElementById('courseScreen');
  const explore = X();
  if (!root || !explore || planner) return;
  css();
  const r = region();
  const options = createHostOptions({
    explore: () => ({places: withPageNames(liveRows(X()?.places), X()?.view, lang())}),
    shops: [], // no approved merchant list exists; demo shops never become stops
    routes: createCourseRoutes({account: window.MUSUBU_ACCOUNT, maxCalls: 6}),
    weather,
    // Use the same classification and translated labels as discovery.js.
    placeIntro(id) {
      const row=latest(id);
      if(!row)return '';
      const reason=X()?.view?.(row)?.reason;
      return typeof reason==='string'?reason.trim().slice(0,300):'';
    },
    categoryLabel(id) {
      const row = latest(id);
      if (!row || !window.MUSUBU_DISCOVERY?.group) return null;
      const custom = window.MUSUBU_PLACE_TYPE?.customCategory?.(row);
      if (custom) return custom;
      const group = window.MUSUBU_DISCOVERY.group(row);
      const key = {history:'phaseHistory', nature:'phaseNature', walk:'phaseWalk', local:'phaseExperience',
        meal:'phaseMeal', dessert:'phaseDessert', gift:'phaseGift', stay:'phaseStay'}[group] || 'mapCategory_other';
      return I()?.t?.(key);
    },
    geolocation: navigator.geolocation || null,
    geo: {options: geoOptions, fix},
    map: window.L && window.MUSUBU_MAP_CONFIG?.tileUrl ? {L: window.L, tiles: {url: window.MUSUBU_MAP_CONFIG.tileUrl,
      attribution: window.MUSUBU_MAP_CONFIG.attribution || '', maxZoom: 19}, marker,
      labels: {get open() { return labels[lang()]?.open || '일정에서 보기'; }}} : null,
    open: {
      place: id => { const row = latest(id); if (!row) return false; X().choose(row, false); X().openDetail(); return true; },
      // The page's own directions (place dialog → route planner) with the latest row. The course start
      // point and mode are not handed over: the directions screen asks for them itself.
      directions: req => { const row = latest(req?.destination?.placeId); return row ? window.MUSUBU_OPEN_INTERNAL_DIRECTIONS?.(row) : false; }
    },
    lang: lang(), region: r, restoreDraft: true
  });
  planner = mountCoursePlanner(root, {...options, ensureWeather:askWeather, hostHeader: true, onScreen: announce});
  connectHost(planner);
  // browse-ui.js draws one header for the page and the course: this title, one step back, the profile.
  window.MUSUBU_COURSE_NAV = {title: () => planner.title(), back: () => planner.back()};
  announce();
  // Names come from the page language: re-read them after the planner switched its labels.
  doc.addEventListener('musubu:account-change',()=>profile(true));
  doc.addEventListener('musubu:languagechange', () => { planner?.refreshPlaces(); profile(true); });
}

// Re-entry: one load() so a place approved or withdrawn since the last visit shows; the planner follows
// it through musubu:places-loaded (connectHost). load() is never called from that event's handler.
function enter() {
  if (!planner) { mount(); return; }
  // The region follows musubu:regionchange (connectHost); a region chosen inside the course is kept.
  if (loading || typeof X()?.load !== 'function') return;
  loading = true;
  const done = () => { loading = false; doc.removeEventListener('musubu:places-loaded', done); };
  doc.addEventListener('musubu:places-loaded', done);
  // load() settles after its event (or after an error that sends none): never left waiting.
  try { Promise.resolve(X().load()).finally(done); } catch { done(); }
}

function follow(view) {
  if (view === 'course' && !entered) { entered = true; enter(); }
  else if (view !== 'course' && entered) { entered = false; }
}
doc.addEventListener('musubu:browse-view', e => follow(e?.detail?.view));
if (doc.body?.dataset.browseView) follow(doc.body.dataset.browseView);
// Read-only handle for checks (the mounted planner or null).
export const coursePlanner = () => planner;
