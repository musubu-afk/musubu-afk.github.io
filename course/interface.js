// Course planner UI (mobile first). mountCoursePlanner(root, options) renders into `root` only; it
// does not touch the rest of the page. All user and place text is set with textContent.
//
// Layout: A conditions (core first, details folded) → B result summary (status, stats, order, issues)
// → tabs 일정 / 지도 / 비용 (all shown side by side on wide screens) → C editing with an impact notice.
import {labels, duration, LANGS} from './labels.js?v=p09';
import {createContext, createPlan, reorderPlan, DEFAULT_OPTIONS} from './planner.js?v=p09';
import {computeItinerary, uid, moveItem, moveBy, moveToDay, addVisit, removeItem, setStay, resetStay, addMeal, addBreak, setMealAmount,
  setDayTimes, itemsByDay, CourseEditError} from './itinerary.js?v=p09';
import {createRouteAdapter, courseServiceAdapter} from './route-adapter.js?v=p09';
import {placePin, createFeatures} from './features-ui.js?v=p12';
import {createVisitedStore} from './roulette.js?v=p09';
import {routeLines} from './integration/leaflet-map.js?v=p09';
import {computeBudget, formatMoney} from './budget.js?v=p09';
import {createStore, exportJson, importJson, missingPlaces} from './storage.js?v=p09';
import {merchantsNear} from './merchants.js?v=p09';
import {suggestFixes, previewFix} from './fixes.js?v=p09';
import {weatherAdvice} from './weather.js?v=p09';
import {modesFor, PURPOSES, TRIP_TYPES, STYLES} from './recommendations.js?v=p09';
import {ZONES, parseClock, clock, toLocal, DAY} from './constraints.js?v=p09';
import {explainSelection, packReasons, unpackReasons} from './reasons.js?v=p09';

const LOCALE = {ko: 'ko-KR', ja: 'ja-JP', en: 'en-US'};
const MODE_ICON = {transit: '🚌', car: '🚗', walk: '🚶', bike: '🚲'};
const STATUS_ICON = {verified: '✓', conditional: '◐', draft: '✎', review: '!'};
const SCREENS = ['hub', 'recommend', 'walk', 'roulette', 'custom', 'community'];
// Which screen shows a plan: kind is set by walk.js / the custom start / community import; older
// saved plans have no kind and are recommended courses.
export const planScreen = p => p?.kind === 'walk' ? 'walk' : p?.kind === 'custom' ? 'custom' : 'recommend';
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const todayIn = tz => new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());

// options: {places (array or () => array), shops, lang, provider, production, maxCalls, maxCallsByMode, store,
//   includeUserPlaces, weather(date) → summary|null, pickPoint() → Promise<{lat,lng,name}|null>,
//   mountMap(container) → {update({pins, selected, onSelect}), destroy()}, onOpenPlace(id), onDirections(id),
//   onOpenShop(id, kind), onLanguage(lang), testMode, snapshot, banner, assetBase, restoreDraft,
//   PHASE 03-C: routes (PR #70 createCourseRoutes() service: its provider and Edge budget are used as-is),
//   hub ('a'|'b'), designSwitch, screen (first screen), communityCourses (array or () => array of published
//   rows), locate() → Promise<{lat,lng}|null> (called only when the visitor presses 현재 위치), visitedStore}
export function mountCoursePlanner(root, options = {}) {
  const ctx = createContext(options.places || [], {includeUserPlaces: !!options.includeUserPlaces, weather: options.weather || null});
  options.bindContext?.(ctx); // PHASE 04: integration/host.js resolves place ids for directions
  // With the PR #70 course service, its provider and its single Edge budget are used (no second cache
  // or budget layer on top: see route-adapter.js courseServiceAdapter).
  const adapter = options.routes
    ? courseServiceAdapter(options.routes, {production: options.production !== false, maxCallsByMode: options.maxCallsByMode || {}})
    : createRouteAdapter({provider: options.provider || null, production: options.production !== false,
      maxCalls: options.maxCalls || 24, maxCallsByMode: options.maxCallsByMode || {}});
  const visited = options.visitedStore || createVisitedStore();
  const store = options.store || createStore();
  // PHASE 04-B: Fukuoka first. A region chosen on the host page (options.region) is kept as it is.
  const startRegion = options.region === 'nonsan' ? 'nonsan' : 'fukuoka';
  const state = {lang: LANGS.includes(options.lang) ? options.lang : 'ko',
    form: {...DEFAULT_OPTIONS, date: todayIn(ZONES.nonsan), adults: 1, children: 0, points: {}},
    plan: null, rec: null, it: null, busy: false, progress: 0, error: null, notice: null, impact: null, controller: null, run: 0,
    view: 'setup', tab: 'plan', day: 0, selected: null, open: new Set(), editing: false, preview: null, consent: false,
    savedAt: null, dialog: false, confirmDelete: null,
    // 03-C screens
    screen: SCREENS.includes(options.screen) ? options.screen : 'hub', hub: ['a', 'b', 'c'].includes(options.hub) ? options.hub : 'c',
    walk: {from: null, points: {}, minutes: 60, km: 2, themes: [], loop: true, date: todayIn(ZONES.nonsan), start: '10:00', userPlaces: true},
    roulette: {type: 'all', exclude: [], skipVisited: false, rotation: 0, result: null, spinning: false, userPlaces: true, history: []},
    custom: {date: todayIn(ZONES.nonsan), days: 1, mode: 'car'}, share: {id: null, title: '', desc: ''},
    query: '', openCourse: null, locating: false,
    // PHASE 04
    community: {query: '', sort: 'recent'}, detail: null};
  const L = () => labels[state.lang];
  {
    const today = todayIn(ZONES[startRegion]);
    state.form.region = startRegion; state.form.date = today; state.walk.date = today; state.custom.date = today;
  }
  root.classList.add('course-planner');
  const mapHost = h('div', {class: 'cp-map', 'data-course-map': ''});
  const mapApi = options.mountMap ? options.mountMap(mapHost) : null;

  // ---------- actions ----------
  const setForm = patch => {
    if (patch.region && patch.region === state.form.region) return;
    Object.assign(state.form, patch);
    if (patch.region) {
      options.ensureWeather?.(patch.region);
      state.roulette.spinning = false; state.roulette.spinId = (state.roulette.spinId || 0) + 1;
      state.form.date = todayIn(ZONES[patch.region]);
      Object.assign(state.form, {must: [], exclude: [], origin: null, destination: null, lodging: null, points: {}});
      if (!modesFor(patch.region).includes(state.form.mode)) state.form.mode = 'car';
      const today = todayIn(ZONES[patch.region]);
      Object.assign(state.walk, {date: today, from: null, points: {}});
      Object.assign(state.roulette, {phase:'choose', pool:null, exclude: [], result: null, rotation: 0, history: []});
      state.category=null; state.community.query = ''; state.detail = null;
      state.custom.date = today; state.openCourse = null; state.query = '';
      if (!modesFor(patch.region).includes(state.custom.mode)) state.custom.mode = 'car';
    }
    render();
  };
  const go = screen => {
    if (!SCREENS.includes(screen)) return;
    state.controller && state.busy && planScreen(state.plan) !== screen && state.controller.abort();
    Object.assign(state, {screen, error: null, preview: null, impact: null});
    if (state.plan && state.plan.region !== state.form.region) state.view = 'setup';
    if (screen==='custom'||screen==='recommend') state.view='setup';
    if(screen==='roulette') Object.assign(state.roulette,{phase:'choose',result:null,pool:null});
    if(screen==='community'){state.openCourse=null;state.community.confirm=false;state.community.map=null;}
    render();
    root.scrollIntoView?.({block: 'start'});
  };
  // Opens a plan made by one of the features (walk, custom start, wheel, community import).
  function startPlan(plan, {screen = planScreen(plan), editing = false, day = 0, notice = null} = {}) {
    Object.assign(state, {screen, searchOpen:null, rec: null, view: 'result', tab: 'plan', day, selected: null, open: new Set(),
      editing, preview: null, impact: null, error: null, notice});
    update(plan, {reveal: true});
  }
  // A recommended or walking course becomes the visitor's own (same plan, same stops; editable freely).
  function asMine() {
    const p = {...structuredClone(state.plan), id: uid(), kind: 'custom'};
    startPlan(p, {screen: 'custom', editing: true});
  }
  function create(alternative = false) {
    ctx.refresh(); // pick up places approved since the page opened
    const f = state.form;
    const prior = alternative === true ? state.plan.items.filter(i=>i.type==='visit').map(i=>i.placeId) : [];
    const replaceable=prior.filter(id=>!f.must.includes(id));
    const exclude=prior.length?[...new Set([...f.exclude,...replaceable])]:[];
    const request={...f,exclude,lunch:!f.short,lang:state.lang,party:{adults:f.adults,children:f.children},
      entranceMax:Number.isFinite(f.entranceMax)?f.entranceMax:null};
    const {plan,recommendation,errors}=createPlan(request,ctx);
    if (errors.length) { state.error = errors.map(e => L().errors[e] || e).join(' '); render(); return; }
    if (prior.length && !plan.items.some(i=>i.type==='visit' && !prior.includes(i.placeId))) {
      state.error=L().noAlternative; render(); return;
    }
    f.exclude=exclude;
    if (!plan.items.some(it=>it.type==='visit')) { state.error=L().noResults; render(); return; }
    plan.kind = 'recommend';
    // Why each place was chosen (reasons.js: from the recommender's own reasons and checked data only).
    plan.why = packReasons(explainSelection(recommendation, {date: plan.date, days: plan.days.length, origin: !!ctx.resolve(f.origin, plan)?.point}));
    Object.assign(state, {error: null, notice: null, impact: null, rec: recommendation, view: 'result', tab: 'plan', day: 0,
      selected: null, open: new Set(), editing: false, preview: null});
    update(plan, {reveal: true});
  }
  // Edits recompute the schedule and report what changed (end times, status, conflicts).
  function edit(fn, {silent = false} = {}) {
    let next;
    try { next = fn(state.plan); }
    catch (e) { if (e instanceof CourseEditError) { state.error = L().errors[e.code] || e.code; render(); return; } throw e; }
    state.error = null;
    update(next, {impact: !silent});
  }
  async function update(plan, {impact = false, reveal = false} = {}) {
    const before = impact && state.it ? snapshot(state.it) : null;
    if (state.plan?.id !== plan.id) state.it = null;
    state.plan = plan; state.controller?.abort();
    const controller = new AbortController(), run = ++state.run;
    Object.assign(state, {controller, busy: true, progress: 0, preview: null});
    render();
    if (reveal) root.scrollIntoView?.({block:"start"});
    if (options.ensureWeather) {
      try { await options.ensureWeather(plan.region); } catch { /* unknown weather */ }
    }
    if (run !== state.run) return;
    let it;
    try {
      it = await computeItinerary(plan, ctx, adapter, {signal: controller.signal,
        onProgress: n => { if (run === state.run) { state.progress = n; paintProgress(); } }});
      if (run !== state.run) return; // a newer edit superseded this one
    } catch {
      if(run!==state.run)return;
      state.it=null; state.busy=false; state.error=L().legReason.error;
      state.view='setup'; render(); return;
    }
    state.it = it; state.busy = false;
    if(it.aborted || controller.signal.aborted)state.notice=L().legReason.aborted;
    if (state.day >= it.days.length) state.day = it.days.length-1;
    state.impact = before ? diffText(before, snapshot(it)) : null;
    if (store.saveDraft(plan)) state.savedAt = new Date();
    render();
    if (reveal && state.view==='result' && state.screen===planScreen(plan)) root.scrollIntoView?.({block:'start'});
  }
  const snapshot = it => ({status: it.status, finish: it.days.map(d => d.finish), conflicts: it.conflicts.length, visits: it.summary.visits});
  function diffText(a, b) {
    const Lx = L(), parts = [];
    b.finish.forEach((f, d) => {
      const p = a.finish[d];
      if (p != null && f != null && p !== f) parts.push((b.finish.length > 1 ? Lx.dayN(d + 1) + ' ' : '') + Lx.endChanged(clock(p), clock(f), f - p));
      else if ((p == null) !== (f == null)) parts.push(Lx.endUnknownChanged);
    });
    if (a.status !== b.status) parts.push(Lx.statusChanged(Lx.status[a.status], Lx.status[b.status]));
    if (a.conflicts !== b.conflicts) parts.push(Lx.conflictsChanged(a.conflicts, b.conflicts));
    return parts.length ? parts.join(' · ') : Lx.noImpact;
  }
  function paintProgress() { const el = root.querySelector('[data-progress]'); if (el) el.textContent = L().progress(state.progress); }

  // ---------- helpers ----------
  const nameOf = names => names?.[state.lang] || names?.ko || names?.original || '';
  const placeName = id => nameOf(ctx.info(id)?.names) || L().unknownPlace;
  const refName = ref => ref === 'origin' ? L().returnToOrigin : nameOf(ctx.resolve(ref, state.plan || state.form)?.names) || '';
  const fmtDay = date => new Intl.DateTimeFormat(LOCALE[state.lang], {month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC'})
    .format(new Date(date + 'T12:00:00Z'));
  const at = (abs, dayIndex) => {
    if (abs == null) return L().unknownTime;
    const {day} = toLocal(state.plan.date, abs);
    return clock(abs) + (day > dayIndex ? ' (+' + (day - dayIndex) + ')' : '');
  };
  const money = (v, c) => formatMoney(v, c, state.lang);
  const chips = (label, values, current, onPick, {multi = false, text = v => L()[v]} = {}) =>
    h('div', {class: 'cp-chips', role: 'group', 'aria-label': label}, values.map(v => {
      const on = multi ? current.includes(v) : current === v;
      return h('button', {type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), text: text(v), onclick: () => onPick(v)});
    }));
  const field = (label, control, hint) => h('label', {class: 'cp-field'}, h('span', {class: 'cp-label', text: label}), control,
    hint ? h('small', {class: 'cp-hint', text: hint}) : null);
  const refSelect = (region, noneText, value, onPick, {allowReturn = false, points = state.form.points || {}} = {}) => {
    const sel = h('select', {onchange: e => onPick(e.target.value || null)}, h('option', {value: '', text: noneText}),
      allowReturn ? h('option', {value: 'origin', text: L().returnToOrigin, selected: value === 'origin'}) : null,
      Object.keys(points).length ? h('optgroup', {label: L().customPoints}, Object.entries(points).map(([k, p]) =>
        h('option', {value: 'pt:' + k, text: p.name || L().customPoint, selected: value === 'pt:' + k}))) : null,
      h('optgroup', {label: L().stations}, ctx.anchors(region).map(a => h('option', {value: a.id, text: nameOf(a.names), selected: value === a.id}))),
      h('optgroup', {label: L().registeredPlaces}, ctx.candidates(region).map(i => h('option', {value: 'place:' + i.id, text: nameOf(i.names), selected: value === 'place:' + i.id}))));
    return sel;
  };
  // A point from the host map picker (03-C: the region is passed so the host can centre its map).
  async function askPoint(region = state.form.region) {
    const p = await options.pickPoint?.({region});
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? {lat: p.lat, lng: p.lng, name: String(p.name || '').slice(0, 40)} : null;
  }
  // The visitor's position, asked only when they press the button (never on load).
  function locate() {
    if (options.locate) return Promise.resolve(options.locate({region: state.form.region})).catch(() => null);
    if (options.testMode) return Promise.resolve(state.form.region === 'fukuoka' ? {lat: 33.5862, lng: 130.3762} : {lat: 36.2045, lng: 127.0890});
    if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
    return new Promise(res => navigator.geolocation.getCurrentPosition(p => res({lat: p.coords.latitude, lng: p.coords.longitude}), () => res(null),
      {enableHighAccuracy: false, timeout: 10000, maximumAge: 60000}));
  }
  const reasonText = r => { const W = L().why; return r.code === 'purpose' ? W.purpose(r.themes.map(t => L()[t] || t).join('·')) : r.code === 'near' ? W.near(r.km) : W[r.code] || r.code; };
  const shopName = id => { const s = (options.shops || []).find(x => (x.shop_id || x.id) === id); return s ? nameOf({ko: s.name, ja: s.translations?.ja?.name, en: s.translations?.en?.name}) || s.name : id; };
  const dayOfItem = id => { let d = 0; for (const i of state.plan.items) { if (i.uid === id) return d; if (i.type === 'dayEnd') d++; } return -1; };
  const canLocate = () => !!(options.locate || options.testMode || (typeof navigator !== 'undefined' && navigator.geolocation));
  // 현재 위치 as the start of a recommended course (asked only on this click, kept only in this plan).
  function originHere() {
    state.locating = true; state.error = null; render();
    locate().then(p => {
      state.locating = false;
      if (!p) { state.error = L().locateFailed; render(); return; }
      state.form.points = {...state.form.points, here: {lat: p.lat, lng: p.lng, name: L().hereLabel}}; state.form.origin = 'pt:here'; render();
    });
  }
  const imgOf = i => i?.image ? (/^https:\/\//.test(i.image) ? i.image : (options.assetBase || '') + i.image) : null;
  async function pickPoint(target) {
    const p = await options.pickPoint?.({region: state.form.region});
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
    const key = 'p' + (Object.keys(state.form.points).length + 1);
    state.form.points = {...state.form.points, [key]: {lat: p.lat, lng: p.lng, name: String(p.name || '').slice(0, 40)}};
    state.form[target] = 'pt:' + key;
    render();
  }

  function forecastText() {
    const w = ctx.weather?.(todayIn(ZONES[state.form.region]), state.form.region);
    return w && Number.isFinite(w.tempMin) && Number.isFinite(w.tempMax)
      ? 'Open-Meteo · ' + w.tempMin + '–' + w.tempMax + ' °C' : L().weatherUnknown;
  }
  // purposes: a theme with a single registered place also asks for nature spots, so the result is a course, not one stop.
  function suggest(theme, purposes = null) {
    Object.assign(state.form,{short:null,purposes:purposes ? purposes : theme==='food'?['food','cafe']:[theme],tripType:'day',days:null,start:null,end:null});
    go('recommend');
  }
  const features = createFeatures({h, L, suggest, forecastText, state, ctx, root, mapHost, options, nameOf, render: () => render(), go, startPlan, planScreen,
    resume(p) {
      if (p !== state.plan || p.region !== state.form.region) openPlan(p);
      else { state.view='result'; state.screen=planScreen(p); render(); }
    },
    openPlan: p => openPlan(p), edit: (fn, o) => edit(fn, o), store, chips, field, refSelect, imgOf, visited,
    pickPoint: askPoint, locate, canPick: () => !!options.pickPoint, canLocate,
    resolvePoint: (ref, points) => ctx.resolve(ref, {points})?.point || null,
    resolveNames: (ref, points) => ctx.resolve(ref, {points})?.names || null,
    setRegion: v => setForm({region: v}), money: (v, c) => money(v, c), duration: m => duration(state.lang, m),
    download: (text, name) => download(text, name)});

  // ---------- render ----------
  function render() {
    if (state.roulette.spinning && state.screen==='roulette') return;
    if (state.roulette.spinning) {
      state.roulette.spinId++;
      state.roulette.spinning = false;
    }
    const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    const Lx = L(), screen = state.screen;
    // A plan is shown on the screen of its kind; another feature screen keeps it as the draft.
    const hasPlan = !!state.plan && planScreen(state.plan) === screen && state.view !== 'setup';
    root.classList.toggle('cp-show-result', hasPlan);
    // The green MUSUBU design in every language (PHASE 04-B); the site's Japanese palette only when the
    // host asks for it (options.jaTheme), e.g. to match the rest of a Japanese page after integration.
    root.classList.toggle('cp-theme-ja', state.lang === 'ja' && options.jaTheme === true);
    root.classList.toggle('cp-lang-ja', state.lang === 'ja');
    root.dataset.screen = screen;
    const sideTop = !['recommend','walk','custom'].includes(screen) ? null : screen === 'walk' ? (!hasPlan || state.view === 'setup' ? features.walkForm() : [conditionsBar(), features.walkCard()])
      : screen === 'custom' ? (!hasPlan ? features.customForm() : conditionsBar())
        : !hasPlan || state.view === 'setup' ? setupCard() : conditionsBar();
    state.publicPins=null;
    const generating=hasPlan && state.busy && state.rec && !state.it;
    const body = generating ? h('section',{class:'cp-generating','aria-busy':'true'},
      features.guide('busy',Lx.loading),
      h('div',{class:'cp-live',role:'status'},h('span',{class:'cp-spinner'}),h('span',{'data-progress':'',text:state.progress?Lx.progress(state.progress):Lx.computing})),
      h('button',{class:'cp-ghost',text:Lx.cancel,onclick:()=>state.controller?.abort()}))
      : screen === 'hub' ? features.hub() : screen === 'roulette' ? features.rouletteScreen()
      : screen === 'community' ? features.communityScreen()
        : h('div', {class: 'cp-layout' + (hasPlan ? ' has-plan' : '')},
          h('div', {class: 'cp-side'}, hasPlan ? null : sideTop, hasPlan ? summaryCard() : null, hasPlan ? fixesCard() : null),
          hasPlan ? h('div', {class: 'cp-main'}, tabBar(),
            h('div', {class: 'cp-panels'},
              h('section', {class: 'cp-panel cp-panel-plan' + (state.tab === 'plan' ? ' on' : ''), id: 'cp-p-plan', role: 'tabpanel', 'aria-labelledby': 'cp-t-plan'}, timeline()),
              h('section', {class: 'cp-panel cp-panel-map' + (state.tab === 'map' ? ' on' : ''), id: 'cp-p-map', role: 'tabpanel', 'aria-labelledby': 'cp-t-map'}, mapPanel()),
              h('section', {class: 'cp-panel cp-panel-cost' + (state.tab === 'cost' ? ' on' : ''), id: 'cp-p-cost', role: 'tabpanel', 'aria-labelledby': 'cp-t-cost'}, costPanel()))) : null, hasPlan ? sideTop : null);
    root.replaceChildren(...[
      options.hostHeader ? null : h('header', {class: 'cp-head'},
        h('div', {class: 'cp-head-l'}, h('span', {class: 'cp-brand', text: 'MUSUBU'}),
          h('h1', {text: state.lang==='en'?'Plan a trip course':Lx.title})),
        h('div', {class: 'cp-head-r'}, features.profile(),
          h('button', {type: 'button', class: 'cp-ghost', 'aria-haspopup': 'dialog', onclick: () => { state.dialog = true; render(); },
            text: Lx.myCourses + (store.list().length ? ' ' + store.list().length : '')}),
          // PHASE 04-C: on the live site the page's own language menu is the only one (languageSwitch: false).
          options.languageSwitch === false ? null : h('div', {class: 'cp-langs', role: 'group', 'aria-label': Lx.language}, LANGS.map(l => h('button', {type: 'button', lang: l,
            class: l === state.lang ? 'on' : '', 'aria-pressed': String(l === state.lang), text: {ko: '한국어', ja: '日本語', en: 'EN'}[l],
            onclick: () => { state.lang = l; options.onLanguage?.(l); render(); }}))))),
      options.banner !== false ? h('p', {class: 'cp-dev', text: Lx.devBanner + (options.snapshot ? ' · ' + (typeof options.snapshot === 'string' ? Lx.snapshotAt(options.snapshot) : Lx.snapshotNote) : '')}) : null,
      options.testMode ? h('p', {class: 'cp-test', text: Lx.testMode}) : null,
      screen !== 'hub' ? features.bar(screen) : null,
      state.error ? h('p', {class: 'cp-error', role: 'alert', text: state.error}) : null,
      body,
      state.impact ? h('div', {class: 'cp-toast', role: 'status'}, h('span', {text: state.impact}),
        h('button', {type: 'button', class: 'cp-x', 'aria-label': Lx.close, text: '×', onclick: () => { state.impact = null; render(); }})) : null,
      state.dialog ? coursesDialog() : null,
      state.detail ? features.detailDialog() : null
    ].filter(Boolean));
    if (typeof window !== 'undefined') window.scrollTo(0, scrollY);
    syncMap();
    if (state.dialog || state.detail) root.querySelector('.cp-dialog [data-autofocus]')?.focus();
    options.onScreen?.();
  }

  // ---------- A. conditions ----------
  function setupCard() {
    const f = state.form, Lx = L(), cands = ctx.candidates(f.region).filter(i=>!i.outOfArea);
    function setStart(start,date) {
      if(parseClock(start)==null)return;
      const span=f.short || (f.tripType==='half'?240:f.tripType==='custom'?null:540);
      setForm({start,date,end:span?clock(parseClock(start)+span):f.end});
    }
    const multiDay = f.tripType === '1n2d' || f.tripType === '2n3d' || (f.tripType === 'custom' && f.days > 1);
    const type = TRIP_TYPES[f.tripType] || TRIP_TYPES.day;
    const pickBtn = target => options.pickPoint ? h('button', {type: 'button', class: 'cp-link', text: Lx.pickOnMap, onclick: () => pickPoint(target)}) : null;
    return h('section', {class: 'cp-card cp-setup', 'aria-labelledby': 'cp-setup-h'},
      features.guide('recommend'),
      h('h2', {id: 'cp-setup-h', class: 'cp-sr', text: Lx.conditions}),
      features.step(1, Lx.period,
        chips(Lx.period, ['day','1n2d','2n3d','custom',30,60,120,'half'], f.short || f.tripType, v => {
          const short=typeof v==='number'?v:null;
          setForm({short,tripType:short?'custom':v,start:null,end:short?clock(540+short):null,days:short?1:v==='custom'?(f.days||1):null});
        },{text:v=>typeof v==='number'?duration(state.lang,v):Lx[v]}),
        f.tripType==='custom' && !f.short ? field(Lx.daysCount,h('input',{type:'number',min:1,max:5,value:f.days||1,onchange:e=>{f.days=Number(e.target.value);}})):null),
      features.step(2,Lx.purposes,chips(Lx.purposes,[...PURPOSES.slice(0,5),'all'],f.purposes.length?f.purposes:['all'],
        v=>setForm({purposes:v==='all'?[]:f.purposes.includes(v)?f.purposes.filter(x=>x!==v):[...f.purposes,v]}),{multi:true})),
      features.step(3,Lx.mode,chips(Lx.mode,['transit','walk','car','bike'].filter(m=>modesFor(f.region).includes(m)),f.mode,v=>setForm({mode:v}),{text:v=>MODE_ICON[v]+' '+Lx[v]})),
      h('div',{class:'cp-more'},
        h('div',{class:'cp-row2 cp-depart'},
        h('div',{},
        field(Lx.origin,refSelect(f.region,Lx.none,f.origin,v=>setForm({origin:v}))),pickBtn('origin'),
        canLocate()?h('button',{type:'button',class:'cp-ghost',disabled:state.locating,onclick:originHere},state.locating?Lx.locating:[placePin(),Lx.walkFromHere]):null),
        h('div',{},
        field(Lx.start,h('input',{type:'time',value:f.start||type.start,onchange:e=>setStart(e.target.value,f.date)})),
        h('button',{class:'cp-ghost',type:'button',text:Lx.now,onclick:()=>{
          const now=new Date(), start=new Intl.DateTimeFormat('en-GB',{timeZone:ZONES[f.region],hour:'2-digit',minute:'2-digit'}).format(now);
          setStart(start,todayIn(ZONES[f.region]));
        }}))),
        h('details',{class:'cp-extras',open:f.expanded||!!f.must.length,ontoggle:e=>{if(e.target.isConnected) f.expanded=e.target.open;}},
        h('summary',{text:Lx.moreConditions}),
      field(Lx.region, chips(Lx.region, ['fukuoka', 'nonsan'], f.region, v => setForm({region: v})),
        Lx.placesInRegion(cands.length)),
        h('div',{class:'cp-row2'},
        field(Lx.date,h('input',{type:'date',value:f.date,onchange:e=>{f.date=e.target.value;}})),
        field(Lx.end,h('input',{type:'time',value:f.end||type.end,readonly:!!f.short,onchange:e=>{f.end=e.target.value;}}))),
        h('input',{type:'search',placeholder:Lx.searchPlaces,'aria-label':Lx.searchPlaces,oninput:e=>{
          const select=root.querySelector('.cp-depart select');
          for(const opt of select.options) opt.hidden=!!opt.value&&!opt.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase());
          select.size=e.target.value?4:1;
        }}),
        chips(Lx.purposes,PURPOSES.slice(5),f.purposes,v=>setForm({purposes:f.purposes.includes(v)?f.purposes.filter(x=>x!==v):[...f.purposes,v]}),{multi:true}),
        field(Lx.courseStyle, chips(Lx.courseStyle, Object.keys(STYLES), f.style || 'balanced', v => setForm({style: v}), {text: v => Lx.style[v]})),
        field(Lx.destination, h('div', {class: 'cp-inline'}, refSelect(f.region, Lx.noneEnd, f.destination, v => { f.destination = v; render(); }, {allowReturn: true}), pickBtn('destination'))),
        multiDay ? field(Lx.lodging, h('div', {class: 'cp-inline'}, refSelect(f.region, Lx.noneLodging, f.lodging, v => { f.lodging = v; render(); }), pickBtn('lodging')),
          f.lodging ? null : Lx.lodgingHint) : null,
        field(Lx.intensity, chips(Lx.intensity, ['relaxed', 'normal', 'packed'], f.intensity, v => setForm({intensity: v}))),
        cands.length ? h('fieldset', {class: 'cp-must'}, h('legend', {text: Lx.must}), cands.map(i => h('label', {class: 'cp-check'},
          h('input', {type: 'checkbox', checked: f.must.includes(i.id), onchange: e => {
            f.must = e.target.checked ? [...f.must, i.id] : f.must.filter(x => x !== i.id); }}), h('span', {text: nameOf(i.names)})))) : null,
        h('div', {class: 'cp-row3'},
          field(Lx.adults, h('input', {type: 'number', min: 1, max: 20, value: f.adults, onchange: e => { f.adults = Math.max(1, Number(e.target.value) || 1); }})),
          field(Lx.children, h('input', {type: 'number', min: 0, max: 20, value: f.children, onchange: e => { f.children = Math.max(0, Number(e.target.value) || 0); }})),
          field(Lx.entranceMax, h('input', {type: 'number', min: 0, step: 1000, value: f.entranceMax ?? '', placeholder: Lx.noLimit,
            onchange: e => { f.entranceMax = e.target.value === '' ? null : Number(e.target.value); }}))),
        f.region === 'nonsan' ? h('p', {class: 'cp-hint', text: Lx.bikeOnly}) : null)),
      h('div', {class: 'cp-actions'},
        h('button', {type: 'button', class: 'cp-primary', onclick: create, text: Lx.create}),
        state.plan?.region === f.region && planScreen(state.plan) === 'recommend' ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.cancel, onclick: () => { state.view = 'result'; render(); }}) : null));
  }
  function conditionsBar() {
    const Lx = L(), p = state.plan, o = p.options || {};
    const bits = [Lx[p.region], fmtDay(p.date) + (p.days.length > 1 ? ' · ' + Lx.daysN(p.days.length) : ''), MODE_ICON[p.mode] + ' ' + Lx[p.mode],
      o.style && o.style !== 'balanced' ? Lx.style[o.style] : null].filter(Boolean);
    if (p.kind === 'walk' && o.walk) bits.push(Lx.minutesN(o.walk.minutes), Lx.kmN(o.walk.km));
    const mine = p.kind === 'custom' ? null : h('button', {type: 'button', class: 'cp-link', text: '✏️ ' + Lx.editAsMine, onclick: asMine});
    // The summary strip and the day heading already say region, date and mode; repeat them only when those are hidden.
    const line = state.editing || !p.items.some(i => i.type === 'visit') ? h('p', {text: bits.join(' · ')}) : null;
    if (p.kind === 'custom') return h('section', {class: 'cp-bar'}, line,
      p.from?.type === 'community' ? h('span', {class: 'cp-tag', text: L().feat.community.title}) : null,
      h('button', {type: 'button', class: 'cp-link', text: Lx.shareExport, onclick: () => {
        // Sharing starts from a saved course (the share box reads the saved copy).
        if (!store.load(p.id)) { state.notice = Lx.needSave; state.error = null; render(); root.querySelector('.cp-save-row input')?.focus(); return; }
        state.share = {id: p.id, title: p.name || '', desc: ''}; go('community'); }}));
    if (p.kind === 'walk') return h('section', {class: 'cp-bar'}, h('p', {text: bits.join(' · ')}),
      h('button', {type: 'button', class: 'cp-link', text: Lx.changeConditions, onclick: () => { state.view = 'setup'; render(); }}), mine);
    return h('section', {class: 'cp-bar'}, line, mine,
      state.rec ? h('button',{type:'button',class:'cp-ghost cp-alternative',disabled:state.busy,text:Lx.another,onclick:()=>create(true)}):null,
      h('button', {type: 'button', class: 'cp-link', text: Lx.changeConditions, onclick: () => {
        // The form starts from this plan's conditions.
        Object.assign(state.form, {short:null,exclude:[],tripType: Object.hasOwn(TRIP_TYPES,o.tripType) ? o.tripType : 'custom', days:p.days.length,
          start:p.days[0].start,end:p.days[0].end,intensity:o.intensity||'normal',entranceMax:o.entranceMax??null,
          region: p.region, date: p.date, mode: p.mode, origin: p.origin, destination: p.destination,
          lodging: p.lodging, points: {...(p.points || {})}, style: o.style || 'balanced', must: [...(o.must || [])],
          purposes: [...(o.purposes || [])], adults: p.party?.adults || 1, children: p.party?.children || 0});
        state.view = 'setup'; render(); }}));
  }

  // ---------- B. result summary ----------
  function summaryCard() {
    const Lx = L(), it = state.it, plan = state.plan;
    const status = state.busy ? 'busy' : it?.status || 'draft';
    const visits = it ? it.days.flatMap(d => d.entries.filter(e => e.type === 'visit')) : [];
    const cover = visits.find(e=>imgOf(e.info));
    const pending = it?.legs.some(l => l.leg?.reason === 'engine_pending');
    const otherUnknown = it ? [...new Set(it.legs.filter(l => !l.leg?.available && l.leg?.reason && l.leg.reason !== 'engine_pending').map(l => l.leg.reason))] : [];
    const b = it ? computeBudget(it, {party: plan.party}) : null;
    const span = it?.summary.spanMinutes, move = it?.summary.moveMinutes;
    const start = it ? (it.days[0].entries.find(e => e.start != null)?.start ?? null) : null;
    const name = h('input', {type: 'text', maxlength: 60, class: 'cp-name', 'aria-label': Lx.name, placeholder: Lx.namePlaceholder, value: plan.name || '', oninput:e=>{plan.name=e.target.value;}});
    return h('section', {class: 'cp-card cp-summary cp-s-' + status, 'aria-live': 'polite', 'aria-busy': String(state.busy)},

      visits.length && !state.editing ? h('div',{class:'cp-cover'},
        cover ? h('img',{src:imgOf(cover.info),alt:'',onerror:e=>e.target.remove()}) : null,
        h('h2',{text:plan.name || Lx[plan.region]+' · '+(plan.kind==='walk'?Lx.walkSummary:plan.kind==='custom'?Lx.menu.custom.title:Lx.resultTitle)})) : null,
      visits.length && !state.editing ? h('div',{class:'cp-facts-strip'},
        [Lx.daysN(plan.days.length),Lx.stopsN(visits.length),Lx[plan.mode]].map(text=>h('b',{text}))) : null,
      h('div', {class: 'cp-status-row'},
        h('span', {class: 'cp-status-chip cp-st-' + status}, h('span', {class: 'cp-st-icon', 'aria-hidden': 'true', text: state.busy ? '…' : STATUS_ICON[status]}),
          h('span', {text: state.busy ? Lx.computing : Lx.status[status]})),
        state.busy ? h('span', {class: 'cp-small', 'data-progress': '', text: Lx.progress(state.progress)}) : null,
        state.busy ? h('button', {type: 'button', class: 'cp-link', text: Lx.cancel, onclick: () => state.controller?.abort()}) : null),
      h('details',{class:'cp-breakdown'},h('summary',{text:Lx.detail}),
      h('p', {class: 'cp-status-help', text: state.busy ? '' : Lx.statusHelp[status]}),
      it && visits.length ? h('dl', {class: 'cp-stats'},
        stat(Lx.statPlaces, String(visits.length)),
        stat(Lx.statSpan, span == null ? Lx.unknownShort : duration(state.lang, span)),
        stat(Lx.statMove, move == null ? Lx.unknownShort : duration(state.lang, move)),
        stat(Lx.statCost, !b.complete&&!Object.values(b.totals).some(Boolean) ? Lx.unknownShort : b.complete ? Object.entries(b.totals).map(([c, v]) => money(v, c)).join(' + ')
          : Lx.atLeast(Object.entries(b.totals).map(([c, v]) => money(v, c)).join(' + ')))) : null,
      it && visits.length ? h('p',{class:'cp-small',text:Lx.stay+' · '+duration(state.lang,it.summary.stayMinutes)}):null,
      it && start != null ? h('p', {class: 'cp-small', text: Lx.startEnd(at(start, 0), it.days.at(-1).finish == null ? Lx.unknownTime : at(it.days.at(-1).finish, it.days.length - 1))}) : null,
      pending ? h('p', {class: 'cp-note', text: Lx.engineNote}) : null,
      otherUnknown.length ? h('p', {class: 'cp-note', text: Lx.legsUnknown([...new Set(otherUnknown.map(r => Lx.legReason[r] || Lx.legReason.error))].join(', '))}) : null,
      state.rec?.short ? h('p', {class: 'cp-note', text: Lx.short(state.rec.short)}) : null,
      ),
      it && !visits.length ? (plan.kind === 'custom'
        ? h('div', {class: 'cp-note cp-empty-plan'}, h('span', {text: Lx.emptyPlanHint}),
          h('button', {type: 'button', class: 'cp-primary', text: '🔎 ' + Lx.searchPlaces, onclick: () => {
            state.editing = true; state.searchOpen=true; state.tab = 'plan'; render(); const el = root.querySelector('.cp-search input'); el?.scrollIntoView?.({block: 'center'}); el?.focus(); }}))
        : h('p', {class: 'cp-note', text: Lx.noVisits})) : null,
      plan.kind==='walk' && visits.length ? h('div',{class:'cp-result-links'},['map','plan'].map(tab=>h('button',{type:'button',class:'cp-ghost',
        text:tab==='map'?Lx.walkPreviewMap:Lx.editCourse,onclick:()=>{
          state.tab=tab; if(tab==='plan') state.editing=true;
          render(); root.querySelector('.cp-main')?.scrollIntoView({block:'start'});
        }}))) : null,
      plan.kind==='custom' && state.editing ? h('div',{class:'cp-plan-meta'},
        field(Lx.name,name),
        field(Lx.notes,h('textarea',{class:'cp-textarea',maxlength:400,rows:2,oninput:e=>{plan.notes=e.target.value;}},plan.notes||'')),
        h('details',{class:'cp-extras'},h('summary',{text:Lx.moreConditions}),
        field(Lx.date,h('input',{type:'date',value:plan.date,onchange:e=>{if(e.target.value)edit(p=>({...p,date:e.target.value}));}})),
        field(Lx.origin,refSelect(plan.region,Lx.none,plan.origin,origin=>edit(p=>({...p,origin})),{points:plan.points})),
        chips(Lx.mode,modesFor(plan.region),plan.mode,mode=>edit(p=>({...p,mode}))))) :
        plan.notes?h('p',{text:plan.notes}):null,
      plan.kind==='custom' && !state.editing ? null : h('div', {class: 'cp-save-row'}, plan.kind==='custom' && state.editing ? null : name,
        h('button', {type: 'button', text: Lx.save, onclick: () => {
          try { const mem = state.plan; state.plan = store.save({...mem, name: name.value});
            // The current-location start is not stored (storage.js); this session keeps using it.
            if (mem.points?.here) state.plan = {...state.plan, points: {...state.plan.points, here: mem.points.here}, origin: mem.origin, destination: mem.destination};
            state.notice = Lx.savedOk; state.error = null; state.impact=null; }
          catch (e) { state.error = Lx.errors[e.message] || e.message; }
          render(); }})),
      h('p', {class: 'cp-small cp-autosave', text: [state.notice, state.savedAt ? Lx.autosaved(clock(state.savedAt.getHours() * 60 + state.savedAt.getMinutes())) : null].filter(Boolean).join(' · ')}));
  }
  const stat = (label, value) => h('div', {}, h('dt', {text: label}), h('dd', {text: value}));
  const visitNumber = uid => { let n = 0; for (const d of state.it?.days || []) for (const e of d.entries) if (e.type === 'visit') { n++; if (e.uid === uid) return n; } return n; };

  // ---------- issues and fixes ----------
  function fixesCard() {
    const Lx = L(), it = state.it;
    if (!it || state.busy) return null;
    const ignore = ['stayEstimate', 'duplicate'];
    const issues = [...it.conflicts.map(c => ({...c, hard: true})), ...it.warnings.filter(w => !ignore.includes(w.type))];
    const est = it.warnings.filter(w => w.type === 'stayEstimate').length;
    if (!issues.length && !est) return h('section', {class: 'cp-card cp-fixes cp-ok-card'}, h('p', {text: '✓ ' + Lx.noConflicts}),
      state.preview ? previewBox() : null);
    const fixes = suggestFixes(it, ctx);
    const forIssue = c => fixes.filter(f => f.target === c || (f.target.type === c.type && f.target.day === c.day && (f.target.item === c.item || c.type === 'overrun')));
    const describe = c => [it.days.length > 1 ? Lx.dayN(c.day + 1) : null, c.place ? placeName(c.place) : null,
      (Lx.issue[c.type] || c.type) + (c.type === 'overrun' ? ' (' + duration(state.lang, c.minutes) + ')' : '')].filter(Boolean).join(' · ');
    return h('details', {open: !!it.conflicts.length || !!state.preview, class: 'cp-card cp-fixes', 'aria-labelledby': 'cp-fix-h'}, h('summary', {id: 'cp-fix-h', text: Lx.conflicts + ' ' + issues.length}),
      h('ul', {class: 'cp-issue-list'}, issues.map(c => {
        const own = forIssue(c).slice(0, 4);
        return h('li', {class: c.hard ? 'hard' : 'soft'}, h('p', {}, h('span', {class: 'cp-issue-icon', 'aria-hidden': 'true', text: c.hard ? '!' : 'i'}), describe(c)),
          own.length ? h('div', {class: 'cp-fix-btns'}, own.map(f => h('button', {type: 'button', class: 'cp-fix', text: fixLabel(f),
            onclick: () => f.manual ? openSetupFor(f.type) : runPreview(f)}))) : null);
      }), est ? h('li', {class: 'soft'}, h('p', {}, h('span', {class: 'cp-issue-icon', 'aria-hidden': 'true', text: 'i'}), Lx.stayEstimates(est))) : null),
      state.preview ? previewBox() : null);
  }
  const fixLabel = f => { const F = L().fix; const v = F[f.type]; return typeof v === 'function' ? v(f.place ? placeName(f.place) : f.day != null ? L().dayN(f.day + 1) : f.minutes ?? f.mode, f) : v || f.type; };
  function openSetupFor() { state.view = 'setup'; render(); root.querySelector('.cp-extras')?.setAttribute('open', ''); root.querySelector('.cp-setup')?.scrollIntoView({block: 'start'}); }
  async function runPreview(fix) {
    state.preview = {fix, loading: true}; state.consent = false; render();
    const result = await previewFix(fix, state.it, ctx, adapter);
    if (state.preview?.fix !== fix) return;
    state.preview = {fix, result}; render();
    root.querySelector('.cp-preview')?.scrollIntoView?.({block: 'nearest'});
  }
  // 순서 최적화 제안 (my own course): shown as a before/after preview; applied only when the visitor accepts.
  const reorderFix = () => ({id: 'reorder', type: 'reorder', target: {type: 'reorder', day: 0}, apply: p => reorderPlan(p, ctx)});
  function previewBox() {
    const Lx = L(), {fix, result, loading} = state.preview;
    if (loading) return h('div', {class: 'cp-preview', role: 'status', text: Lx.computing});
    if (!result.ok) return h('div', {class: 'cp-preview', role: 'alert', text: Lx.errors[result.error] || Lx.fixFailed});
    const row = (label, a, b) => h('tr', {}, h('th', {scope: 'row', text: label}), h('td', {text: a}), h('td', {text: b}));
    const fin = f => f.map(x => x ?? Lx.unknownTime).join(' / ');
    return h('div', {class: 'cp-preview', role: 'region', 'aria-label': Lx.beforeAfter},
      h('h3', {text: fixLabel(fix)}),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}), h('th', {scope: 'col', text: Lx.before}), h('th', {scope: 'col', text: Lx.after}))),
        h('tbody', {}, row(Lx.statusLabel, Lx.status[result.before.status], Lx.status[result.after.status]),
          row(Lx.finish, fin(result.before.finish), fin(result.after.finish)),
          row(Lx.conflictsLabel, String(result.before.conflicts), String(result.after.conflicts)),
          row(Lx.statPlaces, String(result.before.visits), String(result.after.visits)))),
      result.removed.length ? h('p', {class: 'cp-small', text: Lx.removedList(result.removed.map(placeName).join(', '))}) : null,
      result.added.length ? h('p', {class: 'cp-small', text: Lx.addedList(result.added.map(placeName).join(', '))}) : null,
      h('p', {class: 'cp-small', text: Lx.fixReason[fix.type] || ''}),
      fix.needsConsent ? h('label', {class: 'cp-check cp-consent'}, h('input', {type: 'checkbox', checked: state.consent,
        onchange: e => { state.consent = e.target.checked; render(); }}), h('span', {text: Lx.mustConsent})) : null,
      h('div', {class: 'cp-actions'},
        h('button', {type: 'button', class: 'cp-primary', disabled: fix.needsConsent && !state.consent ? true : null, text: Lx.apply, onclick: () => {
          const plan = result.plan; state.preview = null;
          if (fix.needsConsent && plan.options?.must) plan.options = {...plan.options, must: plan.options.must.filter(id => !result.removed.includes(id))};
          update(plan, {impact: true}); }}),
        h('button', {type: 'button', class: 'cp-ghost', text: Lx.cancel, onclick: () => { state.preview = null; render(); }})));
  }

  // ---------- tabs ----------
  function tabBar() {
    const Lx = L(), tabs = ['plan', 'map', 'cost'];
    return h('div', {class: 'cp-tabs', role: 'tablist', 'aria-label': Lx.views, onkeydown: e => {
      const k = tabs.indexOf(state.tab), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault(); state.tab = tabs[(k + d + tabs.length) % tabs.length]; render(); root.querySelector('#cp-t-' + state.tab)?.focus();
    }}, tabs.map(t => h('button', {type: 'button', role: 'tab', id: 'cp-t-' + t, 'aria-controls': 'cp-p-' + t, 'aria-selected': String(state.tab === t),
      tabindex: state.tab === t ? '0' : '-1', class: state.tab === t ? 'on' : '', text: Lx.tab[t], onclick: () => { state.tab = t; render(); }})));
  }

  // ---------- D. timeline ----------
  function timeline() {
    const Lx = L(), it = state.it, plan = state.plan;
    if (!it) return h('p', {class: 'cp-empty', text: Lx.computing});
    const day = it.days[state.day] || it.days[0];
    const editBtn = h('button', {type: 'button', class: 'cp-toggle' + (state.editing ? ' on' : ''), 'aria-pressed': String(state.editing),
      text: state.editing ? Lx.doneEditing : Lx.editCourse, onclick: () => { state.editing = !state.editing; render(); }});
    return [
      h('div', {class: 'cp-tl-head'},
        it.days.length > 1 || plan.kind==='custom' ? h('div', {class: 'cp-days', role: 'group', 'aria-label': Lx.days}, it.days.map(d => h('button', {type: 'button',
          class: d.index === day.index ? 'on' : '', 'aria-pressed': String(d.index === day.index), onclick: () => { state.day = d.index; render(); }},
          h('b', {text: 'DAY '+(d.index+1)}), h('small', {text: fmtDay(d.date) + ' · ' + Lx.dayStops(d.entries.filter(e => e.type === 'visit').length)})))) : h('h2', {class: 'cp-tl-title', text: fmtDay(day.date)}),
        plan.kind==='custom' && state.editing && plan.days.length<5 ? h('button',{type:'button',class:'cp-ghost cp-new-day',text:'+ '+Lx.anotherDay,onclick:()=>{
          state.day=plan.days.length; state.editing=true;
          edit(p=>({...p,days:[...p.days,{start:'09:00',end:'18:00'}],items:[...p.items,{type:'dayEnd',uid:uid()}]}));
        }}) : null,
        plan.kind==='custom' && plan.days.length>1 && state.editing ? h('button',{type:'button',class:'cp-ghost cp-delete-day',
          text:'DAY '+(day.index+1)+' · '+Lx.delete,onclick:()=>{
            const groups=itemsByDay(plan);
            if(groups[day.index].length && !confirm(Lx.removePopulated))return;
            groups.splice(day.index,1);
            state.day=Math.min(day.index,groups.length-1);
            state.selected=null;
            edit(p=>({...p,days:p.days.filter((_,n)=>n!==day.index),
              items:groups.flatMap((group,i)=>i?[{type:'dayEnd',uid:uid()},...group]:group)}));
          }}):null,
        h('div', {class: 'cp-inline'}, plan.kind === 'custom' && state.editing ? h('button', {type: 'button', class: 'cp-ghost cp-add-spot', text: '+ ' + Lx.addSpot, onclick: () => {
          state.editing = true; state.searchOpen=true; render(); const el = root.querySelector('.cp-search input'); el?.scrollIntoView?.({block: 'center'}); el?.focus(); }}) : null, editBtn)),
      dayHeader(day),
      h('ol', {class: 'cp-timeline'}, dayRows(day)),
      state.editing ? addRow(day) : null,
      state.editing ? h('details',{class:'cp-place-search',open:state.searchOpen??!day.entries.length,
        ontoggle:e=>{if(e.target.isConnected)state.searchOpen=e.target.open;}},
        h('summary',{text:'+ '+Lx.addSpot}),features.searchPanel(day)) : null,
      h('div', {class: 'cp-tl-foot'},
        state.editing ? (plan.kind === 'custom'
          ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.optimize, onclick: () => runPreview(reorderFix())})
          : h('button', {type: 'button', class: 'cp-ghost', text: Lx.reorder, onclick: () => edit(p => reorderPlan(p, ctx))})) : null,
        h('button', {type: 'button', class: 'cp-ghost', text: Lx.recalc, onclick: () => { adapter.invalidate(); update(plan); }}))];
  }
  function dayHeader(day) {
    const Lx = L(), ds = state.plan.days[day.index], w = day.weather;
    return h('div', {class: 'cp-day-info'},
      state.editing ? h('div', {class: 'cp-inline'},
        h('input', {type: 'time', value: ds.start, 'aria-label': Lx.start, onchange: ev => edit(p => setDayTimes(p, day.index, ev.target.value, ds.end))}),
        h('span', {text: '–'}),
        h('input', {type: 'time', value: ds.end, 'aria-label': Lx.end, onchange: ev => edit(p => setDayTimes(p, day.index, ds.start, ev.target.value))}))
        : day.overrun ? h('span', {class: 'cp-pill', text: ds.start + '–' + ds.end}) : null,
      w ? h('span', {class: 'cp-pill cp-weather' + (w.outdoorRisk ? ' risk' : ''), title: Lx.weatherBasis},
        (w.storm ? '⛈ ' : w.rainy ? '☔ ' : w.windy ? '💨 ' : '') + Lx.weatherLine(w.rainChanceMax, w.windMax, w.tempMin, w.tempMax)) :
        options.weather && state.editing ? h('span', {class: 'cp-pill', text: Lx.weatherUnknown}) : null,
      day.overrun ? h('span', {class: 'cp-pill bad', text: Lx.overrunBy(duration(state.lang, day.overrun))}) : null);
  }
  function dayRows(day) {
    const Lx = L(), it = state.it, rows = [];
    const sp = day.startPoint;
    rows.push(h('li', {class: 'cp-end-row'}, h('span', {class: 'cp-end-dot', 'aria-hidden': 'true'}),
      h('span', {}, h('b', {text: sp ? nameOf(sp.names) : day.index === 0 ? Lx.originUnset : Lx.dayStartUnset}),
        h('small', {text: ' ' + (day.index === 0 ? Lx.departure : day.assumedStart ? Lx.assumedStart : Lx.departure) + ' ' + clock(day.start)}))));
    const legFor = e => it.legs.find(l => l.day === day.index && l.item === e.uid);
    for (const e of day.entries) {
      if (e.type === 'visit') { const l = legFor(e); if (l) rows.push(legRow(l)); rows.push(visitRow(e, day)); }
      else rows.push(pauseRow(e, day));
    }
    if (!day.entries.length) rows.push(h('li', {class: 'cp-empty-day', text: Lx.emptyDay}));
    if (day.endLeg) rows.push(legRow(day.endLeg));
    rows.push(h('li', {class: 'cp-end-row'}, h('span', {class: 'cp-end-dot end', 'aria-hidden': 'true'}),
      h('span', {}, h('b', {text: day.endTarget ? nameOf(day.endTarget.names) : Lx.endAtLast}),
        h('small', {text: ' ' + Lx.arrival + ' ' + (day.finish == null ? Lx.unknownTime : at(day.finish, day.index))}))));
    return rows;
  }
  function legRow(rec) {
    const Lx = L(), leg = rec.leg, st = rec.issue === 'departBeforeReady' ? 'needs_refresh' : leg.status;
    const known = rec.arrive != null && rec.depart != null;
    const parts = known ? [duration(state.lang, rec.arrive - rec.depart)] : [Lx.legShort[st] || Lx.legShort.unknown];
    if (rec.wait > 0) parts.push(Lx.waitDepart(duration(state.lang, rec.wait)));
    // First boarding time and fare from the route engine (PR #70 CourseLeg), local time of the region.
    const board = Date.parse(leg.boardAt || '');
    if (Number.isFinite(board)) parts.push(Lx.boardAtL(new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute: '2-digit', hour12: false,
      timeZone: ZONES[state.plan.region] || ZONES.nonsan}).format(board)));
    if (leg.transfers) parts.push(Lx.transfers(leg.transfers));
    if (leg.fare && Number.isFinite(leg.fare.amount)) parts.push(Lx.fareL(money(leg.fare.amount, leg.fare.currency) +
      (Number.isFinite(leg.fare.child) ? ' · ' + Lx.childFare(money(leg.fare.child, leg.fare.currency)) : '')));
    if (rec.issue) parts.push(Lx.issue[rec.issue]);
    if (known && leg.status !== 'verified') parts.push(Lx.legBasis[st] || '');
    return h('li', {class: 'cp-leg cp-leg-' + st + (known ? '' : ' unknown')},
      h('span', {class: 'cp-leg-icon', 'aria-hidden': 'true', text: MODE_ICON[state.plan.mode] || '→'}),
      h('span', {class: 'cp-leg-text', text: [Lx[state.plan.mode],...parts].filter(Boolean).join(' · ')}),
      leg.source?.mock ? h('em', {class: 'cp-mock', text: Lx.testData}) : null);
  }
  // Pointer capture keeps the handle usable on touch screens. Drop only on the current day's visits.
  function dragHandle(id) {
    let target = null;
    const clear = () => { target?.classList.remove('cp-drop'); target = null; };
    return h('button',{type:'button',class:'cp-grip',text:'☰',title:L().drag,'aria-label':L().drag,
      onpointerdown:ev=>{ if (ev.button===0) ev.currentTarget.setPointerCapture(ev.pointerId); },
      onpointermove:ev=>{
        if (!ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
        clear();
        const row = document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.cp-visit');
        if (row && root.contains(row) && row.dataset.uid!==id) {
          target=row;
          row.classList.add('cp-drop');
        }
      },
      onlostpointercapture:clear, onpointercancel:clear,
      onpointerup:()=>{
        const index = state.plan.items.findIndex(i=>i.uid===target?.dataset.uid);
        clear();
        if (index>=0) edit(p=>moveItem(p,id,index));
      },
      onclick:ev=>{if (ev.detail===0) {state.selected=id;state.open.add(id);render();root.querySelector('.cp-visit.sel .cp-tools button')?.focus();}}
    });
  }
  function visitRow(e, day) {
    const Lx = L(), i = e.info, open = state.open.has(e.uid), sel = state.selected === e.uid, n = visitNumber(e.uid);
    const bad = e.issue && ['holiday', 'closed', 'lastEntry', 'closesDuring'].includes(e.issue);
    const advice = weatherAdvice({...day, entries: [e]});
    const toggle = () => { state.open.has(e.uid) ? state.open.delete(e.uid) : state.open.add(e.uid); state.selected = e.uid; render(); };
    const fee = i.fee.status === 'free' ? Lx.free : i.fee.status === 'paid' ? money(i.fee.amount, i.fee.currency)
      : i.fee.status === 'conflict' ? Lx.conflictFee : Lx.feeUnknownShort;
    const img = imgOf(i), why = unpackReasons(state.plan.why?.[i.id] || []);
    const cautions = why.caution.filter(r => r.code !== 'userRegistered');
    return h('li', {class: 'cp-visit' + (bad ? ' bad' : '') + (sel ? ' sel' : ''), 'data-uid': e.uid},
      state.editing ? dragHandle(e.uid) : null,
      h('button', {type: 'button', class: 'cp-visit-head', 'aria-expanded': String(open), onclick: toggle},
        h('span', {class: 'cp-num', text: String(n)}),
        img ? h('img', {src: img, alt: '', loading: 'lazy', class: 'cp-thumb', onerror: ev => ev.target.remove()}) : h('span', {class: 'cp-thumb cp-thumb-none', 'aria-hidden': 'true'}),
        h('span', {class: 'cp-visit-main'},
          h('span', {class: 'cp-visit-time' + (e.start == null ? ' none' : ''), text: e.start == null ? Lx.unknownTime : at(e.start, day.index) + '–' + at(e.end, day.index)}),
          h('span', {class: 'cp-visit-name', text: nameOf(i.names)}),
          e.requested ? h('small',{text:Lx.visitAt+' '+e.requested}) : null,
          h('span', {class: 'cp-tags'},
            h('span', {class: 'cp-tag', text: ['user', 'official', 'sourced'].includes(e.stay.basis) ? duration(state.lang, e.stay.minutes) : Lx.aboutTime(duration(state.lang, e.stay.minutes))}),
            features.categoryTag(i),
            e.issue ? h('span', {class: 'cp-tag ' + (bad ? 'bad' : 'warn'), text: Lx.issue[e.issue]}) : null,
            advice.length ? h('span', {class: 'cp-tag warn', text: Lx.advice[advice[0].type]}) : null,
            why.why.slice(0, 2).map(r => h('span', {class: 'cp-tag why', text: '★ ' + reasonText(r)})),
            e.wait > 0 ? h('span', {class: 'cp-tag', text: Lx.waitOpen(duration(state.lang, e.wait))}) : null)),
        h('span', {class: 'cp-chev', 'aria-hidden': 'true', text: open ? '▴' : '▾'})),
      open ? h('div', {class: 'cp-visit-body'},
        h('dl', {class: 'cp-facts'},
          fact(Lx.stay, duration(state.lang, e.stay.minutes) + ' · ' + Lx.stayBasis[e.stay.basis]),
          e.stay.note ? fact('', nameOf(e.stay.note)) : null,
          fact(Lx.hours, hoursText(e)),
          e.solar ? fact(Lx.sun, Lx.sunTimes(e.solar.sunrise.slice(11), e.solar.sunset.slice(11))) : null,
          typeof i.outdoor === 'boolean' ? fact(Lx.themesL, i.outdoor ? Lx.outdoor : Lx.indoor) : null,
          fact(Lx.fee, fee)),
        why.why.length || cautions.length ? h('div', {class: 'cp-why'},
          why.why.length ? [h('h4', {text: Lx.whyTitle}), h('ul', {}, why.why.map(r => h('li', {class: 'ok', text: reasonText(r)})))] : null,
          cautions.length ? [h('h4', {text: Lx.cautionTitle}), h('ul', {}, cautions.map(r => h('li', {class: 'warn', text: Lx.caution[r.code]})))] : null) : null,
        merchantsFor(i, day),
        state.editing ? h('div', {class: 'cp-edit'}, stayControl(e),
          field(Lx.visitAt,h('input',{type:'time',value:state.plan.items.find(it=>it.uid===e.uid)?.visitAt || '',
            onchange:ev=>edit(p=>({...p,items:p.items.map(it=>it.uid===e.uid?{...it,visitAt:ev.target.value}:it)}))})),
          e.stay.basis === 'user' ? h('button', {type: 'button', class: 'cp-link', text: Lx.resetStay, onclick: () => edit(p => resetStay(p, e.uid))}) : null,
          itemTools(e)) : null,
        h('div', {class: 'cp-links'},
          h('button', {type: 'button', class: 'cp-link', text: Lx.open, onclick: () => options.onOpenPlace ? options.onOpenPlace(i.id) : features.openDetail(i.id)}),
          options.onDirections ? h('button', {type: 'button', class: 'cp-link', text: Lx.directions, onclick: () => options.onDirections(i.id, {lat: i.point?.lat, lng: i.point?.lng, region: i.region})}) : null)) : null);
  }
  const fact = (k, v) => h('div', {}, k ? h('dt', {text: k}) : null, h('dd', {text: v}));
  function hoursText(e) {
    const Lx = L(), parts = [];
    if (e.issue && ['holiday', 'confirm', 'unknown'].includes(e.issue)) parts.push(Lx.issue[e.issue]);
    if (e.lastEntry != null && e.close != null && e.lastEntry < e.close) parts.push(Lx.lastEntryAt(clock(e.lastEntry)));
    if (e.close != null) parts.push(Lx.closesAt(clock(e.close)));
    if (!parts.length) parts.push(e.info.hours === 'always' ? Lx.alwaysOpen : e.info.hours === 'daylight' ? Lx.daylight : Lx.issue.unknown);
    return parts.join(' · ');
  }
  // Real merchants only (merchants.js); the section is absent when there are none.
  function merchantsFor(i) {
    const list = merchantsNear(i.point, options.shops || [], {region: i.region});
    if (!list.length) return null;
    return h('div', {class: 'cp-merchants'}, h('h4', {text: L().nearbyMerchants}), h('ul', {}, list.map(s => h('li', {},
      h('span', {text: nameOf(s.names) + ' · ' + s.metres + 'm'}),
      options.onOpenShop ? h('button', {type: 'button', class: 'cp-link', text: L().open, onclick: () => options.onOpenShop(s.id, 'detail')}) : null))));
  }
  function pauseRow(e, day) {
    const Lx = L(), list = e.type === 'meal' || e.type === 'break' ? merchantsNear(lastPointBefore(day, e.uid), options.shops || [], {region: state.plan.region, kind: e.type}) : [];
    return h('li', {class: 'cp-pause cp-' + e.type},
      h('span', {class: 'cp-pause-icon', 'aria-hidden': 'true', text: e.type === 'meal' ? '🍽' : '☕'}),
      h('div', {class: 'cp-pause-main'},
        h('span', {class: 'cp-visit-time' + (e.start == null ? ' none' : ''), text: e.start == null ? Lx.unknownTime : at(e.start, day.index) + '–' + at(e.end, day.index)}),
        h('b', {text: Lx[e.type] + ' · ' + duration(state.lang, e.minutes)}),
        e.shopId ? h('small', {class: 'cp-shop-stop', text: ' ' + Lx.shopStop(shopName(e.shopId))}) : null,
        e.wait > 0 ? h('small', {text: ' ' + Lx.freeTime(duration(state.lang, e.wait))}) : null,
        list.length ? h('p', {class: 'cp-small', text: Lx.nearbyMerchants + ': ' + list.map(s => nameOf(s.names)).join(', ')}) : null,
        state.editing ? h('div', {class: 'cp-edit'}, stayControl(e),
          e.type === 'meal' ? h('input', {type: 'number', min: 0, step: 1000, value: e.amount ?? '', class: 'cp-amount', 'aria-label': Lx.mealAmount, placeholder: Lx.mealAmount,
            onchange: ev => edit(p => setMealAmount(p, e.uid, ev.target.value === '' ? null : Number(ev.target.value)))}) : null,
          itemTools(e)) : null));
  }
  const lastPointBefore = (day, uid) => { let p = day.startPoint?.point || null; for (const e of day.entries) { if (e.uid === uid) break; if (e.type === 'visit' && e.info.point) p = e.info.point; } return p; };
  function stayControl(e) {
    const Lx = L(), minutes = e.type === 'visit' ? e.stay.minutes : e.minutes;
    const set = v => edit(p => setStay(p, e.uid, v));
    return h('div', {class: 'cp-stepper', role: 'group', 'aria-label': Lx.stay},
      h('button', {type: 'button', 'aria-label': Lx.less10, text: '−', onclick: () => set(Math.max(5, minutes - 10))}),
      h('input', {type: 'number', min: 5, max: 720, step: 5, value: minutes, 'aria-label': Lx.stayMinutes, onchange: ev => set(Number(ev.target.value))}),
      h('span', {text: Lx.min}),
      h('button', {type: 'button', 'aria-label': Lx.more10, text: '+', onclick: () => set(minutes + 10)}));
  }
  const itemTools = e => h('div', {class: 'cp-tools'},
    state.plan.days.length > 1 ? h('select', {class: 'cp-move-day', 'aria-label': L().moveDay, onchange: ev => { if (ev.target.value !== '') edit(p => moveToDay(p, e.uid, Number(ev.target.value))); }},
      h('option', {value: '', text: L().moveDay}), state.plan.days.map((_, d) => d === dayOfItem(e.uid) ? null : h('option', {value: String(d), text: L().moveToDayN(d + 1)}))) : null,
    h('button', {type: 'button', text: '↑', 'aria-label': L().moveUp, title: L().moveUp, onclick: () => edit(p => moveBy(p, e.uid, -1))}),
    h('button', {type: 'button', text: '↓', 'aria-label': L().moveDown, title: L().moveDown, onclick: () => edit(p => moveBy(p, e.uid, 1))}),
    h('button', {type: 'button', class: 'cp-danger-btn', text: L().remove, onclick: () => {
      const must = e.type === 'visit' && (state.plan.options?.must || []).includes(e.placeId);
      if (must && typeof confirm === 'function' && !confirm(L().confirmRemoveMust)) return;
      edit(p => removeItem(p, e.uid)); }}));
  function addRow(day) {
    const Lx = L(), plan = state.plan, inPlan = new Set(plan.items.filter(i => i.type === 'visit').map(i => i.placeId));
    const options_ = ctx.candidates(plan.region).filter(i => !inPlan.has(i.id));
    const sel = h('select', {'aria-label': Lx.addPlace, onchange: () => { if (sel.value) edit(p => addVisit(p, sel.value, {index: indexAtDayEnd(p, day.index)})); }},
      h('option', {value: '', text: options_.length ? '+ ' + Lx.addPlace : Lx.noMorePlaces}), options_.map(i => h('option', {value: i.id, text: nameOf(i.names)})));
    return h('div', {class: 'cp-add'}, state.plan.kind === 'custom' ? null : sel,
      h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addMeal, onclick: () => edit(p => addMeal(p, {day: day.index}))}),
      h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addBreak, onclick: () => edit(p => addBreak(p, {day: day.index}))}));
  }
  const indexAtDayEnd = (plan, d) => { let k = 0; for (let i = 0; i < plan.items.length; i++) if (plan.items[i].type === 'dayEnd') { if (k === d) return i; k++; } return plan.items.length; };

  // ---------- map ----------
  function mapPins() {
    const it = state.it; if (!it) return [];
    const pins = [];
    it.days.forEach(d => {
      if (d.startPoint?.point && d.index === 0) pins.push({kind: 'start', point: d.startPoint.point, label: 'S', name: nameOf(d.startPoint.names), day: d.index});
      for (const e of d.entries) if (e.type === 'visit' && e.info.point)
        pins.push({kind: 'visit', uid: e.uid, id: e.info.id, point: e.info.point, label: String(visitNumber(e.uid)), name: nameOf(e.info.names), day: d.index, issue: e.issue || null,
          // PHASE 04: for photo markers and preview cards on a host map (integration/leaflet-map.js).
          image: imgOf(e.info), time: e.start == null ? null : at(e.start, d.index) + '–' + at(e.end, d.index)});
      if (d.endTarget?.point && d.index === it.days.length - 1 && !(d.endTarget.id === it.days[0].startPoint?.id))
        pins.push({kind: 'end', point: d.endTarget.point, label: 'E', name: nameOf(d.endTarget.names), day: d.index});
    });
    return pins;
  }
  function mapPanel() {
    const Lx = L(), pins = mapPins();
    return [h('h2', {class: 'cp-panel-h', text: Lx.tab.map}), h('div', {class: 'cp-map-wrap'}, mapHost),
      h('p', {class: 'cp-small', text: mapApi ? Lx.mapNoteHost : Lx.mapNote}),
      h('ol', {class: 'cp-pin-list'}, pins.filter(p => p.kind === 'visit').map(p => h('li', {class: state.selected === p.uid ? 'sel' : ''},
        h('button', {type: 'button', onclick: () => { state.selected = p.uid; state.day = p.day; render(); }},
          h('span', {class: 'cp-dot', text: p.label}), h('span', {text: p.name})))))];
  }
  // A host map (existing map object, injected) gets the pins; otherwise a schematic layout with no
  // basemap and no lines between stops (never a fake route).
  function syncMap() {
    const pins = state.publicPins || mapPins(), onSelect = uid => {
      if(state.publicPins) { features.openDetail(uid); return; }
      state.day = pins.find(p=>p.uid===uid)?.day ?? state.day; state.selected = uid; state.tab = 'plan'; state.open.add(uid); render(); root.querySelector('.cp-visit.sel')?.scrollIntoView({block:'nearest'}); };
    // Lines only for legs with real route geometry (none today: see integration/leaflet-map.js).
    if (mapApi) { mapApi.update?.({pins, selected: state.publicPins?null:state.selected, onSelect, region: state.publicPins?state.form.region:state.plan?.region, lines: state.publicPins?[]:routeLines(state.it)}); return; }
    mapHost.replaceChildren();
    mapHost.setAttribute('role', 'group'); mapHost.setAttribute('aria-label', L().mapSchematic);
    if (!pins.length) { mapHost.append(h('p', {class: 'cp-empty', text: L().noPins})); return; }
    const lats = pins.map(p => p.point.lat), lngs = pins.map(p => p.point.lng);
    const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    for (const p of pins) {
      const x = d === c ? 50 : 10 + 80 * (p.point.lng - c) / (d - c), y = b === a ? 50 : 10 + 80 * (b - p.point.lat) / (b - a);
      mapHost.append(h('button', {type: 'button', class: 'cp-pin cp-pin-' + p.kind + (p.uid && p.uid === state.selected ? ' sel' : '') + (p.issue ? ' bad' : ''),
        style: `left:${x}%;top:${y}%`, text: p.label, 'aria-label': p.label + ' ' + p.name, title: p.name,
        onclick: p.uid ? () => onSelect(p.uid) : null}));
    }
  }

  // ---------- cost ----------
  function costPanel() {
    const Lx = L(), it = state.it, plan = state.plan;
    if (!it) return h('p', {class: 'cp-empty', text: Lx.computing});
    const b = computeBudget(it, {party: plan.party});
    const sum = o => Object.entries(o).map(([c, v]) => money(v, c)).join(' + ') || money(0, b.currency);
    const label = i => i.kind === 'entrance' ? Lx.entrance + ' · ' + placeName(i.placeId) + (i.label ? ' · ' + nameOf(i.label) : '')
      : i.kind === 'transport' ? Lx.transport + ' · ' + (ctx.info(i.to)?.names ? placeName(i.to) : refName(i.to) || '') : i.kind === 'vehicle' ? Lx.vehicle + (i.label ? ' · ' + (Lx.vehicleKind[i.label] || i.label) : '')
      : i.kind === 'meal' ? Lx.meal : (i.label || Lx[i.kind]);
    const amount = i => i.status === 'free' ? Lx.free : Number.isFinite(i.amount) ? money(i.amount, i.currency)
      : i.status === 'conflict' ? Lx.conflictFee : Lx.unknownAmount + (i.reason ? ' · ' + (Lx[i.reason] || '') : '');
    const groups = ['confirmed', 'estimated', 'user'].map(k => ({k, items: b.items.filter(i => i.cost === k && !i.optional)})).filter(g => g.items.length);
    const unknown = Object.values(b.unknown.reduce((m, i) => { const k = i.kind + (i.reason || ''); (m[k] ||= {...i, count: 0}).count++; return m; }, {}));
    const lbl = h('input', {type: 'text', maxlength: 40, placeholder: Lx.costLabel, 'aria-label': Lx.costLabel});
    const amt = h('input', {type: 'number', min: 0, placeholder: Lx.costAmount, 'aria-label': Lx.costAmount});
    const kind = h('select', {'aria-label': Lx.costKind}, ['other', 'vehicle', 'shop'].map(k => h('option', {value: k, text: Lx.costKinds[k]})));
    const limit = h('input', {type: 'number', min: 0, step: 10000, value: plan.budget?.limit ?? '', placeholder: Lx.noLimit, 'aria-label': Lx.budgetLimit,
      onchange: e => edit(p => ({...p, budget: {...p.budget, limit: e.target.value === '' ? null : Math.max(0, Number(e.target.value))}}), {silent: true})});
    return [h('h2', {class: 'cp-panel-h', text: Lx.tab.cost}),
      h('div', {class: 'cp-cost-head'},
        h('p', {class: 'cp-total'}, h('span', {text: b.complete ? Lx.total : Lx.totalKnown}), h('strong', {text: (b.complete ? '' : '≥ ') + sum(b.totals)})),
        h('p', {class: 'cp-small', text: Lx.perPerson(b.people) + ' ' + sum(b.perPerson) + (b.complete ? '' : ' ' + Lx.plusUnknown)})),
      b.overLimit ? h('p', {class: 'cp-note bad', role: 'alert', text: Lx.overLimit(money(b.limit, b.currency))}) : null,
      h('div', {class: 'cp-cost-cats'}, ['confirmed', 'estimated', 'user'].map(k => h('div', {class: 'cp-cat cp-cat-' + k},
        h('span', {text: Lx.costCat[k]}), h('b', {text: sum(b.byCost[k])}))),
        h('div', {class: 'cp-cat cp-cat-unknown'}, h('span', {text: Lx.costCat.unknown}), h('b', {text: String(b.unknown.length)}))),
      it.days.length > 1 ? h('ul', {class: 'cp-cost cp-byday'}, b.byDay.map((o, d) => h('li', {}, h('span', {text: Lx.dayN(d + 1)}), h('b', {text: sum(o)})))) : null,
      groups.map(g => h('details', {class: 'cp-cost-group', open: g.k === 'confirmed' ? true : null}, h('summary', {text: Lx.costCat[g.k] + ' · ' + g.items.length}),
        h('ul', {class: 'cp-cost'}, g.items.map(i => h('li', {}, h('span', {text: label(i) + (i.per === 'person' && Number.isFinite(i.unit) && b.people > 1 ? ' (' + money(i.unit, i.currency) + ' × ' + Lx.peopleN(b.people) + ')' : '')}),
          h('b', {text: amount(i)})))))),
      unknown.length ? h('details', {class: 'cp-cost-group'}, h('summary', {text: Lx.unknownItems + ' · ' + b.unknown.length}),
        h('ul', {class: 'cp-cost cp-unknown'}, unknown.map(i => h('li', {}, h('span', {text: i.count > 1 ? (Lx[i.kind] || Lx.costKinds[i.kind] || i.kind) + ' · ' + Lx.legsN(i.count) : label(i)}), h('b', {text: amount(i)}))))) : null,
      b.optional.length ? h('details', {class: 'cp-cost-group'}, h('summary', {text: Lx.optionalItems}),
        h('ul', {class: 'cp-cost'}, b.optional.map(i => h('li', {}, h('span', {text: label(i)}), h('b', {text: amount(i)}))))) : null,
      h('div', {class: 'cp-add cp-add-cost'}, kind, lbl, amt, h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addCost, onclick: () => {
        const other = [...(plan.budget?.other || []), {kind: kind.value, label: lbl.value.slice(0, 40), amount: amt.value === '' ? null : Number(amt.value)}];
        edit(p => ({...p, budget: {...p.budget, other}}), {silent: true}); }})),
      field(Lx.budgetLimit, limit),
      h('p', {class: 'cp-small', text: Lx.budgetNote})];
  }

  // ---------- my courses ----------
  function coursesDialog() {
    const Lx = L(), list = store.list();
    const close = () => { state.dialog = false; state.confirmDelete = null; render(); };
    const file = h('input', {type: 'file', accept: 'application/json,.json', class: 'cp-file', onchange: async ev => {
      const f = ev.target.files?.[0]; if (!f) return;
      try { const p = importJson(await f.text()); state.dialog = false; openPlan(p); }
      catch { state.error = Lx.importFail; state.dialog = false; render(); }
    }});
    const when = t => t ? new Intl.DateTimeFormat(LOCALE[state.lang], {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(t)) : '—';
    return h('div', {class: 'cp-overlay', onclick: e => { if (e.target === e.currentTarget) close(); }},
      h('div', {class: 'cp-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cp-dlg-h', onkeydown: e => { if (e.key === 'Escape') close(); }},
        h('div', {class: 'cp-dialog-head'}, h('h2', {id: 'cp-dlg-h', text: Lx.myCourses}),
          h('button', {type: 'button', class: 'cp-x', 'data-autofocus': '', 'aria-label': Lx.close, text: '×', onclick: close})),
        list.length ? h('ul', {class: 'cp-list'}, list.map(e => h('li', {class: e.corrupted ? 'corrupted' : ''},
          h('div', {}, h('b', {text: e.name || Lx.untitled}),
            h('small', {text: [Lx[e.region], e.date, e.days > 1 ? Lx.daysN(e.days) : null, Lx.updated(when(e.updatedAt || e.savedAt))].filter(Boolean).join(' · ')}),
            e.corrupted ? h('small', {class: 'bad', text: Lx.corrupted}) : null),
          state.confirmDelete === e.id
            ? h('div', {class: 'cp-row-btns'}, h('span', {class: 'cp-small', text: Lx.confirmDelete}),
              h('button', {type: 'button', class: 'cp-danger-btn', text: Lx.delete, onclick: () => { store.remove(e.id); state.confirmDelete = null; render(); }}),
              h('button', {type: 'button', class: 'cp-ghost', text: Lx.cancel, onclick: () => { state.confirmDelete = null; render(); }}))
            : h('div', {class: 'cp-row-btns'},
              e.corrupted ? null : h('button', {type: 'button', text: Lx.load, onclick: () => { const p = store.load(e.id); if (p) { state.dialog = false; openPlan(p); } }}),
              e.corrupted ? null : h('button', {type: 'button', class: 'cp-ghost', text: Lx.duplicate, onclick: () => { store.duplicate(e.id, Lx.copySuffix); render(); }}),
              h('button', {type: 'button', class: 'cp-ghost', text: Lx.delete, onclick: () => { state.confirmDelete = e.id; render(); }}))))) : h('p', {class: 'cp-empty', text: Lx.noSaved}),
        h('div', {class: 'cp-row-btns cp-wrap'},
          state.plan ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.exportJson, onclick: () => download(exportJson(state.plan), (state.plan.name || 'musubu-course') + '.json')}) : null,
          h('label', {class: 'cp-button cp-ghost'}, Lx.importJson, file),
          list.length ? h('button', {type: 'button', class: 'cp-danger-btn', text: Lx.resetAll, onclick: () => { if (confirm(Lx.confirmReset)) { store.reset(); render(); } }}) : null),
        h('p', {class: 'cp-small', text: Lx.storageNote})));
  }
  function openPlan(p) {
    ctx.refresh();
    if (p.region !== state.form.region) setForm({region:p.region});
    const missing = missingPlaces(p, ctx);
    Object.assign(state, {screen: planScreen(p), searchOpen:null, rec: null, view: 'result', tab: 'plan', day: 0, selected: null, open: new Set(), editing: false, impact: null,
      notice: missing.length ? L().missingOnLoad(missing.length) : null});
    update(p); root.scrollIntoView?.({block:'start'});
  }
  function download(text, filename) {
    const url = URL.createObjectURL(new Blob([text], {type: 'application/json'}));
    const a = h('a', {href: url, download: filename.replace(/[\\/:*?"<>|]/g, '_')});
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // The course home comes first; the last draft is offered there (「이어서 만들기」). A host that opens a
  // feature directly (options.screen) still gets its draft restored.
  options.ensureWeather?.(startRegion);
  const draft = options.restoreDraft === false ? null : store.loadDraft();
  if (draft && state.screen !== 'hub') { state.view = 'result'; openPlan(draft); } else render();
  return {
    refreshAccount() {
      for(const button of root.querySelectorAll('.cp-profile')) {
        const replacement=features.profile();
        if(replacement)button.replaceWith(replacement);
      }
    },
    refreshWeather(r) {
      if (state.form.region !== r) return;
      const el = root.querySelector('.cp-forecast');
      if (el) el.textContent = forecastText();
    },
    // For a host page that shows the title, back button and profile in its own header (options.hostHeader).
    title: () => features.title(), back: () => features.back(), profile: () => features.profile(),
    get state() { return state; }, adapter, ctx, go,
    setLanguage(l) { if (LANGS.includes(l)) { state.lang = l; render(); } },
    // A place approved, edited or withdrawn on the host page (musubu:places-loaded) shows up here: counts,
    // home cards and the wheel are re-read; an open plan that lost a place is recomputed and says so.
    refreshPlaces() {
      ctx.refresh();
      if (state.detail && !ctx.info(state.detail)) state.detail = null;
      if (state.roulette.result && !ctx.info(state.roulette.result)) state.roulette.result = null;
      state.roulette.history = state.roulette.history.filter(id => ctx.info(id));
      const gone = state.plan ? missingPlaces(state.plan, ctx) : [];
      if (gone.length) { state.notice = L().missingOnLoad(gone.length); update(state.plan); } else render();
    },
    // Region chosen on the host page after mount (musubu:regionchange).
    setRegion(r) { if (['nonsan', 'fukuoka'].includes(r) && r !== state.form.region) setForm({region: r}); },
    create, update, destroy() { state.run++; state.roulette.spinId = -1; state.controller?.abort(); mapApi?.destroy?.(); root.replaceChildren(); root.classList.remove('course-planner'); }
  };
}
export {itemsByDay, DAY};
