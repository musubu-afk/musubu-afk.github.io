// PHASE 03-C/04 screens: course home (design options A, B and C), walking course, random wheel,
// my own course start, traveller courses, place detail. Pure DOM builders around the shared planner
// state; the timeline, map, cost and saving are the existing ones in interface.js (no second
// implementation). All text via textContent.
import {planWalk, walkEstimate, WALK} from './walk.js?v=p09';
import {rouletteItems, pickIndex, landingAngle, WHEEL_FILTERS, categoryOf} from './roulette.js?v=p09';
import {communityList, resolveStops, toPlan, shareDraft, publicCopy, findCourses, COMMUNITY_SORTS} from './community.js?v=p09';
import {emptyPlan, addVisit, addMeal, addBreak, uid} from './itinerary.js?v=p09';
import {modesFor, TRIP_TYPES} from './recommendations.js?v=p09';
import {merchantEligible, MEAL_CATEGORIES, BREAK_CATEGORIES} from './merchants.js?v=p09';
import {fitVisit, clock} from './constraints.js?v=p09';
import {metres} from './visit-adapter.js?v=p09';


export const FEATURES = ['recommend', 'walk', 'roulette', 'custom', 'community'];
export const DESIGNS = ['a', 'b', 'c'];
// PHASE 04-B: the course menu, in this order on every screen size: 코스 (recommended + walking inside),
// 사용자 추천, 돌림판, 나만의 여행코스. MENU_SCREEN is the screen each item opens.
export const MENU = ['course', 'community', 'roulette', 'custom'];
export const MENU_SCREEN = {course: 'recommend', community: 'community', roulette: 'roulette', custom: 'custom'};
export const COURSE_KINDS = ['recommend', 'walk'];
const menuOf = screen => COURSE_KINDS.includes(screen) ? 'course' : screen;
// One line-icon set (24×24, 2px stroke, currentColor) instead of mixed emoji for the menu.
const ICON_PATHS = {
  course: ['M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z', 'M9 4v14', 'M15 6v14'],
  community: ['M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z', 'M2.5 20c.8-3.4 3.4-5.5 6.5-5.5s5.7 2.1 6.5 5.5', 'M16.5 11a2.5 2.5 0 1 0 0-5', 'M17 14.6c2.4.3 4 2.1 4.6 5.4'],
  roulette: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M12 3v7', 'M12 14v7', 'M3 12h7', 'M14 12h7'],
  custom: ['M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z', 'M3 10h18', 'M8 3v4', 'M16 3v4', 'm9 15 2 2 4-4']
};
export function menuIcon(key) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({viewBox: '0 0 24 24', width: '24', height: '24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'cp-icon'})) svg.setAttribute(k, v);
  for (const d of ICON_PATHS[key] || []) { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); svg.append(path); }
  return svg;
}
// The destination pin of the directions screen (routes/routes.css .travel-to), for the 현재 위치 buttons.
export function placePin() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({viewBox: '0 0 24 24', width: '18', height: '18', 'aria-hidden': 'true', focusable: 'false', class: 'cp-pin-icon'})) svg.setAttribute(k, v);
  path.setAttribute('d', 'M12 1a8 8 0 0 0-8 8c0 5 8 14 8 14s8-9 8-14a8 8 0 0 0-8-8zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z');
  path.setAttribute('fill', 'currentColor'); path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}
// Decorative illustrations use fixed SVG primitives only, never place or user markup.
function illustration(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 120 104');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'cp-art');
  const shape = (tag, fill, attrs) => {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [name, value] of Object.entries({fill, ...attrs})) el.setAttribute(name, value);
    svg.append(el);
  };
  const path = (fill, d) => shape('path', fill, {d});
  const dot = (fill, cx, cy, r) => shape('circle', fill, {cx, cy, r});
  const white = '#fff', ink = '#254165', gold = '#ffbc55', skin = '#ffdaae';
  if (key === 'course') {
    path(white,'M3 60 36 29 67 35 91 12 119 48 85 92 52 85 29 98Z');
    path('#bddd9b','M8 60 36 34 52 81 30 93Z M68 39 91 17 114 48 85 87Z');
    path('#daefbe','M36 34 68 39 85 87 52 81Z');
    path('#87d6e6','M17 52 22 47 52 62 75 54 106 59 101 65 75 60 52 69Z');
    shape('path','none',{stroke:white,'stroke-width':4,d:'M16 74 37 54 70 74 98 39 M53 36 61 60 44 85'});
    for (const [x,y] of [[41,26],[89,54]]) {
      shape('path','#ed575b',{transform:'translate('+x+' '+y+')',d:'M0 23Q-20 1-7-8A11 11 0 0 1 9 7Z'});
      dot(white,x,y,4);
    }
  } else if (key === 'community') {
    path(gold,'M8 103 17 69Q33 54 52 66L64 104Z');
    dot('#543533',34,42,18); dot(skin,36,45,13);
    path(gold,'M12 39Q14 14 37 18L47 30 60 34Z');
    path(skin,'M13 76 27 48 34 52 21 85Z M53 80 45 51 51 48 64 74Z');
    shape('rect',ink,{x:23,y:42,width:29,height:17,rx:4});dot('#92cfee',39,51,7);dot(ink,39,51,4);
    path('#659ddb','M57 104 61 54Q78 42 96 53L120 87V104Z');
    dot(skin,79,34,18);path(ink,'M66 24 95 18Q109 37 89 50L75 45 78 33Z');
    path(gold,'M48 14 66 16Q84-2 99 16L101 26 67 22Z');
    path(ink,'M69 51Q80 51 84 69L112 71 119 104H78L79 76Z');
    path('#39659b','M83 78Q101 52 118 82L120 104H85Z');
    path('#79afe4','M88 89H115V93H88Z');
  } else if (key === 'roulette') {
    path('#e89637','M42 102 60 68 80 102Z');dot('#eda442',60,53,46);dot(white,60,53,42);
    ['#ffdb70','#ffada9','#99c6fc','#9cdab3','#c3acf2','#ffb557'].forEach((color,i) =>
      shape('path',color,{d:'M60 53V13A40 40 0 0 1 94.64 33Z',transform:'rotate('+i*60+' 60 53)'}));
    dot(white,60,53,7);path('#ef8f21','M51 2H69L60 20Z');
  } else {
    for (const [x,y,w,h,fill] of [[20,23,83,70,'#a48ae2'],[20,36,83,54,white],[33,14,7,18,gold],[82,14,7,18,gold],[54,49,36,5,'#dedaef'],[54,70,28,5,'#dedaef']])
      shape('rect',fill,{x,y,width:w,height:h,rx:4,transform:'rotate(-14 60 54)'});
    shape('path','none',{d:'M32 50l5 6 10-12M32 70l5 6 10-12',stroke:'#9563d4','stroke-width':4,transform:'rotate(-14 60 54)'});
  }
  return svg;
}
const ICON = {recommend: '🧭', walk: '🚶', roulette: '🎡', custom: '✏️', community: '🧳'};
const MODE_ICON = {transit: '🚌', car: '🚗', walk: '🚶', bike: '🚲'};
const THEME_ICON = {nature: '🌿', history: '🏯', photo: '📷', food: '🍜', family: '👪', friends: '🤝'};
const HOME_THEMES = ['nature', 'history', 'photo', 'food'];
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const km = m => m == null ? '' : m < 1000 ? Math.round(m / 10) * 10 + 'm' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + 'km';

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
  // A missing photo is never replaced by another place's photo: a themed placeholder says what it is.
  const placeholder = (info, cls) => h('span', {class: cls + ' cp-photo-none cp-ph-' + (info?.themes?.[0] || 'none'), 'aria-hidden': 'true'},
    h('span', {class: 'cp-ph-icon', text: THEME_ICON[info?.themes?.[0]] || '📍'}),
    h('span', {class: 'cp-ph-name', text: ui.nameOf(info?.names) || ''}));
  const photo = (info, cls = 'cp-photo') => {
    const src = info && ui.imgOf(info);
    return src ? h('img', {src, alt: '', loading: 'lazy', class: cls, onerror: e => e.target.replaceWith(placeholder(info, cls))}) : placeholder(info, cls);
  };
  // Fukuoka first (presentation in Japan); Nonsan stays one tap away and keeps all its data.
  const regionChips = () => ui.chips(L().region, ['fukuoka', 'nonsan'], region(), v => ui.setRegion(v));
  // Display order for home cards: places with a photo first (official before resident), newest resident
  // registrations next. Only the order changes; every approved place stays in the list.
  // A day-trip place outside the city (e.g. 由布院) comes after the city's own places.
  const shown = () => places().map((p, k) => ({p, k})).sort((a, b) => (a.p.image ? 0 : 1) - (b.p.image ? 0 : 1)
    || (a.p.outOfArea ? 1 : 0) - (b.p.outOfArea ? 1 : 0)
    || (a.p.origin === 'official' ? 0 : 1) - (b.p.origin === 'official' ? 0 : 1)
    || (Date.parse(b.p.createdAt || '') || 0) - (Date.parse(a.p.createdAt || '') || 0) || a.k - b.k).map(x => x.p);
  // The banner shows a registered place of the region with its own photo (official first), never a stock image.
  const heroPlace = () => shown().find(p => p.image) || null;
  const outdoorTag = i => i.outdoor === true ? L().outdoor : i.outdoor === false ? L().indoor : L().indoorUnknown;

  // ---------- home ----------
  // Real counts only: registered places, wheel entries, saved courses and published traveller courses.
  function homeStats() {
    const list = places();
    const themes = HOME_THEMES.map(t => [t, list.filter(p => (p.themes || []).includes(t)).length]).filter(([, n]) => n > 0);
    return {n: list.length, wheel: rouletteItems(list).length, themes,
      saved: ui.store.list().filter(e => !e.corrupted && e.region === region()).length,
      community: communityList(options.communityCourses || [], {region: region()}).length};
  }
  const countOf = (k, st) => L().tileCount[k](k === 'roulette' ? st.wheel : k === 'custom' ? st.saved : k === 'community' ? st.community : st.n);
  const categoryTag = p => {
    const key = categoryOf(p) || p.themes?.[0];
    const label = options.categoryLabel?.(p.id) || L()[key];
    return label ? h('span', {class:'cp-category p5-tag', text:label}) : null;
  };
  const metadata = p => h('small', {class:'cp-place-meta'}, categoryTag(p),
    p.outOfArea ? L().nearArea : null, typeof p.outdoor === 'boolean' ? outdoorTag(p) : null);
  const themeChips = st => st.themes.length ? h('span', {class: 'cp-theme-chips'}, st.themes.map(([t, n]) =>
    h('span', {class: 'cp-theme-chip', text: THEME_ICON[t] + ' ' + L().themeCount(L()[t], n)}))) : null;
  function hub() {
    const Lx = L(), design = DESIGNS.includes(state.hub) ? state.hub : 'a', st = homeStats();
    const switcher = options.designSwitch ? h('div', {class: 'cp-design-row'},
      h('div', {class: 'cp-design', role: 'group', 'aria-label': Lx.designLabel}, DESIGNS.map(v => h('button', {type: 'button', class: design === v ? 'on' : '',
        'aria-pressed': String(design === v), text: Lx['design' + v.toUpperCase()], onclick: () => { state.hub = v; ui.render(); }}))),
      h('small', {class: 'cp-design-note', text: Lx.designNote})) : null;
    // The plan open in this page, else the last auto-saved draft.
    const draft = state.plan || (options.restoreDraft === false ? null : ui.store.loadDraft());
    const recent = ui.store.list().filter(e => !e.corrupted && e.region === region()).slice(0, 3);
    const resume = [
      draft ? h('button', {type: 'button', class: 'cp-resume', onclick: () => ui.resume(draft)},
        h('span', {class: 'cp-resume-icon', 'aria-hidden': 'true', text: '↺'}),
        h('span', {class: 'cp-resume-text'}, h('b', {text: Lx.continueDraft}), h('small', {text: [draft.name || null, Lx[draft.region], draft.date].filter(Boolean).join(' · ')}))) : null,
      recent.length ? h('section', {class: 'cp-recent', 'aria-label': Lx.recentCourses}, h('h3', {text: Lx.recentCourses}),
        h('ul', {}, recent.map(e => h('li', {}, h('button', {type: 'button', onclick: () => { const p = ui.store.load(e.id); if (p) ui.openPlan(p); }},
          h('b', {text: e.name || Lx.untitled}), h('small', {text: [e.date, e.days > 1 ? Lx.daysN(e.days) : null].filter(Boolean).join(' · ')})))))) : null];
    const head = [switcher, h('div', {class: 'cp-hub-top'}, regionChips(), design === 'c' ? null : h('p', {class: 'cp-small', text: Lx.hubSub(Lx[region()], st.n)}))];
    return design === 'b' ? hubB(head, resume, st) : design === 'c' ? hubC(head, resume, st) : hubA(head, resume, st);
  }
  // A · photo-led: a large photo of a registered place, feature cards with live counts, a photo strip.
  function hubA(head, resume, st) {
    const Lx = L(), hero = heroPlace(), F = Lx.feat;
    return h('div', {class: 'cp-hub cp-hub-a', 'data-design': 'a'}, head,
      h('button', {type: 'button', class: 'cp-hero', onclick: () => ui.go('recommend')},
        hero ? photo(hero, 'cp-hero-img') : null,
        h('span', {class: 'cp-hero-text'},
          h('span', {class: 'cp-hero-kicker', text: ICON.recommend + ' ' + Lx.heroKicker(Lx[region()]) + ' · ' + F.recommend.title}),
          h('span', {class: 'cp-hero-title', text: F.recommend.desc}),
          themeChips(st),
          h('span', {class: 'cp-hero-cta', text: F.recommend.cta + ' →'}),
          hero ? h('span', {class: 'cp-hero-cap', text: '📷 ' + ui.nameOf(hero.names)}) : null)),
      h('div', {class: 'cp-tiles'}, FEATURES.slice(1).map(k => h('button', {type: 'button', class: 'cp-tile cp-tile-' + k, onclick: () => ui.go(k)},
        h('span', {class: 'cp-tile-icon', 'aria-hidden': 'true', text: ICON[k]}),
        h('span', {class: 'cp-tile-title', text: F[k].title}), h('span', {class: 'cp-tile-desc', text: F[k].desc}),
        h('span', {class: 'cp-count', text: countOf(k, st)})))),
      resume, placeStrip());
  }
  // B · task-led: no decoration, one row per feature with what is available right now.
  function hubB(head, resume, st) {
    const Lx = L(), F = Lx.feat;
    return h('div', {class: 'cp-hub cp-hub-b', 'data-design': 'b'}, head,
      h('h2', {class: 'cp-hello', text: Lx.hubHello}), resume,
      h('ul', {class: 'cp-feature-list'}, FEATURES.map((k, i) => h('li', {}, h('button', {type: 'button', class: 'cp-feature' + (i === 0 ? ' main' : ''), onclick: () => ui.go(k)},
        h('span', {class: 'cp-feature-icon', 'aria-hidden': 'true', text: ICON[k]}),
        h('span', {class: 'cp-feature-text'}, h('b', {text: F[k].title}), h('small', {text: F[k].desc})),
        h('span', {class: 'cp-count', text: countOf(k, st)}),
        h('span', {class: 'cp-chev', 'aria-hidden': 'true', text: '›'}))))),
      placeList(st));
  }
  // C · final candidate (PHASE 04-B): a short photo banner of a registered place (information only, not a
  // fifth feature), the four menu items in a 2×2 grid, then theme suggestions from the region's places.
  function profile() {
    const account = document.querySelector('.coupon-account-button');
    if (!account || !window.MUSUBU_ACCOUNT_PANEL) return null;
    const signed = window.MUSUBU_ACCOUNT?.currentPolicy?.kind;
    const title = signed && signed !== 'guest' ? L().account : L().login;
    return h('button',{type:'button',class:'cp-profile',title,'aria-label':title,'aria-haspopup':'dialog',
      onclick:()=>document.querySelector('.coupon-account-button')?.click()},window.MUSUBU_ACCOUNT_PANEL.icon('user'));
  }
  function art(key) {
    const icons={
      course:new URL('./art/course.webp',import.meta.url),
      community:new URL('./art/community.webp',import.meta.url),
      custom:new URL('./art/custom.webp',import.meta.url),
      roulette:new URL('./art/roulette.webp',import.meta.url)
    };
    return h('img',{class:'cp-art',alt:'',src:icons[key].href,
      onerror:e=>e.currentTarget.replaceWith(illustration(key))});
  }
  function guide(pose, text = L().guide[pose]) {
    const key=pose==='recommend'?'course':pose;
    return h('div',{class:'cp-guide cp-scene-'+pose},landscape(region()),
      h('div',{},L().travelMenu[key]?h('h2',{},menuIcon(key),L().travelMenu[key].title):null,h('strong',{text})),mumu(pose));
  }
  // One step back. Returns false on the course home, where the host page's own back (→ site home) applies.
  function back() {
    if(state.screen==='hub') return false;
    if(state.screen==='community' && state.openCourse) {
      if(state.community.confirm)state.community.confirm=false;
      else { state.openCourse=null; state.community.map=null; }
    } else if(state.screen==='roulette' && state.roulette.phase!=='choose'){
      state.roulette.spinId++;
      Object.assign(state.roulette,{spinning:false,phase:'choose',pool:null,result:null});
    } else if(state.screen==='custom' && state.view==='result'){
      if(state.editing)state.editing=false;
      else state.view='setup';
    } else if(state.screen==='recommend' && state.view==='result'){
      if(state.busy)state.controller?.abort();
      state.view='setup';
    } else { ui.go('hub'); return true; }
    ui.render(); ui.root.scrollIntoView({block:'start'});
    return true;
  }
  function hubC(head, resume, st) {
    const l=L(), M=l.travelMenu;
    const preview = h('section',{class:'cp-peek'});
    function show(k) {
      const candidates=shown().filter(p=>p.image&&!p.outOfArea);
      const photos=[candidates[0],candidates.find(p=>categoryOf(p)==='cafe'),candidates.find(p=>p.themes.includes('history'))];
      for(const p of candidates) if(!photos.includes(p)) photos.push(p);
      preview.replaceChildren(h('div',{},h('small',{text:'✦ '+l.previewTitle}),h('h3',{text:k==='community'?l.travellers:M[k].title}),
        h('span',{text:k==='community'&&!st.community?l.noShared:l.guide[MENU_SCREEN[k]]})),
        h('div',{class:'cp-prints'},[...new Set(photos.filter(Boolean))].slice(0,3).map(p=>photo(p,'cp-print'))),
        h('button',{type:'button',class:'cp-primary',text:(k==='community'?l.browseShared:M[k].title)+'  →',onclick:()=>ui.go(MENU_SCREEN[k])}));
    }
    show('community');
    return h('div',{class:'cp-hub cp-hub-c','data-design':'c'},head,
      h('section',{class:'cp-guide cp-welcome cp-'+region()},landscape(region()),
        h('div',{},h('h2',{},menuIcon('course'),l.title),h('strong',{text:l.welcomeRegion(l[region()])}),
          h('button',{type:'button',class:'cp-region-pill',text:'⌖  '+l[region()]+'  ﹀',onclick:()=>ui.setRegion(region()==='fukuoka'?'nonsan':'fukuoka')}),
          h('small',{class:'cp-forecast',text:ui.forecastText()})),mumu()),
      h('nav',{class:'cp-menu','aria-label':l.menuLabel}, MENU.map((k,i)=>h('button',{type:'button',
        class:'cp-menu-btn cp-menu-'+k,'data-menu':k,onfocus:()=>show(k),onmouseenter:()=>show(k),
        onclick:()=>ui.go(MENU_SCREEN[k])},art(k),
        h('span',{class:'cp-menu-text'},h('b',{text:M[k].title}),h('small',{text:M[k].desc})),
        h('span',{class:'cp-arr','aria-hidden':'true',text:'›'})))),
      preview,resume,suggestions());
  }
  // The course home ends with these theme cards; the full place list lives in 관광지 / 가맹점.
  function suggestions() {
    const l = L(), cards = [], used = new Set(), covers = new Set();
    const candidates = shown().filter(p=>!p.outOfArea);
    // 'food' already covers cafés, so there is no separate café card. A theme appears only when it has a
    // registered place that no earlier card stands for; its cover is a place whose main theme it is.
    for (const theme of ['nature','food','history','shopping','photo']) {
      const all = candidates.filter(p => p.themes.includes(theme) || (theme === 'food' && categoryOf(p) === 'cafe') ||
        (theme === 'shopping' && p.category === 'gift'));
      const own = all.filter(p => p.themes[0] === theme);
      const fresh = [...own, ...all.filter(p => !own.includes(p))].filter(p => !used.has(p.id));
      if (!fresh.length) continue;
      const cover = fresh.find(p=>p.image && !covers.has(p.image)) || fresh[0];
      const stops = [cover, ...fresh.filter(p => p !== cover)].slice(0,3);
      (own.length ? own : stops).forEach(p => used.add(p.id));
      if (cover.image) covers.add(cover.image);
      cards.push(h('button',{type:'button',class:'cp-trip-card',onclick:() => ui.suggest(theme, all.length < 2 && theme !== 'nature' ? [theme,'nature'] : null)},
        photo(cover,'cp-trip-image'), h('span',{text:l.day}), h('b',{text:l.themeName[theme] || l[theme]}),
        h('small',{text:stops.map(p => ui.nameOf(p.names)).join(' · ')})));
    }
    if (!cards.length) return null;
    return h('section',{class:'cp-suggestions'}, h('div',{class:'cp-spots-head'},h('h3',{text:l.discover}),
      cards.length > 3 ? h('button',{type:'button',class:'cp-link',text:state.moreTrips ? l.seeLess : l.seeAllN(cards.length),
        onclick:()=>{state.moreTrips=!state.moreTrips; ui.render();}}) : null),
      h('div',{class:'cp-trip-row'},state.moreTrips ? cards : cards.slice(0,3)));
  }
  const openPlace = p => options.onOpenPlace ? options.onOpenPlace(p.id) : openDetail(p.id);
  function placeStrip() {
    const Lx = L(), list = places();
    if (!list.length) return null;
    return h('section', {class: 'cp-strip', 'aria-label': Lx.placesStrip}, h('h3', {text: Lx.placesStrip}),
      h('ul', {}, list.map(p => h('li', {}, h('button', {type: 'button', class: 'cp-strip-item', onclick: () => openPlace(p)},
        photo(p, 'cp-strip-img'), h('span', {text: ui.nameOf(p.names)}))))));
  }
  function placeList(st) {
    const Lx = L(), list = places();
    if (!list.length) return null;
    return h('details', {class: 'cp-more cp-place-list'}, h('summary', {text: Lx.allPlaces(st.n)}),
      h('ul', {}, list.map(p => h('li', {}, h('button', {type: 'button', class: 'cp-place-row', onclick: () => openPlace(p)},
        h('span', {class: 'cp-place-row-icon', 'aria-hidden': 'true', text: THEME_ICON[p.themes?.[0]] || '📍'}),
        h('span', {class: 'cp-res-main'}, h('b', {text: ui.nameOf(p.names)}), metadata(p)),
        h('span', {class: 'cp-chev', 'aria-hidden': 'true', text: '›'}))))));
  }
  function placeCards() {
    const Lx = L(), list = places();
    if (!list.length) return null;
    return h('section', {class: 'cp-place-cards', 'aria-label': Lx.placesStrip}, h('h3', {text: Lx.placesStrip}),
      h('ul', {}, list.map(p => h('li', {}, h('button', {type: 'button', class: 'cp-place-card', onclick: () => openPlace(p)},
        photo(p, 'cp-place-card-img'), h('b', {text: ui.nameOf(p.names)}), metadata(p))))));
  }

  const title = () => state.screen === 'hub' ? L().title : L().title + ' - ' + L().travelMenu[menuOf(state.screen)].title;
  // Screen title bar with a way back to the course home.
  // 코스 (recommended / walking) is one menu item: its two kinds are a switch under the title.
  const bar = key => {
    const Lx = L(), m = menuOf(key), kinds = m === 'course' && !ui.root.classList.contains('cp-show-result');
    // On the live site the page header carries the title, the back button and the profile (options.hostHeader).
    if (options.hostHeader && !kinds) return null;
    return h('div', {class: 'cp-screen-bar' + (m === 'course' ? ' cp-course-bar' : '')},
      options.hostHeader ? null : h('div', {class: 'cp-screen-title'},
        h('button', {type: 'button', class: 'cp-back', onclick: back, 'aria-label': Lx.previousStep}, h('span', {'aria-hidden': 'true', text: '‹'}), h('span', {text: Lx.backHome})),
        h('h2', {text: title()}), profile()),
      kinds ? h('div', {class: 'cp-course-kinds', role: 'group', 'aria-label': Lx.courseTabs}, COURSE_KINDS.map(k => h('button', {type: 'button',
        class: k === key ? 'on' : '', 'aria-pressed': String(k === key), onclick: () => { if (k !== key) ui.go(k); }},
        h('b', {text: k === 'walk' ? Lx.shortTrip : Lx.travelMenu.course.title}), h('small', {text: k === 'walk' ? [30,60,120].map(n=>ui.duration(n)).join(' · ') : Lx.kindDesc[k]})))) : null);
  };
  const step = (n, title, ...kids) => h('fieldset', {class: 'cp-step'}, h('legend', {}, h('span', {class: 'cp-step-n', 'aria-hidden': 'true', text: String(n)}), h('span', {text: title})), kids);

  // ---------- place detail (standalone; a host page passes onOpenPlace instead) ----------
  function openDetail(id) { state.detail = id; ui.render(); }
  function hoursLine(info, date) {
    const Lx = L();
    if (info.hours === 'always') return Lx.alwaysOpen;
    if (info.hours === 'daylight') return Lx.daylight;
    if (!info.schedule || !date) return Lx.issue.unknown;
    const f = fitVisit(info.schedule, date, 0, 1);
    if (['holiday', 'confirm', 'unknown'].includes(f.issue)) return Lx.issue[f.issue];
    if (f.close == null) return Lx.issue.unknown;
    return clock(f.start) + '–' + clock(f.close) + (f.lastEntry != null && f.lastEntry < f.close ? ' · ' + Lx.lastEntryAt(clock(f.lastEntry)) : '');
  }
  function detailDialog() {
    const Lx = L(), p = state.detail ? ui.ctx.info(state.detail) : null;
    const target=destinationPicker(state.detail);
    if (!p) return null;
    const date = state.plan?.region === p.region ? state.plan.date : state.form.date;
    const close = () => { state.detail = null; ui.render(); };
    const fee = p.fee?.status === 'free' ? Lx.free : p.fee?.status === 'paid' ? ui.money(p.fee.amount, p.fee.currency) : p.fee?.status === 'conflict' ? Lx.conflictFee : Lx.feeUnknownShort;
    const other = [p.names.original, p.names.ja].filter(n => n && n !== ui.nameOf(p.names));
    const intro = p.intro ? ui.nameOf(p.intro) : '';
    const sources = (p.sources || []).filter(s => /^https:\/\//.test(s.url || '')).slice(0, 3);
    const row = (k, v) => v ? h('div', {}, h('dt', {text: k}), h('dd', {text: v})) : null;
    return h('div', {class: 'cp-overlay', onclick: e => { if (e.target === e.currentTarget) close(); }},
      h('div', {class: 'cp-dialog cp-detail', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cp-detail-h', onkeydown: e => { if (e.key === 'Escape') close(); }},
        photo(p, 'cp-detail-img'),
        h('div', {class: 'cp-dialog-head'}, h('h2', {id: 'cp-detail-h', text: ui.nameOf(p.names)}),
          h('button', {type: 'button', class: 'cp-x', 'data-autofocus': '', 'aria-label': Lx.close, text: '×', onclick: close})),
        other.length ? h('p', {class: 'cp-small', text: [...new Set(other)].join(' · ')}) : null,
        h('p', {class: 'cp-tags'}, categoryTag(p),
          h('span', {class: 'cp-tag', text: outdoorTag(p)}), ui.visited.has(p.id) ? h('span', {class: 'cp-tag warn', text: Lx.visitedTag}) : null),
        h('section', {class: 'cp-detail-intro'}, h('h3', {text: Lx.intro}),
          intro ? [h('p', {text: intro}), h('small', {class: 'cp-small', text: Lx.introBasis})]
            : p.residentNote ? h('p', {text: p.residentNote})
              : h('p', {class: 'cp-small', text: Lx.noIntro})),
        h('dl', {class: 'cp-facts'},
          row(Lx.visitDay + (date ? ' (' + date + ')' : ''), hoursLine(p, date)),
          row(Lx.fee, fee),
          row(Lx.stayL, ui.duration(p.stay.minutes) + ' · ' + (Lx.stayBasis[p.stay.basis] || '')),
          row(Lx.address, p.address)),
        sources.length ? h('p', {class: 'cp-small'}, Lx.sourcesL + ': ', sources.map((s, k) => [k ? ' · ' : '',
          h('a', {href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.label || new URL(s.url).host})])) : null,
        h('div', {class: 'cp-win-btns'},
          target.select,h('button', {type: 'button', class: 'cp-primary', text: '+ ' + Lx.addToMine, onclick: () => { state.detail = null; target.add(); }}),
          directionsButton(p))));
  }
  // Directions open in the host's existing directions screen; before integration the button says so.
  const directionsButton = p => options.onDirections
    ? h('button', {type: 'button', class: 'cp-ghost', text: L().directions, onclick: () => options.onDirections(p.id, {lat: p.point.lat, lng: p.point.lng, region: p.region})})
    : h('button', {type: 'button', class: 'cp-ghost', disabled: true, title: L().directionsSoonNote, text: L().directionsSoon});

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
      step(1, Lx.stepWhere, h('div', {class: 'cp-inline cp-wrap'},
        ui.refSelect(region(), Lx.none, w.from, v => { w.from = v; ui.render(); }, {points: w.points}),
        ui.canPick() ? h('button', {type: 'button', class: 'cp-ghost', text: Lx.walkFromMap, onclick: async () => {
          const p = await ui.pickPoint(region()); if (p) { w.points = {...w.points, map: p}; w.from = 'pt:map'; ui.render(); } }}) : null,
        ui.canLocate() ? h('button', {type: 'button', class: 'cp-ghost', disabled: state.locating ? true : null, onclick: locate}, state.locating ? Lx.locating : [placePin(), Lx.walkFromHere]) : null),
        ui.canLocate() ? h('small', {class: 'cp-hint', text: Lx.locateNote}) : null,
        point ? h('p', {class: 'cp-small cp-ok', text: '✓ ' + (ui.nameOf(ui.resolveNames(w.from, w.points)) || '')}) : null),
      step(2, Lx.stepHowLong,
        ui.field(Lx.walkTime, ui.chips(Lx.walkTime, WALK.minutes, w.minutes, v => { w.minutes = v; ui.render(); }, {text: v => ui.duration(v)})),
        ui.field(Lx.walkDistance, ui.chips(Lx.walkDistance, WALK.km, w.km, v => { w.km = v; ui.render(); }, {text: v => Lx.kmN(v)}))),
      step(3, Lx.stepTheme, ui.chips(Lx.walkTheme, WALK.themes, w.themes, v => { w.themes = w.themes.includes(v) ? w.themes.filter(x => x !== v) : [...w.themes, v]; ui.render(); }, {multi: true})),
      h('details', {class: 'cp-more'}, h('summary', {text: Lx.moreConditions}),
        h('div', {class: 'cp-row2'},
          ui.field(Lx.date, h('input', {type: 'date', value: w.date, onchange: e => { w.date = e.target.value; }})),
          ui.field(Lx.start, h('input', {type: 'time', value: w.start, onchange: e => { w.start = e.target.value; }}))),
        h('label', {class: 'cp-check'}, h('input', {type: 'checkbox', checked: w.loop, onchange: e => { w.loop = e.target.checked; }}), h('span', {text: Lx.walkLoop})),
        userToggle(w.userPlaces, v => { w.userPlaces = v; })),
      h('p', {class: 'cp-small', text: Lx.walkSelectNote}),
      h('div', {class: 'cp-actions'}, h('button', {type: 'button', class: 'cp-primary', onclick: make, text: Lx.walkMake})));
  }
  // Above the summary of a walking plan: the order, each hop with its kind of distance, the totals.
  // A straight line is always labelled as such; a walking distance only comes from an engine leg.
  function walkCard() {
    const Lx = L(), it = state.it;
    if (!it) return null;
    const est = walkEstimate(it);
    const shops = (state.category?[]:options.shops || []).filter(s => merchantEligible(s) && s.region === state.plan.region);
    const stops = it.days.flatMap(d => d.entries.filter(e => e.type === 'visit'));
    const nearShops = new Set(stops.flatMap(e => shops.filter(s => e.info.point && metres(e.info.point, {lat: Number(s.latitude), lng: Number(s.longitude)}) <= 500).map(s => s.shop_id || s.id)));
    const confirmedHops = est.hops.filter(x => x.basis === 'route').length;
    return h('section', {class: 'cp-card cp-walk-card'},
      h('h2', {text: ICON.walk + ' ' + Lx.walkSummary}),
      est.confirmed ? h('p', {class: 'cp-walk-total', text: Lx.walkRouteOk(km(est.routeM), ui.duration(est.routeMin))})
        : h('p', {class: 'cp-note', text: confirmedHops ? Lx.walkRoutePartial(confirmedHops, est.hops.length) : Lx.walkRouteUnknown}),
      h('h3', {class: 'cp-walk-h', text: Lx.walkPlanTitle}),
      h('ol', {class: 'cp-hops'}, est.hops.map((x, k) => h('li', {class: 'cp-hop cp-hop-' + x.basis},
        h('span', {class: 'cp-dot', text: k < stops.length ? String(k + 1) : '↩'}),
        h('span', {class: 'cp-hop-main'},
          h('b', {text: k < stops.length ? x.to : Lx.walkBackHome}),
          h('small', {text: x.basis === 'route' ? Lx.hopRoute(km(x.routeM), ui.duration(x.routeMin)) + (x.mock ? ' · ' + Lx.testLeg : '')
            : x.straightM != null ? Lx.hopStraight(km(x.straightM)) : Lx.unknownShort}))))),
      h('ul', {class: 'cp-walk-sum'},
        h('li', {text: Lx.walkStays(ui.duration(est.stays))}),
        est.confirmed ? h('li', {class: 'cp-ok', text: Lx.walkTotalOk(ui.duration(est.totalMin))})
          : [h('li', {text: Lx.walkStraightTotal(km(est.straightM))}), h('li', {text: Lx.walkTotalUnknown})],
        nearShops.size ? h('li', {text: Lx.walkMerchants(nearShops.size)}) : null),
      h('button', {type: 'button', class: 'cp-link', text: '🗺 ' + Lx.walkPreviewMap, onclick: () => { state.tab = 'map'; ui.render(); ui.root.querySelector('.cp-panel-map')?.scrollIntoView?.({block: 'start'}); }}));
  }

  // ---------- random wheel ----------
  function rouletteScreen() {
    const Lx = L(), r = state.roulette;
    const all = places(r.userPlaces);
    const day = new Intl.DateTimeFormat('en-CA',{timeZone:region()==='fukuoka'?'Asia/Tokyo':'Asia/Seoul'}).format(new Date());
    const historyKey='musubu.course.picks.'+region();
    if(r.historyKey!==historyKey || r.day!==day) {
      Object.assign(r,{day,historyKey,history:[],pool:null,result:null});
      try {
        const saved=JSON.parse(localStorage.getItem(historyKey));
        if(saved?.day===day && Array.isArray(saved.ids)) r.history=saved.ids.filter(id=>typeof id==='string');
      } catch { /* session only */ }
    }
    function remember(ids) {
      r.history=ids;
      try { localStorage.setItem(historyKey,JSON.stringify({day,ids})); } catch { /* session only */ }
    }
    const eligible = rouletteItems(all,{type:r.type,exclude:r.exclude,visited:ui.visited.list(),skipVisited:r.skipVisited});
    const remaining=eligible.filter(p=>r.skipRecent===false || !r.history.includes(p.id));
    const signature=JSON.stringify([r.type,r.skipRecent,eligible.map(p=>p.id)]);
    if(r.result && eligible.some(p=>p.id===r.result)) r.signature=signature;
    if(signature!==r.signature || !r.pool) {
      r.signature=signature;
      r.result=null;
      const bag=remaining.slice();
      r.pool=[];
      while(bag.length && r.pool.length<8) r.pool.push(bag.splice(pickIndex(bag.length),1)[0].id);
      r.rotation=0;
    }
    // Keep the pointer aligned if an approval arrives during a draw. Drop withdrawn labels.
    const items=r.pool.map(id=>eligible.find(p=>p.id===id) || {id,names:{ko:'—'}});
    const n=items.length, won=r.result && ui.ctx.info(r.result);
    function redraw(auto=false) {
      r.pool=null;
      ui.render();
      if(auto) ui.root.querySelector('.cp-spin')?.click();
    }
    const spin = () => {
      if (!n || r.spinning) return;
      if(won && (r.skipRecent!==false || r.pool.some(id=>!eligible.some(p=>p.id===id)))) return redraw(true);
      const k=pickIndex(n);
      const spinId=r.spinId=(r.spinId||0)+1;
      const wheel=ui.root.querySelector('.cp-wheel-g');
      const panel=ui.root.querySelector('.cp-roulette');
      const from=r.rotation, target=landingAngle(k,n,{turns:5,from});
      r.spinning=true;
      r.result=null;
      panel.querySelector('.cp-live').hidden=false;
      panel.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
      panel.querySelectorAll('.cp-seg.win').forEach(el=>el.classList.remove('win'));
      panel.classList.add('spinning');
      panel.querySelector('.cp-wheel-box').setAttribute('aria-busy','true');
      wheel.closest('.cp-dial').scrollIntoView({block:'center',behavior:'instant'});
      const finish=()=>{
        if(r.spinId!==spinId) return;
        r.spinning=false;
        const current=rouletteItems(places(r.userPlaces),{type:r.type,exclude:r.exclude,visited:ui.visited.list(),skipVisited:r.skipVisited});
        if(!current.some(p=>p.id===items[k].id)){r.phase='choose';return redraw();}
        r.rotation=target%360;
        r.phase='result';r.result=items[k].id;
        remember([...r.history.filter(x=>x!==r.result),r.result]);
        ui.render();
        ui.root.querySelector('.cp-win h3')?.focus({preventScroll:true});
        ui.root.scrollIntoView({block:'start'});
      };
      if(reduceMotion()) return finish();
      let start=null;
      function frame(t) {
        if(r.spinId!==spinId || !wheel.isConnected) return;
        start??=t;
        const progress=Math.min(1,(t-start)/4200);
        const angle=from+(target-from)*(1-(1-progress)**3);
        wheel.style.transform='rotate('+angle+'deg)';
        if(progress<1) requestAnimationFrame(frame);
        else setTimeout(finish,350);
      }
      requestAnimationFrame(frame);
    };
    const key = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spin(); } };
    const history = r.history.map(id => ui.ctx.info(id)).filter(Boolean);
    const record =
      history.length > 0 ? h('p', {class: 'cp-small cp-picked'}, Lx.todayPicks + ' · ' + history.map(p => ui.nameOf(p.names)).join(' → ') + ' ',
        h('button', {type: 'button', class: 'cp-link', text: Lx.resetPicks, onclick: () => { remember([]); redraw(); }})) : null;

    const panel=(phase,...parts)=>h('section',{class:'cp-card cp-form cp-roulette wheel-'+phase},parts);
    if(r.phase==='result' && won) return panel('result',guide('won',Lx.winner),
      winCard(won,!!remaining.length),record);
    if(r.phase!=='spin') {
      r.phase='choose';
      return panel('choose',guide('roulette'),
        h('h3',{text:Lx.chooseCategory}),
        ui.chips(Lx.rouletteType,WHEEL_FILTERS,r.type,v=>{r.type=v;r.pool=null;ui.render();},
          {text:v=>({all:'▦',sights:'⛩',nature:'🌳',food:'🍴',cafe:'☕',shopping:'🛍',history:'🏯',photo:'📷'}[v]||'')+'  '+Lx[v]}),
      h('div', {class: 'cp-inline cp-wrap'},
        h('label', {class: 'cp-check'}, h('input', {type: 'checkbox', checked:r.skipRecent!==false, onchange:e=>{r.skipRecent=e.target.checked;r.pool=null;ui.render();}}), h('span',{text:Lx.recentOff})),
        // Only for visitors who marked places earlier; the result card no longer offers the mark.
        !ui.visited.list().length ? null : h('label', {class: 'cp-check'}, h('input', {type: 'checkbox', checked: r.skipVisited, onchange: e => { r.skipVisited = e.target.checked; r.result = null; r.pool=null; ui.render(); }}), h('span', {text: Lx.skipVisited})),
        userToggle(r.userPlaces, v => { r.userPlaces = v; r.result = null; r.pool=null; ui.render(); })),
      all.length ? h('details', {class: 'cp-more'}, h('summary', {text: Lx.rouletteExclude + (r.exclude.length ? ' · ' + r.exclude.length : '')}),
        h('div', {class: 'cp-excl'}, all.map(p => h('label', {class: 'cp-check'},
          h('input', {type: 'checkbox', checked: r.exclude.includes(p.id), onchange: e => { r.exclude = e.target.checked ? [...r.exclude, p.id] : r.exclude.filter(x => x !== p.id); r.result = null; r.pool=null; ui.render(); }}),
          h('span', {text: ui.nameOf(p.names) + (ui.visited.has(p.id) ? ' · ' + Lx.visitedTag : '')}))))) : null,
        record,
        h('p',{class:'cp-small',role:'status',text:n?Lx.pool+' · '+n+' / '+eligible.length:eligible.length?Lx.exhausted:Lx.noResults}),
        h('button',{class:'cp-primary cp-start-spin',type:'button',disabled:!n,text:Lx.spin+'  →',onclick:()=>{
          r.phase='spin';ui.render();ui.root.scrollIntoView({block:'start'});
          ui.root.querySelector('.cp-spin')?.click();
        }}));
    }
    return panel('spin',
      !n ? h('p',{class:'cp-note',role:'status',text:eligible.length?Lx.exhausted:Lx.noResults}) : h('div',{class:'cp-wheel-wrap'},
        h('div',{class:'cp-dial'},wheelSvg(items,r.rotation,key,won?.id),
          h('button',{type:'button',class:'cp-primary cp-spin',onclick:spin,disabled:!!won&&!remaining.length,'aria-label':Lx.spin},mumu('hub'),h('span',{text:'SPIN'}))),
        h('details',{class:'cp-pool'},h('summary',{text:Lx.pool+' · '+n+' / '+eligible.length}),
          h('ol',{},items.map(p=>h('li',{text:ui.nameOf(p.names)})))),
        h('div',{class:'cp-inline cp-wrap'},
          remaining.length>8?h('button',{class:'cp-ghost',type:'button',text:Lx.shuffle,onclick:()=>redraw()}):null,
          remaining.length?h('button',{class:'cp-primary cp-roll',type:'button',text:won?Lx.again:Lx.spin,onclick:spin})
            :h('p',{role:'status',text:Lx.exhausted}))),
      h('div',{class:'cp-live',role:'status'},h('span',{class:'cp-spinner'}),Lx.spinning),record);
  }
  function wheelSvg(items, rotation, onKey, winId) {
    const n = items.length, R = 140, C = 150, ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, ...kids) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
    const pt = (a, r = R) => [C + r * Math.sin(a * Math.PI / 180), C - r * Math.cos(a * Math.PI / 180)];
    const g = el('g', {class: 'cp-wheel-g'});
    g.style.transform = `rotate(${rotation}deg)`; g.style.transformOrigin = '150px 150px';
    items.forEach((p, k) => {
      const a0 = k * 360 / n, a1 = (k + 1) * 360 / n, [x0, y0] = pt(a0), [x1, y1] = pt(a1);
      const colour = k === n - 1 && k % 6 === 0 ? 2 : k % 6; // the last segment never repeats the first one's colour
      g.append(el('path', {'data-id':p.id,d:n===1?'M150 10a140 140 0 1 1 0 280a140 140 0 1 1 0 -280':`M${C},${C} L${x0},${y0} A${R},${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1} Z`, class: 'cp-seg cp-seg-' + colour + (p.id === winId ? ' win' : '')}));
      const mid = (a0 + a1) / 2, label = ui.nameOf(p.names);
      // Radial label (reads from the hub outwards), so many short segments stay legible.
      const left = mid > 180; // left half: turned the other way so the text is never upside down
      const t = el('text', {x: left ? C - 54 : C + 54, y: C, class: 'cp-seg-text', 'text-anchor': left ? 'end' : 'start', 'dominant-baseline': 'middle',
        transform: `rotate(${left ? mid + 90 : mid - 90} ${C} ${C})`});
      const icon = {food:'🍴',cafe:'☕',shopping:'🛍',sights:'📷'}[categoryOf(p)] || '📍';
      t.textContent = n > 25 ? String(k+1) : icon+' '+(label.length>5 ? label.slice(0,4)+'…' : label);
      if (n > 35) t.style.display='none';
      t.setAttribute('aria-label',label);
      g.append(t);
    });
    // Rim studs for a livelier wheel (decoration only).
    const rim = el('g', {class: 'cp-wheel-rim', 'aria-hidden': 'true'}), studs = Math.max(12, n * 2);
    for (let k = 0; k < studs; k++) { const [x, y] = pt(k * 360 / studs, R - 3); rim.append(el('circle', {cx: x, cy: y, r: 2.4})); }
    g.append(rim);
    const svg = el('svg', {viewBox: '0 0 300 300', class: 'cp-wheel', role: 'img', 'aria-label': L().wheelLabel + ': ' + items.map(p => ui.nameOf(p.names)).join(', ')},
      g, el('circle', {cx: C, cy: C, r: 18, class: 'cp-wheel-hub'}), el('path', {d: 'M150,25 Q135,7 135,0 A15,15 0 1 1 165,0 Q165,7 150,25Z', class: 'cp-pointer'}));
    return h('div', {class: 'cp-wheel-box', onclick:()=>ui.root.querySelector('.cp-spin')?.click(), tabindex: '0', role: 'button', 'aria-label': L().spin + ' · ' + L().spinHint, onkeydown: onKey}, svg);
  }
  // The drawn place and three actions: add, details, spin again. Facts we do not have are left out here;
  // the detail screen says what is unconfirmed.
  function winCard(p, again = true) {
    const Lx = L(), target = destinationPicker(p.id);
    const intro = options.placeIntro?.(p.id) || (p.intro ? ui.nameOf(p.intro) : p.residentNote || '');
    const fee = p.fee?.status === 'free' ? Lx.free : p.fee?.status === 'paid' ? ui.money(p.fee.amount, p.fee.currency) : null;
    return h('article', {class: 'cp-win'}, photo(p, 'cp-win-img'),
      h('div', {class: 'cp-win-body'},
        h('h3', {tabindex: '-1', text: Lx.rouletteResult(ui.nameOf(p.names))}),
        h('p', {class: 'cp-tags'}, categoryTag(p),
          typeof p.outdoor === 'boolean' ? h('span', {class: 'cp-tag', text: outdoorTag(p)}) : null,
          fee ? h('span', {class: 'cp-tag', text: Lx.fee + ' ' + fee}) : null),
        intro ? h('p', {class: 'cp-win-intro', text: intro}) : null,
        target.many ? ui.field(Lx.chooseTrip, target.select) : null,
        h('div', {class: 'cp-win-btns cp-win-three'},
          h('button', {type: 'button', class: 'cp-primary', text: '+ ' + Lx.addToMine, onclick: target.add}),
          h('button', {type: 'button', class: 'cp-ghost', text: Lx.detail, onclick: () => openPlace(p)}),
          h('button', {type: 'button', class: 'cp-ghost cp-again', disabled: !again, text: Lx.again, onclick: () => {
            state.roulette.phase = 'spin'; state.roulette.pool = null; ui.render();
            ui.root.querySelector('.cp-spin')?.click();
          }}))));
  }
  function destinationPicker(id) {
    const l=L(), current=state.plan?.region===region()?state.plan:null;
    const saved=ui.store.list().filter(e=>!e.corrupted && e.region===region() && e.id!==current?.id);
    const choices=[current,...saved.map(e=>ui.store.load(e.id))].filter(Boolean);
    const select=h('select',{class:'cp-target','aria-label':l.chooseTrip},
      h('option',{value:'',text:l.makeEmpty}),
      choices.map((plan,i)=>{
        const duplicate=plan.items.some(item=>item.placeId===id);
        return h('optgroup',{label:(plan.name||l.untitled)+' · '+plan.date},
          plan.days.map((_,day)=>h('option',{value:i+'-'+day,disabled:duplicate,
            text:(plan.name||plan.date)+' · DAY '+(day+1)+(duplicate?' · '+l.inCourse:'')})));
      }));
    return {select,many:choices.length>0,add(){
      if(!ui.ctx.info(id))return;
      if(!select.value)return startCustom([id],{notice:l.addedToMine});
      const [i,day]=select.value.split('-').map(Number), plan=choices[i];
      if(plan.items.some(item=>item.placeId===id))return;
      const base=plan.kind==='custom'?plan:{...plan,id:uid(),kind:'custom'};
      try {
        const next=addVisit(base,id,{index:endOfDay(base,day)});
        ui.startPlan(next,{screen:'custom',editing:true,day,notice:l.addedToMine});
      } catch(e){state.error=l.errors[e.code]||l.noResults;ui.render();}
    }};
  }
  const endOfDay = (plan, d) => { let k = 0; for (let i = 0; i < plan.items.length; i++) if (plan.items[i].type === 'dayEnd') { if (k === d) return i; k++; } return plan.items.length; };

  // ---------- my own course ----------
  function customForm() {
    const Lx = L();
    const saved=ui.store.list().filter(e=>!e.corrupted && e.region===region());
    const draft=state.plan || ui.store.loadDraft();
    const cards=saved.map(e=>{
      const plan=ui.store.load(e.id);
      const first=plan?.items.map(i=>ui.ctx.info(i.placeId)).find(p=>p?.image);
      return h('button',{type:'button',class:'cp-saved-card',disabled:!plan,onclick:()=>ui.openPlan(plan)},
        first?photo(first,'cp-res-img'):illustration('custom'),
        h('span',{},h('b',{text:e.name||Lx.untitled}),h('small',{text:Lx.daysN(e.days)+' · '+Lx.stopsN(e.visits)+' · '+Lx.updated((e.updatedAt||e.savedAt||'').slice(0,10))})));
    });
    return h('section', {class: 'cp-card cp-form cp-library'}, guide('custom'),
      h('div', {class: 'cp-actions'}, h('button', {type: 'button', class: 'cp-primary', onclick: () => startCustom([]), text: '+  '+Lx.newTrip})),
      h('button',{class:'cp-ghost',text:Lx.myCourses+' ('+saved.length+')',onclick:()=>{state.dialog=true;ui.render();}}),
      h('p',{class:'cp-small',text:Lx.storageNote}),
      draft?.region===region()?h('button',{class:'cp-link',text:Lx.continueDraft+' · '+(draft.name||draft.date),onclick:()=>ui.resume(draft)}):null,
      cards.length?cards:h('p',{class:'cp-empty',text:Lx.noSaved}));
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
  // Real merchants (merchants.js rules: never demo shops) can be added as a meal or a break.
  function searchPanel(day) {
    const Lx = L(), plan = state.plan, q = (state.query || '').normalize('NFKC').toLowerCase().trim();
    const match = names => !q || Object.values(names || {}).some(n => String(n).normalize('NFKC').toLowerCase().includes(q));
    const inPlan = new Set(plan.items.filter(i => i.type === 'visit').map(i => i.placeId));
    const usedShops = new Set(plan.items.map(i => i.shopId).filter(Boolean));
    const isFood = p => p.origin === 'user' && ['meal', 'dessert'].includes(p.category);
    const all = ui.ctx.candidates(plan.region).filter(p => match(p.names) && (!state.category || state.category===categoryOf(p)));
    const list = all.filter(p => !isFood(p)), foods = all.filter(isFood);
    const row = p => h('li', {}, photo(p, 'cp-res-img'),
      h('span', {class: 'cp-res-main'}, h('b', {text: ui.nameOf(p.names)}), metadata(p)),
      h('span', {class: 'cp-res-btns'},
        h('button', {type: 'button', class: 'cp-link', text: Lx.detail, onclick: () => openPlace(p)}),
        inPlan.has(p.id) ? h('span', {class: 'cp-tag', text: Lx.inCourse})
          : h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addToDay(day.index + 1), onclick: () => ui.edit(pl => addVisit(pl, p.id, {index: endOfDay(pl, day.index)}))})));
    const shops = (state.category?[]:options.shops || []).filter(s => merchantEligible(s) && s.region === plan.region)
      .map(s => ({id: s.shop_id || s.id, names: {ko: s.name, ja: s.translations?.ja?.name || '', en: s.translations?.en?.name || ''}, category: s.category}))
      .filter(s => match(s.names)).slice(0, 6);
    const input = h('input', {type: 'search', value: state.query || '', placeholder: Lx.searchPlaceholder, 'aria-label': Lx.searchPlaces,
      oninput: e => { state.query = e.target.value; const pos = e.target.selectionStart; ui.render(); const el = ui.root.querySelector('.cp-search input'); el?.focus(); el?.setSelectionRange?.(pos, pos); }});
    return h('section', {class: 'cp-search', 'aria-label': Lx.searchPlaces}, h('h3', {text: '🔎 ' + Lx.searchPlaces}), input,
      ui.chips(Lx.searchPlaces,['all','sights','food','cafe','shopping'],state.category||'all',v=>{state.category=v==='all'?null:v;ui.render();}),
      list.length ? h('ul', {class: 'cp-results'}, list.slice(0, 12).map(row)) : foods.length ? null : h('p', {class: 'cp-small', text: Lx.noResults}),
      foods.length ? [h('h4', {class: 'cp-search-sub', text: Lx.food + ' · ' + Lx.cafe}),
        h('ul', {class: 'cp-results cp-local-food'}, foods.slice(0, 8).map(row))] : null,
      shops.length ? [h('h4', {class: 'cp-search-sub', text: Lx.merchantsL}), h('ul', {class: 'cp-results'}, shops.map(s => h('li', {},
        h('span', {class: 'cp-res-img cp-photo-none', 'aria-hidden': 'true', text: '🏪'}),
        h('span', {class: 'cp-res-main'}, h('b', {text: ui.nameOf(s.names)}), h('small', {text: s.category || ''})),
        h('span', {class: 'cp-res-btns'}, usedShops.has(s.id) ? h('span', {class: 'cp-tag', text: Lx.inCourse}) : [
          !BREAK_CATEGORIES.includes(s.category) || MEAL_CATEGORIES.includes(s.category) ? h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addAsMeal, onclick: () => ui.edit(pl => addMeal(pl, {day: day.index, shopId: s.id}))}) : null,
          BREAK_CATEGORIES.includes(s.category) ? h('button', {type: 'button', class: 'cp-ghost', text: '+ ' + Lx.addAsBreak, onclick: () => ui.edit(pl => addBreak(pl, {day: day.index, shopId: s.id}))}) : null]))))] : null);
  }

  // ---------- traveller courses ----------
  function communityScreen() {
    const Lx = L(), cm = state.community, all = communityList(options.communityCourses || [], {region: region()});
    const list = findCourses(all.filter(c => (!options.production || !c.test) && (!cm.days || c.days === cm.days)), {query: cm.query, sort: cm.sort, ctx: ui.ctx});
    const input = h('input', {type: 'search', value: cm.query, placeholder: Lx.searchCourses, 'aria-label': Lx.searchCourses,
      oninput: e => { cm.query = e.target.value; const pos = e.target.selectionStart; ui.render(); const el = ui.root.querySelector('.cp-cfind input'); el?.focus(); el?.setSelectionRange?.(pos, pos); }});
    const active=list.find(c=>c.id===state.openCourse);
    if(active) return h('section',{class:'cp-card cp-form cp-reader'+(cm.confirm?' cp-import':'')},
      cm.confirm?guide('copy',Lx.copyPrompt):null,h('ul',{class:'cp-community'},courseCard(active)));
    return h('section', {class: 'cp-card cp-form cp-explore'}, guide('community'),
      h('div', {class: 'cp-cfind'}, input,
        ui.chips(Lx.period,[0,1,2,3],cm.days||0,n=>{cm.days=n;ui.render();},{text:n=>[Lx.all,Lx.day,Lx['1n2d'],Lx['2n3d']][n]}),
        h('details',{class:'cp-filter'},h('summary',{text:Lx.sortL}),ui.field(Lx.period, h('select', {onchange:e=>{cm.days=Number(e.target.value); ui.render();}},
          [0,1,2,3,4,5].map(n=>h('option',{value:String(n),selected:n===(cm.days||0),text:n ? Lx.daysN(n) : Lx.all})))),
        ui.chips(Lx.sortL, COMMUNITY_SORTS, cm.sort, v => { cm.sort = v; ui.render(); }, {text: v => Lx.sort[v]}),
        h('p', {class: 'cp-small', text: Lx.courseCount(list.length)}))),
      list.length ? h('ul', {class: 'cp-community'}, list.map(courseCard))
        : all.length ? h('p', {class: 'cp-note', text: Lx.noResults})
          // Before the shared-course table exists: an honest empty state, never sample posts as real ones.
          : h('div', {class: 'cp-empty-card', role: 'status'}, h('span', {class: 'cp-empty-icon'}, art('course')),
            h('h3', {text: Lx.communityEmptyTitle}), h('p', {text: Lx.communityEmptyBody}),
            h('button', {type: 'button', class: 'cp-primary', text: Lx.communityGoCustom, onclick: () => ui.go('custom')})),
      state.share?.id || ui.store.list().length ? shareBox() : null);
  }
  function courseCard(c) {
    const Lx = L(), {ok, missing} = resolveStops(c, ui.ctx), open = state.openCourse === c.id;
    const cover = ok.find(s => s.info.image)?.info;
    const importing=open && state.community.confirm;
    const mapOpen=open && !importing && state.community.map===c.id;
    if(mapOpen) state.publicPins=ok.map(({info,day},i)=>({kind:'visit',id:info.id,uid:info.id,day,
      label:String(i+1),name:ui.nameOf(info.names),image:ui.imgOf(info),point:info.point}));
    return h('li', {class: 'cp-ccard' + (c.test ? ' test' : '')},
      cover ? photo(cover, 'cp-ccard-img') : h('span', {class: 'cp-ccard-img cp-photo-none', 'aria-hidden': 'true', text: ICON.community}),
      h('div', {class: 'cp-ccard-body'},
        c.test ? h('p', {class: 'cp-test-badge', text: Lx.communityTest}) : null,
        h('h3', {text: c.title}),
        h('p', {class: 'cp-ccard-meta'}, [Lx[c.region], c.days > 1 ? Lx.daysN(c.days) : Lx.day, MODE_ICON[c.mode] + ' ' + Lx[c.mode], Lx.stopsN(ok.length)]
          .map(t => h('span', {class: 'cp-tag', text: t}))),
        c.purposes.length || (c.author && !c.test) ? h('p', {class: 'cp-small', text: [c.author && !c.test ? Lx.byAuthor(c.author.name) : null, ...c.purposes.map(p => Lx[p])].filter(Boolean).join(' · ')}) : null,
        c.description ? h('p', {class: 'cp-ccard-desc', text: c.description}) : null,
        !open && !c.description && ok.length ? h('p', {class: 'cp-ccard-places', title: Lx.coursePlaces, text: ok.map(s => ui.nameOf(s.info.names)).join(' → ')}) : null,
        open && !importing ? h('ol', {class: 'cp-ccard-stops'}, ok.map(s => h('li', {}, photo(s.info, 'cp-res-img'),
          h('button', {type:'button',class:'cp-link',onclick:()=>openPlace(s.info),text: (c.days > 1 ? Lx.dayN(s.day + 1) + ' · ' : '') + ui.nameOf(s.info.names)})))) : null,
        open && !importing && ok.length ? [
          h('button',{type:'button',class:'cp-link','aria-expanded':String(mapOpen),text:Lx.tab.map,onclick:()=>{state.community.map=mapOpen?null:c.id;ui.render();}}),
          mapOpen?h('div',{class:'cp-map-wrap'},ui.mapHost):null,
          c.status==='published'?h('button',{type:'button',class:'cp-link',text:Lx.shareExport,
            onclick:()=>ui.download(JSON.stringify(publicCopy(c,ui.ctx)), 'musubu-course.json')}):null] : null,
        missing.length ? h('p', {class: 'cp-small bad', text: Lx.missingStops(missing.length)}) : null,
        importing?h('p',{class:'cp-safe',text:Lx.independent}):null,
        c.status==='published'?h('div', {class: 'cp-win-btns'},
          h('button', {type: 'button', class: 'cp-ghost', 'aria-expanded': String(open), text: importing?Lx.cancel:open ? Lx.courseClose : Lx.courseOpen, onclick: () => { if(open)return back(); state.openCourse=c.id; state.community.confirm=false;ui.render();ui.root.scrollIntoView({block:'start'}); }}),
          open?h('button', {type: 'button', class: 'cp-primary', text: Lx.importEdit, disabled: ok.length ? null : true, onclick: () => {
            if(!importing){state.community.confirm=true;ui.render();ui.root.scrollIntoView({block:'start'});return;}
            const {plan, missing: gone} = toPlan(c, ui.ctx, {date: state.custom.date, lang: state.lang});
            ui.startPlan(plan, {screen: 'custom', editing: true, notice: gone.length ? Lx.missingStops(gone.length) : null}); }}):null):null));
  }
  function shareBox() {
    const Lx = L(), saved = ui.store.list().filter(e => !e.corrupted), s = state.share;
    const plan = s.id ? ui.store.load(s.id) : null;
    const draft = plan ? shareDraft(plan, {title: s.title || plan.name, description: s.desc}) : null;
    return h('details', {class: 'cp-more cp-share', open: s.id ? true : null}, h('summary', {text: Lx.shareTitle}),
      h('p', {class: 'cp-small', text: Lx.shareNote}),
      saved.length ? [
        ui.field(Lx.sharePick, h('select', {onchange: e => { s.id = e.target.value || null; s.title=''; s.desc=''; ui.render(); }}, h('option', {value: '', text: Lx.none}),
          saved.map(e => h('option', {value: e.id, selected: s.id === e.id, text: e.name || Lx.untitled})))),
        plan ? [
          ui.field(Lx.shareCourseTitle, h('input', {type: 'text', maxlength: 60, value: s.title || plan.name || '', onchange: e => { s.title = e.target.value; ui.render(); }})),
          ui.field(Lx.shareDesc, h('textarea', {maxlength: 400, rows: 3, class: 'cp-textarea', onchange: e => { s.desc = e.target.value; ui.render(); }}, s.desc || '')),
          draft ? h('div', {class: 'cp-share-preview', 'aria-label': Lx.sharePreviewL}, h('b', {text: Lx.sharePreviewL}), h('ul', {class: 'cp-community'}, courseCard({...draft, author: null}))) : null,
          h('div', {class: 'cp-win-btns'},
            h('button', {type: 'button', class: 'cp-ghost', text: Lx.shareExport, disabled:!draft || !resolveStops(draft,ui.ctx).ok.length, onclick: () => ui.download(JSON.stringify(publicCopy(draft,ui.ctx),null,2),'musubu-course.json')}),
            h('button', {type: 'button', class: 'cp-ghost', disabled: true, text: Lx.shareDisabled}))] : null]
        : h('p', {class: 'cp-small', text: Lx.noSavedForShare}));
  }

  return {profile, guide, categoryTag, bar, step, menuIcon, hub, walkForm, walkCard, rouletteScreen, customForm, searchPanel, communityScreen, startCustom, outdoorTag,
    detailDialog, openDetail, directionsButton, photo, back, title};
}

// A locally rendered Blender sprite strip. The eye layer blinks independently.
function mumu(pose='hello') {
  const host=document.createElement('span');
  host.className='cp-mumu pose-'+pose;
  host.setAttribute('aria-hidden','true');
  for(const part of ['mu-arm','mu-eyes']){
    const layer=document.createElement('span');
    layer.className=part;
    host.append(layer);
  }
  return host;
}

function landscape(region) {
  const scene = document.createElement('span');
  scene.className='cp-hills';
  scene.setAttribute('aria-hidden','true');
  scene.innerHTML=`<svg viewBox="0 0 800 200" preserveAspectRatio="none">
  <path fill="white" opacity=".82" d="M294 44q6-17 23-12q16-33 44-5q21-7 27 17ZM491 76q9-16 22-12q13-27 31-3q23-4 25 15Z"/>
  <path fill="#a2d9bb" d="M0 174Q146 122 299 165Q424 105 600 152Q742 96 800 130V200H0Z"/>
  ${region==='fukuoka' ? '<path fill="#87bad8" d="M293 175v-40h26v-18h17v58h11v-29h28v29h21v-56h35v56h20v-69h20v69h225l6-85h-4V73h6l3-40 3 40h6v17h-4l6 85Z"/><path fill="#ea6651" d="M354 172v-57h8v57h32v-57h8v57Z"/><path fill="#24505c" d="M335 113q24 0 43-26q19 26 44 26l-13 6h-62Z"/><path stroke="#ed7052" stroke-width="6" d="M330 151h92"/>' : '<path fill="#75b7cd" d="M164 179Q350 112 613 182Z"/><path d="M300 163v-50q57 64 115 0v50m-145-19h184" fill="none" stroke="#eb835c" stroke-width="5"/>'}
  <path fill="#82c856" d="M0 173q25-53 57-12q27-22 52 10q79-29 135 5q54-43 86-3q19-21 39-4q27-44 58-13q33-57 60 8q83-27 132 1q46-54 93-13q13-38 38-25q10-30 50-20v98H0Z"/>
  <path fill="#cbef92" d="M0 171Q100 195 260 185T571 184Q718 193 800 152V200H0Z"/></svg>`;
  return scene;
}
