import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileSummary,mobileTransferDisclosure,finalWalkLegs} from '../routes/mobile-cards.js';
import {labels} from '../routes/labels.js';
import {routeInfo} from '../routes/summary.js';
import {mobileMovement,mobileTransfers,hasLongTransfer,mobileMapRoute,detailedWalk,movementStepMinutes} from '../routes/mobile-transit.js';

function makeNode(text=''){
  return {
    textContent:text,
    childNodes:[],
    dataset:{},
    style:{},
    setAttribute(){},
    append(...children){this.childNodes.push(...children);},
    prepend(...children){this.childNodes.unshift(...children);}
  };
}
const textOf=node=>node.textContent+node.childNodes.map(textOf).join('');
const child=(node,cls)=>node.childNodes.find(n=>n.className===cls);

test('mobile display keeps all five moving segments, short bus labels, and scheduled arrival', t=>{
  const previous=globalThis.document;
  globalThis.document={createElement:()=>makeNode(),createElementNS:()=>makeNode(),createTextNode:makeNode};
  t.after(()=>{globalThis.document=previous;});
  const now=Date.parse('2026-12-11T15:00:00+09:00');
  const at=m=>new Date(now+m*60000).toISOString();
  const q={mode:'transit',region:'nonsan',lang:'ko',timeMode:'now'};
  const route={distanceM:16700,travelDurationS:81*60,legs:[
    {mode:'walk',durationS:120},
    {mode:'bus',label:'802((순)보건소.관촉사)',alight:'첫 하차 정류장',durationS:900,departAt:at(22),arriveAt:at(37)},
    {mode:'walk',durationS:120},
    {mode:'bus',label:'307（부적）',board:'다음 승차 정류장',durationS:1980,departAt:at(140),arriveAt:at(173)},
    {mode:'walk',durationS:1740}
  ]};
  const word=labels('ko');
  const info=routeInfo(route,q,word,now);
  const result=mobileSummary(route,q,word,info,null,now);
  assert.equal(info.times.routeMin,182);
  assert.equal(info.times.preWaitMin,20);
  assert.equal(mobileMovement(route).minutes,81);
  const gauge=child(child(result,'mobile-gauge'),'mobile-gauge-track');
  assert.deepEqual(gauge.childNodes.map(n=>[n.dataset.mode,textOf(n)]),[
    ['walk','2분'],['bus','15분'],['walk','2분'],['bus','33분'],['walk','29분']
  ]);
  const chain=child(result,'mobile-chain');
  assert.equal(textOf(chain),'→802→→307→하차 후 도보');
  assert.equal(chain.childNodes.length,5);
  assert.ok(chain.childNodes.every(group=>group.className==='mobile-chain-group'&&group.childNodes.at(-1).className.split(' ').includes('mobile-chain-leg')));
  assert.equal(chain.childNodes.slice(1).filter(group=>group.childNodes[0].className==='mobile-chain-arrow').length,4);
  assert.match(textOf(result),/이동시간1시간 21분/);
  assert.match(textOf(result),/18:22 도착 예정/);
  assert.doesNotMatch(textOf(result), /보건소|부적|대기/);
  const transfer=mobileTransferDisclosure(route,q,word,info,now);
  assert.notEqual(transfer.open,true);
  assert.match(textOf(transfer),/!환승 1회/);
  assert.match(textOf(transfer),/다음 승차 정류장환승 대기 1시간 41분17:20 탑승 예정/);
  assert.equal(mobileTransferDisclosure({...route,legs:route.legs.slice(0,3)},q,word,info,now),null);
});

test('only walking after the final ride is an alighting walk',()=>{
  const from={mode:'walk',durationS:120},between={mode:'walk',durationS:240};
  const a={mode:'bus'},b={mode:'rail'};
  const station={mode:'walk',role:'egress',walkS:0,stationS:120};
  const ending={mode:'walk',durationS:420};
  assert.deepEqual(finalWalkLegs([from,a,between,b,station,ending]),[ending]);
  assert.deepEqual(finalWalkLegs([from]),[]);
  assert.deepEqual(finalWalkLegs([from,a]),[]);
});

test('wait disclosure threshold combines confirmed waits and excludes the first boarding window',()=>{
  const at=m=>new Date(Date.UTC(2026,11,11,5,m)).toISOString();
  const first={mode:'bus',departAt:at(60),arriveAt:at(70)};
  const walk={mode:'walk',durationS:3*60};
  const second={mode:'bus',departAt:at(86),arriveAt:at(96)};
  const third={mode:'rail',departAt:at(116)};
  assert.deepEqual(mobileTransfers([first]),[]);
  assert.equal(hasLongTransfer(mobileTransfers([first,walk,second])),false);
  const transfers=mobileTransfers([first,walk,second,walk,third]);
  assert.deepEqual(transfers.map(x=>x.wait),[13*60,17*60]);
  assert.equal(hasLongTransfer(transfers),true);
  assert.equal(hasLongTransfer(mobileTransfers([first,{...second,departAt:at(100)}])),true);
  const unknown=mobileTransfers([first,{mode:'walk',durationS:null},second,{...third,departAt:null}]);
  assert.deepEqual(unknown.map(x=>x.wait),[null,null]);
  assert.equal(hasLongTransfer(unknown),false);
});

test('mobile headline and gauge round to the same total without inventing unknown movement',()=>{
  const legs=[{mode:'walk',durationS:63},{mode:'bus',durationS:89},{mode:'wait',durationS:6000},{mode:'walk',durationS:63}];
  const moving=mobileMovement({legs});
  assert.equal(moving.minutes,4);
  assert.equal(moving.parts.reduce((sum,part)=>sum+part.min,0),moving.minutes);
  assert.equal(mobileMovement({legs:[...legs,{mode:'rail'}]}).minutes,null);
});

test('mobile route map keeps verified walk legs and removes endpoint-only or estimated walk shapes',()=>{
  const endpoints=[[127,36],[127.01,36]];
  const detailed={mode:'walk',geometry:[endpoints[0],[127,36.004],endpoints[1]]};
  const start={mode:'walk',geometry:endpoints};
  const bus={mode:'bus',geometry:endpoints};
  const estimated={...detailed,estimated:true};
  const route={provider:'google',legs:[start,bus,estimated,detailed]};
  const shown=mobileMapRoute(route);
  assert.deepEqual(shown.legs.map(x=>x.geometry),[null,endpoints,null,detailed.geometry]);
  assert.deepEqual(route.legs[0].geometry,endpoints);
  assert.equal(detailedWalk({...start,confirmedBy:'ors'}),true);
  assert.equal(detailedWalk({geometry:[[127,36],[127,36],[127,36]]}),false);
});

test('shared trip summary includes in-station walking in the gauge and keeps the scheduled ETA', t=>{
  const previous=globalThis.document;
  globalThis.document={createElement:()=>makeNode(),createElementNS:()=>makeNode(),createTextNode:makeNode};
  t.after(()=>{globalThis.document=previous;});
  const now=Date.parse('2026-12-11T15:00:00+09:00');
  const at=minutes=>new Date(now+minutes*60000).toISOString();
  const q={mode:'transit',region:'fukuoka',lang:'en'};
  const route={distanceM:5100,leaveAt:at(2),arrivalAt:at(29),legs:[
    {mode:'walk',durationS:480,walkS:360,stationS:120},
    {mode:'rail',durationS:480,departAt:at(10),arriveAt:at(18),label:'Airport Line',lines:['airport']},
    {mode:'walk',durationS:660,walkS:600,stationS:60}
  ]};
  const tEn=labels('en'),summary=mobileSummary(route,q,tEn,routeInfo(route,q,tEn,now),null,now);
  const track=child(child(summary,'mobile-gauge'),'mobile-gauge-track');
  assert.equal(mobileMovement(route).minutes,27);
  const parts=mobileMovement(route).parts;
  assert.deepEqual(parts.map(({leg,min})=>movementStepMinutes(leg,min)),[[6,2],[8,null],[10,1]]);
  assert.deepEqual(movementStepMinutes({mode:'walk',durationS:1626},28),[28,null]);
  assert.deepEqual(movementStepMinutes({mode:'walk',role:'transfer',stationS:90,durationS:90},2),[2,null]);
  assert.deepEqual(track.childNodes.map(n=>[n.dataset.mode,textOf(n)]),[['walk','8 min'],['subway','8 min'],['walk','11 min']]);
  assert.match(textOf(child(summary,'journey-estimated-arrival')),/15:29/);
  assert.match(textOf(child(summary,'mobile-bus')),/15:10/);
});
