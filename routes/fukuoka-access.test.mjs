import test from 'node:test';
import assert from 'node:assert/strict';
import {accessTarget} from './access-points.js';
import {rankResults,resultKind} from './search-rank.js';
import {turnKind,turnShape} from './directions.js';
import {parkingProfile} from '../visit/parking.js';

const OHORI='ceb3134d-f2f8-4203-b3ac-4df8a935edd0',TAP='96403b1b-e074-412f-8f9a-eb3cc8864b97',YUFUIN='15450b80-c5a8-404f-9a23-3fd57acedae0';

test('Ohori Park car trips end at the official north lot; walking keeps the park point', () => {
  const lots=parkingProfile(OHORI).lots;
  const car=accessTarget(OHORI,'car',lots);
  assert.equal(car.type,'lot');
  assert.equal(car.lot.osmWay,180240810);
  assert.deepEqual([car.lot.lat,car.lot.lng],[33.5894868,130.3764215]);
  assert.equal(accessTarget(OHORI,'walk',lots),null);
  assert.equal(accessTarget(OHORI,'transit',lots),null);
  assert.match(car.lot.hours.ja,/5月〜9月 5:00〜23:00/);
});

test('Tapjeongho keeps North Gate lot 2 for cars and the bridge access for other modes', () => {
  const lots=parkingProfile(TAP).lots;
  const car=accessTarget(TAP,'car',lots);
  assert.equal(car.type,'lot');
  assert.ok(car.lot.address.endsWith('신풍리 824'));
  for(const mode of ['walk','transit'])assert.deepEqual(accessTarget(TAP,mode,lots),{type:'point',lat:36.1839972,lng:127.1568266,label:'bridgeNorth',bridgeAccess:true});
  assert.deepEqual(accessTarget(TAP,'car',[]),{type:'unverified'});
});

test('places without verified access points keep their representative coordinate', () => {
  const lots=parkingProfile(YUFUIN).lots;
  assert.ok(lots.every(l=>!Number.isFinite(l.lat)),'Yufuin lot coordinates are unverified');
  assert.equal(accessTarget(YUFUIN,'car',lots),null);
  assert.equal(accessTarget('unknown','walk',[]),null);
});

test('ORS depart, keep and roundabout steps get a direction instead of a generic segment', () => {
  const kinds=[11,12,13,7,8,10,6,0].map(turn=>turnKind(null,{turn}));
  assert.deepEqual(kinds,['depart','keepLeft','keepRight','roundabout','roundabout','arrive','straight','left']);
  for(const turn of [0,1,6,7,9,10,11,12,13,42])assert.equal(typeof turnShape(null,{turn}),'string');
  assert.equal(turnKind(null,{turn:42}),'unknown');
});

const at=(name,lat,lng,importance,distance,category=null,placeId=null)=>({name,lat,lng,importance,distance,category,placeId});
test('journey search ranks stations and landmarks above junctions and far namesakes', () => {
  const tenjin=rankResults([at('텐진기타 IC',33.6,130.387,0.298,1483),at('天神三丁目',33.5935,130.3962,0.08,1621),
    at('니시테츠후쿠오카 (텐진)',33.5893,130.3994,0.408,1804),at('Mina Tenjin',33.5932,130.3983,0.21,1792),at('텐진기타 IC',33.6016,130.3942,0.298,2004)]);
  assert.deepEqual(tenjin.map(r=>r.name),['니시테츠후쿠오카 (텐진)','Mina Tenjin','天神三丁目','텐진기타 IC','텐진기타 IC']);
  const saga=rankResults([at('天神',33.2599,130.2941,0.13,37348),at('天神',33.5903,130.3998,0.456,1855)]);
  assert.deepEqual(saga.map(r=>r.lat),[33.5903,33.2599],'both kept, Fukuoka first');
  // Recorded Geoapify response: the tower and the bus stop named after it are different places.
  const tower=rankResults([at('福岡タワー',33.59327,130.35149,0.38,2705),at('福岡タワー',33.59196,130.35233,0.00007,2600,'public_transport.bus'),at('TNC放送会館',33.59284,130.35302,0.00007,2556,'public_transport.bus')]);
  assert.deepEqual(tower.map(r=>[r.name,resultKind(r)]),[['福岡タワー',null],['福岡タワー','busStop'],['TNC放送会館','busStop']]);
  // The same station returned twice (same category, 120 m apart) is one choice; the same provider place is always one.
  const hakata=rankResults([at('Hakata Station',33.59004,130.4199,0.52,0,'building.transportation'),at('Hakata Station',33.58957,130.42108,0.52,0,'building.transportation')]);
  assert.equal(hakata.length,1);
  assert.equal(rankResults([at('A',33.5,130.4,0.1,0,null,'p1'),at('B',33.6,130.5,0.2,0,null,'p1')]).length,1);
  assert.equal(resultKind({category:'public_transport.subway'}),'railwayStation');
  assert.deepEqual(rankResults([at('由布院',33.2625,131.355,0.37,97455)]).map(r=>r.name),['由布院'],'distant tourist areas stay');
  assert.deepEqual(rankResults([]),[]);
});

import {estimates} from './estimates.js';
test('Fukuoka taxi fare follows the official city block, not a downtown rectangle', () => {
  const q={mode:'car',country:'JP',departureTime:'2026-12-07T03:00:00Z'};
  const line=(...pts)=>({distanceM:12000,geometry:pts});
  // Hakata Station -> Kyushu Sangyo University (Higashi-ku, Fukuoka city): inside the official block.
  assert.ok(estimates(q,line([130.4207,33.5902],[130.4446,33.6712])).taxiFare>0);
  // Dazaifu and Itoshima are in the block as well.
  assert.ok(estimates(q,line([130.4207,33.5902],[130.5348,33.5215])).taxiFare>0);
  assert.ok(estimates(q,line([130.4207,33.5902],[130.195,33.557])).taxiFare>0);
  // Munakata, Kitakyushu and Yufuin are outside: no taxi estimate, fuel cost still shown.
  for(const far of [[130.54,33.806],[130.875,33.883],[131.3555,33.2656]]){
    const e=estimates(q,line([130.4207,33.5902],far));
    assert.equal(e.taxiFare,undefined);assert.ok(e.fuelCost>0);
  }
  // 12 km day trip: 600 + ceil((12000-1100)/287)*100 = 4,400 yen (upper fare, no long-distance discount).
  assert.equal(estimates(q,line([130.4207,33.5902],[130.4446,33.6712])).taxiFare,4400);
  assert.equal(estimates(q,line([130.4207,33.5902])).basis.area,undefined,'polygon is not exposed in the basis');
});
