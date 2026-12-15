// PHASE 07-A: category before rating, at most three home pages, translations with their basis,
// verified visit facts for resident places, and the edit dialog order.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {sites, community, visitProfile} from '../visit/catalog.js';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
function scope(){const window={};vm.runInNewContext(read('place-scope.js'),{window});return window.MUSUBU_PLACE_SCOPE;}
const MIMATSU='b7a5732b-ad82-4cba-8585-36a4eebcb756',DORM='a0819a73-da19-4409-91b0-e0cb853ee2fe',
  IKKOUSHA='73c792f6-8c34-4d69-9349-f9bef42413a6',OHORI='94380cb2-9874-4524-b5c5-b719cb13ebfa',
  OHORI_OFFICIAL='ceb3134d-f2f8-4203-b3ac-4df8a935edd0',HOSHINO='e52f94c9-6f37-4873-96d7-b47dc01986c9';

test('translations record their basis and never touch the written language or the original', () => {
  const S=scope();
  const [dorm]=S.apply([{id:DORM,region:'fukuoka',name:'다치바나 기숙사',reason:'원문',language:'ko',translations:{}}]);
  assert.equal(dorm.name,'다치바나 기숙사');assert.equal(dorm.reason,'원문');
  assert.equal(dorm.translations.ja.name,'九州産業大学 立花寮');
  assert.equal(S.basis(dorm,'ja','name'),'official');
  assert.equal(S.basis(dorm,'en','name'),'translation','an English name the university does not publish is marked as ours');
  assert.equal(S.basis(dorm,'en','reason'),'translation');
  assert.equal(dorm.translations.ko,undefined);
  const [ramen]=S.apply([{id:IKKOUSHA,region:'fukuoka',name:'博多　一幸舎',language:'ja',translations:{}}]);
  assert.equal(ramen.translations.ja,undefined,'a Japanese original gets no Japanese translation');
  assert.equal(S.basis(ramen,'ko','name'),'transliteration');
  const [kept]=S.apply([{id:MIMATSU,region:'fukuoka',name:'x',language:'ko',translations:{en:{reason:'theirs'}}}]);
  assert.equal(kept.translations.en.reason,'theirs');assert.equal(S.basis(kept,'en','reason'),null);
  assert.equal(S.basis(kept,'en','name'),'official');
});

test('the place detail marks MUSUBU wording and offers the original, and untranslated text offers translation', () => {
  const src=read('phase-two.js');
  assert.match(src,/renderLangNote\(p,v,story\)/);
  assert.match(src,/MUSUBU_REVIEW_CARDS\?\.attachTranslation/);
  assert.match(src,/wiki\?\.language\|\|p\.language/,'a wiki edit keeps its own language');
  const cards=read('review-cards.js');
  assert.match(cards,/window\.confirm/,'external translation needs consent');
  assert.match(cards,/noopener/);
  assert.match(cards,/slice\(0,1500\)|1500/);
  assert.match(cards,/availability timeout/,'a hanging availability check falls back to the unsupported path');
  assert.doesNotMatch(cards,/fetch\([^)]*translate/,'nothing is sent to a translator in the background');
});

test('cards, details and the map card show the category first and drop empty ratings', () => {
  const discovery=read('discovery.js');
  assert.match(discovery,/stat\.hidden=unrated;/);
  assert.doesNotMatch(discovery,/!options\.newListing&&unrated/);
  const detail=read('phase-two.js');
  assert.match(detail,/if\(this\.meta\.firstChild!==this\.chips\)this\.meta\.prepend\(this\.chips\)/);
  const map=read('map-explorer.js');
  assert.match(map,/m4-divider/);
  assert.match(read('phase-five.css'),/\.p2-chips:has\(>span\)~\.place-rating:not\(\[hidden\]\)/);
});

test('home recommendations keep at most three pages with dots tied to pages', () => {
  const src=read('phase-three.js');
  assert.match(src,/maxPages\(\)\{return this\.root\.classList\.contains\('ux-travel-carousel'\)\?Infinity:3;\}/);
  assert.match(src,/dot\.onclick=\(\)=>this\.goPage\(i\)/);
  assert.match(src,/perPage\(\)\{[^}]*\?3:[^}]*\?2:1;\}/);
});

test('resident places use only verified facts, with sources and check dates', () => {
  for(const [id,entry] of Object.entries(community)){
    assert.ok(!sites[id],'resident entries never reuse an official key: '+id);
    if(entry.sameAs){assert.ok(sites[entry.sameAs]);continue;}
    if(entry.schedule?.mode==='always')assert.fail('no resident place is marked open 24 hours: '+id);
    if(entry.fee&&'amount' in entry.fee&&entry.fee.amount===0)assert.ok(entry.sources?.some(s=>s.fields.includes('fee')),'free only with a fee source: '+id);
    if(entry.schedule?.rules)assert.ok(entry.sources?.some(s=>s.fields.includes('schedule')&&/^\d{4}-\d{2}-\d{2}$/.test(s.checked)),id);
    if(entry.unidentified||entry.restricted){assert.equal(entry.schedule,undefined,id);assert.ok(entry.note?.ko&&entry.note?.ja&&entry.note?.en,id);}
  }
  const cafe=visitProfile({id:MIMATSU,kind:'resident',region:'fukuoka',name:'미마츠 커피 본점'});
  assert.equal(cafe.fee.kind,'order');assert.deepEqual(cafe.schedule.closedWeekdays,[1]);
  assert.equal(cafe.timezone,'Asia/Tokyo');
  const chain=visitProfile({id:HOSHINO,kind:'resident',region:'fukuoka'});
  assert.equal(chain.unidentified,true);assert.equal(chain.schedule,undefined);
  const park=visitProfile({id:OHORI,kind:'resident',region:'fukuoka'});
  assert.equal(park.schedule.mode,'always');assert.equal(park.id,OHORI);assert.ok(park.parkingInfo);
  assert.equal(visitProfile({id:MIMATSU,kind:'resident',region:'fukuoka',is_example:true}).schedule,undefined);
  assert.equal(visitProfile({id:OHORI_OFFICIAL,kind:'resident',region:'fukuoka'}).schedule,undefined,'an official key on a resident row stays empty');
});

test('the visit panel names the cost instead of an admission fee, and says why hours are missing', () => {
  const ui=read('visit/interface.js'),labels=read('visit/labels.js');
  assert.match(ui,/if\(p\.fee\?\.kind\) row\(list,t\('cost'\),t\('fee_'\+p\.fee\.kind\)\)/);
  assert.match(ui,/business\(place\)&&!community\[place\.id\]/);
  for(const key of ['fee_order','fee_purchase','fee_varies','restricted','unidentified','varies','hoursCost'])assert.match(labels,new RegExp(key+':\\['));
});

test('the edit dialog lists photos, fields, content, actions and then the policy note', () => {
  const src=read('community.js');
  const order=['id="wikiPhotos"','id="wikiName"','id="wikiPinColor"','id="wikiAddress"','id="wikiTip"','id="wikiText"','id="wikiNote"','id="cancelWiki"','id="saveWiki"','data-i18n="wikiNotice"'].map(s=>src.indexOf(s));
  assert.ok(order.every(i=>i>0));
  assert.deepEqual([...order].sort((a,b)=>a-b),order);
  assert.match(src,/musubu:wiki-open/);
});
