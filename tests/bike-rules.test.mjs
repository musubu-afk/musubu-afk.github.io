// 사용자 검수 1.1 · Project B: official bicycle rules. Every shown rule has an official source, a quote and a date;
// unknown places stay unknown; a route gets only the rules of the places it passes. Fixture: recorded real ORS
// cycling response (tests/fixtures/ors-bike-nest-ohori.json) plus synthetic geometry (labelled below).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {BIKE_RULES,bikeRulesFor} from '../routes/bike-rules.js';
import {labels} from '../routes/labels.js';
const STATUSES=['allowed','slow','push','no_riding','no_entry','ors_push','unknown'];

test('every rule: known status words, official source with a date; shown rules quote the official page',()=>{
  for(const r of BIKE_RULES){
    assert.ok(r.status.length&&r.status.every(s=>STATUSES.includes(s)),r.id);
    assert.match(r.checked,/^\d{4}-\d{2}-\d{2}$/);
    if(r.source)assert.match(r.source.url,/^https:\/\/(www\.ohorikouen\.jp|www\.city\.fukuoka\.lg\.jp|www\.police\.pref\.fukuoka\.jp)\//,r.id);
    if(r.shown){
      assert.ok(r.source?.url,r.id);
      if(!r.status.includes('unknown'))assert.ok(r.source.quote,r.id+' quotes the official words');
    }
    if(r.status.includes('unknown'))assert.ok(!r.status.some(s=>['allowed','no_riding','no_entry','push'].includes(s)),'unknown is not mixed with a rule');
  }
  // Places researched in 1.1 and their result.
  const by=Object.fromEntries(BIKE_RULES.map(r=>[r.id,r.status.join('+')]));
  assert.deepEqual(by,{'ohori-outer':'allowed+slow','ohori-centre':'unknown','tenjin-watanabe':'push','maizuru-castle':'unknown',
    ksu:'unknown','hakata-station':'unknown','nest-hakata':'unknown','fukuoka-airport':'unknown'});
  assert.equal(BIKE_RULES.find(r=>r.id==='tenjin-watanabe').penalty,false);
});

const ohori={lat:33.5862,lng:130.3765},hakata={lat:33.5916,lng:130.4160};
const line=(...ps)=>ps.map(p=>[p.lng,p.lat]);

test('rules follow the route: Ohori outer path at the park; centre note only when the line crosses the middle with flagged footway',()=>{
  const q={mode:'bike',origin:hakata,destination:ohori};
  // synthetic: a line ending at the park edge, no flagged footway
  const edge={geometry:line(hakata,{lat:33.5890,lng:130.3820}),bike:{footwayM:0}};
  assert.deepEqual(bikeRulesFor(q,edge).map(r=>r.id),['ohori-outer']);
  // synthetic: line through the middle but nothing flagged → no centre note
  const mid={geometry:line(hakata,{lat:33.5866,lng:130.3768}),bike:{footwayM:0,pushM:0}};
  assert.deepEqual(bikeRulesFor(q,mid).map(r=>r.id),['ohori-outer']);
  mid.bike.footwayM=384;
  assert.deepEqual(bikeRulesFor(q,mid).map(r=>r.id),['ohori-outer','ohori-centre']);
  // Tenjin: a line passing 天神交差点
  const tenjin={geometry:line(hakata,{lat:33.5912,lng:130.3990},{lat:33.5915,lng:130.3900})};
  assert.ok(bikeRulesFor({mode:'bike',origin:hakata,destination:{lat:33.5915,lng:130.3900}},tenjin).some(r=>r.id==='tenjin-watanabe'));
  // Not a bike search → nothing.
  assert.deepEqual(bikeRulesFor({...q,mode:'walk'},mid),[]);
});

test('recorded ORS response (real, Nest → Ohori): outer path rule shown, nothing invented',()=>{
  const fx=JSON.parse(fs.readFileSync(new URL('./fixtures/ors-bike-nest-ohori.json',import.meta.url),'utf8'));
  const ids=bikeRulesFor({mode:'bike',origin:{lat:33.5867,lng:130.4205},destination:ohori},fx).map(r=>r.id);
  assert.ok(ids.includes('ohori-outer'));
  assert.ok(!ids.includes('tenjin-watanabe'));
});

test('rule labels in ko/ja/en without mixing; no rule text calls a footway a ban',()=>{
  const L={ko:labels('ko'),ja:labels('ja'),en:labels('en')};
  const keys=['ruleTitle','ruleSource',...['allowed','slow','push','unknown'].map(s=>'rule_status_'+s),...BIKE_RULES.filter(r=>r.shown).map(r=>'rule_'+r.id)];
  for(const k of keys){
    for(const [lang,l] of Object.entries(L))assert.ok(l(k)&&l(k)!==k,lang+' '+k);
    assert.doesNotMatch(L.ko(k),/[ぁ-んァ-ヶ]/,'ko '+k);assert.doesNotMatch(L.ja(k),/[가-힣]/,'ja '+k);assert.doesNotMatch(L.en(k),/[가-힣ぁ-んァ-ヶ]/,'en '+k);
  }
  for(const l of Object.values(L))assert.doesNotMatch(l('rule_ohori-centre'),/금지|禁止|forbidden|prohibited/);
});
