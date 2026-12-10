// 사용자 검수 1.1 · Project C (flag, not published): bus reference from 国土数値情報 P11 2022 (CC BY 4.0).
// Real data file (routes/data/fukuoka-bus-stops-2022.json, built by tools/bus/build_fukuoka_bus_stops.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {busReferenceOn,BUS_REFERENCE_DEFAULT,stopsNear,directCandidates,operatorName} from '../routes/bus-reference.js';
import {labels} from '../routes/labels.js';
const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-bus-stops-2022.json',import.meta.url),'utf8'));
const P={KSU:{lat:33.6716,lng:130.4413},OHORI:{lat:33.5862,lng:130.3765},HAKATA:{lat:33.5900,lng:130.4207}};

test('off for visitors: only ?busref=1 turns it on',()=>{
  assert.equal(BUS_REFERENCE_DEFAULT,false);
  assert.equal(busReferenceOn('?region=fukuoka&lang=ko'),false);
  assert.equal(busReferenceOn('?region=fukuoka&busref=1'),true);
});

test('data: official source, licence and date; stops carry no times, order, direction or lines',()=>{
  assert.equal(data.source.licence,'CC BY 4.0');assert.equal(data.source.asOf,'2022-08');
  assert.match(data.source.url,/^https:\/\/nlftp\.mlit\.go\.jp\/ksj\/gml\/datalist\/KsjTmplt-P11-2022\.html$/);
  assert.match(data.source.sha256,/^[0-9a-f]{64}$/);
  for(const s of data.stops.slice(0,200))assert.deepEqual(Object.keys(s).sort(),['lat','lng','n','o','s']);
});

test('KSU → Ohori Park: the only direct candidate in the 2022 data is Nishitetsu system 23 (唐の原 → 大濠公園), with real stop positions',()=>{
  const c=directCandidates(data,{origin:P.KSU,destination:P.OHORI});
  assert.equal(c.length,1);
  assert.equal(c[0].board.name,'唐の原');assert.equal(c[0].alight.name,'大濠公園');
  assert.deepEqual(c[0].systems,['23']);
  assert.equal(operatorName(c[0].operator,'ko'),'니시테쓰');
  for(const [end,stop] of [['board',c[0].board],['alight',c[0].alight]]){
    const real=data.stops.find(s=>s.n===stop.name&&s.lat===stop.lat&&s.lng===stop.lng);
    assert.ok(real,end+' is a real stop of the data, coordinates unchanged');
  }
  assert.ok(c[0].board.metres<=500&&c[0].alight.metres<=500);
  assert.equal('departAt' in c[0]||'durationS' in c[0]||'geometry' in c[0],false,'no time and no line');
});

test('one-way system names (with an arrow) are left out: their direction cannot be checked',()=>{
  const c=directCandidates(data,{origin:P.HAKATA,destination:P.OHORI});
  assert.ok(c.length>0);
  for(const x of c)for(const s of x.systems)assert.doesNotMatch(s,/→|←/);
  assert.deepEqual(stopsNear(data,{lat:NaN,lng:1}),[]);
  assert.deepEqual(directCandidates(data,{origin:{lat:33.0,lng:130.0},destination:P.OHORI}),[]);
});

test('bus reference labels in ko/ja/en without mixing',()=>{
  const L={ko:labels('ko'),ja:labels('ja'),en:labels('en')};
  for(const k of ['busRefTitle','busRefLead','busRefBoard','busRefAlight','busRefWalk','busRefSystems','busRefCheck','busRefNoLine','busRefSource','busRefNone','busRefFlag']){
    for(const [lang,l] of Object.entries(L))assert.ok(l(k)&&l(k)!==k,lang+' '+k);
    assert.doesNotMatch(L.ko(k),/[ぁ-んァ-ヶ]/,'ko '+k);assert.doesNotMatch(L.ja(k),/[가-힣]/,'ja '+k);
  }
});
