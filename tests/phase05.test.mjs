// PHASE 05: place scope (Yufuin out of the Fukuoka pages, verified local names), GPS pill text, three-mode strip.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
function scope(){const window={};vm.runInNewContext(read('place-scope.js'),{window});return window.MUSUBU_PLACE_SCOPE;}
const YUFUIN='15450b80-c5a8-404f-9a23-3fd57acedae0',OHORI='94380cb2-9874-4524-b5c5-b719cb13ebfa';

test('the Yufuin row leaves the Fukuoka pages by id and region only, without changing the input', () => {
  const S=scope(),rows=[{id:YUFUIN,region:'fukuoka'},{id:YUFUIN,region:'nonsan'},{id:'x',region:'fukuoka'}];
  const out=S.apply(rows);
  assert.deepEqual(out.map(r=>r.id+'/'+r.region),[YUFUIN+'/nonsan','x/fukuoka']);
  assert.equal(rows.length,3);
  assert.equal(S.isHidden({id:YUFUIN,region:'fukuoka'}),true);
  assert.equal(S.isHidden({id:'other',region:'fukuoka'}),false);
});

test('verified local names fill only missing translations and never replace the original or an existing one', () => {
  const S=scope();
  const [blank]=S.apply([{id:OHORI,region:'fukuoka',name:'오호리공원',language:'ko',translations:{}}]);
  assert.equal(blank.name,'오호리공원');
  assert.equal(blank.translations.ja.name,'大濠公園');
  assert.equal(blank.translations.en.name,'Ohori Park');
  assert.equal(blank.translations.ko,undefined);
  const [kept]=S.apply([{id:OHORI,region:'fukuoka',name:'오호리공원',language:'ko',translations:{ja:{name:'既存',reason:'r'}}}]);
  assert.equal(kept.translations.ja.name,'既存');
  assert.equal(kept.translations.ja.reason,'r');
  const [none]=S.apply([{id:'unlisted',region:'fukuoka',name:'미마츠 커피 본점',language:'ko',translations:{}}]);
  assert.deepEqual(none.translations,{});
});

test('the follow pill shows no accuracy, heading or distance numbers; remaining goes to the steps panel event', () => {
  const src=read('routes/location.js');
  assert.doesNotMatch(src,/GPS ±/);
  assert.doesNotMatch(src,/'↑ '/);
  assert.match(src,/musubu:follow-progress/);
  assert.match(read('routes/viewer.js'),/musubu:follow-progress/);
});

test('one shared watch per map: the locate button starts it, recentres, and stops when the map closes', () => {
  const src=read('user-location.js');
  assert.equal((src.match(/watchPosition\(/g)||[]).length,1);
  assert.match(src,/if\(watch!==null\)\{following=true/);
  assert.match(src,/clearWatch/);
  assert.doesNotMatch(src,/fetch\(|localStorage|sessionStorage|supabase/i);
  assert.doesNotMatch(read('registration-map.js'),/tracker[^;]*R\.pick|R\.point\s*=/);
});

test('three equal travel modes are visible at every width; the fourth pages in', () => {
  const css=read('routes/mobile-directions.css');
  assert.match(css,/grid-auto-columns:calc\(\(100% - 8px\)\/3\)!important;gap:4px!important/);
  assert.doesNotMatch(css,/\(100% - 12px\)\/4/);
});

test('new runtime files are released and the list stays sorted and unique', () => {
  const list=read('.github/release/runtime.txt').trim().split('\n');
  for(const f of ['phase-five.css','place-scope.js','user-location.js'])assert.ok(list.includes(f),f);
  assert.deepEqual(list,[...new Set(list)].sort());
  const html=read('index.html');
  assert.ok(html.indexOf('place-scope.js')<html.indexOf('explore.js?v='),'scope loads before explore.js');
  assert.ok(html.indexOf('user-location.js')<html.indexOf('map-explorer.js?v='),'tracker loads before the map explorer');
});

test('final fixes: no bulb emoji on "Other", and the Yufuin festival banner is kept in the data but not shown in Fukuoka', () => {
  assert.doesNotMatch(read('i18n.js')+read('locale-data.js'),/"mapCategory_other": "💡/);
  const S=scope();
  assert.equal(S.showBanner({id:'yufuin',region:'fukuoka'}),false);
  assert.equal(S.showBanner({id:'ohori',region:'fukuoka'}),true);
  assert.equal(S.showBanner({id:'yufuin',region:'nonsan'}),true);
  assert.match(read('travel-banners.js'),/id: 'yufuin', region: 'fukuoka'/);
  assert.match(read('phase-three.js'),/MUSUBU_PLACE_SCOPE\?\.showBanner/);
});
