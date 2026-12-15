// PHASE 04-B browser check (Chromium emulation, not a real phone): the four-item menu, Fukuoka first,
// 코스 = 추천 코스 + 산책 코스, the community empty state, the horizontal place strip, resident food in the
// plan search, and host events (places / region / language) on the live preview, at 6 widths × 3 languages.
// Usage: python3 -m http.server 8770 (repo root) → node course/tests/p04b-check.mjs [shotDir]
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const base = process.env.COURSE_URL || 'http://127.0.0.1:8770/course/index.html';
const shots = process.argv[2] || null;
const WIDTHS = [360, 390, 412, 430, 768, 1280], LANGS = ['ko', 'ja', 'en'];
const MENU = ['course', 'community', 'roulette', 'custom'];
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL ' + name); } };

const browser = await chromium.launch();
async function page(width, lang, q = '') {
  const mobile = width < 700;
  const ctx = await browser.newContext({viewport: {width, height: mobile ? (width < 380 ? 740 : 844) : 900}, isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', deviceScaleFactor: shots ? 2 : 1});
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(`${base}?fresh=1&lang=${lang}&${q}`, {waitUntil: 'networkidle'});
  await p.waitForSelector('.course-planner');
  return p;
}
const st = p => p.evaluate(() => { const s = window.MUSUBU_COURSE_PREVIEW.planner.state; return {screen: s.screen, region: s.form.region, lang: s.lang}; });
const num = s => Number((String(s).match(/\d+/) || [NaN])[0]);

for (const width of WIDTHS) for (const lang of LANGS) {
  const T = `${width}/${lang}`;
  // Home: four menu items in order, all visible on the first screen on phones, Fukuoka by default
  {
    const p = await page(width, lang);
    const r = await p.evaluate(() => {
      const btns = [...document.querySelectorAll('.cp-menu .cp-menu-btn')];
      const rects = btns.map(b => b.getBoundingClientRect());
      const ul = document.querySelector('.cp-spots ul'), cs = ul && getComputedStyle(ul);
      return {
        order: btns.map(b => b.dataset.menu), bottom: Math.max(...rects.map(r => r.bottom)), vh: innerHeight,
        sameSize: rects.every(r => Math.abs(r.height - rects[0].height) < 2 && Math.abs(r.width - rects[0].width) < 2),
        numbers: btns.map(b => b.querySelector('.cp-menu-n')?.textContent).join(''),
        icons: btns.every(b => b.querySelector('svg.cp-icon')),
        clipped: btns.filter(b => [...b.querySelectorAll('b,small')].some(t => t.scrollWidth > t.clientWidth + 2)).length,
        bannerButton: !!document.querySelector('.cp-banner button, .cp-banner[onclick], button.cp-banner'),
        spotsScroll: ul ? (cs.overflowX === 'auto' || cs.display === 'grid') : false,
        spotsOutsideDoc: document.documentElement.scrollWidth - innerWidth,
        cards: document.querySelectorAll('.cp-spots .cp-place-card').length,
        heroAlt: document.querySelector('.cp-banner img')?.getAttribute('alt') ?? null,
        courseCount: document.querySelector('.cp-menu-course .cp-count')?.textContent,
        wheelCount: document.querySelector('.cp-menu-roulette .cp-count')?.textContent
      };
    });
    ok(r.order.join() === MENU.join(), `${T} menu order ${r.order}`);
    ok(r.numbers === '1234', `${T} menu numbered 1–4`);
    ok(r.icons, `${T} menu line icons`);
    ok(r.sameSize, `${T} four cards the same size`);
    ok(!r.clipped, `${T} menu text not clipped`);
    if (width < 700) ok(r.bottom <= r.vh, `${T} all four menu items on the first screen (${Math.round(r.bottom)} ≤ ${r.vh})`);
    ok(!r.bannerButton, `${T} banner is not a fifth function`);
    ok(r.spotsScroll && r.spotsOutsideDoc <= 0, `${T} place strip scrolls inside the page`);
    ok(r.cards === 11, `${T} Fukuoka place cards = 11 (${r.cards})`);
    ok(num(r.courseCount) === 11 && num(r.wheelCount) === 10, `${T} counts course 11 / wheel 10 (${r.courseCount} / ${r.wheelCount})`);
    const s = await st(p);
    ok(s.region === 'fukuoka' && s.screen === 'hub', `${T} opens on the Fukuoka home`);
    // 전체 보기 → every card, nothing outside the screen
    await p.click('.cp-spots .cp-link');
    const all = await p.evaluate(() => ({all: document.querySelector('.cp-spots').classList.contains('all'),
      out: [...document.querySelectorAll('.cp-spots li')].filter(li => { const b = li.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; }).length}));
    ok(all.all && !all.out, `${T} see all shows every card inside the screen`);
    if (shots && (width === 390 || width === 1280)) await p.screenshot({path: `${shots}/home-${lang}-${width}.png`, fullPage: width !== 390});
    ok(!p.errors.length, `${T} home no page errors ${p.errors.join('|')}`);
    await p.context().close();
  }
  // 코스: two kinds inside one menu item
  {
    const p = await page(width, lang);
    await p.click('.cp-menu-course');
    ok((await st(p)).screen === 'recommend', `${T} 코스 opens 추천 코스`);
    const kinds = await p.$$eval('.cp-course-kinds button', b => b.map(x => x.getAttribute('aria-pressed')));
    ok(kinds.join() === 'true,false', `${T} course kinds ${kinds}`);
    await p.click('.cp-course-kinds button:nth-child(2)');
    ok((await st(p)).screen === 'walk', `${T} switch to 산책 코스`);
    ok((await p.$$('.cp-step')).length >= 3 && await p.$('details.cp-more'), `${T} walk form in steps with more conditions folded`);
    await p.click('.cp-course-kinds button:nth-child(1)');
    ok((await st(p)).screen === 'recommend' && (await p.$$('.cp-setup .cp-step')).length === 3, `${T} back to 추천 코스, 3 steps`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 0, `${T} course screen no horizontal scroll`);
    ok(!p.errors.length, `${T} course no page errors`);
    await p.context().close();
  }
  // 사용자 추천: no traveller courses before the DB exists → empty state, never TEST samples
  {
    const p = await page(width, lang, 'screen=community');
    ok(await p.$('.cp-empty-card[role=status]'), `${T} community empty state`);
    ok(!(await p.$('.cp-ccard')), `${T} no sample courses shown as real`);
    await p.click('.cp-empty-card .cp-primary');
    ok((await st(p)).screen === 'custom', `${T} empty state leads to 나만의 여행코스`);
    await p.context().close();
  }
  // 나만의 여행코스: empty plan → search; resident food listed apart, added as a visit (never as a merchant)
  {
    const p = await page(width, lang, 'screen=custom');
    await p.click('.cp-actions .cp-primary');
    await p.waitForSelector('.cp-empty-plan');
    ok(!(await p.$('.cp-stats')), `${T} empty plan hides zero totals`);
    await p.click('.cp-empty-plan .cp-primary');
    ok(await p.evaluate(() => document.activeElement?.closest('.cp-search') != null), `${T} search focused`);
    const food = await p.$$eval('.cp-local-food li b', b => b.map(x => x.textContent));
    ok(food.length === 3, `${T} resident food and cafés listed apart (${food})`);
    await p.click('.cp-local-food li .cp-ghost');
    await p.waitForSelector('.cp-visit');
    const it = await p.evaluate(() => window.MUSUBU_COURSE_PREVIEW.planner.state.plan.items.filter(i => i.type !== 'dayEnd').map(i => i.type + ':' + (i.shopId || '')));
    ok(it.length === 1 && it[0] === 'visit:', `${T} resident café added as a visit (${it})`);
    const head = await p.evaluate(() => { const b = [...document.querySelectorAll('.cp-tl-head button')]; return b.every(x => x.scrollWidth <= x.clientWidth + 2 && x.getBoundingClientRect().height < 60); });
    ok(head, `${T} day header buttons on one line`);
    if (shots && width === 390) await p.screenshot({path: `${shots}/custom-${lang}-${width}.png`});
    ok(!p.errors.length, `${T} custom no page errors ${p.errors.join('|')}`);
    await p.context().close();
  }
}

// Region and language handed over by the host; approved places that come and go (mock explore.js events)
{
  const p = await page(390, 'ko', 'region=nonsan');
  ok((await st(p)).region === 'nonsan', 'explicit Nonsan is respected');
  ok(num(await p.textContent('.cp-menu-course .cp-count')) === 9, 'Nonsan course places = 9');
  await p.context().close();
}
{
  const p = await page(390, 'ko');
  await p.evaluate(() => document.dispatchEvent(Object.assign(new Event('musubu:regionchange'), {detail: {region: 'nonsan'}})));
  ok((await st(p)).region === 'nonsan', 'musubu:regionchange → Nonsan');
  await p.evaluate(() => document.dispatchEvent(Object.assign(new Event('musubu:regionchange'), {detail: {region: 'seoul'}})));
  ok((await st(p)).region === 'nonsan', 'unknown region ignored');
  await p.evaluate(() => document.dispatchEvent(Object.assign(new Event('musubu:regionchange'), {detail: {region: 'fukuoka'}})));
  await p.evaluate(() => document.dispatchEvent(Object.assign(new Event('musubu:languagechange'), {detail: {lang: 'ja'}})));
  const s = await st(p);
  ok(s.region === 'fukuoka' && s.lang === 'ja', 'musubu:languagechange → ja');
  ok((await p.textContent('.cp-menu-course b')) === '観光コース', 'menu re-rendered in Japanese');
  ok(!(await p.evaluate(() => document.querySelector('.course-planner').classList.contains('cp-theme-ja'))), 'Japanese theme not forced');

  const counts = () => p.evaluate(() => [document.querySelector('.cp-menu-course .cp-count').textContent, document.querySelector('.cp-menu-roulette .cp-count').textContent,
    document.querySelectorAll('.cp-spots .cp-place-card').length]);
  await p.evaluate(() => {
    const list = window.MUSUBU_COURSE_PREVIEW.places, src = list.find(x => x.name === 'HOSHINO COFFEE');
    list.push({...src, id: 'p04b-new-approved', name: '테스트 신규 승인 장소', latitude: 33.5931, longitude: 130.3989, created_at: '2026-12-16T00:00:00Z'});
  });
  let c = await counts();
  ok(num(c[0]) === 11, 'no change before the host event');
  await p.evaluate(() => document.dispatchEvent(new Event('musubu:places-loaded')));
  c = await counts();
  ok(num(c[0]) === 12 && num(c[1]) === 11 && c[2] === 12, `approved place appears: ${c}`);
  await p.evaluate(() => { const l = window.MUSUBU_COURSE_PREVIEW.places; l.find(x => x.id === 'p04b-new-approved').status = 'rejected';
    l.splice(l.findIndex(x => x.name === '후쿠오카 성터'), 1); document.dispatchEvent(new Event('musubu:places-loaded')); });
  c = await counts();
  ok(num(c[0]) === 10 && num(c[1]) === 9 && c[2] === 10, `withdrawn and removed places disappear: ${c}`);
  ok(!p.errors.length, 'events no page errors ' + p.errors.join('|'));
  await p.context().close();
}
await browser.close();
console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
