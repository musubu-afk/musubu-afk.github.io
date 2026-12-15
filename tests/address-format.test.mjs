import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const window={};vm.runInNewContext(readFileSync(new URL('../address-format.js',import.meta.url),'utf8'),{window});
const F=window.MUSUBU_ADDRESS.format;

test('unspaced Japanese address keeps known parts in Korean/English and the full line in Japanese', () => {
  const a='福岡県福岡市東区香住ヶ丘2-6-25';
  const ko=F(a,'ko');
  assert.equal(ko.address,'후쿠오카현 후쿠오카시 히가시구');
  assert.equal(ko.original,a);
  assert.equal(ko.partial,true);
  assert.equal(F(a,'ja').address,'福岡県 福岡市 東区 香住ヶ丘2-6-25');
  assert.equal(F(a,'ja').partial,false);
  assert.equal(F('福岡市中央区城内1-1','ko').address,'후쿠오카시 주오구 조나이1-1');
});

test('spaced and Korean addresses are unchanged', () => {
  assert.equal(F('福岡 福岡市 下原１丁目 28-19','ko').address,'후쿠오카시');
  assert.equal(F('충청남도 논산시 시민로 270','ko').address,'충청남도 논산시 시민로 270');
  assert.equal(F('','ko').address,'');
});
