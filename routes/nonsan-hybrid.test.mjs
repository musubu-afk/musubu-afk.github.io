import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNetwork} from './nonsan-network.js';
import {terminalPlan,nextBoarding,serviceDay,exceptionStatus,dayNote} from './nonsan-day.js';
import {prediction} from './nonsan-boarding.js';
import {cityClocks} from '../.github/review/nonsan/nonsan-clocks.js';
import {journeyTimes} from './summary.js';

const net=createNetwork(JSON.parse(readFileSync(new URL('./data/nonsan/catalog.json',import.meta.url))));
const pat=(n,side=0)=>[...net.patterns.values()].find(p=>p.number===n&&p.id.endsWith('/'+side));
const at=(d,h='05:00')=>'2026-12-'+d+'T'+h+':00+09:00';
function lookup(n,date,side=0,opts={}){
  const p=pat(n,side);
  return terminalPlan(net,p.id,date,{stopId:p.stops[p.start],order:p.start,...opts});
}
test('Seoul rollover, public holiday, substitute, Saturday overlap, temporary date',()=>{
  assert.equal(serviceDay('2026-12-31T15:00:00Z').date,'2027-01-01');
  assert.equal(serviceDay(at(14)).day,'평일');
  assert.equal(serviceDay(at(19)).day,'토요일');
  assert.equal(serviceDay(at(20)).day,null);
  assert.equal(serviceDay(at(25)).day,'공휴일');
  assert.equal(serviceDay('2027-05-03T00:00:00Z').substitute,true);
  assert.equal(serviceDay('2027-05-01T00:00:00Z').day,'공휴일');
  assert.equal(serviceDay(at(14),['2026-12-14']).temporary,true);
  assert.equal(serviceDay('2027-05-03'),null);
  assert.equal(lookup('419','2028-01-01T00:00:00Z').status,'unknown');
});
test('city facts validated against terminal windows on each branch',()=>{
  for(const [n,row] of Object.entries(cityClocks)){
    for(const i of [0,1])if(row[i+1]){
      const plan=lookup(n,at(14),i);
      assert.equal(plan.page,row[0],n);
      assert.equal(plan.departures.map(x=>x.time).join(' '),row[i+1]);
    }
  }
});
test('explicit direction, partial dates, holiday bounds, terminal only',()=>{
  assert.match(lookup('307',at(14,'07:00')).next,/09:10/);
  assert.match(lookup('307',at(19,'07:00'),1).next,/07:20/);
  assert.equal(lookup('307',at(25)).next,null);
  assert.equal(lookup('307',at(20)).status,'unknown');
  assert.match(lookup('402',at(25)).next,/10:05/);
  assert.match(lookup('419-1',at(14)).next,/13:45/);
  assert.equal(lookup('419',at(14),0,{order:1,stopId:pat('419').stops[1]}).next,null);
  assert.equal(lookup('314',at(14)).status,'unknown');
  assert.equal(lookup('401',at(14),1).status,'unknown');
  const past=lookup('419',at(14,'23:59'));
  assert.equal(past.next,null);
  for(const lang of ['ko','ja','en'])assert.doesNotMatch(dayNote(past,lang),/undefined/);
});
test('stop exclusions, individual exceptions, weekday restrictions',()=>{
  const p=pat('802'),order=p.stops.findIndex(id=>net.stops.get(id)?.name==='보건소');
  assert.equal(lookup('802',at(19),0,{order,stopId:p.stops[order]}).status,'off');
  const rules={[pat('307').id]:{'06:50':{dates:{'2026-12-14':false}}}};
  assert.match(lookup('307',at(14),0,{rules}).next,/09:10/);
  assert.equal(exceptionStatus(serviceDay(at(20)),{days:[6]}),'off');
  assert.equal(exceptionStatus(serviceDay(at(25)),{only:['평일']}),'off');
  assert.equal(exceptionStatus(serviceDay(at(19)),{between:['08:00','18:00']},'x','07:59'),'off');
});
const now=Date.parse(at(14,'09:00')),time=m=>new Date(now+m*60000).toISOString();
const q={region:'nonsan',departureTime:time(0),timeMode:'now'};
const leg={mode:'bus',label:'307',departAt:time(8),arriveAt:time(18),durationS:600};
const walk={mode:'walk',durationS:300};
const route={legs:[walk,leg,walk]};
const data={ok:true,queriedAt:time(0),arrivals:[{routeName:'307',seconds:120},{routeName:'307',seconds:480}]};
test('TAGO first vehicle unreachable, second feasible, no ETA substitution',()=>{
  assert.equal(prediction(route,leg,data,q,now).seconds,480);
  assert.equal(prediction(route,leg,{...data,arrivals:data.arrivals.slice(0,1)},q,now).catchable,false);
  const x=journeyTimes(route,q,now);
  assert.equal(x.totalS,23*60);
  assert.equal(x.arriveAt,time(23));
  assert.equal(x.moveS,20*60);
});
test('stale, wrong line, future query, absent and malformed responses',()=>{
  for(const d of [null,{ok:false},{...data,queriedAt:time(1)},{...data,queriedAt:time(-4)},
    {...data,arrivals:[{routeName:'307-1',seconds:300}]},{...data,arrivals:{}}])
    assert.equal(prediction(route,leg,d,q,now),null);
  assert.equal(prediction(route,leg,data,{...q,timeMode:'depart'},now),null);
});
test('transfer must cover previous alighting plus walking and safety margin',()=>{
  const previous={...leg,arriveAt:time(3)};
  assert.equal(prediction({legs:[previous,walk,leg]},leg,data,q,now).catchable,false);
  assert.equal(prediction({legs:[previous,{...walk,durationS:240},leg]},leg,data,q,now).seconds,480);
});
test('verified directed access can change departure but cannot generate an ETA',()=>{
  const p=pat('307'),origin={id:'site'};
  const access={verified:true,source:'fixture',from:'site',to:p.stops[0],durationS:300,distanceM:380};
  const x=nextBoarding(net,p.id,at(14,'06:48'),{origin,access});
  assert.match(x.departAt,/09:10/);
  assert.equal(x.arrivalAt,null);
  assert.equal(nextBoarding(net,p.id,at(14,'06:48'),{origin}),null);
  assert.equal(nextBoarding(net,p.id,at(14,'06:48'),{origin,access:{...access,verified:false}}),null);
});
