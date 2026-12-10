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
