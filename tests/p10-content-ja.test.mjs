// p10: place names, descriptions and registered reviews follow the page language; the stored text is never changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const S = (() => { const window = {}; vm.runInNewContext(read('place-scope.js'), {window}); return window.MUSUBU_PLACE_SCOPE; })();
const place = (id, name, reason, wiki) => { const [p] = S.apply([{id, region: 'fukuoka', name, reason, tip: '', language: 'ko', translations: {}}]); if (wiki) p.wiki = {name, reason, tip: '', language: 'ko', ...wiki}; return p; };
const MIMATSU = 'b7a5732b-ad82-4cba-8585-36a4eebcb756', IZAKAYA = 'd681ab9c-2adf-481b-a2b2-6c33a7fa7685';

test('an edit that left the name and text alone keeps their translation', () => {
  const p = place(MIMATSU, '미마츠 커피 본점', '자체 로스팅을해 커피가 맛있습니다', {address: 'x'});
  assert.deepEqual({...S.edited(p, 'ja')}, {name: '美松コーヒー本店', reason: '自家焙煎で、コーヒーがおいしいです。'});
  assert.equal(S.basis(p, 'ja', 'name'), 'official');
  assert.deepEqual({...S.edited(p, 'ko')}, {});
});
test('a rewritten text never gets an outdated translation', () => {
  const p = place(MIMATSU, '미마츠 커피 본점', '원래 글', {reason: '새로 쓴 글'});
  assert.equal(S.edited(p, 'ja').reason, undefined);
  assert.equal(S.basis(p, 'ja', 'reason'), null);
  assert.equal(S.edited(p, 'ja').name, '美松コーヒー本店');
  assert.equal(S.edited(place(IZAKAYA, '이자카야', 'x', {name: '이자카야 - Enya'}), 'ja').name, '居酒屋 Enya');
  assert.equal(S.edited(place(IZAKAYA, '이자카야', 'x', {name: '이자카야 새 이름'}), 'ja').name, undefined);
});
test('the newly registered udon shop has its Japanese name and text', () => {
  const p = place('7be6eb2a-dcdb-4cd1-bf0b-856baaff2fa6', '니쿠짱 우동 하카타에키미나미점', 'x');
  assert.equal(p.translations.ja.name, '肉ちゃんうどん 博多駅南店');
  assert.ok(!/[가-힣]/.test(JSON.stringify(p.translations)));
});
test('registered reviews have a translation, unknown ones do not', () => {
  assert.equal(S.review('돈코츠 라멘 맛있었습니다. !', 'ja'), '豚骨ラーメン、おいしかったです！');
  assert.equal(S.review('좋아요.', 'ja'), S.review('좋아요', 'ja'));
  assert.equal(S.review('처음 보는 후기', 'ja'), null);
  assert.equal(S.review('좋아요', 'ko'), null);
  assert.match(read('review-cards.js'), /原文を見る/);
});
test('the edit form starts from the stored text', () => {
  assert.match(read('community.js'), /name:stored\.name,reason:stored\.reason,tip:stored\.tip/);
});
