// p09: one page header for 여행 코스, the 신규 장소 card without a date, one-line filters, the directions pin.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('the page header follows the course: its title, one step back, then the site home', () => {
  const ui = read('browse-ui.js'), main = read('course/integration/main.js'), features = read('course/features-ui.js');
  assert.match(ui, /view==='course'&&window\.MUSUBU_COURSE_NAV\?\.back\(\)\?undefined:go\(/);
  assert.match(main, /hostHeader: true/);
  assert.match(features, /function back\(\) \{\n\s+if\(state\.screen==='hub'\) return false;/);
});
test('the new-places list shows no date', () => {
  const d = read('discovery.js');
  assert.match(d, /if\(!options\.newListing\)\{/);
  assert.ok(!d.includes('ux-date discovery-mobile-note'));
});
test('현재 위치 uses the pin of the directions destination', () => {
  const path = 'M12 1a8 8 0 0 0-8 8c0 5 8 14 8 14s8-9 8-14a8 8 0 0 0-8-8zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z';
  assert.ok(read('routes/routes.css').includes(path));
  assert.ok(read('course/features-ui.js').includes(path));
  assert.ok(!read('course/features-ui.js').includes("'📍 '"));
});
test('the wheel result offers exactly add, details and spin again', () => {
  const s = read('course/features-ui.js'), card = s.slice(s.indexOf('function winCard('), s.indexOf('function destinationPicker('));
  assert.equal(card.match(/h\('button'/g).length, 3);
  assert.ok(card.indexOf('addToMine') < card.indexOf('Lx.detail') && card.indexOf('Lx.detail') < card.indexOf('Lx.again'));
});
