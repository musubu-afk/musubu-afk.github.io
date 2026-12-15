import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNetwork} from './nonsan-network.js';
import {createNonsanPlanner,planScheduled} from './nonsan-transit.js';
import {serviceDay,terminalPlan,exceptionStatus,stopStatus,nextBoarding} from './nonsan-day.js';
import {prediction,journeyReview,liveEligible,reviewText} from './nonsan-boarding.js';
import {recommendedOrder,trackArrivals} from './live-arrivals.js';
import {referenceForFailure} from './nonsan-integration.js';
import {busQuery} from './stops.js';
import {courseTiming} from './course-timing.js';

const catalog=JSON.parse(readFileSync(new URL('./data/nonsan/catalog.json',import.meta.url)));
const network=createNetwork(catalog);
const pattern=(number,side=0)=>[...network.patterns.values()].find(p=>p.number===number&&p.id.endsWith('/'+side));
const at=(d,h='00:00')=>'2026-12-'+d+'T'+h+':00+09:00';
const dayPlan=(p,date,opts={})=>terminalPlan(network,p.id,date,{stopId:p.stops[p.start],order:p.start,...opts});

test('official Sunday evidence only allows reviewed directions and excludes specific trips',()=>{
  const p=pattern('216');
  assert.match(dayPlan(p,at(20)).next,/12:24/);
  assert.equal(dayPlan(pattern('216',1),at(20)).status,'unknown');
  assert.equal(dayPlan(pattern('307'),at(20)).status,'unknown');
  assert.equal(dayPlan(pattern('316'),at(25)).next,null);
  assert.equal(dayPlan(pattern('801-2'),at(25)).status,'unknown');
  for(const n of ['401','403'])assert.equal(dayPlan(pattern(n,1),at(14)).status,'unknown');
  for(const n of ['422','515','706','806']){
    assert.equal(dayPlan(pattern(n),at(20)).status,'off');
    assert.equal(dayPlan(pattern(n),at(25)).status,'off');
  }
  const reduced=dayPlan(pattern('707'),at(20,'08:00'));
  assert.match(reduced.next,/09:15/);
  assert.equal(reduced.departures.filter(t=>t.status==='off').length,5);
});
test('weekend health centre skip distinguishes the opposite stop and time restrictions',()=>{
  const p=pattern('801');
  const find=name=>p.stops.findIndex(id=>network.stops.get(id)?.name===name);
  const i=find('보건소'),j=find('보건소앞');
  assert.equal(dayPlan(p,at(19),{alightId:p.stops[i],to:i}).status,'off');
  assert.equal(dayPlan(p,at(19),{alightId:p.stops[j],to:j}).status,'scheduled');
  for(const [time,status] of [['07:59','off'],['08:00','scheduled'],['18:01','off'],[null,'unknown']])
    assert.equal(stopStatus(network,p,serviceDay(at(14)),p.stops[i],time),status);
});
