// Browser check of the standalone preview (Playwright; emulation, not a real phone).
// Usage: python3 -m http.server 8765 (repo root) → node course/tests/preview-check.mjs [outDir]
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const base = process.env.COURSE_URL || 'http://localhost:8765/course/index.html';
const out = process.argv[2] || null;
const results = [];
const check = (name, ok, detail = '') => { results.push({name, ok: !!ok, detail}); };
const browser = await chromium.launch();
const shot = async (p, name) => out && p.screenshot({path: `${out}/${name}.png`, fullPage: true});

for (const [label, ctxOpts] of [['pc', {viewport: {width: 1280, height: 900}}], ['mobile', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}]]) {
  const context = await browser.newContext({...ctxOpts, deviceScaleFactor: out ? 2 : 1});
  const p = await context.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('dialog', d => d.accept());
  // 1. Nonsan, no engine: draft, unknown times, no straight-line time.
  await p.goto(base + '?fresh=1&lang=ko');
  await p.click('.cp-chips button:has-text("역사")');
  await p.click('.cp-primary');
  await p.waitForSelector('.cp-day');
  check(`${label}: no engine → draft`, (await p.textContent('.cp-badge')).includes('초안'));
  check(`${label}: later times unknown`, (await p.locator('.cp-visit .cp-time b').allTextContents()).slice(1).every(t => t === '시각 미정'));
  check(`${label}: map has pins and no lines`, (await p.locator('.cp-pin').count()) === 3 && (await p.locator('.cp-map svg, .cp-map line, .cp-map path').count()) === 0);
  await shot(p, `${label}-1-nonsan-draft-ko`);
  // 2. Test mode: times computed, stay change shifts later items.
  await p.goto(base + '?fresh=1&test=1&lang=ko');
  await p.click('.cp-primary');
  await p.waitForSelector('.cp-day');
  const times = async () => p.locator('.cp-visit .cp-time b').allTextContents();
  const before = await times();
  await p.locator('.cp-visit .cp-stay button[aria-label="+10"]').first().click();
  await p.waitForFunction(b => [...document.querySelectorAll('.cp-visit .cp-time b')][1]?.textContent !== b, before[1]);
  const after = await times();
  check(`${label}: stay +10 recalculates next items`, before[0].slice(0, 5) === after[0].slice(0, 5) && before[1] !== after[1], `${before[1]} → ${after[1]}`);
  check(`${label}: test banner visible`, await p.isVisible('.cp-test'));
  // add / move / remove
  const n0 = await p.locator('.cp-visit').count();
  await p.selectOption('.cp-add select', {index: 1});
  await p.waitForFunction(n => document.querySelectorAll('.cp-visit').length === n + 1, n0);
  await p.locator('.cp-visit .cp-tools button[aria-label="삭제"]').last().click();
  await p.waitForFunction(n => document.querySelectorAll('.cp-visit').length === n, n0);
  check(`${label}: add and remove a place`, true);
  await p.click('.cp-add button:has-text("휴식 추가")');
  await p.waitForSelector('.cp-break');
  check(`${label}: break inserted`, await p.locator('.cp-break').count() === 1);
  await shot(p, `${label}-2-nonsan-test-ko`);
  // 3. Save, reload, load.
  await p.fill('.cp-saved input[type=text]', 'check course');
  await p.click('.cp-saved button:has-text("저장")');
  await p.goto(base + '?test=1&lang=ko&fresh=1');
  check(`${label}: saved course listed after reload`, (await p.textContent('.cp-list')).includes('check course'));
  await p.click('.cp-list button:has-text("불러오기")');
  await p.waitForSelector('.cp-day');
  check(`${label}: saved course loads`, await p.locator('.cp-break').count() === 1);
  await p.click('.cp-saved .cp-danger');
  // 4. Fukuoka in Japanese and English; bike only in Fukuoka.
  await p.goto(base + '?fresh=1&lang=ja');
  check(`${label}: ja UI`, (await p.textContent('h1')) === '旅行コースを作る');
  check(`${label}: no bike in Nonsan`, !(await p.locator('.cp-chips button:has-text("自転車")').count()));
  await p.click('.cp-chips button:has-text("福岡")');
  check(`${label}: bike in Fukuoka`, (await p.locator('.cp-chips button:has-text("自転車")').count()) === 1);
  await p.click('.cp-primary');
  await p.waitForSelector('.cp-day');
  check(`${label}: Fukuoka: registered place only, shortage explained`, (await p.locator('.cp-visit').count()) === 1 &&
    (await p.textContent('.cp-status')).includes('少なく提案'));
  await shot(p, `${label}-3-fukuoka-ja`);
  await p.click('.cp-langs button:has-text("EN")');
  check(`${label}: en switch keeps the plan`, (await p.locator('.cp-day').count()) === 1 && (await p.textContent('h1')) === 'Plan a trip course');
  check(`${label}: no page errors`, errors.length === 0, errors.join('; '));
  check(`${label}: no horizontal overflow`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await context.close();
}
await browser.close();
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? ' — ' + r.detail : ''));
process.exitCode = results.every(r => r.ok) ? 0 : 1;
