// 9.1: card information levels, long-wait callout, gauge kinds, short marker labels, map-failure controls, labels in three languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {subwayRoute} from '../routes/subway-route.js';
import {routeInfo} from '../routes/summary.js';
import {cardTimes,gaugeKind} from '../routes/journey-time.js';
import {routePins,mapPins} from '../routes/route-map-style.js';
import {labels} from '../routes/labels.js';

const t=labels('ko');
const kst=(s,d='2026-12-09')=>Date.parse(d+'T'+s+':00+09:00');
const iso=ms=>new Date(ms).toISOString();
const nonsanQ={lang:'ko',region:'nonsan',country:'KR',mode:'transit',departureTime:iso(kst('17:06'))};
// 논산역 → 탑정호 as recorded in production: bus 407 at 19:10, arrive 20:33.
const bus407={provider:'google',timing:'schedule',fare:1500,currency:'KRW',legs:[
  {mode:'walk',durationS:60},
  {mode:'bus',label:'407',durationS:4500,departAt:iso(kst('19:10')),arriveAt:iso(kst('20:25')),stops:25,board:'논산역',alight:'탑정호'},
  {mode:'walk',durationS:480}]};
const card=now=>cardTimes(bus407,nonsanQ,t,now,routeInfo(bus407,nonsanQ,t,now));

test('level 2 line: vehicle and boarding time; the countdown only appears within 90 minutes', () => {
  const far=card(kst('17:05')+20000);
  assert.equal(far.ride,'버스 407 · 19:10 탑승 예정');
  assert.equal(far.startLine,'19:09 이동 시작 권장 · 환승 없음');
  // Level 3 keeps route time first, then the wait before leaving; the phase 9 split string is unchanged.
  assert.match(far.detail,/^경로 소요 1시간 24분 · 출발 전 대기 2시간 4분/);
  assert.equal(far.split,'출발 전 대기 2시간 4분 · 경로 소요 1시간 24분');
  const near=card(kst('19:00'));
  assert.equal(near.ride,'버스 407 · 19:10 탑승 예정 · 10분 후');
  assert.equal(near.longWait,'','a short wait is not called out');
});

test('long wait: called out only when the wait before leaving is an hour or more and longer than the trip', () => {
  const c=card(kst('17:05')+20000);
  assert.equal(c.longWait,'출발 전 대기 2시간 4분 · 실제 경로 소요 1시간 24분 · 19:09 이동 시작 권장');
  // The total still includes the wait (phase 9 rule): nothing is removed from the route.
  assert.equal(c.headline,'총 3시간 28분');
  // Missed vehicle: the new lines are empty so no stale boarding time is shown.
  const missed=card(kst('19:30'));
  assert.equal(missed.missed,true);
  for(const k of ['ride','startLine','detail','longWait'])assert.equal(missed[k],'');
});

test('gauge kinds: subway, bus, shuttle, walk and waits each get their own colour key', () => {
  assert.equal(gaugeKind({type:'leg',leg:{mode:'rail',lines:['airport']}}),'subway');
  assert.equal(gaugeKind({type:'leg',leg:{mode:'rail'}}),'rail');
  assert.equal(gaugeKind({type:'leg',leg:{mode:'bus'}}),'bus');
  assert.equal(gaugeKind({type:'leg',leg:{mode:'shuttle'}}),'shuttle');
  assert.equal(gaugeKind({type:'preWait'}),'preWait');
  assert.equal(gaugeKind({type:'wait'}),'wait');
});

const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const walk=async w=>({ok:true,provider:'ors',durationS:300,distanceM:350,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]});

test('markers: short labels (출발 · 탑승 · 환승 · 하차 · 도착), details kept in the full text, coordinates unchanged', async () => {
  const q={origin:{lat:33.589995,lng:130.42056,name:'博多駅',kind:'search'},destination:{lat:33.6155,lng:130.4226,name:'箱崎宮前',kind:'search'},
    departureTime:'2026-12-09T10:41:00+09:00',lang:'ko',mode:'transit',region:'fukuoka',country:'JP'};
  const r=await subwayRoute(q,{walk,load:async()=>data,gap:0});
  assert.equal(r.ok,true);assert.equal(r.transfers,1);
  const raw=routePins(q,r,t),pins=mapPins(q,raw,{t});
  assert.deepEqual(pins.map(p=>p.label),['① 출발','② 환승','③ 하차','④ 도착']);
  assert.match(pins[1].full,/하차 · 中洲川端.* \/ 탑승 · 지하철 하코자키선/);
  for(const p of pins)assert.ok(raw.some(x=>x.point===p.point),'every marker sits on a real pin');
  const c=cardTimes(r,q,t,kst('10:40'),routeInfo(r,q,t,kst('10:40')));
  assert.match(c.ride,/^지하철 공항선\(空港線\) → 지하철 하코자키선\(箱崎線\) · \d{2}:\d{2} 탑승 예정 · \d+분 후$/);
  assert.match(c.startLine,/이동 시작 권장 · 환승 1회$/);
});

test('new 9.1 labels exist in Korean, Japanese and English; Japanese has no Korean left', () => {
  const keys=['noTransfer','boardAtShort','longWait','longWaitCar','longWaitHint','selectedRoute','routePager','routePagerHint','prevRoute','nextRoute',
    'mapUnavailableShort','mapStepsKept','mapOpenExternal','mapOffline','pin_start','pin_end','pin_board','pin_alight','pin_transfer','viaStopsN','viaStationsN',
    'externalNoTime','kind_realtime','kind_provider_estimate','kind_scheduled','kind_headway_estimate','kind_unavailable','kind_missed','kind_last','kind_nextDay'];
  const ko=labels('ko'),ja=labels('ja'),en=labels('en');
  for(const k of keys){
    for(const [lang,l] of [['ko',ko],['ja',ja],['en',en]])assert.ok(l(k)&&l(k)!==k,lang+' '+k);
    assert.doesNotMatch(ja(k),/[가-힣]/,'ja '+k);assert.doesNotMatch(en(k),/[가-힣ぁ-ん]/,'en '+k);
  }
});

test('map failure: zoom-to-route and locate are hidden until the map is drawn; the error offers retry and an external map', () => {
  const src=fs.readFileSync(new URL('../routes/viewer.js',import.meta.url),'utf8');
  assert.match(src,/function mapControls\(on\)\{fit\.hidden=!on;locate\.hidden=!on;\}/);
  assert.ok((src.match(/mapControls\(false\)/g)||[]).length>=2,'hidden on connect and on error');
  assert.match(src,/journey-map-error-actions/);
  const css=fs.readFileSync(new URL('../routes/routes.css',import.meta.url),'utf8');
  assert.match(css,/\.travel-fit\[hidden\][^{]*\{display:none!important/);
});

test('external map note: a chosen departure time is never passed, so the page says so', () => {
  const src=fs.readFileSync(new URL('../routes/interface.js',import.meta.url),'utf8');
  assert.ok((src.match(/t\('externalNoTime'\)/g)||[]).length>=2,'JR card and external links block');
  assert.match(src,/journey-list-warn/,'year-end and holiday cautions above the result list');
});
