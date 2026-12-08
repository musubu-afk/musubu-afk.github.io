import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {landmarks,rankLocal} from '../routes/landmarks.js';
import {matchesQuery} from '../routes/place-names.js';
import {stations} from '../routes/service.js';

const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const metres=(a,b)=>{const r=d=>d*Math.PI/180,h=Math.sin(r(b.lat-a.lat)/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(r(b.lng-a.lng)/2)**2;return 2*6371000*Math.asin(Math.sqrt(h));};
const find=q=>[...landmarks,...stations].filter(p=>matchesQuery({...p,name:p.names[0]},q)).map(p=>p.id);

test('every landmark has names in three languages, two sources and a coordinate inside the Fukuoka box', () => {
  for(const p of landmarks){
    assert.equal(p.names.length,3,p.id);assert.ok(p.sources.length>=2,p.id);
    assert.ok(p.lat>32.7&&p.lat<34.2&&p.lng>129.7&&p.lng<132,p.id);
    assert.match(p.address,/^福岡県福岡市/);assert.match(p.id,/^lm-/);
  }
  assert.equal(new Set(landmarks.map(p=>p.id)).size,landmarks.length);
});

test('Nest Hotel is found by its Korean, Japanese and English names and nothing else is guessed', () => {
  for(const q of ['네스트호텔','네스트 호텔','ネストホテル','NEST HOTEL','nest hotel hakata','ネストホテル博多駅前'])assert.deepEqual(find(q),['lm-nest-hotel-hakata'],q);
  const nest=landmarks.find(p=>p.id==='lm-nest-hotel-hakata');
  assert.equal(nest.address,'福岡県福岡市博多区博多駅前2-11-27');
  // Within the 博多駅前 block, about 450 m west of JR Hakata.
  assert.ok(metres(nest,{lat:33.589995,lng:130.42056})<600);
});

test('key places resolve locally in every language', () => {
  assert.deepEqual(find('규슈산업대학'),['lm-kyushu-sangyo-university','lm-kyusandaimae-station']);
  assert.ok(find('九産大前').includes('lm-kyusandaimae-station'));
  assert.ok(find('텐진역').includes('lm-tenjin-subway'));
  assert.ok(find('天神南').includes('lm-tenjin-minami-subway'));
  assert.ok(find('국내선').includes('lm-fukuoka-airport-domestic'));
  assert.ok(find('후쿠오카 타워').includes('lm-fukuoka-tower'));
  assert.ok(find('舞鶴公園').includes('lm-maizuru-park'));
  assert.ok(find('momochi').includes('lm-momochi-seaside-park'));
  assert.ok(find('유후인').includes('osm-11889150036'));
  assert.ok(find('하카타역').includes('Q137752767'));
});

test('subway station landmarks use the official city coordinates of the subway data', () => {
  for(const [id,name] of [['lm-tenjin-subway','天神'],['lm-tenjin-minami-subway','天神南']]){
    const p=landmarks.find(x=>x.id===id),s=data.stations.find(x=>x.ja===name);
    assert.ok(metres(p,s)<1,id);
  }
});

test('search uses local results first and only then the address provider', () => {
  const src=fs.readFileSync(new URL('../routes/interface.js',import.meta.url),'utf8');
  assert.match(src,/const local=rankLocal\(choices\.filter\(p=>matchesQuery\(p,query\)\),query\);\s*let matches=local;\s*if\(!matches\.length\)/);
  assert.match(src,/landmarks\.filter\(s=>s\.region===region\)/);
});

test('typing 博多駅 puts Hakata Station first, not a hotel whose name or address contains it', () => {
  const list=[...landmarks,...stations].map(p=>({...p,name:p.names[1]}));
  const hits=rankLocal(list.filter(p=>matchesQuery(p,'博多駅')),'博多駅');
  assert.equal(hits[0].id,'Q137752767');
  const ko=rankLocal([...landmarks,...stations].map(p=>({...p,name:p.names[0]})).filter(p=>matchesQuery(p,'하카타역')),'하카타역');
  assert.equal(ko[0].id,'Q137752767');
  const tenjin=rankLocal(list.filter(p=>matchesQuery(p,'天神')),'天神');
  assert.equal(tenjin[0].id,'lm-tenjin-subway');
});

test('博多駅 → Nest Hotel is answered as a short walk, not a one-stop subway ride', async () => {
  const {planSubway}=await import('../routes/fukuoka-subway.js');
  const nest=landmarks.find(p=>p.id==='lm-nest-hotel-hakata');
  const r=planSubway(data,{origin:{lat:33.589995,lng:130.42056},destination:nest,departAt:Date.parse('2026-12-09T10:00:00+09:00')});
  assert.equal(r.ok,false);assert.equal(r.reason,'walk_closer');
});
