import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {courseTiming} from './course-timing.js';
import {courseLeg,createCourseRoutes,shortlist} from './course-service.js';
import {loadSubway} from './fukuoka-subway.js?v=tf1';
import {loadBusGtfs} from './bus-gtfs.js?v=final1';

const at=m=>new Date(Date.parse('2026-12-15T09:00+09:00')+m*60000).toISOString();
const now=()=>Date.parse(at(-1));
const destination={placeId:'ceb3134d-f2f8-4203-b3ac-4df8a935edd0',lat:33.586,lng:130.376};
const q={origin:{lat:33.589995,lng:130.42056},destination,region:'fukuoka',departAt:at(0),mode:'transit'};
const road={ok:true,durationS:124.5,provider:'ors',distanceM:1100,legs:[]};
const read=async url=>({ok:true,json:()=>JSON.parse(readFileSync(url))});
await loadSubway(read);
const bus=await loadBusGtfs(read);

for(const mode of ['car','walk','bike'])test(mode+' returns an estimate with a separate cost basis',async()=>{
  const session=createCourseRoutes({now,route:async()=>road});
  const result=await session.search({...q,mode});
  assert.equal(result.verification,'estimated');
  assert.equal(result.valid,false);
  assert.equal(Date.parse(result.arrivalAt)-Date.parse(at(0)),124500);
  assert.equal(result.walkS,mode==='walk'?124.5:0);
  assert.equal(result.fare,null);
  if(mode==='car')assert.equal(result.estimatedCosts.fuelCost,9);
  if(mode==='bike')assert.equal(result.estimatedCosts.rental.standard,20);
  const next=await session.get({...q,mode,departAt:at(5)});
  assert.equal(next.status,'estimated');
  assert.equal(next.totalMinutes,3);
  assert.equal(Date.parse(next.arriveAt)-Date.parse(result.arrivalAt),300000);
  assert.equal(session.stats.calls,1);
});

test('course budget counts nested ORS walks, keeps local transit usable, refuses a false verification',async()=>{
  const session=createCourseRoutes({now,maxCalls:0});
  const leg=await session.get(q);
  assert.equal(leg.source.provider,'fukuoka-subway');
  assert.equal(leg.status,'estimated');
  assert.equal(leg.timing.serviceDate,'2026-12-15');
  assert.equal(leg.timing.timeZone,'Asia/Tokyo');
  assert.equal(leg.timing.movementS+leg.timing.waitS,leg.timing.durationS);
  assert.equal(leg.fare.currency,'JPY');
  assert.equal(leg.timing.valid,false);
  assert.equal(session.stats.calls,0);
  assert.equal((await session.get({...q,mode:'car'})).reason,'budget');
});

test('a scheduled bus pair keeps its fare once and its exact service window',async()=>{
  const stop=id=>bus.stops.find(s=>s.id===id);
  const session=createCourseRoutes({maxCalls:0,now});
  const request={...q,origin:stop('S09_out'),destination:stop('S20')};
  const leg=await session.get(request);
  assert.equal(leg.timing.verification,'scheduled');
  assert.equal(leg.status,'estimated');
  assert.equal(leg.boardAt,at(30));
  assert.equal(leg.arriveAt,at(51));
  assert.equal(leg.timing.validTo,'2027-03-31');
  assert.deepEqual(leg.fare,{amount:260,currency:'JPY'});
  const late=await session.get({...request,arriveBy:at(50)});
  assert.equal(late.status,'needs_refresh');
  assert.equal(late.arriveAt,null);
  assert.equal(late.timing.meetsDeadline,false);
  const mixed=await session.get({...request,destination:{lat:33.59132,lng:130.39850}});
  assert.equal(mixed.transfers,1);
  assert.ok(mixed.timing.transferWalkS>0);
  assert.equal(mixed.timing.transferS,mixed.timing.transferWaitS+mixed.timing.transferWalkS);
  assert.equal(mixed.fare.amount,260+300);
});

test('zero-priced headway shuttle carries no invented boarding instant',async()=>{
  const leg=await createCourseRoutes({maxCalls:0,now}).get({...q,origin:{lat:33.598304,lng:130.447073},
    destination:{lat:33.586222,lng:130.44289}});
  assert.equal(leg.boardAt,null);
  assert.equal(leg.status,'estimated');
  assert.deepEqual(leg.fare,{amount:0,currency:'JPY'});
});

test('unresolved previous arrival, unsupported modes, unregistered targets and invalid time never spend budget',async()=>{
  const session=createCourseRoutes({now,route:async()=>road});
  for(const [change,reason] of [[{departAt:null},'previous_leg_unknown'],[{region:'nonsan',mode:'bike'},'invalid'],
    [{destination:q.origin,mode:'walk'},'destination'],[{departAt:'2026-02-30T00:00Z'},'invalid_time'],
    [{departAt:at(-5)},'missed'],[{arriveBy:at(0)},'invalid_time']]){
    assert.equal((await session.get({...q,...change})).reason,reason);
  }
  assert.equal(session.stats.calls,0);
  assert.deepEqual(shortlist(q.origin,[q.origin,destination],1),[destination]);
});

test('100 identical concurrent legs share one budgeted request, one caller may cancel independently',async()=>{
  const ac=new AbortController(),session=createCourseRoutes({now,route:async()=>road,maxCalls:1});
  const requests=Array.from({length:100},(_,i)=>session.get({...q,mode:'walk'},i===0?{signal:ac.signal}:{}));
  ac.abort();
  const [aborted,...others]=await Promise.all(requests);
  assert.equal(aborted.reason,'aborted');
  assert.ok(others.every(x=>x.available));
  assert.equal(session.stats.calls,1);
  assert.equal(session.stats.shared,99);
  assert.equal(session.remaining,0);
});

test('a quota response blocks the next network call and keeps unknown distinct from no service',async()=>{
  const session=createCourseRoutes({now,route:async()=>({ok:false,reason:'quota'})});
  for(const mode of ['walk','bike'])assert.equal((await session.get({...q,mode})).reason,'quota');
  assert.equal(session.stats.calls,1);
  for(const [reason,status] of [['not_running','not_running'],['no_route','unknown'],['unavailable','unknown']]){
    const leg=courseLeg(courseTiming({ok:false,reason},q));
    assert.equal(leg.status,status);
    assert.equal(leg.available,false);
  }
});

test('a timetable reference, average train, impossible access or expired feed cannot become confirmed',()=>{
  const input={...q,departureTime:q.departAt};
  const route={ok:true,provider:'navitime',leaveAt:at(1),arrivalAt:at(9),
    legs:[{mode:'rail',durationS:420,departAt:at(2),arriveAt:at(9)}]};
  const check=extra=>courseTiming({...route,...extra},input,{now:now(),arrivalVerified:true,serviceVerified:true});
  for(const change of [{reference:true},{timing:'average'},{validTo:'2026-12-14'},
    {legs:[{mode:'walk',durationS:120},...route.legs]}]){
    assert.equal(check(change).valid,false);
    assert.equal(check(change).arrivalAt,null);
  }
});

test('Google timetable legs are shared in flight only and never persisted as a verified CourseLeg',async()=>{
  const session=createCourseRoutes({now,maxCalls:1,route:async q=>({ok:true,provider:'google',
    legs:[{mode:'bus',departAt:at(3),arriveAt:at(10),durationS:420}]})});
  const request={...q,region:'nonsan',origin:{lat:36.207272,lng:127.0925},
    destination:{...destination,lat:36.18832,lng:127.11315}};
  const [a,b]=await Promise.all([session.get(request),session.get(request)]);
  assert.equal(a.timing.verification,'scheduled');
  assert.equal(a.timing.timeZone,'Asia/Seoul');
  assert.deepEqual(a,b);
  assert.equal(a.status,'estimated');
  assert.equal((await session.get(request)).reason,'budget');
});

test('immediate transit counts the provider lead once and an unresolved start never calls the provider',async()=>{
  const session=createCourseRoutes({now,route:async request=>{
    assert.equal(request.departureTime,at(0.5));
    return {ok:true,provider:'google',legs:[{mode:'bus',departAt:at(3),arriveAt:at(10),durationS:420}]};
  }});
  const input={...q,departAt:undefined,region:'nonsan',origin:{lat:36.207272,lng:127.0925},
    destination:{...destination,lat:36.18832,lng:127.11315}};
  assert.equal((await session.search({...input,departAt:null})).reason,'previous_leg_unknown');
  const result=await session.search(input);
  assert.equal(result.searchAt,at(-1));
  assert.equal(result.durationS,660);
  assert.equal(result.waitS,240);
  assert.equal(session.stats.calls,1);
  assert.equal(courseTiming({ok:false,reason:'no_route_time'},input).verification,'unknown');
});

test('03-B provider separates official child fares, scheduled vehicles and conditional estimates',async()=>{
  const service=createCourseRoutes({now,maxCalls:0});
  const stop=id=>bus.stops.find(s=>s.id===id);
  const leg=await service.provider({...q,origin:stop('S09_out'),destination:stop('S20')});
  assert.equal(leg.status,'scheduled');
  assert.equal(leg.leaveAt,at(30));
  assert.equal(leg.preWaitMinutes,30);
  assert.equal(leg.totalMinutes,51);
  assert.equal(leg.source.kind,'official');
  assert.deepEqual(leg.fare,{amount:260,child:160,basis:'official',per:'person',currency:'JPY'});
  assert.equal((await service.provider({...q,departAt:undefined})).reason,'departure_unknown');
  assert.equal((await service.provider({...q,departAt:'2026-12-30T09:00:00+09:00'})).status,'reference');
  assert.equal(service.stats.calls,0);
});

test('03-B road legs rebase safely after edits, fuel is per vehicle and Google stays a provider schedule',async()=>{
  const service=createCourseRoutes({now,route:async()=>road});
  const leg=await service.provider({...q,mode:'car'});
  assert.equal(leg.moveMinutes,3);
  assert.equal(leg.arriveAt,null);
  assert.equal(leg.leaveAt,null);
  assert.equal(leg.vehicleCosts.fuel,9);
  assert.equal(leg.timing,undefined);
  const busService=createCourseRoutes({now,route:async()=>({ok:true,provider:'google',fare:1500,currency:'KRW',
    legs:[{mode:'bus',departAt:at(3),arriveAt:at(10),durationS:420}]})});
  const busLeg=await busService.provider({...q,region:'nonsan',origin:{lat:36.207272,lng:127.0925},
    destination:{...destination,lat:36.18832,lng:127.11315}});
  assert.equal(busLeg.status,'provider');
  assert.equal(busLeg.source.kind,'provider');
  assert.equal(busLeg.fare.basis,'provider');
  assert.equal(busLeg.running,null);
});
