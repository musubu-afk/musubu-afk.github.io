// 사용자 검수 1차 (PC UI·UX): dropdown place kinds and placement, mode chevrons, bike caution positions on the map
// (real ORS fixture), visit-page bike status, outside links, departure box, labels in three languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {placeKind,dropdownPlace,PLACE_KINDS} from '../routes/place-dropdown.js';
import {overflowSides} from '../routes/mode-strip.js';
import {locateCautions,cautionRuns} from '../routes/bike-segments.js';
import {bikeCautions,bikeParking} from '../routes/bike.js';
import {bikeVisitStatus} from '../routes/bike-status.js';
import {splitLinks} from '../routes/link-bar.js';
import {externalLinks} from '../routes/service.js';
import {labels} from '../routes/labels.js';

const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
// Recorded real openrouteservice response (NEST HOTEL HAKATA STATION → Ohori Park, cycling-regular).
const ors=JSON.parse(read('tests/fixtures/ors-bike-nest-ohori.json'));

test('dropdown kinds come only from data the place carries; unknown places get the plain pin',()=>{
  assert.equal(placeKind({landmark:true,type:'hotel',name:'NEST HOTEL'}),'hotel');
  assert.equal(placeKind({landmark:true,type:'university'}),'university');
  assert.equal(placeKind({landmark:true,type:'airport'}),'airport');
  assert.equal(placeKind({landmark:true,type:'subwayStation'}),'subway');
  assert.equal(placeKind({landmark:true,type:'railStation'}),'train');
  assert.equal(placeKind({landmark:true,type:'somethingNew'}),'place');
  assert.equal(placeKind({stationType:'train',names:{}}),'train');
  assert.equal(placeKind({stationType:'subway',names:{}}),'subway');
  assert.equal(placeKind({musubu:true,category:'scenery'}),'park');
  assert.equal(placeKind({musubu:true,category:'unknown'}),'place');
  assert.equal(placeKind({category:'public_transport.bus'}),'bus');
  assert.equal(placeKind({category:'accommodation.hotel'}),'hotel');
  assert.equal(placeKind({category:'catering.restaurant'}),'shop');
  assert.equal(placeKind({resultType:'building'}),'address');
  // A name alone never decides the kind.
  assert.equal(placeKind({name:'博多駅 ホテル 大学 空港'}),'place');
  assert.equal(placeKind(null),'place');
  for(const p of [{},{category:'x'},{resultType:'amenity'}])assert.ok(PLACE_KINDS.includes(placeKind(p)));
});

test('registered places and merchants keep their category regardless of source',()=>{
  for(const [category,kind] of Object.entries({meal:'shop',dessert:'shop',gift:'shop',stay:'hotel',
    scenery:'park',walk:'attraction',photo:'attraction',local:'attraction',rest:'attraction',other:'place'})){
    for(const resident of [true,false]){
      const record=Object.freeze({musubu:true,resident,category});
      assert.equal(placeKind(record),kind);
      assert.equal(record.resident,resident);
    }
  }
  assert.equal(placeKind({musubu:true,resident:true}),'place');
  assert.ok(!PLACE_KINDS.includes('user'));
});

test('dropdown sits under the field and flips up only when there is more room above',()=>{
  const below=dropdownPlace({left:14,right:316,top:140,bottom:190,width:302},{innerWidth:1440,innerHeight:900});
  assert.equal(below.up,false);assert.equal(below.left,14);assert.ok(below.top>=190);assert.ok(below.maxHeight<=360);
  const up=dropdownPlace({left:14,right:316,top:760,bottom:810,width:302},{innerWidth:1440,innerHeight:900});
  assert.equal(up.up,true);assert.ok(up.bottom>0);
  // Never wider than the window.
  const narrow=dropdownPlace({left:900,right:1400,top:100,bottom:150,width:500},{innerWidth:1024,innerHeight:768});
  assert.ok(narrow.left+narrow.width<=1024);
});

test('mode chevrons: only on the side that has more modes',()=>{
  assert.deepEqual(overflowSides({scrollLeft:0,clientWidth:302,scrollWidth:302}),{prev:false,next:false});
  assert.deepEqual(overflowSides({scrollLeft:0,clientWidth:302,scrollWidth:398}),{prev:false,next:true});
  assert.deepEqual(overflowSides({scrollLeft:96,clientWidth:302,scrollWidth:398}),{prev:true,next:false});
  assert.deepEqual(overflowSides({scrollLeft:40,clientWidth:302,scrollWidth:398}),{prev:true,next:true});
});

test('bike cautions on the map: real ORS steps add up to the totals, separate runs stay separate',()=>{
  const found=locateCautions(ors,bikeCautions(ors));
  const footway=found.find(c=>c.key==='footway'),push=found.find(c=>c.key==='push');
  // Totals from the ORS extras summary (bike.footwayM 1501.1 m, of which pushM 448.9 m walked).
  assert.equal(Math.round(footway.metres*10)/10,1052.2);assert.equal(push.metres,448.9);
  assert.equal(footway.located,true);assert.equal(push.located,true);
  assert.equal(footway.stepSum,1052.2);assert.equal(push.stepSum,448.9);
  assert.equal(footway.runs.length,1);assert.deepEqual(footway.runs[0].legs,[11,12,13,14,15,16,17]);
  assert.equal(push.runs.length,3);
  assert.deepEqual(push.runs.map(r=>r.legs),[[0,1],[24],[26,27,28,29,30]]);
  assert.deepEqual(push.runs.map(r=>r.distanceM),[48.8,16.5,383.6]);
  assert.deepEqual(push.runs.map(r=>r.durationS),push.runs.map(r=>r.legs.reduce((sum,i)=>sum+ors.legs[i].durationS,0)));
  // Ridden footway and push are not counted twice (no step in both).
  const both=footway.runs[0].legs.filter(i=>push.runs.some(r=>r.legs.includes(i)));assert.deepEqual(both,[]);
  // Coordinates are the route's own points: every run point is a point of the route steps.
  const all=new Set(ors.legs.flatMap(l=>(l.geometry||[]).map(c=>c.join(','))));
  for(const c of found)for(const r of c.runs)for(const p of r.coordinates)assert.ok(all.has(p.join(',')));
  // Consecutive points inside a run are joined only where the steps share an end point.
  for(const r of push.runs)assert.ok(r.coordinates.length>=2);
});

test('bike cautions: no position when the marked steps do not match the total (mock data)',()=>{
  // MOCK: a footway total of 100 m, but the marked step is 400 m long (the overlap marking includes more road).
  const mock={bike:{footwayM:100,pushM:0},legs:[
    {distanceM:400,cautions:['footway'],geometry:[[130.4,33.59],[130.401,33.59]]},{distanceM:300,geometry:[[130.401,33.59],[130.402,33.59]]}]};
  const [c]=locateCautions(mock,[{key:'footway',metres:100}]);
  assert.equal(c.located,false);assert.deepEqual(c.runs,[]);
  // Steepness and ferry/ford have no step positions: never located.
  const [steep]=locateCautions(ors,[{key:'steep',metres:120}]);assert.equal(steep.located,false);
  const [water]=locateCautions(ors,[{key:'water',metres:null}]);assert.equal(water.located,false);
  // A gap of one unmarked step starts a new run (never joined across).
  const gap={legs:[{distanceM:10,cautions:['steps'],geometry:[[0,0],[0,1]]},{distanceM:10,geometry:[[0,1],[0,2]]},{distanceM:10,cautions:['steps'],geometry:[[0,2],[0,3]]}]};
  assert.equal(cautionRuns(gap,'steps').length,2);
  const disjoint={legs:[
    {distanceM:10,durationS:8,cautions:['footway'],push:true,geometry:[[0,0],[0,1]]},
    {distanceM:10,cautions:['footway'],push:true,geometry:[[2,2],[2,3]]}
  ]};
  assert.deepEqual(cautionRuns(disjoint,'push').map(run=>[run.coordinates,run.durationS]),
    [[[[0,0],[0,1]],8],[[[2,2],[2,3]],null]]);

});

test('visit bike status requires verified facilities or explicit absence',()=>{
  const ohori=bikeParking['ceb3134d-f2f8-4203-b3ac-4df8a935edd0'];
  assert.deepEqual(bikeVisitStatus(ohori),{share:null,park:'bicycleParkingYes'});
  const lot=ohori.lots[0];
  assert.deepEqual([lot.lat,lot.lng,lot.fee,lot.hours.ko],
    [33.590104206526526,130.37925578870835,'paid','24시간']);
  assert.equal(lot.detailsUrl,'https://chari-angels.com/map/ohorikoen/');
  assert.deepEqual(bikeVisitStatus(undefined),{share:null,park:null});
  assert.deepEqual(bikeVisitStatus({lots:[]}),{share:null,park:null});
  assert.equal(bikeVisitStatus(undefined,{name:'verified nearby port'}).share,'shareYes');
  assert.deepEqual(bikeVisitStatus({noPort:true,none:true,lots:[]}),{share:'shareNo',park:'bicycleParkingNo'});
});

test('outside links: Google first with coordinates, the rest behind one official-info button',()=>{
  const q={country:'JP',mode:'transit',origin:{lat:33.5897,lng:130.4207,name:'A'},destination:{lat:33.5859,lng:130.3763,name:'B'}};
  const {google,others}=splitLinks(externalLinks(q));
  assert.match(google.url,/origin=33\.5897%2C130\.4207/);assert.match(google.url,/destination=33\.5859%2C130\.3763/);
  assert.deepEqual(others.map(l=>l.label),['西鉄時刻表','福岡市地下鉄','JR九州']);
  const moved={...q,destination:{lat:33.6,lng:130.4,name:'C'}};
  assert.match(splitLinks(externalLinks(moved)).google.url,/destination=33\.6%2C130\.4/);
});

test('source: departure box, sources tip, timeline-list fix and map reuse are wired',()=>{
  const ui=read('routes/interface.js'),css=read('routes/routes.css'),naver=read('routes/naver-map.js'),viewer=read('routes/viewer.js');
  assert.match(ui,/journey-dep-box/);assert.match(ui,/const boxed=transitSegment&&r\.timing!=='average'/);
  assert.match(ui,/t\('sourcesInfo'\)/);assert.doesNotMatch(ui,/card\.append\(more\)/);
  assert.match(ui,/journey-keep/);assert.match(ui,/kept\.push\(\[mark,child\]\)/);
  // The bike lists were caught by the step-timeline grid rules (0,2,1 over 0,1,1): reset with equal specificity, later.
  assert.match(css,/\.journey-three \.travel-card \.journey-bike li\{display:block;grid-template-columns:none/);
  assert.match(naver,/const naverCache=new Map\(\)/);assert.doesNotMatch(naver,/map\?\.destroy\?\.\(\);host\.remove\(\)/);
  assert.match(viewer,/showEndpoints/);assert.match(viewer,/fitRoute:resetSections/);assert.match(viewer,/journey-section-reset/);
  // The map before a search is not hidden on PC (the editing rule of 9.1 hid the canvas).
  assert.match(css,/journey-editing/);
});

test('new labels exist in Korean, Japanese and English',()=>{
  const keys=['placeResults','sendNotice','gpsNotice','noLocalMatch','typeToSearch','addressLoading','addressFailed','previewOf','prevModes',
    'mapBeforeSearch','pickOnMapHint','pickCancel','previewing','bikeEngineInfo','showOnMap','sectionCount','sectionUnknown','sectionLegend','sectionShown',
    'sourcesInfo','officialTransit','externalMark','rideFor','alightAt','towards','busStopsN','stationsN','bikeShareShort','bikeParkShort',
    'share_port','share_area','share_check','park_yes','park_none','park_unknown','bikeShareInfo','bikeParkInfo',
    ...PLACE_KINDS.map(k=>'pk_'+k)];
  for(const lang of ['ko','ja','en']){const t=labels(lang);for(const k of keys)assert.notEqual(t(k),k,lang+' '+k);}
  // The legend says the orange line is not a closure.
  assert.match(labels('ko')('sectionLegend'),/통행 금지를 뜻하지 않습니다/);
  assert.match(labels('ja')('sectionLegend'),/通行禁止を意味しません/);
  assert.match(labels('en')('sectionLegend'),/does not mean the section is closed/);
});
