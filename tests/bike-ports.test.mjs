// 2차 집중 프로젝트 B-1: share-bike port data and the pure helpers around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {portsNear,noticesNear,compoundBikePlan,usablePort,straightMetres,WALK_DETOUR,GRADE_LABEL,VERIFIED_PORTS} from '../routes/bike-ports.js';
import {landmarks} from '../routes/landmarks.js';
import {labels} from '../routes/labels.js';

const data=JSON.parse(readFileSync(new URL('../routes/data/fukuoka-bike-ports.json',import.meta.url),'utf8'));
const ports=data.ports,notices=data.areaNotices;
const lm=id=>landmarks.find(l=>l.id===id);
const day=s=>Date.parse(s+'T12:00:00+09:00');

test('every port names its sources, the date checked, its grade and how precise its position is',()=>{
  assert.ok(ports.length>=2);
  for(const p of ports){
    for(const k of ['id','service','officialName','names','lat','lng','position','positionSource','address','status','sources','grade','licence'])assert.ok(p[k]!==undefined,p.id+' '+k);
    assert.equal(p.realtime,false,'no live data is claimed');
    for(const l of ['ja','ko','en'])assert.ok(p.names[l],p.id+' '+l);
    assert.ok(p.sources.length&&p.sources.every(s=>/^https:\/\//.test(s.url)&&/^\d{4}-\d{2}-\d{2}$/.test(s.checked)));
    assert.match(p.grade,/^[ABCD]$/);
    if(p.grade==='A')assert.ok(p.currentCheck?.date,'grade A needs a current check');
    // Positions are never taken from the operator's map.
    assert.doesNotMatch(p.positionSource.url,/charichari\.bike/);
    assert.ok(['gate','exact'].includes(p.position));
  }
  assert.deepEqual(VERIFIED_PORTS,[],'the inline list stays empty; the data file is the source');
});

test('a facility centre is never used as a port position',()=>{
  const centre=lm('lm-kyushu-sangyo-university');
  for(const p of ports.filter(p=>p.id.startsWith('cc-ksu')))assert.ok(straightMetres(p,centre)>100,p.id+' is not the campus point');
});

test('ports near KSU: nearest first, straight line and walking estimate kept apart',()=>{
  const ksu=lm('lm-kyushu-sangyo-university');
  const list=portsNear(ksu,{lang:'ko',ports});
  assert.equal(list.length,2);
  assert.ok(list[0].straight<=list[1].straight);
  for(const p of list){
    assert.equal(p.metres,p.straight);
    assert.equal(p.walkEstimate,Math.round(p.straight*WALK_DETOUR));
    assert.ok(p.walkEstimate>p.straight);
    assert.match(p.name,/규슈산업대학/);
  }
  const station=portsNear(lm('lm-kyusandaimae-station'),{lang:'ja',ports});
  assert.ok(station.length>=1&&station[0].name.startsWith('九州産業大学'));
});

test('no port is offered where none is confirmed (Ohori, Tenjin, Hakata, Nest Hotel)',()=>{
  for(const p of [{lat:33.5862,lng:130.3765},{lat:33.59132167,lng:130.39850167},{lat:33.5897,lng:130.4207},{lat:33.591597,lng:130.415971}])
    assert.deepEqual(portsNear(p,{ports}),[]);
  assert.deepEqual(portsNear({lat:NaN,lng:1},{ports}),[]);
});

test('only grades A and B can be a rental or return port; C and D never are',()=>{
  const base={lat:33.6,lng:130.4,status:'operating'};
  assert.ok(usablePort({...base,grade:'A'}));assert.ok(usablePort({...base,grade:'B'}));
  assert.ok(!usablePort({...base,grade:'C'}));assert.ok(!usablePort({...base,grade:'D'}));
  assert.ok(!usablePort({...base,grade:'A',status:'closed'}));
  assert.ok(!usablePort({grade:'A',lat:null,lng:null}));
  assert.deepEqual(portsNear({lat:33.6,lng:130.4},{ports:[{...base,id:'c',grade:'C',names:{ja:'c'}}]}),[]);
});

test('area notices: text only, inside their dates, near their landmark',()=>{
  const tower=lm('lm-fukuoka-tower');
  const now=noticesNear(tower,{lang:'ko',now:day('2026-12-10'),landmarks,notices});
  assert.equal(now.length,1);assert.equal(now[0].id,'cc-momochi-ice-2026');assert.equal(now[0].position,'unknown');
  assert.deepEqual(noticesNear(tower,{now:day('2027-02-24'),landmarks,notices}),[],'expires after its last day');
  assert.deepEqual(noticesNear(tower,{now:day('2026-11-19'),landmarks,notices}),[],'not before its first day');
  const air=noticesNear(lm('lm-fukuoka-airport-international'),{now:day('2026-12-10'),landmarks,notices});
  assert.equal(air.length,1);assert.equal(air[0].grade,'D');
  for(const n of notices){assert.equal(n.lat,undefined);assert.equal(n.lng,undefined);}
  assert.deepEqual(noticesNear({lat:33.5862,lng:130.3765},{now:day('2026-12-10'),landmarks,notices}),[]);
});

test('walk → port → bike → port → walk: separate times, fee on the ride only, never live',()=>{
  const [a,b]=portsNear(lm('lm-kyushu-sangyo-university'),{ports});
  assert.equal(compoundBikePlan({rental:a,ret:null,rideSeconds:600}),null,'no return port → no plan');
  assert.equal(compoundBikePlan({rental:a,ret:a,rideSeconds:600}),null,'same port → no plan');
  assert.equal(compoundBikePlan({rental:a,ret:b,rideSeconds:0}),null);
  const plan=compoundBikePlan({rental:a,ret:b,rideSeconds:601,rideMetres:2000,yenPerMinute:6.5});
  assert.deepEqual(plan.parts.map(p=>p.kind),['walk','bike','walk']);
  assert.equal(plan.totalSeconds,a.walkSeconds+601+b.walkSeconds);
  assert.equal(plan.rideMinutes,11);assert.equal(plan.fee,Math.ceil(11*6.5),'walking time is not charged');
  assert.equal(plan.realtime,false);
  assert.equal(compoundBikePlan({rental:a,ret:b,rideSeconds:600,yenPerMinute:0}).fee,null,'unknown rate → no fee, never ¥0');
});

test('labels: the four screen phrases and port texts exist in ko/ja/en',()=>{
  const keys=[...Object.values(GRADE_LABEL),'walkEstimate','portAtGate','portOnMap','portOthers','sharePort','portNoticeTemp','portNoticeReported','portPlan'];
  for(const lang of ['ko','ja','en']){const t=labels(lang);for(const k of keys)assert.ok(t(k)&&t(k)!==k,lang+' '+k);}
  for(const lang of ['ko','ja','en'])assert.doesNotMatch(labels(lang)('portPlan'),/이용 가능합니다|利用できます。|is available\./);
});

test('source guards: planner and map use the loaded ports; the bike port marker exists',()=>{
  const ui=readFileSync(new URL('../routes/interface.js',import.meta.url),'utf8'),near=readFileSync(new URL('../routes/nearby-places.js',import.meta.url),'utf8');
  assert.match(ui,/loadBikePorts\(\)/);assert.match(ui,/portsNear\(p,\{lang\}\)/);assert.match(ui,/noticesNear\(/);assert.match(ui,/compoundBikePlan\(/);
  assert.match(near,/kind:'bikeport'/);assert.match(near,/usablePort/);
});
