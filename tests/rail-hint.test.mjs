import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {nearestRail,railHint,railText} from '../routes/rail-hint.js';
import {externalLinks} from '../routes/service.js';
import {labels} from '../routes/labels.js';

const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-rail-stations.json',import.meta.url),'utf8'));
const ksu={lat:33.67149,lng:130.447301},nest={lat:33.591597,lng:130.415971},ohori={lat:33.5862,lng:130.3764};

test('station data: JR Kyushu conventional lines and Nishitetsu only, from N02, with no timetable or fare', () => {
  assert.ok(data.stations.length>50);
  assert.deepEqual(new Set(data.stations.map(s=>s.operator)),new Set(['JR九州','西鉄']));
  assert.ok(data.stations.every(s=>!s.lines.includes('九州新幹線')&&Number.isFinite(s.lat)&&Number.isFinite(s.lng)));
  assert.match(data.source.url,/nlftp\.mlit\.go\.jp\/ksj/);assert.match(data.source.sha256,/^[0-9a-f]{64}$/);
  for(const s of data.stations)assert.deepEqual(Object.keys(s).sort(),['lat','lines','lng','name','operator']);
});

test('KSU → Nest: JR 九産大前 near the start, JR 博多 near the end; nothing beyond 1 km', () => {
  const hint=railHint(data,{origin:ksu,destination:nest});
  assert.equal(hint.from[0].name,'九産大前');assert.equal(hint.from[0].operator,'JR九州');assert.ok(hint.from[0].d<800);
  assert.ok(hint.to.some(s=>s.name==='博多'&&s.operator==='JR九州'));
  assert.ok([...hint.from,...hint.to].every(s=>s.d<=1000));
  assert.match(railText(hint.from[0],'ko'),/^JR 규슈 규산다이마에역\(九産大前駅\)\* \(가고시마본선\(鹿児島本線\)\) · 직선 약 \d+ m$/);
  assert.match(railText(hint.from[0],'ja'),/^JR九州 九産大前駅（?/);
  assert.equal(nearestRail(data,{lat:NaN,lng:1}).length,0);
});

test('one nearest station per operator; Ohori Park has none of these within 1 km', () => {
  const near=nearestRail(data,{lat:33.5895,lng:130.3994});
  assert.equal(new Set(near.map(s=>s.operator)).size,near.length);
  assert.ok(near.some(s=>s.name==='西鉄福岡（天神）'));
  assert.equal(railHint(data,{origin:ohori,destination:ohori}),null);
});

test('the Google Maps link carries both coordinates and says it includes JR and buses in Fukuoka transit', () => {
  const links=externalLinks({country:'JP',mode:'transit',origin:{...ksu,name:'KSU'},destination:{...nest,name:'Nest'}});
  const g=new URL(links[0].url);
  assert.equal(g.searchParams.get('origin'),ksu.lat+','+ksu.lng);assert.equal(g.searchParams.get('destination'),nest.lat+','+nest.lng);
  assert.equal(g.searchParams.get('travelmode'),'transit');assert.equal(links[0].labelKey,'googleTransitAll');
  assert.ok(links.some(l=>/jrkyushu/.test(l.url))&&links.some(l=>/nishitetsu/.test(l.url)));
  assert.equal(externalLinks({country:'JP',mode:'car',origin:ksu,destination:nest})[0].labelKey,undefined);
  for(const lang of ['ko','ja','en'])for(const k of ['railNearby','railFrom','railTo','railNote','railSource','googleTransitAll'])assert.notEqual(labels(lang)(k),k,lang+k);
});
