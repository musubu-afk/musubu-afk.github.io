import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),T=require('../place-type.js');
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const other=label=>({id:'x',category:'other',details:{label}});

test('a typed 기타 name is shown in the visitor language, whatever language it was typed in', () => {
  for (const label of ['駅', '역', 'Station', ' station ', '地下鉄駅']) {
    assert.equal(T.labelInfo(other(label), 'ko').text, '역', label);
    assert.equal(T.labelInfo(other(label), 'ja').text, '駅', label);
    assert.equal(T.labelInfo(other(label), 'en').text, 'Station', label);
  }
  assert.equal(T.labelInfo(other('カフェ'), 'ko').text, '카페');
  assert.equal(T.labelInfo(other('카페'), 'en').text, 'Cafe');
  assert.equal(T.labelInfo(other('맛집'), 'ja').text, 'グルメ');
  assert.equal(T.labelInfo(other('グルメ'), 'en').text, 'Food');
});

test('the stored text is kept, and one meaning gives one filter key', () => {
  const p = other('駅、ショッピング');
  assert.equal(T.labelInfo(p, 'ko').text, '역 · 쇼핑');
  assert.equal(T.labelInfo(p, 'ja').text, '駅・ショッピング');
  assert.equal(T.labelInfo(p, 'en').text, 'Station · Shopping');
  assert.equal(T.labelInfo(p, 'ko').original, '駅、ショッピング');
  assert.equal(p.details.label, '駅、ショッピング', 'the row is not rewritten');
  assert.equal(T.categoryKey(other('駅')), T.categoryKey(other('Station')));
  assert.equal(T.categoryKey(other('역')), 'custom:station');
  assert.deepEqual(T.categoryWords(other('駅')), ['駅', '역', '駅', 'Station']);
});

test('an unknown name is shown as typed, never guessed, and listed for review', () => {
  for (const lang of ['ko', 'ja', 'en']) {
    const i = T.labelInfo(other('쇼핑 거리'), lang);
    assert.equal(i.text, '쇼핑 거리');
    assert.equal(i.verified, false);
  }
  assert.equal(T.labelInfo(other('駅、屋台'), 'ko').text, '駅、屋台', 'a partly known name stays whole');
  assert.equal(T.labelNote(other('駅')), '');
  assert.match(T.labelNote(other('쇼핑 거리')), /번역 확인 전/);
  assert.deepEqual(T.unverifiedLabels([other('駅'), {...other('쇼핑 거리'), id: 'y'}, {id: 'z', category: 'park'}]), [{id: 'y', label: '쇼핑 거리'}]);
  assert.equal(T.labelInfo({category: 'scenery', details: {label: '駅'}}), null, 'only 기타 uses a typed name');
  assert.equal(T.labelInfo({shop_id: 's1', category: 'other', details: {label: '駅'}}), null, 'shops rows are not affected');
});

test('every known meaning has all three languages and no alias points two ways', () => {
  const seen = new Map();
  for (const [id, d] of Object.entries(T.LABELS)) {
    for (const lang of ['ko', 'ja', 'en']) assert.ok(d[lang], id + ' ' + lang);
    for (const a of [d.ko, d.ja, d.en, ...(d.alias || [])]) {
      const k = String(a).normalize('NFKC').toLowerCase().replace(/[\s#'’.\-]/g, '');
      assert.ok(!seen.has(k) || seen.get(k) === id, a + ' is used by ' + seen.get(k) + ' and ' + id);
      seen.set(k, id);
    }
  }
});

test('cards, detail, map, filter, search and course read the same helper', () => {
  assert.match(read('discovery.js'), /categoryKey/);
  assert.match(read('phase-three.js'), /MUSUBU_PLACE_TYPE\?\.categoryWords/);
  assert.match(read('place-type.js'), /\.p2-chips span/);
  for (const f of ['discovery.js', 'phase-two.js', 'map-explorer.js', 'community.js', 'explore.js', 'course/integration/main.js']) assert.match(read(f), /customCategory/, f);
});
