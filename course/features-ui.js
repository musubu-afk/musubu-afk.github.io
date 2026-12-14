// PHASE 03-C screens: course home (two design options), walking course, random wheel, my own course
// start, traveller courses. Pure DOM builders around the shared planner state; the timeline, map, cost
// and saving are the existing ones in interface.js (no second implementation). All text via textContent.
import {planWalk, walkTotals, WALK} from './walk.js';
import {rouletteItems, pickIndex, landingAngle, ROULETTE_TYPES} from './roulette.js';
import {communityList, resolveStops, toPlan, shareDraft} from './community.js';
import {emptyPlan, addVisit, uid} from './itinerary.js';
import {modesFor, TRIP_TYPES} from './recommendations.js';
import {exportJson} from './storage.js';

export const FEATURES = ['recommend', 'walk', 'roulette', 'custom', 'community'];
const ICON = {recommend: '🧭', walk: '🚶', roulette: '🎡', custom: '✏️', community: '🧳'};
const MODE_ICON = {transit: '🚌', car: '🚗', walk: '🚶', bike: '🚲'};
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ui: {h, L, state, ctx, root, nameOf, options, render, go, startPlan, openPlan, edit, store, chips, field, refSelect, imgOf,
//   pickPoint, locate, canPick, canLocate, resolvePoint, resolveNames, setRegion, visited, money, duration, download}
export function createFeatures(ui) {
  const {h, L, state, options} = ui;
  const region = () => state.form.region;
  // Resident places are in the list only when the host enables them (options.includeUserPlaces); the
  // toggle then lets the visitor leave them out.
  const places = (withUser = true) => ui.ctx.candidates(region()).filter(p => withUser || p.origin !== 'user');
  const userToggle = (on, set) => options.includeUserPlaces ? h('label', {class: 'cp-check'},
    h('input', {type: 'checkbox', checked: on, onchange: e => set(e.target.checked)}), h('span', {text: L().userPlaces})) : null;
  const photo = (info, cls = 'cp-photo') => {
    const src = info && ui.imgOf(info);
    return src ? h('img', {src, alt: '', loading: 'lazy', class: cls, onerror: e => e.target.replaceWith(h('span', {class: cls + ' cp-photo-none', 'aria-hidden': 'true', text: (ui.nameOf(info.names) || '·').slice(0, 1)}))})
      : h('span', {class: cls + ' cp-photo-none', 'aria-hidden': 'true', text: (ui.nameOf(info?.names) || '·').slice(0, 1)});
  };
  const regionChips = () => ui.chips(L().region, ['nonsan', 'fukuoka'], region(), v => ui.setRegion(v));
  const heroPlace = () => places().find(p => p.image) || null;
  const outdoorTag = i => i.outdoor === true ? L().outdoor : i.outdoor === false ? L().indoor : L().indoorUnknown;

  // ---------- home ----------
  function hub() {
    const Lx = L(), n = places().length, design = state.hub;
    const switcher = options.designSwitch ? h('div', {class: 'cp-design', role: 'group', 'aria-label': Lx.designLabel},
      ['a', 'b'].map(v => h('button', {type: 'button', class: design === v ? 'on' : '', 'aria-pressed': String(design === v),
        text: v === 'a' ? Lx.designA : Lx.designB, onclick: () => { state.hub = v; ui.render(); }}))) : null;
    // The plan open in this page, else the last auto-saved draft.
    const draft = state.plan || (options.restoreDraft === false ? null : ui.store.loadDraft());
    const recent = ui.store.list().filter(e => !e.corrupted && e.region === region()).slice(0, 3);
    const resume = [
      draft ? h('button', {type: 'button', class: 'cp-resume', onclick: () => draft === state.plan ? ui.go(ui.planScreen(draft)) : ui.openPlan(draft)},
        h('span', {class: 'cp-resume-icon', 'aria-hidden': 'true', text: '↺'}),
        h('span', {class: 'cp-resume-text'}, h('b', {text: Lx.continueDraft}), h('small', {text: [draft.name || null, Lx[draft.region], draft.date].filter(Boolean).join(' · ')}))) : null,
      recent.length ? h('section', {class: 'cp-recent', 'aria-label': Lx.recentCourses}, h('h3', {text: Lx.recentCourses}),
        h('ul', {}, recent.map(e => h('li', {}, h('button', {type: 'button', onclick: () => { const p = ui.store.load(e.id); if (p) ui.openPlan(p); }},
          h('b', {text: e.name || Lx.untitled}), h('small', {text: [e.date, e.days > 1 ? Lx.daysN(e.days) : null].filter(Boolean).join(' · ')})))))) : null];
    const head = [switcher, h('div', {class: 'cp-hub-top'}, regionChips(), h('p', {class: 'cp-small', text: Lx.hubSub(Lx[region()], n)}))];
    return design === 'b' ? hubB(head, resume) : hubA(head, resume);
  }
  function hubA(head, resume) {
    const Lx = L(), hero = heroPlace(), F = Lx.feat;
    return h('div', {class: 'cp-hub cp-hub-a'}, head,
      h('button', {type: 'button', class: 'cp-hero', onclick: () => ui.go('recommend')},
        hero ? photo(hero, 'cp-hero-img') : null,
        h('span', {class: 'cp-hero-text'},
          h('span', {class: 'cp-hero-kicker', text: ICON.recommend + ' ' + F.recommend.title}),
          h('span', {class: 'cp-hero-title', text: F.recommend.desc}),
          h('span', {class: 'cp-hero-cta', text: F.recommend.cta + ' →'}),
          hero ? h('span', {class: 'cp-hero-cap', text: ui.nameOf(hero.names)}) : null)),
      h('div', {class: 'cp-tiles'}, FEATURES.slice(1).map(k => h('button', {type: 'button', class: 'cp-tile cp-tile-' + k, onclick: () => ui.go(k)},
        h('span', {class: 'cp-tile-icon', 'aria-hidden': 'true', text: ICON[k]}),
        h('span', {class: 'cp-tile-title', text: F[k].title}), h('span', {class: 'cp-tile-desc', text: F[k].desc})))),
      resume, placeStrip());
  }
  function hubB(head, resume) {
    const Lx = L(), hero = heroPlace(), F = Lx.feat;
    return h('div', {class: 'cp-hub cp-hub-b'}, head,
      h('h2', {class: 'cp-hello', text: Lx.hubHello}), resume,
      h('ul', {class: 'cp-feature-list'}, FEATURES.map((k, i) => h('li', {}, h('button', {type: 'button', class: 'cp-feature' + (i === 0 ? ' main' : ''), onclick: () => ui.go(k)},
        i === 0 && hero ? photo(hero, 'cp-feature-img') : h('span', {class: 'cp-feature-icon', 'aria-hidden': 'true', text: ICON[k]}),
        h('span', {class: 'cp-feature-text'}, h('b', {text: F[k].title}), h('small', {text: F[k].desc})),
        h('span', {class: 'cp-chev', 'aria-hidden': 'true', text: '›'}))))),
      placeStrip());
  }
  function placeStrip() {
    const Lx = L(), list = places();
    if (!list.length) return null;
    return h('section', {class: 'cp-strip', 'aria-label': Lx.placesStrip}, h('h3', {text: Lx.placesStrip}),
      h('ul', {}, list.map(p => h('li', {}, h('button', {type: 'button', class: 'cp-strip-item', onclick: () => options.onOpenPlace ? options.onOpenPlace(p.id) : startCustom([p.id])},
        photo(p, 'cp-strip-img'), h('span', {text: ui.nameOf(p.names)}))))));
  }

  // Screen title bar with a way back to the course home.
  const bar = key => h('div', {class: 'cp-screen-bar'},
    h('button', {type: 'button', class: 'cp-back', onclick: () => ui.go('hub'), 'aria-label': L().backHome}, h('span', {'aria-hidden': 'true', text: '‹'}), h('span', {text: L().backHome})),
    h('h2', {text: ICON[key] + ' ' + L().feat[key].title}));

  // ---------- walking course ----------
  function walkForm() {
    const Lx = L(), w = state.walk;
    const point = ui.resolvePoint(w.from, w.points);
    const make = () => {
      const p = ui.resolvePoint(w.from, w.points);
      if (!p) { state.error = Lx.walkNeedFrom; ui.render(); return; }
      ui.ctx.refresh();
      const res = planWalk(ui.ctx, {region: region(), date: w.date, start: w.start, from: w.from, point: p, points: w.points,
        minutes: w.minutes, km: w.km, loop: w.loop, themes: w.themes, lang: state.lang, places: places(w.userPlaces)});
      if (res.reason) { state.error = Lx.walkNone; ui.render(); return; }
      state.error = null;
      ui.startPlan(res.plan, {screen: 'walk', notice: Lx.walkPicked(res.ids.length)});
    };
    const locate = () => {
      state.locating = true; state.error = null; ui.render();
      ui.locate().then(p => {
        state.locating = false;
        if (!p) { state.error = Lx.locateFailed; ui.render(); return; }
        w.points = {...w.points, here: {lat: p.lat, lng: p.lng, name: Lx.hereLabel}}; w.from = 'pt:here'; ui.render();
      });
    };
    return h('section', {class: 'cp-card cp-form'},
      ui.field(Lx.region, regionChips()),
      ui.field(Lx.walkFrom, h('div', {class: 'cp-inline cp-wrap'},
        ui.refSelect(region(), Lx.none, w.from, v => { w.from = v; ui.render(); }, {points: w.points}),
        ui.canPick() ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.walkFromMap, onclick: async () => {
          const p = await ui.pickPoint(region()); if (p) { w.points = {...w.points, map: p}; w.from = 'pt:map'; ui.render(); } }}) : null,
        ui.canLocate() ? h('button', {type: 'button', class: 'cp-ghost', disabled: state.locating ? true : null,
          text: state.locating ? Lx.locating : '📍 ' + Lx.walkFromHere, onclick: locate}) : null),
        ui.canLocate() ? Lx.locateNote : null),
      point ? h('p', {class: 'cp-small cp-ok', text: '✓ ' + (ui.nameOf(ui.resolveNames(w.from, w.points)) || '')}) : null,
      ui.field(Lx.walkTime, ui.chips(Lx.walkTime, WALK.minutes, w.minutes, v => { w.minutes = v; ui.render(); }, {text: v => Lx.minutesN(v)})),
      ui.field(Lx.walkDistance, ui.chips(Lx.walkDistance, WALK.km, w.km, v => { w.km = v; ui.render(); }, {text: v => Lx.kmN(v)})),
      ui.field(Lx.walkTheme, ui.chips(Lx.walkTheme, WALK.themes, w.themes, v => { w.themes = w.themes.includes(v) ? w.themes.filter(x => x !== v) : [...w.themes, v]; ui.render(); }, {multi: true})),
      h('div', {class: 'cp-row2'},
        ui.field(Lx.date, h('input', {type: 'date', value: w.date, onchange: e => { w.date = e.target.value; }})),
        ui.field(Lx.start, h('input', {type: 'time', value: w.start, onchange: e => { w.start = e.target.value; }}))),
      h('label', {class: 'cp-check'}, h('input', {type: 'checkbox', checked: w.loop, onchange: e => { w.loop = e.target.checked; }}), h('span', {text: Lx.walkLoop})),
      userToggle(w.userPlaces, v => { w.userPlaces = v; }),
      h('p', {class: 'cp-small', text: Lx.walkSelectNote}),
      h('div', {class: 'cp-actions'}, h('button', {type: 'button', class: 'cp-primary', onclick: make, text: Lx.walkMake})));
  }
  // Shown above the summary of a walking plan: confirmed walking totals or why there are none.
  function walkCard() {
    const Lx = L(), t = walkTotals(state.it);
    if (!state.it) return null;
    const km = t.metres == null ? null : (t.metres / 1000).toFixed(t.metres < 10000 ? 1 : 0) + 'km';
    return h('section', {class: 'cp-card cp-walk-card'},
      h('h2', {text: ICON.walk + ' ' + Lx.walkSummary}),
      t.complete ? h('p', {class: 'cp-walk-total', text: Lx.walkRouteOk(km, ui.duration(t.minutes))})
        : t.confirmed ? h('p', {class: 'cp-note', text: Lx.walkRoutePartial(t.confirmed, t.legs)})
          : h('p', {class: 'cp-note', text: Lx.walkRouteUnknown}));
  }

  // ---------- random wheel ----------
  function rouletteScreen() {
    const Lx = L(), r = state.roulette;
    const all = places(r.userPlaces);
    const items = rouletteItems(all, {type: r.type, exclude: r.exclude, visited: ui.visited.list(), skipVisited: r.skipVisited});
    const n = items.length;
    const won = r.result && items.find(p => p.id === r.result) ? ui.ctx.info(r.result) : null;
    const spin = () => {
      if (n < 2 || r.spinning) return;
      const k = pickIndex(n);
      const target = landingAngle(k, n, {turns: reduceMotion() ? 0 : 5, from: r.rotation});
      r.spinning = true; r.result = null;
      const wheel = ui.root.querySelector('.cp-wheel-g');
      const finish = () => { r.spinning = false; r.rotation = target; r.result = items[k].id; ui.render(); ui.root.querySelector('.cp-win h3')?.focus(); };
      if (!wheel || reduceMotion()) { finish(); return; }
      ui.root.querySelector('.cp-spin').textContent = Lx.spinning;
      wheel.style.transition = 'transform 3.2s cubic-bezier(.15,.7,.2,1)';
      requestAnimationFrame(() => { wheel.style.transform = `rotate(${target}deg)`; });
      let done = false;
      const end = () => { if (!done) { done = true; finish(); } };
      wheel.addEventListener('transitionend', end, {once: true});
      setTimeout(end, 3500);
    };
    const key = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spin(); } };
    return h('section', {class: 'cp-card cp-form cp-roulette'},
      ui.field(Lx.region, regionChips()),
      ui.field(Lx.rouletteType, ui.chips(Lx.rouletteType, ROULETTE_TYPES, r.type, v => { r.type = v; r.result = null; ui.render(); }, {text: v => v === 'all' ? Lx.all : Lx[v]})),
      h('div', {class: 'cp-inline cp-wrap'},
        h('label', {class: 'cp-check'}, h('input', {type: 'checkbox', checked: r.skipVisited, onchange: e => { r.skipVisited = e.target.checked; r.result = null; ui.render(); }}), h('span', {text: Lx.skipVisited})),
        userToggle(r.userPlaces, v => { r.userPlaces = v; r.result = null; ui.render(); })),
      all.length ? h('details', {class: 'cp-more'}, h('summary', {text: Lx.rouletteExclude + (r.exclude.length ? ' · ' + r.exclude.length : '')}),
        h('div', {class: 'cp-excl'}, all.map(p => h('label', {class: 'cp-check'},
          h('input', {type: 'checkbox', checked: r.exclude.includes(p.id), onchange: e => { r.exclude = e.target.checked ? [...r.exclude, p.id] : r.exclude.filter(x => x !== p.id); r.result = null; ui.render(); }}),
          h('span', {text: ui.nameOf(p.names) + (ui.visited.has(p.id) ? ' · ' + Lx.visitedTag : '')}))))) : null,
      n < 2 ? h('p', {class: 'cp-note', role: 'status', text: Lx.rouletteFew}) : h('div', {class: 'cp-wheel-wrap'},
        wheelSvg(items, r.rotation, key),
        h('button', {type: 'button', class: 'cp-primary cp-spin', onclick: spin, disabled: r.spinning ? true : null, text: r.result ? Lx.spinAgain : Lx.spin}),
        h('p', {class: 'cp-small', text: Lx.inWheel(n) + ' · ' + Lx.spinHint})),
      h('div', {'aria-live': 'polite', class: 'cp-live'}, won ? winCard(won) : null));
  }
  function wheelSvg(items, rotation, onKey) {
    const n = items.length, R = 140, C = 150, ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, ...kids) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
    const pt = a => [C + R * Math.sin(a * Math.PI / 180), C - R * Math.cos(a * Math.PI / 180)];
    const g = el('g', {class: 'cp-wheel-g'});
    g.style.transform = `rotate(${rotation}deg)`; g.style.transformOrigin = '150px 150px';
    items.forEach((p, k) => {
      const a0 = k * 360 / n, a1 = (k + 1) * 360 / n, [x0, y0] = pt(a0), [x1, y1] = pt(a1);
      const colour = k === n - 1 && k % 4 === 0 ? 2 : k % 4; // the last segment never repeats the first one's colour
      g.append(el('path', {d: `M${C},${C} L${x0},${y0} A${R},${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1} Z`, class: 'cp-seg cp-seg-' + colour}));
      const mid = (a0 + a1) / 2, label = ui.nameOf(p.names);
      // Radial label (reads from the hub outwards), so many short segments stay legible.
      const left = mid > 180; // left half: turned the other way so the text is never upside down
      const t = el('text', {x: left ? C - 26 : C + 26, y: C, class: 'cp-seg-text', 'text-anchor': left ? 'end' : 'start', 'dominant-baseline': 'middle',
        transform: `rotate(${left ? mid + 90 : mid - 90} ${C} ${C})`});
      t.textContent = (k + 1) + ' ' + (label.length > 8 ? label.slice(0, 7) + '…' : label);
      g.append(t);
    });
    const svg = el('svg', {viewBox: '0 0 300 300', class: 'cp-wheel', role: 'img', 'aria-label': L().wheelLabel + ': ' + items.map(p => ui.nameOf(p.names)).join(', ')},
      g, el('circle', {cx: C, cy: C, r: 18, class: 'cp-wheel-hub'}), el('path', {d: 'M150,2 L138,24 L162,24 Z', class: 'cp-pointer'}));
    return h('div', {class: 'cp-wheel-box', tabindex: '0', role: 'button', 'aria-label': L().spin + ' · ' + L().spinHint, onkeydown: onKey}, svg);
  }
  function winCard(p) {
    const Lx = L(), visited = ui.visited.has(p.id);
    const fee = p.fee?.status === 'free' ? Lx.free : p.fee?.status === 'paid' ? ui.money(p.fee.amount, p.fee.currency) : Lx.feeUnknownShort;
    return h('article', {class: 'cp-win'}, photo(p, 'cp-win-img'),
      h('div', {class: 'cp-win-body'},
        h('h3', {tabindex: '-1', text: Lx.rouletteResult(ui.nameOf(p.names))}),
        h('p', {class: 'cp-tags'}, (p.themes || []).map(t => h('span', {class: 'cp-tag', text: Lx[t] || t})),
          h('span', {class: 'cp-tag', text: outdoorTag(p)}), h('span', {class: 'cp-tag', text: Lx.fee + ' ' + fee}),
          visited ? h('span', {class: 'cp-tag warn', text: Lx.visitedTag}) : null),
        p.origin === 'user' ? h('p', {class: 'cp-small', text: Lx.residentPlace}) : null,
        h('div', {class: 'cp-win-btns'},
          h('button', {type: 'button', class: 'cp-primary', text: '+ ' + Lx.addToMine, onclick: () => addToMine(p.id)}),
          options.onOpenPlace ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.open, onclick: () => options.onOpenPlace(p.id)}) : null,
          options.onDirections ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.directions, onclick: () => options.onDirections(p.id)}) : null,
          h('button', {type: 'button', class: 'cp-link', text: visited ? Lx.unmarkVisited : Lx.markVisited, onclick: () => { ui.visited.toggle(p.id); ui.render(); }}))));
  }
  // Adds to the visitor's own course: the open custom plan of this region, or a new one.
  function addToMine(id) {
    const p = state.plan;
    if (p && p.kind === 'custom' && p.region === region()) {
      try { ui.startPlan(p.items.some(i => i.placeId === id) ? p : addVisit(p, id, {index: endOfDay(p, 0)}), {screen: 'custom', editing: true, notice: L().addedToMine}); }
      catch { ui.startPlan(p, {screen: 'custom', editing: true}); }
    } else startCustom([id], {notice: L().addedToMine});
  }
  const endOfDay = (plan, d) => { let k = 0; for (let i = 0; i < plan.items.length; i++) if (plan.items[i].type === 'dayEnd') { if (k === d) return i; k++; } return plan.items.length; };

  // ---------- my own course ----------
  function customForm() {
    const Lx = L(), c = state.custom;
    return h('section', {class: 'cp-card cp-form'},
      h('p', {class: 'cp-small', text: Lx.customHint}),
      ui.field(Lx.region, regionChips()),
      h('div', {class: 'cp-row2'},
        ui.field(Lx.date, h('input', {type: 'date', value: c.date, onchange: e => { c.date = e.target.value; }})),
        ui.field(Lx.daysCount, ui.chips(Lx.daysCount, [1, 2, 3], c.days, v => { c.days = v; ui.render(); }, {text: v => Lx.daysN ? (v === 1 ? Lx.day : Lx.daysN(v)) : String(v)}))),
      ui.field(Lx.mode, ui.chips(Lx.mode, modesFor(region()), modesFor(region()).includes(c.mode) ? c.mode : 'car', v => { c.mode = v; ui.render(); }, {text: v => MODE_ICON[v] + ' ' + Lx[v]})),
      h('div', {class: 'cp-actions'}, h('button', {type: 'button', class: 'cp-primary', onclick: () => startCustom([]), text: Lx.makeEmpty})));
  }
  function startCustom(ids, {notice = null} = {}) {
    const c = state.custom, mode = modesFor(region()).includes(c.mode) ? c.mode : 'car';
    let plan = emptyPlan({region: region(), date: c.date, mode, lang: state.lang,
      days: Array.from({length: c.days}, () => ({start: TRIP_TYPES.day.start, end: TRIP_TYPES.day.end}))});
    plan.kind = 'custom';
    for (let d = 1; d < c.days; d++) plan.items.push({uid: uid(), type: 'dayEnd'});
    for (const id of ids) plan = addVisit(plan, id, {index: endOfDay(plan, 0)});
    ui.startPlan(plan, {screen: 'custom', editing: true, notice});
  }
  // Place search (multilingual names) for any plan in edit mode: photo rows, add to the shown day.
  function searchPanel(day) {
    const Lx = L(), plan = state.plan, q = (state.query || '').normalize('NFKC').toLowerCase().trim();
    const inPlan = new Set(plan.items.filter(i => i.type === 'visit').map(i => i.placeId));
    const list = ui.ctx.candidates(plan.region).filter(p => !q || Object.values(p.names || {}).some(n => String(n).normalize('NFKC').toLowerCase().includes(q)));
    const input = h('input', {type: 'search', value: state.query || '', placeholder: Lx.searchPlaceholder, 'aria-label': Lx.searchPlaces,
      oninput: e => { state.query = e.target.value; const pos = e.target.selectionStart; ui.render(); const el = ui.root.querySelector('.cp-search input'); el?.focus(); el?.setSelectionRange?.(pos, pos); }});
    return h('section', {class: 'cp-search', 'aria-label': Lx.searchPlaces}, h('h3', {text: '🔎 ' + Lx.searchPlaces}), input,
      list.length ? h('ul', {class: 'cp-results'}, list.slice(0, 12).map(p => h('li', {}, photo(p, 'cp-res-img'),
        h('span', {class: 'cp-res-main'}, h('b', {text: ui.nameOf(p.names)}), h('small', {text: [(p.themes || []).map(t => Lx[t] || t).join('·'), outdoorTag(p)].filter(Boolean).join(' · ')})),
        inPlan.has(p.id) ? h('span', {class: 'cp-tag', text: Lx.inCourse})
          : h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addToDay(day.index + 1), onclick: () => ui.edit(pl => addVisit(pl, p.id, {index: endOfDay(pl, day.index)}))}))))
        : h('p', {class: 'cp-small', text: Lx.noResults}));
  }

  // ---------- traveller courses ----------
  function communityScreen() {
    const Lx = L(), list = communityList(options.communityCourses || [], {region: region()});
    return h('section', {class: 'cp-card cp-form'},
      ui.field(Lx.region, regionChips()),
      list.length ? h('ul', {class: 'cp-community'}, list.map(courseCard)) : h('p', {class: 'cp-note', text: Lx.communityEmpty}),
      shareBox());
  }
  function courseCard(c) {
    const Lx = L(), {ok, missing} = resolveStops(c, ui.ctx), open = state.openCourse === c.id;
    const cover = ok.find(s => s.info.image)?.info;
    return h('li', {class: 'cp-ccard' + (c.test ? ' test' : '')},
      cover ? photo(cover, 'cp-ccard-img') : null,
      h('div', {class: 'cp-ccard-body'},
        c.test ? h('p', {class: 'cp-test-badge', text: Lx.communityTest}) : null,
        h('h3', {text: c.title}),
        h('p', {class: 'cp-small', text: [c.author && !c.test ? Lx.byAuthor(c.author.name) : null, c.days > 1 ? Lx.daysN(c.days) : Lx.day,
          MODE_ICON[c.mode] + ' ' + Lx[c.mode], Lx.stopsN(ok.length), ...c.purposes.map(p => Lx[p])].filter(Boolean).join(' · ')}),
        c.description ? h('p', {class: 'cp-ccard-desc', text: c.description}) : null,
        open ? h('ol', {class: 'cp-ccard-stops'}, ok.map(s => h('li', {}, photo(s.info, 'cp-res-img'),
          h('span', {text: (c.days > 1 ? Lx.dayN(s.day + 1) + ' · ' : '') + ui.nameOf(s.info.names)})))) : null,
        missing.length ? h('p', {class: 'cp-small bad', text: Lx.missingStops(missing.length)}) : null,
        h('div', {class: 'cp-win-btns'},
          h('button', {type: 'button', class: 'cp-ghost', 'aria-expanded': String(open), text: Lx.previewCourse, onclick: () => { state.openCourse = open ? null : c.id; ui.render(); }}),
          h('button', {type: 'button', class: 'cp-primary', text: Lx.importEdit, disabled: ok.length ? null : true, onclick: () => {
            const {plan, missing: gone} = toPlan(c, ui.ctx, {date: state.custom.date, lang: state.lang});
            ui.startPlan(plan, {screen: 'custom', editing: true, notice: gone.length ? Lx.missingStops(gone.length) : null}); }}))));
  }
  function shareBox() {
    const Lx = L(), saved = ui.store.list().filter(e => !e.corrupted), s = state.share;
    const plan = s.id ? ui.store.load(s.id) : null;
    const draft = plan ? shareDraft(plan, {title: s.title || plan.name, description: s.desc}) : null;
    return h('details', {class: 'cp-more cp-share'}, h('summary', {text: Lx.shareTitle}),
      h('p', {class: 'cp-small', text: Lx.shareNote}),
      saved.length ? [
        ui.field(Lx.sharePick, h('select', {onchange: e => { s.id = e.target.value || null; ui.render(); }}, h('option', {value: '', text: Lx.none}),
          saved.map(e => h('option', {value: e.id, selected: s.id === e.id, text: e.name || Lx.untitled})))),
        plan ? [
          ui.field(Lx.shareCourseTitle, h('input', {type: 'text', maxlength: 60, value: s.title || plan.name || '', onchange: e => { s.title = e.target.value; ui.render(); }})),
          ui.field(Lx.shareDesc, h('textarea', {maxlength: 400, rows: 3, class: 'cp-textarea', onchange: e => { s.desc = e.target.value; ui.render(); }}, s.desc || '')),
          draft ? h('div', {class: 'cp-share-preview', 'aria-label': Lx.sharePreviewL}, h('b', {text: Lx.sharePreviewL}), h('ul', {class: 'cp-community'}, courseCard({...draft, author: null}))) : null,
          h('div', {class: 'cp-win-btns'},
            h('button', {type: 'button', class: 'cp-ghost', text: Lx.shareExport, onclick: () => ui.download(JSON.stringify({format: 'musubu-shared-course', course: draft, plan: JSON.parse(exportJson(plan)).plan}, null, 2), (draft?.title || 'musubu-course') + '.json')}),
            h('button', {type: 'button', class: 'cp-ghost', disabled: true, text: Lx.shareDisabled}))] : null]
        : h('p', {class: 'cp-small', text: Lx.noSavedForShare}));
  }

  return {bar, hub, walkForm, walkCard, rouletteScreen, customForm, searchPanel, communityScreen, startCustom, outdoorTag};
}
