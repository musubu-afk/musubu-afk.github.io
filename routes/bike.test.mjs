import test from 'node:test';
import assert from 'node:assert/strict';
import {charichari,rentalEstimate,inRentalArea,bikeCautions,metresText,bikeParking,bikeRuleSources} from './bike.js';
import {modesFor,modeKinds,modeIcon} from './mode-icons.js';
import {accessTarget} from './access-points.js';
import {externalLinks} from './service.js';
import {routeInfo} from './summary.js';
import {labels} from './labels.js';
import {parkingProfile} from '../visit/parking.js';

const OHORI='ceb3134d-f2f8-4203-b3ac-4df8a935edd0';
const hakata={lat:33.589995,lng:130.42056,name:'博多駅'},ohori={lat:33.5859,lng:130.3763,name:'大濠公園'},yufuin={lat:33.26245,lng:131.355};

test('mode menu: Nonsan keeps three modes, Fukuoka adds bike before walk and car', () => {
  assert.deepEqual(modesFor('nonsan'),['transit','car','walk']);
  assert.equal(modesFor('nonsan'),modeKinds);
  assert.deepEqual(modesFor('fukuoka'),['transit','bike','walk','car']);
  // The icon itself is a DOM element: checked in the browser.
  assert.equal(typeof modeIcon,'function');
});

test('Charichari fee: official per-minute rates, started minute billed, yen rounded up', () => {
  assert.equal(charichari.standardYenPerMinute,6.5);
  assert.equal(charichari.electricYenPerMinute,20.5);
  assert.deepEqual(rentalEstimate(1411),{minutes:24,standard:156,electric:492});
  assert.deepEqual(rentalEstimate(1130.6),{minutes:19,standard:124,electric:390});
  assert.deepEqual(rentalEstimate(60),{minutes:1,standard:7,electric:21});
  assert.deepEqual(rentalEstimate(61),{minutes:2,standard:13,electric:41});
  for(const bad of [0,-5,NaN,null,undefined,'600'])assert.equal(rentalEstimate(bad),null);
});

test('rental estimate only inside the Fukuoka urban outline', () => {
  assert.equal(inRentalArea({origin:hakata,destination:ohori}),true);
  assert.equal(inRentalArea({origin:hakata,destination:yufuin}),false);
  assert.equal(inRentalArea({origin:hakata,destination:{name:'x'}}),false);
});

test('bike trips keep the place point and never inherit the Ohori car lot', () => {
  const lots=parkingProfile(OHORI).lots;
  assert.equal(accessTarget(OHORI,'car',lots).type,'lot');
  assert.equal(accessTarget(OHORI,'bike',lots),null);
  assert.equal(bikeParking[OHORI].lots[0].name.ja,'大濠公園駅路上駐輪場');
  assert.match(bikeParking[OHORI].source,/subway\.city\.fukuoka\.lg\.jp/);
});

test('external links: Google bicycling plus official Charichari pages only', () => {
  const links=externalLinks({mode:'bike',country:'JP',origin:hakata,destination:ohori});
  assert.equal(new URL(links[0].url).searchParams.get('travelmode'),'bicycling');
  assert.deepEqual(links.slice(1).map(l=>l.url),['https://charichari.bike/map?region=FUK','https://charichari.bike/']);
  const walk=externalLinks({mode:'walk',country:'JP',origin:hakata,destination:ohori});
  assert.equal(walk.length,1,'walking links unchanged');
});

test('routeInfo: rental estimate is its own cost item, never taxi or fuel', () => {
  for(const lang of ['ko','ja','en']){
    const t=labels(lang),qq={mode:'bike',country:'JP',region:'fukuoka',lang,origin:hakata,destination:ohori};
    const info=routeInfo({durationS:1411,distanceM:5200,legs:[]},qq,t);
    assert.match(info.cost,new RegExp(t('rentalEstimate')));
    assert.match(info.cost,/156/);assert.match(info.cost,/492/);
    assert.doesNotMatch(info.cost,new RegExp(t('taxiEstimate')+'|'+t('fuelEstimate')));
    assert.equal(info.time,lang==='en'?'24'+t('minute'):'24'+t('minute'));
  }
  const far=routeInfo({durationS:9000,distanceM:60000,legs:[]},{mode:'bike',country:'JP',lang:'ja',origin:hakata,destination:yufuin},labels('ja'));
  assert.equal(far.cost,'','no estimate outside the rental area');
});

test('bike cautions from the summary, strongest first; unknown extras give none', () => {
  const r={bike:{stepsM:0,footwayM:420,stateRoadM:1200,steepM:0},legs:[{cautions:['water']}]};
  assert.deepEqual(bikeCautions(r).map(c=>c.key),['footway','stateRoad','water']);
  assert.deepEqual(bikeCautions({}),[]);
  assert.equal(metresText(420),'420 m');assert.equal(metresText(1250),'1.3 km');
});

test('ko/ja/en labels exist for every bike string', () => {
  const keys=['bike','moreModes','rentalEstimate','bikeStandard','bikeElectric','rentalBasisTitle','rentalBasis','rentalNote',
    'rentalArea','rentalOutside','shareBike','chariMap','chariSite','bikeRental','bikeReturn','bikeRentalHint','bikeReturnHint',
    'bikeAvailability','bikeParking','bikePortVsParking','bikeParkingNone','bikeOutsideArea','bikeInfo','safety','bikeRules',
    'bikeRulesSource','bikeRouteNote','bikeChecks','caution_footway','caution_steps','caution_stateRoad','caution_steep',
    'caution_water','step_footway','step_steps','step_stateRoad','step_water','step_steep','bikeNone','unavailable','no_route','distance'];
  for(const lang of ['ko','ja','en']){const t=labels(lang);for(const k of keys)assert.notEqual(t(k),k,lang+' '+k);}
  assert.equal(labels('ja')('bike'),'自転車');
  for(const lang of ['ko','ja','en'])assert.doesNotMatch(labels(lang)('bikeRouteNote')+labels(lang)('bikeRules'),/가장 안전|最も安全|safest/i);
  assert.ok(bikeRuleSources.some(s=>s.url.startsWith('https://www.npa.go.jp/')));
});

import {splitUnderground,isUnderground,cityBicycleParking} from './bike.js';
const under=(m,names=[])=>({distanceM:1,bike:{undergroundM:m,undergroundNames:names}});

test('routes through underground passages are left out; none left -> no recommendation', () => {
  const all=splitUnderground([under(374.8,['天神地下街','きらめき通り地下通路']),under(120,['天神地下街'])]);
  assert.equal(all.kept.length,0);assert.equal(all.excluded.length,2);
  assert.deepEqual(all.names,['天神地下街','きらめき通り地下通路']);
  const mixed=splitUnderground([under(50,['天神地下街']),under(0),{distanceM:3}]);
  assert.equal(mixed.kept.length,2,'surface routes and routes without bike data stay');
  assert.equal(isUnderground({}),false);assert.equal(isUnderground(under(0)),false);
});

test('cautions: underground first, push shown separately from the footway total', () => {
  const r={bike:{undergroundM:374.8,stepsM:0,footwayM:651.6,pushM:649.7,stateRoadM:0,steepM:270.3},legs:[]};
  assert.deepEqual(bikeCautions(r).map(c=>c.key),['underground','push','steep'],'651.6 - 649.7 m: rounding, not a ridden footway');
  const ridden=bikeCautions({bike:{footwayM:1550.1,pushM:97.8},legs:[]});
  assert.deepEqual(ridden.map(c=>[c.key,Math.round(c.metres)]),[['footway',1452],['push',98]]);
});

test('safety rules keep the required points and the fee text is MUSUBU\'s own estimate, not a maximum', () => {
  const ja=labels('ja');
  for(const k of ['左側','歩道','信号','一時停止','ライト','飲酒','ヘルメット','2026年4月1日','反則金'])assert.match(ja('bikeRules'),new RegExp(k));
  for(const lang of ['ko','ja','en']){const t=labels(lang);
    assert.doesNotMatch(t('rentalBasis'),/상한 추정|上限の目安|upper estimate/);
    assert.match(t('rentalBasis'),/MUSUBU/);
    for(const k of ['bike_underground','bikeUndergroundHelp','bikeUndergroundExcluded','caution_underground','caution_push','bikeEngine','step_underground','step_push','cityParking'])assert.notEqual(t(k),k,lang+' '+k);
    assert.doesNotMatch(t('bikeNone')+t('bikeEngine')+t('caution_underground'),/가장 안전|最も安全|safest/i);
  }
  assert.equal(bikeParking[OHORI].city,true);
  assert.match(cityBicycleParking.url,/^https:\/\/www\.city\.fukuoka\.lg\.jp\//);
});
