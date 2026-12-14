import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNetwork} from './nonsan-network.js';
import {reviewCheckpoints} from './nonsan-schedule.js';
import {planScheduled} from './nonsan-transit.js';
const read=name=>JSON.parse(readFileSync(new URL('./data/nonsan/'+name+'.json',import.meta.url)));
const data=read('catalog'), city=JSON.parse(readFileSync(new URL('../.github/review/nonsan/municipal.json',import.meta.url))), net=createNetwork(data);
const {schedule}=net;
const pattern=(number,side=0)=>[...net.patterns.values()].find(p=>p.number===number&&p.id.endsWith('/'+side));

test('terminal evidence holds do not suppress the independent stop index',()=>{
  assert.equal(schedule.levels.size,132);
  const held=[...schedule.levels].filter(([,x])=>x.level==='D').map(([k])=>data.routes[k].number);
  assert.deepEqual(held.sort(),['102-1','201','209','314','318','318-1','408-3','513','802']);
  for (const number of held) {
    const p=pattern(number);
    assert.ok(p);
    assert.equal(net.terminalHours(p.routeId,'평일'),null);
    assert.deepEqual(schedule.windows(p.id),[]);
  }
  const copy=structuredClone(data),p=pattern('419');
  copy.routes[p.routeId].hours=[];
  assert.equal(createNetwork(copy).schedule.levels.get(p.routeId).level,'C');
  copy.routes[p.routeId].hours=[['매일',1,'26:00','11:00']];
  assert.equal(createNetwork(copy).schedule.levels.get(p.routeId).level,'D');
});

test('only explicit service classes and direction-specific terminal stops return boundary facts',()=>{
  const a=pattern('307'),b=pattern('307',1);
  const lookup=(p,after,day='공휴일')=>schedule.boundary(p.id,p.stops[p.start],day,after);
  assert.equal(lookup(a,'06:49').status,'first');
  assert.equal(lookup(b,'08:15','토요일').status,'between-unknown');
  assert.equal(lookup(a,'18:40').status,'last');
  assert.equal(lookup(a,'18:41').status,'past-last');
  assert.equal(lookup(a,'18:41','일요일'),null);
  assert.equal(schedule.boundary(a.id,a.stops[1],'평일','06:00'),null);
  assert.equal(lookup(pattern('419'),'08:00').first,'10:45');
  assert.equal(lookup(pattern('419-1'),'08:00').first,'13:45');
});

test('14 outbound passes are linked to ordered stop IDs and never become CSA arrivals',()=>{
  const {accepted,rejected}=reviewCheckpoints(net,schedule,city);
  assert.equal(accepted.length,14);
  assert.equal(new Set(accepted.map(x=>x.pattern)).size,8);
  assert.deepEqual(rejected.map(x=>x.number),['318','314']);
  for(const t of accepted){
    assert.ok(!t.verified && !('arrival' in t.calls[1]));
    assert.equal(net.patterns.get(t.pattern).stops[t.calls[1].order],t.calls[1].stopId);
    assert.deepEqual(planScheduled(net,{origin:t.calls[0],destination:t.calls[1],
      departureTime:'2026-12-12T05:00:00+09:00'},{trips:[t]}),[]);
  }
});

test('a split observation cannot skip a gap by transferring to the same fragment source',()=>{
  const p=pattern('419'),at=i=>({order:i,stopId:p.stops[i],arrival:i*300,departure:i*300});
  const trip=(i,j)=>({id:'fixture-'+i,pattern:p.id,source:'test',verified:true,
    service:{add:['2026-12-12']},calls:[at(i),at(j)]});
  const trips=[trip(1,4),trip(4,26)];
  trips[1].calls[0].departure+=120;
  const q={origin:at(1),destination:at(26),departureTime:'2026-12-12T00:00:00+09:00'};
  assert.equal(planScheduled(net,q,{trips}).length,1);
  assert.deepEqual(planScheduled(net,q,{trips:trips.map(t=>({...t,fragmentOf:'same'}))}),[]);
});
