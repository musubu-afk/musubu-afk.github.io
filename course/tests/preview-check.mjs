// Browser check of the standalone preview (Playwright, Chromium EMULATION — not a real phone).
// Usage: python3 -m http.server 8765 (repo root) → node course/tests/preview-check.mjs [outDir]
// Scenarios: normal (test data), unknown transport (no engine), opening conflict + fix, multi-day,
// few-places region, rainy-day test forecast; viewports 360/390/412/430/768/1280.
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const base = process.env.COURSE_URL || 'http://localhost:8765/course/index.html';
const out = process.argv[2] || null;
const results = [];
const check = (name, ok, detail = '') => { results.push({name, ok: !!ok, detail}); };
const browser = await chromium.launch();
const WED = '2026-12-16', MON = '2026-12-14';
const VIEWPORTS = [['360', 360, 780, true], ['390', 390, 844, true], ['412', 412, 915, true], ['430', 430, 932, true], ['768', 768, 1024, true], ['1280', 1280, 900, false]];
const shotsFor = new Set(['390', '1280']);

// PHASE 04-B: the planner now opens on Fukuoka; these scenarios were written for Nonsan, so they name it.
async function open(p, query) {
  await p.goto(base + '?fresh=1&screen=recommend&' + (/(^|&)region=/.test(query) ? '' : 'region=nonsan&') + query);
  await p.waitForSelector('.cp-setup');
  await openMore(p);
}
async function create(p) {
  await p.click('.cp-setup .cp-primary');
  await p.waitForSelector('.cp-summary .cp-stats',{state:'attached'});
  await p.waitForFunction(() => !document.querySelector('.cp-summary[aria-busy="true"]'));
}
const openMore = p => p.evaluate(() => document.querySelector('.cp-extras')?.setAttribute('open', ''));
const overflow = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
const status = p => p.textContent('.cp-status-chip');

for (const [label, width, height, mobile] of VIEWPORTS) {
  const context = await browser.newContext({viewport: {width, height}, isMobile: mobile && width < 700, hasTouch: mobile, deviceScaleFactor: out && shotsFor.has(label) ? 2 : 1});
  // 04-B: the 2026-12-15 data has devin.aks.ac.kr photos (관촉사·쌍계사·개태사) that this sandbox's proxy blocks;
  // serve a 1×1 PNG for that host only, so a blocked network is not counted as a page error.
  await context.route(/^https:\/\/devin\.aks\.ac\.kr\//, r => r.fulfill({contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')}));
  const p = await context.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', d => d.accept());
  const shot = async name => { if (out && shotsFor.has(label)) await p.screenshot({path: `${out}/${label}-${name}.png`, fullPage: true}); };
  const showTab = async t => { await p.click('#cp-t-' + t); };

  // 1. Normal: test data, Nonsan, Monday, start from 논산역.
  await open(p, 'test=1&lang=ko');
  await shot('0-setup');
  await p.fill('.cp-setup input[type=date]', MON);
  await openMore(p);
  await p.selectOption('.cp-more select >> nth=0', 'st:Q623739');
  await create(p);
  check(`${label}: normal → timed schedule (conditional, test data)`, (await status(p)).includes('조건부'));
  check(`${label}: summary shows stats and order`, (await p.locator('.cp-stats > div').count()) === 4 && (await p.locator('.cp-timeline .cp-visit').count()) >= 2);
  check(`${label}: no merchant section (demo shops only)`, (await p.locator('.cp-merchants').count()) === 0);
  await shot('1-normal');
  // Edit with impact notice
  await p.click('.cp-toggle');
  await p.locator('.cp-visit-head').first().click();
  const before = await p.locator('.cp-visit-time').nth(1).textContent();
  await p.locator('.cp-stepper button').nth(1).click();
  await p.waitForSelector('.cp-toast');
  check(`${label}: stay +10 shows impact notice`, /종료|변화/.test(await p.textContent('.cp-toast')));
  check(`${label}: later times move`, (await p.locator('.cp-visit-time').nth(1).textContent()) !== before);
  await shot('2-edit');
  await showTab('map');
  check(`${label}: map pins without lines`, (await p.locator('.cp-pin').count()) >= 3 && (await p.locator('.cp-map svg, .cp-map line, .cp-map path').count()) === 0);
  await p.locator('.cp-pin-list button').first().click();
  check(`${label}: pin selection highlights`, (await p.locator('.cp-pin.sel').count()) === 1);
  await showTab('cost');
  check(`${label}: cost tab has categories`, (await p.locator('.cp-cat').count()) === 4 && (await p.textContent('.cp-panel-cost')).includes('미확인'));
  await shot('3-map-cost');
  // Save → dialog → load
  await p.fill('.cp-summary .cp-name', 'check course');
  await p.click('.cp-save-row button');
  await p.click('.cp-head .cp-ghost');
  check(`${label}: my courses dialog lists the save`, (await p.textContent('.cp-dialog')).includes('check course'));
  await shot('4-my-courses');
  await p.keyboard.press('Escape');
  check(`${label}: dialog closes with Escape`, (await p.locator('.cp-dialog').count()) === 0);

  // 2. Unknown transport: no engine.
  await open(p, 'lang=ko');
  await p.fill('.cp-setup input[type=date]', MON);
  await create(p);
  check(`${label}: no engine → draft`, (await status(p)).includes('초안'));
  check(`${label}: engine note shown once`, (await p.locator('.cp-summary .cp-note').filter({hasText: '엔진'}).count()) === 1);
  check(`${label}: later times not invented`, (await p.locator('.cp-visit-time').allTextContents()).every(t => t === '시각 미정' || /^\d\d:\d\d/.test(t)) &&
    (await p.locator('.cp-visit-time').allTextContents()).slice(1).every(t => t === '시각 미정'));
  await shot('5-unknown-transport');

  // 3. Opening conflict: Wednesday with 선샤인랜드 as a must-visit → review + fix with consent.
  await open(p, 'test=1&lang=ko');
  await p.fill('.cp-setup input[type=date]', WED);
  await openMore(p);
  await p.selectOption('.cp-more select >> nth=0', 'st:Q623739');
  await p.locator('.cp-must label', {hasText: '선샤인랜드'}).click();
  await create(p);
  check(`${label}: holiday conflict → review`, (await status(p)).includes('재검토'));
  const fix = p.locator('.cp-fix', {hasText: '바꾸기'}).first();
  check(`${label}: replacement fix offered`, await fix.count() === 1);
  await fix.click();
  await p.waitForSelector('.cp-preview table');
  check(`${label}: before/after shown`, (await p.textContent('.cp-preview')).includes('변경 후'));
  check(`${label}: must-visit needs consent`, await p.locator('.cp-preview .cp-primary').isDisabled());
  await shot('6-conflict-preview');
  await p.click('.cp-consent input');
  await p.click('.cp-preview .cp-primary');
  await p.waitForFunction(() => !document.querySelector('.cp-summary[aria-busy="true"]') && !document.querySelector('.cp-preview'));
  check(`${label}: applied fix clears the holiday`, !(await p.textContent('.cp-fixes')).includes('휴무'));

  // 4. Multi-day with lodging.
  await open(p, 'test=1&lang=ko');
  await p.fill('.cp-setup input[type=date]', MON);
  await p.click('.cp-setup .cp-chips button:has-text("1박 2일")');
  await openMore(p);
  await p.selectOption('.cp-more select >> nth=0', 'st:Q623739');
  await p.selectOption('.cp-more select >> nth=2', 'st:Q623739');
  await create(p);
  check(`${label}: multi-day day chips`, (await p.locator('.cp-days button').count()) === 2);
  await p.locator('.cp-days button').nth(1).click();
  check(`${label}: day 2 starts at the lodging`, (await p.locator('.cp-end-row').first().textContent()).includes('논산역'));
  await shot('7-multi-day');

  // 5. Few places: Fukuoka in Japanese, then English keeps the itinerary.
  // 04-B: approved resident places are on by default now; this scenario checks the official-only case.
  await open(p, 'test=1&lang=ja&residents=0');
  await p.click('.cp-chips button:has-text("福岡")');
  check(`${label}: bike only in Fukuoka`, (await p.locator('.cp-chips button:has-text("自転車")').count()) === 1);
  await create(p);
  check(`${label}: few places explained`, (await p.textContent('.cp-summary')).includes('少なく提案'));
  await shot('8-few-places-ja');
  await p.click('.cp-langs button:has-text("EN")');
  check(`${label}: language switch keeps the plan`, (await p.locator('.cp-visit').count()) >= 1 && (await p.textContent('h1')) === 'Plan a trip course');
  // UI strings only: registered place names fall back to their original name when no English name exists
  // (never machine-translated), and the language button shows each language in its own script.
  const enText = await p.evaluate(async () => {
    const snap = await (await fetch('data/places-snapshot.json')).json();
    const names = snap.places.flatMap(x => [x.name, x.translations?.ko?.name]).filter(Boolean).concat(['한국어', '日本語', '논산역', 'TEST 위치']);
    let t = document.querySelector('.course-planner').innerText;
    for (const n of names.sort((a, b) => b.length - a.length)) t = t.split(n).join('');
    return t;
  });
  check(`${label}: no Korean in the English UI (except registered names)`, !/[가-힣]/.test(enText), (enText.match(/[가-힣]+/g) || []).slice(0, 5).join(','));

  // 6. Rainy-day test forecast: outdoor warning + indoor style.
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Seoul'}).format(new Date());
  await open(p, `test=1&weather=rain&lang=ko&date=${today}`);
  await p.fill('.cp-setup input[type=date]', today);
  await create(p);
  check(`${label}: rain shown for the day`, (await p.textContent('.cp-day-info')).includes('강수'));
  await shot('9-weather');

  // 7. PHASE 03-C screens: home A/B, walk, wheel (reduced motion + keyboard), my course search, traveller courses.
  await p.emulateMedia({reducedMotion: 'reduce'});
  // 04-B: C is the default home, Fukuoka the default region and residents are on; this part checks the kept A/B
  // drafts in Nonsan with official places only (the walk check below needs places km apart).
  await p.goto(base + '?fresh=1&test=1&lang=ko&hub=a&switch=1&region=nonsan&residents=0');
  await p.waitForSelector('.cp-hub-a .cp-hero');
  check(`${label}: home A has hero + 4 tiles`, (await p.locator('.cp-tile').count()) === 4);
  check(`${label}: home A no overflow`, !(await overflow(p)));
  await shot('10-home-a');
  await p.click('.cp-design button >> nth=1');
  check(`${label}: home B lists 5 features`, (await p.locator('.cp-feature').count()) === 5);
  check(`${label}: home B no overflow`, !(await overflow(p)));
  await shot('11-home-b');
  await p.click('.cp-feature >> nth=2');
  await p.waitForSelector('.cp-start-spin');
  await p.focus('.cp-start-spin'); await p.keyboard.press('Enter');
  await p.waitForSelector('.cp-win h3');
  check(`${label}: wheel spins from the keyboard (reduced motion: no animation)`, /정해졌어요/.test(await p.textContent('.cp-win h3')));
  check(`${label}: wheel result is a registered place`, (await p.locator('.cp-win .cp-tags .cp-category').count()) === 1 && (await p.locator('.cp-win button').count()) === 3);
  await shot('12-wheel');
  await p.click('.cp-win .cp-primary');
  await p.click('.cp-add-spot');
  await p.waitForSelector('.cp-search input');
  check(`${label}: added to my own course`, (await p.locator('.cp-visit').count()) === 1 && (await p.textContent('.course-planner')).includes('나만의 여행코스')); // 04-B §7 name (was 「나만의 여행 코스」)
  await p.fill('.cp-search input', '遯巌');
  check(`${label}: multilingual search (Japanese name in the Korean UI)`, (await p.locator('.cp-results li').count()) === 1);
  await shot('13-custom');
  await p.click('.cp-back');
  await p.click('.cp-back');await p.click('.cp-back');
  await p.click('.cp-feature >> nth=4');
  await p.waitForSelector('.cp-ccard');
  check(`${label}: traveller courses show only TEST-labelled samples`, (await p.locator('.cp-ccard').count()) === (await p.locator('.cp-ccard .cp-test-badge').count()));
  await shot('14-community');
  await p.click('.cp-back');
  await p.click('.cp-feature >> nth=1');
  await p.click('.cp-form .cp-chips button:has-text("5km")');
  await p.locator('.cp-form select').selectOption('place:' + '312e55ba-196c-4bc1-ad86-5f5bc5328cf3');
  await p.click('.cp-form .cp-primary');
  await p.waitForSelector('.cp-error');
  check(`${label}: walk with no registered place in reach says so (Nonsan places are km apart)`, (await p.textContent('.cp-error')).includes('등록 관광지가 없습니다'));
  await p.click('.cp-form .cp-chips button:has-text("후쿠오카")');
  await p.click('.cp-form button:has-text("현재 위치")');
  await p.waitForSelector('.cp-form .cp-ok');
  await p.click('.cp-form .cp-primary');
  await p.waitForSelector('.cp-walk-card');
  check(`${label}: walk course from a place; no invented walking total`, (await p.textContent('.cp-walk-card')).includes('확인되지 않아'));
  await shot('15-walk');
  check(`${label}: no horizontal overflow`, !(await overflow(p)));
  check(`${label}: no page errors`, errors.length === 0, errors.join('; '));
  await context.close();
}
await browser.close();
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? ' — ' + r.detail : ''));
console.log(`${results.filter(r => r.ok).length}/${results.length} passed`);
process.exitCode = results.every(r => r.ok) ? 0 : 1;
