// 사용자 검수 1.1차 — Project A: map picking after a failed search, the full-screen picking screen, the green
// MUSUBU pin and the preview card. Pure functions are tested directly; the DOM wiring (viewer/interface) is checked
// by source guards so the failure that left the map dimmed and unclickable cannot come back unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {nearestKnown,pickCandidate,viewerState,metersBetween,PICK_SNAP_M} from '../routes/pick-state.js';
import {PICK_PIN,pickPinUrl} from '../routes/route-map-style.js';
import {labels} from '../routes/labels.js';

const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const classes=(...names)=>({contains:n=>names.includes(n)});

test('a click near a registered place picks that place with its own coordinates; farther away only the coordinates',()=>{
  const tenjin={id:'k08',name:'텐진역',lat:33.5913,lng:130.3990,address:'福岡県福岡市中央区天神2丁目'};
  const other={id:'x',name:'other',lat:33.5913,lng:130.3995};
  const near={lat:33.59145,lng:130.39905};                     // ≈17 m from tenjin
  assert.ok(metersBetween(near,tenjin)<PICK_SNAP_M);
  assert.equal(nearestKnown(near,[other,tenjin])?.id,'k08');
  const hit=pickCandidate(near,[tenjin],'선택한 지점');
  assert.equal(hit.known,true);
  assert.deepEqual([hit.place.lat,hit.place.lng,hit.place.name],[tenjin.lat,tenjin.lng,tenjin.name]);
  const far={lat:33.5935,lng:130.3990};                        // ≈245 m away
  const miss=pickCandidate(far,[tenjin],'선택한 지점');
  assert.equal(miss.known,false);
  assert.deepEqual([miss.place.lat,miss.place.lng,miss.place.kind],[far.lat,far.lng,'pin']);
  assert.equal(miss.place.name,'선택한 지점 (33.59350, 130.39900)');
  assert.equal(miss.place.address,undefined,'no address is invented for a bare coordinate');
  assert.equal(nearestKnown(near,[{name:'bad'},{lat:NaN,lng:1}]),null);
});

test('view state: picking, updating, editing and result are told apart',()=>{
  assert.equal(viewerState(classes('journey-editing'),true),'picking');
  assert.equal(viewerState(classes('journey-updating'),false),'updating');
  assert.equal(viewerState(classes('journey-editing'),false),'editing');
  assert.equal(viewerState(classes(),false),'result');
});

test('the pick and preview pin is the green MUSUBU pin anchored at its tip',()=>{
  assert.match(PICK_PIN.svg,/#2E7D4F/i);
  assert.equal(PICK_PIN.ax,PICK_PIN.w/2);
  assert.ok(PICK_PIN.ay>=PICK_PIN.h-2);
  assert.match(pickPinUrl(),/^data:image\/svg\+xml/);
  for(const f of ['routes/google-map.js','routes/naver-map.js'])assert.match(read(f),/PICK_PIN/,f+' uses the shared pin');
});

test('a failed search leaves an editable map: no dimmed "updating" state, map clickable (scenario A guard)',()=>{
  const ui=read('routes/interface.js'),viewer=read('routes/viewer.js');
  // On failure the planner moves a bound viewer to the editing state instead of leaving it "updating".
  assert.match(ui,/!last\?\.r\?\.ok&&previousViewer===viewer&&previousViewer\)\{[\s\S]{0,200}previousViewer\.invalidate\(\);syncViewerEnds\(\);/);
  // invalidate() and the picking screen both drop the dimmed state and its notice.
  assert.match(viewer,/invalidate:\(\)=>\{dlg\.classList\.remove\('journey-updating'\);notice\.hidden=true;/);
  assert.match(viewer,/function startPick\(field\)\{[\s\S]{0,400}classList\.remove\('journey-updating'\)/);
  // While picking, "pending" cannot dim the map again.
  assert.match(viewer,/pending\(text\)\{if\(edit\)return;/);
  // A map shown after a failure (retry or the fallback map) never redraws the old route while editing.
  assert.match(viewer,/function afterMapSwap\(\)\{[^\n]*journey-editing'\)&&ends\)showEndpoints\(ends\)/);
});

test('route pins are styled in every view (also the picking-only view), cards sit above Leaflet panes',()=>{
  const css=read('routes/routes.css');
  assert.match(css,/\.travel-viewer \.travel-canvas button\.journey-google-pin\{/);
  assert.doesNotMatch(css,/^\.journey-three \.travel-canvas button\.journey-google-pin\{/m);
  const z=sel=>+css.match(new RegExp(sel.replace(/[.>]/g,m=>'\\'+m)+'\\{[^}]*z-index:(\\d+)'))[1];
  assert.ok(z('.travel-canvas>.journey-preview-card')>=1000,'above Leaflet panes and controls');
  assert.ok(z('.travel-canvas>.journey-map-hint')>=1000);
  assert.match(read('routes/google-map.js'),/resize\(\)\{if\(gm&&map&&active\)\{gm\.event\.trigger\(map,'resize'\);queueArrange\(\);\}\}/,'labels follow a resized map');
});

test('picking and preview labels exist in Korean, Japanese and English',()=>{
  const keys=['pickOriginTitle','pickDestTitle','pickBack','pickTapMap','pickConfirm','pickResolving','pickNearAddress','pickNoAddress','pickAsOrigin','pickAsDest','select','pickCancel','previewing'];
  for(const lang of ['ko','ja','en']){const t=labels(lang);for(const k of keys)assert.notEqual(t(k),k,lang+' '+k);}
  assert.equal(labels('ko')('pickConfirm'),'이 위치 선택하기');
  assert.equal(labels('ko')('pickAsOrigin'),'이 장소를 출발지로 선택');
});

// ---- 1.1 §3–§8, §13, §14: bike card, rental basis, share-bike names, time gauge, sources, location notice, chevrons.
import {allocateMinutes,timeBreakdown,journeyTimes,routeInfo} from '../routes/summary.js';
import {subwayRoute} from '../routes/subway-route.js';
import {verifiedPortNear,straightMetres,VERIFIED_PORTS} from '../routes/bike-ports.js';
import {overflowSides} from '../routes/mode-strip.js';

test('minutes are shared out by largest remainder and always add up to the total shown',()=>{
  assert.deepEqual(allocateMinutes([60,60,60],3),[1,1,1]);
  assert.deepEqual(allocateMinutes([90,30],2),[2,0].map((x,i)=>i===0?2:0));
  for(const [secs,target] of [[[61,59,170,600,40,500],24],[[10,10,10],1],[[300],5],[[45,45,45,45],3]]){
    const out=allocateMinutes(secs,target);
    assert.equal(out.reduce((a,b)=>a+b,0),target,JSON.stringify(secs));
    assert.ok(out.every(x=>Number.isInteger(x)&&x>=0));
  }
  assert.deepEqual(allocateMinutes([0,0],4),[0,0]);
});

const subway=JSON.parse(read('routes/data/fukuoka-subway.json'));
const orsWalk=async w=>({ok:true,provider:'ors',durationS:170,distanceM:200,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]});
const jst=hm=>Date.parse('2026-12-09T'+hm+':00+09:00');

test('one time breakdown: gauge parts (walk / in-station / ride / waits) add up to the total, and the walk text uses the same minutes',async()=>{
  const ko=labels('ko');
  const q={origin:{lat:33.589995,lng:130.42056,name:'博多駅',kind:'search'},destination:{lat:33.5862,lng:130.3765,name:'大濠公園',kind:'search'},
    lang:'ko',mode:'transit',region:'fukuoka',country:'JP'};
  const now=jst('11:58');
  const r=await subwayRoute({...q,departureTime:new Date(now).toISOString()},{walk:orsWalk,load:async()=>subway,gap:0,now});
  assert.equal(r.ok,true);
  const times=journeyTimes(r,q,now);
  assert.ok(times&&Number.isFinite(times.totalMin));
  const parts=timeBreakdown(r,times);
  assert.ok(parts,'breakdown is drawn');
  const pre=parts.filter(p=>p.type==='prewait').reduce((a,p)=>a+p.min,0),route=parts.filter(p=>p.type!=='prewait').reduce((a,p)=>a+p.min,0);
  assert.equal(route,times.routeMin);
  assert.equal(pre,times.preWaitMin);
  assert.equal(pre+route,times.totalMin,'gauge parts = total shown');
  assert.ok(parts.some(p=>p.kind==='station'),'entry/exit time inside the station is its own part');
  for(const p of parts.filter(x=>x.kind==='walk'))assert.ok(p.seconds<=p.leg.durationS);
  const info=routeInfo(r,q,ko,now);
  assert.equal(info.walkMin,parts.filter(p=>p.kind==='walk').reduce((a,p)=>a+p.min,0),'walk minutes in the text = walk minutes in the gauge');
  assert.equal(timeBreakdown(r,null),null);
});

test('bike labels: rental rates visible, official basis kept apart from MUSUBU rounding, share-bike names per language without mixing',()=>{
  const ko=labels('ko'),ja=labels('ja'),en=labels('en');
  assert.equal(ko('shareBike'),'공유자전거 · 차리차리');
  assert.equal(ja('shareBike'),'シェアサイクル・チャリチャリ');
  assert.equal(en('shareBike'),'Bike Share · Charichari');
  assert.equal(ko('chariOpenApp'),'공식 앱 열기');
  assert.equal(ko('infoUnconfirmed'),'정보 미확인');
  assert.equal(ko('bikeChecks'),'자전거 통행 주의 구간');
  for(const l of [ko,ja,en])assert.doesNotMatch(l('rentalBasis'),/올림|切り上げ|round/i,'official basis does not contain MUSUBU rounding');
  assert.match(ko('rentalBasis'),/6\.5.*20\.5/);
  assert.match(ko('rentalRounding'),/MUSUBU.*올림.*공식 요금 규칙이 아닙니다/);
  const keys=['bikeChecks','bikeChecksInfo','sectionLegendShort','footwayNotBan','rentalTitle','rentalStdRate','rentalEleRate','rentalFormula',
    'rentalDiffer','rentalDetail','rentalBasis','rentalRounding','shareBike','chariName','chariMapLink','chariAppLink','chariOpenApp','bikeRouteInfo',
    'straightLine','portUnknown','infoUnconfirmed','stationMove','underMinute','locationInfo','railSecondaryNote',
    ...['push','footway','steps','stateRoad','steep','water','underground'].flatMap(k=>['short_'+k,'sub_'+k])];
  for(const k of keys){
    for(const [lang,l] of [['ko',ko],['ja',ja],['en',en]])assert.ok(l(k)&&l(k)!==k,lang+' '+k);
    assert.doesNotMatch(ko(k),/[ぁ-んァ-ヶ]/,'ko '+k+' has no kana');
    assert.doesNotMatch(ja(k),/[가-힣]/,'ja '+k);
    assert.doesNotMatch(en(k),/[가-힣ぁ-んァ-ヶ]/,'en '+k);
  }
  for(const l of [ko,ja,en])assert.doesNotMatch(l('footwayNotBan')+l('sectionLegendShort'),/금지입니다|禁止です|is (forbidden|prohibited)\b/);
});

test('share-bike ports: none is invented — with no verified source the lookup gives nothing, and distances are straight-line',()=>{
  assert.deepEqual(VERIFIED_PORTS,[]);
  assert.equal(verifiedPortNear({lat:33.5862,lng:130.3765},'ko'),null);
  assert.equal(verifiedPortNear({lat:NaN,lng:1},'ko'),null);
  const ports=[{id:'a',names:{ja:'A',ko:'에이'},lat:33.5870,lng:130.3765},{id:'b',names:{ja:'B'},lat:33.6000,lng:130.3765}];
  const hit=verifiedPortNear({lat:33.5862,lng:130.3765},'ko',500,ports);
  assert.equal(hit.id,'a');assert.equal(hit.name,'에이');assert.equal(hit.metres,straightMetres({lat:33.5862,lng:130.3765},ports[0]));
  assert.equal(verifiedPortNear({lat:33.5862,lng:130.3765},'en',500,ports).name,'A','falls back to the Japanese name');
});

test('source guards: bike card ⓘ, visible rental lines, location notice, credit names, chevrons beside the row',()=>{
  const ui=read('routes/interface.js'),css=read('routes/routes.css'),visit=read('visit/interface.js');
  assert.match(ui,/infoTip\(\{label:t\('bikeChecksInfo'\)/);
  assert.match(ui,/rentalStdRate/);assert.match(ui,/rentalEleRate/);assert.match(ui,/rentalFormula/);assert.match(ui,/rentalDiffer/);
  assert.match(ui,/verifiedPortNear\(/);assert.match(visit,/verifiedPortNear\(/);
  assert.match(ui,/infoTip\(\{label:t\('locationInfo'\)[^;]*sendNotice[^;]*privacy[^;]*gpsNotice/);
  // The notice before the current location is used stays visible at the moment of use (a confirmation every time).
  const gps=ui.indexOf("window.confirm(t('gpsLookup'))"),geo=ui.indexOf('getCurrentPosition',gps);
  assert.ok(gps>0&&geo>gps,'confirmation comes before the location request');
  assert.match(ui,/bikeRouteInfo/);
  assert.match(css,/\.travel-mode-bar\.travel-mode-scroll>button\.travel-mode-chevron\{position:static/);
});

test('chevrons only toward the hidden side, none when everything fits',()=>{
  assert.deepEqual(overflowSides({scrollLeft:0,clientWidth:300,scrollWidth:300}),{prev:false,next:false});
  assert.deepEqual(overflowSides({scrollLeft:0,clientWidth:300,scrollWidth:420}),{prev:false,next:true});
  assert.deepEqual(overflowSides({scrollLeft:120,clientWidth:300,scrollWidth:420}),{prev:true,next:false});
  assert.deepEqual(overflowSides({scrollLeft:60,clientWidth:300,scrollWidth:420}),{prev:true,next:true});
});
