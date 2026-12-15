// PHASE 04 browser check (Chromium emulation, not a real phone). Every course screen at 6 widths × 3
// languages: no horizontal scroll, no page errors, buttons big enough to touch, no clipped button text,
// dialogs inside the screen, and each feature's own result.
// Usage: python3 -m http.server 8770 (repo root) → node course/tests/p04-check.mjs [shotDir]
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const base = process.env.COURSE_URL || 'http://127.0.0.1:8770/course/index.html';
const shots = process.argv[2] || null;
const WIDTHS = [360, 390, 412, 430, 768, 1280], LANGS = ['ko', 'ja', 'en'];
const SHOT_WIDTHS = new Set([390, 1280]);
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL ' + name); } };

const browser = await chromium.launch();
async function page(width, lang, q) {
  const mobile = width < 700;
  const ctx = await browser.newContext({viewport: {width, height: mobile ? 844 : 900}, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
    deviceScaleFactor: shots && SHOT_WIDTHS.has(width) ? 2 : 1});
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  await p.goto(`${base}?fresh=1&lang=${lang}&${q}`, {waitUntil: 'networkidle'});
  await p.waitForSelector('.course-planner');
  return p;
}
const click = (p, sel, text) => p.evaluate(([s, t]) => { const b = [...document.querySelectorAll(s)].find(x => !t || x.textContent.includes(t)); if (!b) return false; b.click(); return true; }, [sel, text]);
async function layout(p, tag) {
  const r = await p.evaluate(() => {
    const vis = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const btns = [...document.querySelectorAll('.course-planner button, .course-planner select, .course-planner input:not([type=checkbox])')].filter(vis);
    const small = btns.filter(b => !b.classList.contains('cp-link') && !b.closest('.cp-tags') && b.getBoundingClientRect().height < 36)
      .map(b => (b.className || b.tagName) + ':' + Math.round(b.getBoundingClientRect().height) + ':' + b.textContent.slice(0, 20));
    const tinyLinks = btns.filter(b => b.classList.contains('cp-link') && b.getBoundingClientRect().height < 24).map(b => b.textContent.slice(0, 20));
    const clipped = btns.filter(b => b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflow !== 'visible').map(b => b.textContent.slice(0, 24));
    const outside = [...document.querySelectorAll('.course-planner *')].filter(vis).filter(e => {
      if (e.closest('.cp-strip ul, .cp-spots:not(.all) ul, .cp-wheel-box, .cp-tabs, .cp-days')) return false; // scrollers and the wheel (04-B: place strip, checked in p04b-check)
      const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1;
    }).map(e => e.className || e.tagName).slice(0, 5);
    const dlg = document.querySelector('.cp-dialog'), d = dlg?.getBoundingClientRect();
    return {overflow: document.documentElement.scrollWidth - innerWidth, small, tinyLinks, clipped, outside,
      dialogFits: !dlg || (d.left >= -1 && d.right <= innerWidth + 1)};
  });
  ok(r.overflow <= 0, tag + ' no horizontal scroll (' + r.overflow + ')');
  ok(!r.small.length, tag + ' buttons ≥ 36 px ' + r.small.slice(0, 3).join(' | '));
  ok(!r.tinyLinks.length, tag + ' links ≥ 24 px ' + r.tinyLinks.slice(0, 3).join(' | '));
  ok(!r.clipped.length, tag + ' no clipped button text ' + r.clipped.slice(0, 3).join(' | '));
  ok(!r.outside.length, tag + ' nothing outside the screen ' + r.outside.join(' | '));
  ok(r.dialogFits, tag + ' dialog inside the screen');
  ok(!p.errors.length, tag + ' no page errors ' + p.errors.join(' | '));
}
const shot = async (p, width, lang, name) => { if (shots && SHOT_WIDTHS.has(width) && (lang === 'ko' || width === 390)) await p.screenshot({path: `${shots}/${name}-${lang}-${width}.png`, fullPage: true}); };

for (const width of WIDTHS) for (const lang of LANGS) {
  const T = `${width}/${lang}`;
  // Home A/B/C
  for (const d of ['a', 'b', 'c']) {
    const p = await page(width, lang, 'hub=' + d);
    ok(await p.$(`.cp-hub-${d}`), `${T} home ${d}`);
    ok((await p.$$('.cp-count')).length >= 4, `${T} home ${d} shows live counts`);
    await layout(p, `${T} home ${d}`);
    await shot(p, width, lang, 'home-' + d);
    if (d === 'c') { // place card → detail dialog
      await click(p, '.cp-place-card');
      ok(await p.$('.cp-detail h2'), `${T} place detail opens`);
      ok(await p.evaluate(() => document.activeElement?.classList.contains('cp-x')), `${T} detail focus on close`);
      await layout(p, `${T} detail`);
      await shot(p, width, lang, 'detail');
      await p.keyboard.press('Escape');
      ok(!(await p.$('.cp-detail')), `${T} detail closes with Escape`);
    }
    await p.context().close();
  }
  // Recommended course with reasons
  {
    const p = await page(width, lang, 'test=1&screen=recommend');
    await click(p, '.cp-setup .cp-primary');
    await p.waitForSelector('.cp-visit');
    ok((await p.$$('.cp-tag.why')).length >= 1, `${T} recommendation reasons on the stops`);
    await click(p, '.cp-visit-head');
    ok(await p.$('.cp-why h4'), `${T} reasons in the stop detail`);
    await layout(p, `${T} recommend`);
    await shot(p, width, lang, 'recommend');
    await p.context().close();
  }
  // Walk (Fukuoka, test point via 현재 위치)
  {
    const p = await page(width, lang, 'test=1&screen=walk&region=fukuoka');
    await click(p, '.cp-form .cp-ghost', '📍');
    await p.waitForSelector('.cp-ok');
    await click(p, '.cp-form .cp-primary');
    await p.waitForSelector('.cp-hops');
    const txt = await p.textContent('.cp-walk-card');
    ok(/직선|直線|straight/.test(txt), `${T} walk hops labelled as straight lines`);
    ok(!(await p.$('.cp-walk-total')), `${T} no walking total without a confirmed route`);
    await layout(p, `${T} walk`);
    await shot(p, width, lang, 'walk');
    await p.context().close();
  }
  // Wheel (Nonsan, reduced motion → immediate result) + detail
  {
    const p = await page(width, lang, 'test=1&screen=roulette');
    await click(p, '.cp-spin');
    await p.waitForSelector('.cp-win');
    const first = await p.textContent('.cp-win h3');
    await click(p, '.cp-spin');
    await p.waitForSelector('.cp-win');
    ok((await p.textContent('.cp-win h3')) !== first, `${T} wheel does not repeat the last place`);
    ok(await p.$('.cp-seg.win'), `${T} winning segment highlighted`);
    await layout(p, `${T} wheel`);
    await shot(p, width, lang, 'wheel');
    await click(p, '.cp-win .cp-ghost');
    ok(await p.$('.cp-detail'), `${T} wheel result detail`);
    await p.context().close();
  }
  // My own course: two days, search add, move to day 2
  {
    const p = await page(width, lang, 'test=1&screen=custom');
    await p.evaluate(() => [...document.querySelectorAll('.cp-chips')][1].querySelectorAll('button')[1].click());
    await click(p, '.cp-form .cp-primary');
    await p.waitForSelector('.cp-search');
    await click(p, '.cp-results .cp-ghost');
    await p.waitForSelector('.cp-visit');
    await click(p, '.cp-results .cp-ghost');
    await p.waitForFunction(() => document.querySelectorAll('.cp-visit').length === 2);
    await click(p, '.cp-visit-head');
    await p.waitForSelector('.cp-move-day');
    await p.selectOption('.cp-move-day', '1');
    await p.waitForFunction(() => document.querySelectorAll('.cp-visit').length === 1);
    ok(true, `${T} custom: moved a stop to day 2`);
    await layout(p, `${T} custom`);
    await shot(p, width, lang, 'custom');
    await p.context().close();
  }
  // Traveller courses (TEST samples only in test mode) with search and sort
  {
    const p = await page(width, lang, 'test=1&screen=community');
    ok((await p.$$('.cp-ccard.test .cp-test-badge')).length === 1, `${T} community TEST badge`);
    await p.fill('.cp-cfind input', 'zzzz');
    ok((await p.$$('.cp-ccard')).length === 0, `${T} community search filters`);
    await p.fill('.cp-cfind input', '');
    await layout(p, `${T} community`);
    await shot(p, width, lang, 'community');
    await p.context().close();
  }
}
await browser.close();
console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
