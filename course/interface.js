// Course planner UI. mountCoursePlanner(root, options) renders into `root` only; it does not touch
// the rest of the page. All user/place text is set with textContent.
import {labels, duration, LANGS} from './labels.js';
import {createContext, createPlan, reorderPlan, DEFAULT_OPTIONS} from './planner.js';
import {computeItinerary, moveBy, addVisit, removeItem, setStay, resetStay, addMeal, addBreak, setMealAmount,
  setDayTimes, itemsByDay, CourseEditError} from './itinerary.js';
import {createRouteAdapter} from './route-adapter.js';
import {computeBudget, formatMoney} from './budget.js';
import {createStore, exportJson, importJson} from './storage.js';
import {nearbyShops} from './visit-adapter.js';
import {modesFor, PURPOSES, TRIP_TYPES} from './recommendations.js';
import {ZONES, clock, toLocal, DAY} from './constraints.js';

const LOCALE = {ko: 'ko-KR', ja: 'ja-JP', en: 'en-US'};
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const todayIn = tz => new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());

// options: {places, shops, lang, provider, production, maxCalls, store, includeUserPlaces,
//           onOpenPlace(placeId), onDirections(placeId), onLanguage(lang), testMode}
export function mountCoursePlanner(root, options = {}) {
  const ctx = createContext(options.places || [], {includeUserPlaces: !!options.includeUserPlaces});
  const adapter = createRouteAdapter({provider: options.provider || null, production: options.production !== false,
    maxCalls: options.maxCalls || 24});
  const store = options.store || createStore();
  const state = {lang: LANGS.includes(options.lang) ? options.lang : 'ko', form: {...DEFAULT_OPTIONS, date: todayIn(ZONES.nonsan)},
    plan: null, rec: null, it: null, busy: false, error: null, notice: null, controller: null, run: 0};
  const L = () => labels[state.lang];
  root.classList.add('course-planner');

  // ---------- actions ----------
  const setForm = patch => {
    Object.assign(state.form, patch);
    if (patch.region) {
      state.form.date = todayIn(ZONES[patch.region]);
      Object.assign(state.form, {must: [], exclude: [], origin: null, destination: null, lodging: null});
      if (!modesFor(patch.region).includes(state.form.mode)) state.form.mode = 'car';
    }
    render();
  };
  function create() {
    const {plan, recommendation, errors} = createPlan({...state.form, lang: state.lang}, ctx);
    if (errors.length) { state.error = errors.map(e => L().errors[e] || e).join(' '); render(); return; }
    plan.party = {adults: state.form.adults || 1, children: state.form.children || 0};
    state.error = null; state.notice = null; state.rec = recommendation; state.reveal = true; update(plan);
  }
  function edit(fn) {
    try { update(fn(state.plan)); state.error = null; }
    catch (e) { if (e instanceof CourseEditError) { state.error = L().errors[e.code] || e.code; render(); } else throw e; }
  }
  async function update(plan) {
    state.plan = plan; state.controller?.abort();
    const controller = new AbortController(), run = ++state.run;
    state.controller = controller; state.busy = true; render();
    const it = await computeItinerary(plan, ctx, adapter, {signal: controller.signal});
    if (run !== state.run) return; // a newer edit superseded this one
    state.it = it; state.busy = false; store.saveDraft(plan); render();
  }

  // ---------- render ----------
  function render() {
    const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    root.replaceChildren(...[
      h('header', {class: 'cp-head'}, h('div', {class: 'cp-brand', text: 'MUSUBU'}), h('h1', {text: L().title}),
        h('div', {class: 'cp-langs', role: 'group', 'aria-label': 'Language'}, LANGS.map(l => h('button', {type: 'button',
          class: l === state.lang ? 'on' : '', 'aria-pressed': String(l === state.lang), text: {ko: '한국어', ja: '日本語', en: 'EN'}[l],
          onclick: () => { state.lang = l; options.onLanguage?.(l); render(); }})))),
      options.banner !== false ? h('p', {class: 'cp-dev', text: L().devBanner + (options.snapshot ? ' · ' + L().snapshotNote : '')}) : null,
      options.testMode ? h('p', {class: 'cp-test', text: L().testMode}) : null,
      h('div', {class: 'cp-layout'},
        h('div', {class: 'cp-col cp-left'}, conditionsCard()),
        h('div', {class: 'cp-col cp-right'}, state.error ? h('p', {class: 'cp-error', role: 'alert', text: state.error}) : null,
          state.plan ? [statusCard(), itineraryCards(), conflictsCard(), budgetCard(), mapCard(), candidatesCard()] : null, savedCard()))
    ].filter(Boolean));
    if (typeof window !== 'undefined') window.scrollTo(0, scrollY);
    // Narrow screens: after "suggest", bring the result into view (the form sits above it).
    if (state.reveal && !state.busy) { state.reveal = false;
      if (window.matchMedia?.('(max-width: 899px)').matches) root.querySelector('.cp-status')?.scrollIntoView({block: 'start'}); }
  }

  const chips = (name, values, current, onPick, {multi = false, label = v => L()[v]} = {}) =>
    h('div', {class: 'cp-chips', role: 'group', 'aria-label': L()[name]}, values.map(v => {
      const on = multi ? current.includes(v) : current === v;
      return h('button', {type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), text: label(v), onclick: () => onPick(v)});
    }));
  const field = (label, control) => h('label', {class: 'cp-field'}, h('span', {text: label}), control);
  const nameOf = names => names?.[state.lang] || names?.ko || '';
  const refOptions = (region, noneText, value) => h('select', {}, [h('option', {value: '', text: noneText}),
    ...ctx.anchors(region).map(a => h('option', {value: a.id, text: nameOf(a.names), selected: value === a.id})),
    ...ctx.candidates(region).map(i => h('option', {value: 'place:' + i.id, text: nameOf(i.names), selected: value === 'place:' + i.id}))]);

  function conditionsCard() {
    const f = state.form, Lx = L(), cands = ctx.candidates(f.region);
    const origin = refOptions(f.region, Lx.none, f.origin), dest = refOptions(f.region, Lx.noneEnd, f.destination),
      lodging = refOptions(f.region, Lx.noneLodging, f.lodging);
    origin.onchange = () => { f.origin = origin.value || null; };
    dest.onchange = () => { f.destination = dest.value || null; };
    lodging.onchange = () => { f.lodging = lodging.value || null; };
    const multiDay = f.tripType === '1n2d' || f.tripType === '2n3d' || (f.tripType === 'custom' && f.days > 1);
    const type = TRIP_TYPES[f.tripType];
    return h('section', {class: 'cp-card cp-conditions'}, h('h2', {text: Lx.conditions}),
      field(Lx.region, chips('region', ['nonsan', 'fukuoka'], f.region, v => setForm({region: v}))),
      field(Lx.date, h('input', {type: 'date', value: f.date, onchange: e => { f.date = e.target.value; }})),
      field(Lx.tripType, chips('tripType', Object.keys(TRIP_TYPES), f.tripType, v => setForm({tripType: v, start: null, end: null, days: v === 'custom' ? (f.days || 1) : null}))),
      f.tripType === 'custom' ? field(Lx.daysCount, h('input', {type: 'number', min: 1, max: 5, value: f.days || 1, onchange: e => { f.days = Number(e.target.value); }})) : null,
      h('div', {class: 'cp-row'},
        field(Lx.start, h('input', {type: 'time', value: f.start || type.start, onchange: e => { f.start = e.target.value; }})),
        field(Lx.end, h('input', {type: 'time', value: f.end || type.end, onchange: e => { f.end = e.target.value; }}))),
      field(Lx.mode, chips('mode', modesFor(f.region), f.mode, v => setForm({mode: v}))),
      f.region === 'nonsan' ? h('p', {class: 'cp-hint', text: Lx.bikeOnly}) : null,
      field(Lx.purposes, chips('purposes', PURPOSES, f.purposes, v => setForm({purposes: f.purposes.includes(v) ? f.purposes.filter(x => x !== v) : [...f.purposes, v]}), {multi: true})),
      field(Lx.intensity, chips('intensity', ['relaxed', 'normal', 'packed'], f.intensity, v => setForm({intensity: v}))),
      h('details', {class: 'cp-more', open: f.must.length || f.origin ? true : null}, h('summary', {text: Lx.more}),
        field(Lx.origin, origin), field(Lx.destination, dest), multiDay ? field(Lx.lodging, lodging) : null,
        h('fieldset', {class: 'cp-must'}, h('legend', {text: Lx.must}), cands.map(i => h('label', {},
          h('input', {type: 'checkbox', checked: f.must.includes(i.id), onchange: e => {
            f.must = e.target.checked ? [...f.must, i.id] : f.must.filter(x => x !== i.id); }}), ' ' + nameOf(i.names)))),
        h('div', {class: 'cp-row'},
          field(Lx.adults, h('input', {type: 'number', min: 1, max: 20, value: f.adults || 1, onchange: e => { f.adults = Number(e.target.value); }})),
          field(Lx.children, h('input', {type: 'number', min: 0, max: 20, value: f.children || 0, onchange: e => { f.children = Number(e.target.value); }})))),
      h('button', {type: 'button', class: 'cp-primary', onclick: create, text: Lx.create}));
  }

  function statusCard() {
    const Lx = L(), it = state.it;
    const status = it?.status || 'draft';
    const pending = it?.legs.some(l => l.leg?.reason === 'engine_pending');
    return h('section', {class: 'cp-card cp-status cp-' + status, 'aria-live': 'polite'},
      h('div', {class: 'cp-status-top'}, h('strong', {class: 'cp-badge cp-badge-' + status, text: state.busy ? Lx.computing : Lx.status[status]}),
        h('span', {class: 'cp-calls', text: Lx.calls(adapter.stats.calls, adapter.stats.budget)}),
        state.busy ? h('button', {type: 'button', class: 'cp-link', text: Lx.cancel, onclick: () => { state.controller?.abort(); }}) : null),
      h('p', {text: Lx.statusHelp[status]}), pending ? h('p', {class: 'cp-hint', text: Lx.engineNote}) : null,
      state.rec?.short ? h('p', {class: 'cp-hint', text: Lx.short(state.rec.short)}) : null,
      h('div', {class: 'cp-actions'},
        h('button', {type: 'button', text: Lx.recalc, onclick: () => update(state.plan)}),
        h('button', {type: 'button', text: Lx.reorder, onclick: () => update(reorderPlan(state.plan, ctx))})));
  }

  const fmtDay = (date, lang) => new Intl.DateTimeFormat(LOCALE[lang], {month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC'})
    .format(new Date(date + 'T12:00:00Z'));
  const at = (abs, dayIndex) => {
    if (abs == null) return L().unknownTime;
    const {day} = toLocal(state.plan.date, abs);
    return clock(abs) + (day > dayIndex ? ' (+' + (day - dayIndex) + ')' : '');
  };

  function legRow(rec) {
    if (!rec) return null;
    const Lx = L(), leg = rec.leg, st = rec.issue === 'departBeforeReady' ? 'needs_refresh' : leg.status;
    const to = ctx.info(rec.to) || ctx.resolve(rec.to);
    const parts = [Lx.leg[st] || st];
    if (Number.isFinite(leg.totalMinutes) && rec.arrive != null) parts.push(duration(state.lang, rec.arrive - rec.depart));
    if (rec.wait > 0) parts.push(Lx.waitDepart(duration(state.lang, rec.wait)));
    if (leg.transfers) parts.push('↻' + leg.transfers);
    if (!leg.available && leg.reason) parts.push(Lx.legReason[leg.reason] || leg.reason);
    if (rec.issue) parts.push(Lx.issue[rec.issue]);
    return h('li', {class: 'cp-leg cp-leg-' + st},
      h('span', {class: 'cp-leg-icon', 'aria-hidden': 'true', text: {transit: '🚌', car: '🚗', walk: '🚶', bike: '🚲'}[state.plan.mode] || '→'}),
      h('span', {}, to ? Lx.moveTo(nameOf(to.names)) : Lx.move, ' · ', parts.join(' · '),
        leg.source?.mock ? h('em', {class: 'cp-mock', text: ' ' + Lx.testData}) : null));
  }

  function stayControl(e) {
    const Lx = L(), minutes = e.type === 'visit' ? e.stay.minutes : e.minutes;
    const set = v => edit(p => setStay(p, e.uid, v));
    return h('div', {class: 'cp-stay'},
      h('button', {type: 'button', 'aria-label': '−10', text: '−', onclick: () => set(Math.max(5, minutes - 10))}),
      h('input', {type: 'number', min: 5, max: 720, step: 5, value: minutes, 'aria-label': Lx.stay, onchange: ev => set(Number(ev.target.value))}),
      h('span', {text: Lx.min}),
      h('button', {type: 'button', 'aria-label': '+10', text: '+', onclick: () => set(minutes + 10)}));
  }
  const itemTools = e => h('div', {class: 'cp-tools'},
    h('button', {type: 'button', text: '↑', 'aria-label': L().moveUp, title: L().moveUp, onclick: () => edit(p => moveBy(p, e.uid, -1))}),
    h('button', {type: 'button', text: '↓', 'aria-label': L().moveDown, title: L().moveDown, onclick: () => edit(p => moveBy(p, e.uid, 1))}),
    h('button', {type: 'button', text: '✕', 'aria-label': L().remove, title: L().remove, onclick: () => edit(p => removeItem(p, e.uid))}));

  function visitCard(e, d, n) {
    const Lx = L(), i = e.info, issues = [];
    if (e.issue) issues.push(Lx.issue[e.issue]);
    if (e.lastEntry != null && e.issue !== 'lastEntry' && e.lastEntry < e.close) issues.push(Lx.lastEntryAt(clock(e.lastEntry)));
    else if (e.close != null) issues.push(Lx.closesAt(clock(e.close)));
    const fee = i.fee.status === 'free' ? Lx.free : i.fee.status === 'paid' ? formatMoney(i.fee.amount, i.fee.currency, state.lang)
      : i.fee.status === 'conflict' ? Lx.conflictFee : Lx.unknownAmount;
    const shops = nearbyShops(i.point, options.shops || [], {region: i.region, includeDemo: true}).slice(0, 2);
    return h('li', {class: 'cp-visit' + (e.issue && ['holiday', 'closed', 'lastEntry', 'closesDuring'].includes(e.issue) ? ' cp-bad' : '')},
      h('div', {class: 'cp-time'}, h('span', {class: 'cp-num', text: String(n)}),
        h('b', {text: e.start == null ? Lx.unknownTime : at(e.start, d) + '–' + at(e.end, d)})),
      h('div', {class: 'cp-body'},
        i.image ? h('img', {src: /^https:\/\//.test(i.image) ? i.image : (options.assetBase || '') + i.image, alt: '', loading: 'lazy', class: 'cp-thumb'}) : null,
        h('h3', {text: nameOf(i.names)}),
        e.wait > 0 ? h('p', {class: 'cp-hint', text: Lx.waitOpen(duration(state.lang, e.wait))}) : null,
        h('div', {class: 'cp-meta'}, h('span', {text: Lx.stay}), stayControl(e),
          h('span', {class: 'cp-basis cp-basis-' + e.stay.basis, text: Lx.stayBasis[e.stay.basis]}),
          e.stay.basis === 'user' ? h('button', {type: 'button', class: 'cp-link', text: '↺', title: Lx.stayBasis.musubu, onclick: () => edit(p => resetStay(p, e.uid))}) : null),
        h('p', {class: 'cp-small'}, Lx.fee + ' ' + fee),
        issues.length ? h('p', {class: 'cp-issues'}, issues.map(x => h('span', {text: x}))) : null,
        shops.length ? h('details', {class: 'cp-shops'}, h('summary', {text: Lx.nearby}),
          h('p', {class: 'cp-small', text: shops.some(s => !s.demo) ? '' : Lx.noRealShops}),
          h('ul', {}, shops.map(s => h('li', {}, nameOf(s.names) + ' · ' + s.metres + 'm', s.demo ? h('span', {class: 'cp-demo', text: Lx.demoShop}) : null)))) : null,
        h('div', {class: 'cp-row cp-links'},
          options.onOpenPlace ? h('button', {type: 'button', class: 'cp-link', text: Lx.open, onclick: () => options.onOpenPlace(i.id)}) : null,
          options.onDirections ? h('button', {type: 'button', class: 'cp-link', text: Lx.directions, onclick: () => options.onDirections(i.id)}) : null),
        itemTools(e)));
  }

  function pauseCard(e, d) {
    const Lx = L();
    return h('li', {class: 'cp-pause cp-' + e.type},
      h('div', {class: 'cp-time'}, h('span', {class: 'cp-num', 'aria-hidden': 'true', text: e.type === 'meal' ? '🍽' : '☕'}),
        h('b', {text: e.start == null ? Lx.unknownTime : at(e.start, d) + '–' + at(e.end, d)})),
      h('div', {class: 'cp-body'}, h('h3', {text: Lx[e.type]}),
        e.wait > 0 ? h('p', {class: 'cp-hint', text: Lx.freeTime(duration(state.lang, e.wait))}) : null,
        e.notBefore ? h('p', {class: 'cp-small', text: Lx.lunchFrom(e.notBefore)}) : null,
        h('div', {class: 'cp-meta'}, stayControl(e)),
        e.type === 'meal' ? field(Lx.mealAmount, h('input', {type: 'number', min: 0, step: 1000, value: e.amount ?? '',
          onchange: ev => edit(p => setMealAmount(p, e.uid, ev.target.value === '' ? null : Number(ev.target.value)))})) : null,
        itemTools(e)));
  }

  function itineraryCards() {
    const Lx = L(), it = state.it, plan = state.plan;
    if (!it) return h('section', {class: 'cp-card', text: Lx.computing});
    let n = 0;
    const inPlan = new Set(plan.items.filter(i => i.type === 'visit').map(i => i.placeId));
    return h('section', {class: 'cp-itinerary'}, h('h2', {text: Lx.itinerary}), it.days.map(day => {
      const addSel = h('select', {'aria-label': Lx.addPlace}, h('option', {value: '', text: '+ ' + Lx.addPlace}),
        ctx.candidates(plan.region).filter(i => !inPlan.has(i.id)).map(i => h('option', {value: i.id, text: nameOf(i.names)})));
      addSel.onchange = () => {
        if (!addSel.value) return;
        const idx = indexAtDayEnd(plan, day.index);
        edit(p => addVisit(p, addSel.value, {index: idx}));
      };
      const legFor = e => it.legs.find(l => l.day === day.index && e.type === 'visit' && l.to === e.placeId);
      const rows = [];
      for (const e of day.entries) {
        if (e.type === 'visit') { rows.push(legRow(legFor(e))); rows.push(visitCard(e, day.index, ++n)); }
        else rows.push(pauseCard(e, day.index));
      }
      if (day.endLeg) rows.push(legRow(day.endLeg));
      const ds = plan.days[day.index];
      return h('article', {class: 'cp-card cp-day'},
        h('header', {class: 'cp-day-head'}, h('h3', {text: Lx.dayN(day.index + 1) + ' · ' + fmtDay(day.date, state.lang)}),
          h('div', {class: 'cp-row'},
            h('input', {type: 'time', value: ds.start, 'aria-label': Lx.start, onchange: ev => edit(p => setDayTimes(p, day.index, ev.target.value, ds.end))}),
            h('span', {text: '–'}),
            h('input', {type: 'time', value: ds.end, 'aria-label': Lx.end, onchange: ev => edit(p => setDayTimes(p, day.index, ds.start, ev.target.value))}))),
        h('ol', {class: 'cp-timeline'}, rows),
        h('footer', {class: 'cp-day-foot'},
          h('span', {text: day.finish == null ? Lx.unknownTime : '→ ' + at(day.finish, day.index)}),
          day.overrun ? h('strong', {class: 'cp-over', text: Lx.overrunBy(duration(state.lang, day.overrun))}) : null),
        h('div', {class: 'cp-add'}, addSel,
          h('button', {type: 'button', text: '+ ' + Lx.addMeal, onclick: () => edit(p => addMeal(p, {day: day.index}))}),
          h('button', {type: 'button', text: '+ ' + Lx.addBreak, onclick: () => edit(p => addBreak(p, {day: day.index}))})));
    }));
  }
  const indexAtDayEnd = (plan, d) => { let k = 0; for (let i = 0; i < plan.items.length; i++) if (plan.items[i].type === 'dayEnd') { if (k === d) return i; k++; } return plan.items.length; };

  function conflictsCard() {
    const Lx = L(), it = state.it;
    if (!it) return null;
    const place = id => nameOf(ctx.info(id)?.names);
    const list = [...it.conflicts.map(c => ({...c, hard: true})), ...it.warnings.filter(w => w.type !== 'stayEstimate')];
    const est = it.warnings.filter(w => w.type === 'stayEstimate').length;
    return h('section', {class: 'cp-card cp-conflicts'}, h('h2', {text: Lx.conflicts}),
      list.length || est ? h('ul', {}, list.map(c => h('li', {class: c.hard ? 'cp-hard' : ''},
        Lx.dayN(c.day + 1) + ' · ' + (c.place ? place(c.place) + ' · ' : '') + (Lx.issue[c.type] || c.type) +
        (c.type === 'overrun' ? ' (' + duration(state.lang, c.minutes) + ')' : ''))),
        est ? h('li', {text: Lx.issue.stayEstimate + ' × ' + est}) : null) : h('p', {text: Lx.noConflicts}));
  }

  function budgetCard() {
    const Lx = L(), it = state.it;
    if (!it) return null;
    const b = computeBudget(it, {party: state.plan.party});
    const label = i => i.kind === 'entrance' ? Lx.entrance + ' · ' + nameOf(ctx.info(i.placeId)?.names) + (i.label ? ' · ' + nameOf(i.label) : '')
      : i.kind === 'transport' ? Lx.transport : i.kind === 'meal' ? Lx.meal : (i.label || Lx[i.kind]);
    const amount = i => i.status === 'free' ? Lx.free : Number.isFinite(i.amount) ? formatMoney(i.amount, i.currency, state.lang)
      : i.status === 'conflict' ? Lx.conflictFee : Lx.unknownAmount + (i.reason ? ' · ' + (Lx[i.reason] || '') : '');
    const known = b.items.filter(i => ['confirmed', 'free'].includes(i.status));
    const groupUnknown = Object.values(b.unknown.reduce((m, i) => { const k = i.kind + (i.reason || ''); (m[k] ||= {...i, count: 0}).count++; return m; }, {}));
    const lbl = h('input', {type: 'text', maxlength: 40, placeholder: Lx.costLabel}), amt = h('input', {type: 'number', min: 0, placeholder: Lx.costAmount});
    return h('section', {class: 'cp-card cp-budget'}, h('h2', {text: Lx.budget}),
      h('p', {class: 'cp-total'}, h('span', {text: Lx.confirmedTotal}),
        h('strong', {text: Object.entries(b.totals).map(([c, v]) => formatMoney(v, c, state.lang)).join(' + ')})),
      h('ul', {class: 'cp-cost'}, known.map(i => h('li', {}, h('span', {text: label(i)}), h('b', {text: amount(i)})))),
      groupUnknown.length ? [h('h3', {text: Lx.unknownItems + ' (' + b.unknown.length + ')'}),
        h('ul', {class: 'cp-cost cp-unknown'}, groupUnknown.map(i => h('li', {}, h('span', {text: label(i) + (i.count > 1 ? ' × ' + i.count : '')}), h('b', {text: amount(i)}))))] : null,
      b.optional.length ? [h('h3', {text: Lx.optionalItems}), h('ul', {class: 'cp-cost'}, b.optional.map(i => h('li', {}, h('span', {text: label(i)}), h('b', {text: amount(i)}))))] : null,
      h('div', {class: 'cp-row cp-add'}, lbl, amt, h('button', {type: 'button', text: '+ ' + Lx.addCost, onclick: () => {
        const other = [...(state.plan.budget?.other || []), {kind: 'other', label: lbl.value.slice(0, 40), amount: amt.value === '' ? null : Number(amt.value)}];
        update({...state.plan, budget: {...state.plan.budget, other}}); }})),
      h('p', {class: 'cp-small', text: Lx.budgetNote}));
  }

  // Map area: numbered positions only (relative layout, no basemap, no lines between stops).
  function mapCard() {
    const Lx = L(), it = state.it;
    if (!it) return null;
    const pts = it.days.flatMap(d => d.entries.filter(e => e.type === 'visit')).map(e => e.info.point);
    const box = h('div', {class: 'cp-map', 'data-course-map': '', role: 'img', 'aria-label': Lx.map});
    if (pts.length) {
      const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
      const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
      pts.forEach((p, k) => {
        const x = d === c ? 50 : 8 + 84 * (p.lng - c) / (d - c), y = b === a ? 50 : 8 + 84 * (b - p.lat) / (b - a);
        box.append(h('span', {class: 'cp-pin', style: `left:${x}%;top:${y}%`, text: String(k + 1)}));
      });
    }
    return h('section', {class: 'cp-card'}, h('h2', {text: Lx.map}), box, h('p', {class: 'cp-small', text: Lx.mapNote}));
  }

  function candidatesCard() {
    const Lx = L(), rec = state.rec;
    if (!rec) return null;
    return h('section', {class: 'cp-card'}, h('details', {}, h('summary', {text: Lx.recommendation + ' · ' + Lx.candidates}),
      rec.short ? h('p', {class: 'cp-hint', text: Lx.short(rec.short)}) : null,
      h('ul', {class: 'cp-cands'}, rec.ranked.map(r => h('li', {class: r.excluded ? 'cp-excluded' : ''},
        h('b', {text: nameOf(r.info.names)}), ' ',
        h('span', {class: 'cp-small', text: [r.excluded ? Lx.excluded + ': ' + Lx.reason[r.excluded] : null,
          ...r.reasons.map(x => x.startsWith('purpose:') ? Lx.purposeMatch + ' (' + x.slice(8).split(',').map(p => Lx[p]).join(', ') + ')' : Lx.reason[x] || x),
          r.km + ' km'].filter(Boolean).join(' · ')}))))));
  }

  function savedCard() {
    const Lx = L(), list = store.list();
    const name = h('input', {type: 'text', maxlength: 60, placeholder: Lx.name, value: state.plan?.name || ''});
    const file = h('input', {type: 'file', accept: 'application/json,.json', class: 'cp-file', onchange: async ev => {
      const f = ev.target.files?.[0]; if (!f) return;
      try { const p = importJson(await f.text()); state.notice = null; state.rec = null; update(p); }
      catch { state.error = Lx.importFail; render(); }
    }});
    return h('section', {class: 'cp-card cp-saved'}, h('h2', {text: Lx.saved}),
      state.plan ? h('div', {class: 'cp-row'}, name, h('button', {type: 'button', text: Lx.save, onclick: () => {
        try { state.plan = store.save({...state.plan, name: name.value}); state.notice = Lx.savedOk; state.error = null; }
        catch (e) { state.error = Lx.errors[e.message] || e.message; }
        render(); }})) : null,
      state.notice ? h('p', {class: 'cp-ok', role: 'status', text: state.notice}) : null,
      list.length ? h('ul', {class: 'cp-list'}, list.map(e => h('li', {},
        h('span', {text: (e.name || '—') + ' · ' + Lx[e.region] + ' · ' + e.date}),
        h('button', {type: 'button', text: Lx.load, onclick: () => { const p = store.load(e.id); if (p) { state.rec = null; update(p); } }}),
        h('button', {type: 'button', text: Lx.duplicate, onclick: () => { store.duplicate(e.id); render(); }}),
        h('button', {type: 'button', text: Lx.delete, onclick: () => { store.remove(e.id); render(); }})))) : h('p', {class: 'cp-small', text: Lx.noSaved}),
      h('div', {class: 'cp-row cp-wrap'},
        state.plan ? h('button', {type: 'button', text: Lx.exportJson, onclick: () => download(exportJson(state.plan), (state.plan.name || 'musubu-course') + '.json')}) : null,
        h('label', {class: 'cp-button'}, Lx.importJson, file),
        list.length ? h('button', {type: 'button', class: 'cp-danger', text: Lx.resetAll, onclick: () => { if (confirm(Lx.confirmReset)) { store.reset(); render(); } }}) : null),
      h('p', {class: 'cp-small', text: Lx.storageNote}));
  }
  function download(text, filename) {
    const url = URL.createObjectURL(new Blob([text], {type: 'application/json'}));
    const a = h('a', {href: url, download: filename.replace(/[\\/:*?"<>|]/g, '_')});
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const draft = options.restoreDraft === false ? null : store.loadDraft();
  if (draft) update(draft); else render();
  return {
    get state() { return state; }, adapter, ctx,
    setLanguage(l) { if (LANGS.includes(l)) { state.lang = l; render(); } },
    create, update, destroy() { state.controller?.abort(); root.replaceChildren(); root.classList.remove('course-planner'); }
  };
}
export {itemsByDay, DAY};
