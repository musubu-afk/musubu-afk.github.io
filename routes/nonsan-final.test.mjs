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

test('Sunday has an independent classification, distinct from calendar gaps and overlapping holidays',()=>{
  for(const [instant,expected] of [[at(14),'weekday'],[at(19),'saturday'],[at(20),'sunday'],[at(25),'holiday'],
    ['2027-05-03T00:00:00Z','substitute'],['2027-08-15T00:00:00Z','holiday'],['2028-01-01T00:00:00Z','unknown']]){
    assert.equal(serviceDay(instant).calendarDay,expected);
  }
  assert.equal(serviceDay(at(20),['2026-12-20']).calendarDay,'temporary');
  assert.equal(serviceDay('2026-02-30T09:00:00+09:00'),null);
  assert.equal(serviceDay('2026-12-19T15:00:00Z').calendarDay,'sunday');
  assert.equal(exceptionStatus(serviceDay(at(20)),{only:['일요일']}),'scheduled');
  assert.equal(dayPlan(pattern('419'),'2028-01-01T00:00:00Z',{temporary:['2028-01-01']}).status,'unknown');
});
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
test('specific date restrictions and stop exclusions survive per-trip overrides',()=>{
  const p=pattern('419'),date=at(14);
  const query={alightId:p.stops[26],to:26};
  for(const all of [{dates:{'2026-12-14':false}},{skip:[p.stops[26]]},{skip:[p.stops[0]]}]){
    const rules={[p.id]:{all,'10:45':{dates:{'2026-12-14':true}}}};
    assert.equal(dayPlan(p,date,{...query,rules}).status,'off');
  }
  assert.equal(dayPlan(p,date,{...query,to:25}).status,'unknown');
  assert.equal(dayPlan(p,date,{...query,to:0,alightId:p.stops[0]}).status,'unknown');
  assert.equal(exceptionStatus(serviceDay(date),{between:['23:30','01:10']},null,'00:10'),'scheduled');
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
test('an ambiguous city number cannot inject times into a second branch',()=>{
  const d=structuredClone(catalog),p=pattern('307');
  d.routes.other=d.routes[p.routeId];
  const n=createNetwork(d);
  for(const id of ['other/0',p.id])assert.equal(terminalPlan(n,id,at(14),{stopId:p.stops[0],order:0}).next,null);
});
test('last bus and an access walk past midnight never imply an automatic next-day booking',()=>{
  const p=pattern('419'),origin={stopId:p.stops[0]};
  assert.equal(nextBoarding(network,p.id,at(14,'10:45'),{origin,bufferS:1}),null);
  assert.equal(nextBoarding(network,p.id,at(14,'23:59'),{origin,bufferS:90}),null);
});
const q={region:'nonsan',mode:'transit',timeMode:'now',departureTime:at(14,'09:00')};
const now=Date.parse(q.departureTime),time=m=>new Date(now+m*60000).toISOString();
const walk={mode:'walk',durationS:300};
const bus=(start,end,label='419')=>({mode:'bus',label,departAt:time(start),arriveAt:time(end),durationS:(end-start)*60});
const trip=(...legs)=>({ok:true,provider:'google',legs});
const answer={ok:true,queriedAt:time(0),arrivals:[{seconds:480,routeName:'419'},{seconds:120,routeName:'419'}]};
const cacheFor=(leg,data=answer)=>new Map([[JSON.stringify(busQuery(leg)),{data}]]);
test('09:02 missed, 09:08 separate TAGO, 09:35 not eligible for itinerary',()=>{
  const leg=bus(2,30),r=trip(walk,leg,walk),cache=cacheFor(leg);
  const pred=prediction(r,leg,answer,q,now);
  assert.equal(pred.seconds,480);
  assert.equal(pred.sameTrip,false);
  assert.equal(journeyReview(r,q,cache,now).reason,'missed');
  const check=courseTiming(r,q,{now,cache,serviceVerified:true,arrivalVerified:true});
  assert.equal(check.requiresRequery,true);
  assert.equal(check.arrivalAt,null);
  assert.equal(check.durationS,null);
  assert.equal(check.valid,false);
  for(const lang of ['ko','ja','en'])assert.ok(reviewText(lang,true));
});
test('reachable Google trip remains scheduled even when only an earlier TAGO vehicle is unreachable',()=>{
  const leg=bus(8,30),r=trip(walk,leg,walk);
  for(const cache of [null,cacheFor(leg),cacheFor(leg,{...answer,arrivals:[answer.arrivals[1]]})]){
    const result=courseTiming(r,q,{now,cache});
    assert.equal(result.arrivalAt,time(35));
    assert.equal(result.valid,false);
    assert.equal(result.verification,'scheduled');
  }
  assert.equal(journeyReview(r,q,cacheFor(leg),now).separate,true);
});
test('a common trip identifier needs the same namespace, service date, route and platform',()=>{
  const ids={tripId:'x',tripNamespace:'test',routeId:'a',serviceDate:'2026-12-14'};
  const leg={...bus(8,30),...ids,boardId:'b'},r=trip(walk,leg);
  const check=more=>prediction(r,leg,{...answer,arrivals:[{...ids,nodeId:'b',seconds:480,...more}]},q,now);
  assert.equal(check({}).sameTrip,true);
  assert.equal(check({tripNamespace:'other'}).sameTrip,false);
  assert.equal(check({serviceDate:'2026-12-13'}).sameTrip,false);
  assert.equal(check({nodeId:'wrong'}),null);
  assert.equal(check({routeId:'wrong'}),null);
});
test('transfer requires walk plus 60 seconds, rank and course validity follow the same rule',()=>{
  const a=bus(1,5,'301'),b=bus(10,15),invalid=trip(a,walk,b),valid=trip(a,walk,bus(11,25));
  assert.equal(journeyReview(invalid,q,null,now).leg,b);
  assert.equal(journeyReview(valid,q,null,now).invalid,false);
  assert.equal(recommendedOrder([invalid,valid],q)[0],valid);
  const timing=courseTiming(valid,q,{now,serviceVerified:true,arrivalVerified:true});
  assert.equal(timing.valid,true);
  assert.equal(timing.transferWalkS,300);
  assert.equal(timing.transferWaitS,60);
  assert.equal(timing.waitS,120);
  assert.equal(timing.movementS+timing.waitS,timing.durationS);
});
test('expired, passed, wrong branch, offset-free and future live predictions stay out',()=>{
  const l=bus(10,20),r=trip(l);
  assert.equal(prediction(r,l,answer,q,now+130000).seconds,480);
  assert.equal(prediction(r,l,answer,q,now+181000),null);
  assert.equal(prediction(r,l,{...answer,queriedAt:'2026-12-14T09:00:00'},q,now),null);
  assert.equal(prediction(r,l,{...answer,arrivals:[{routeName:'419-1',seconds:120}]},q,now),null);
  assert.equal(liveEligible(bus(1441,1450),q,now),false);
  assert.equal(liveEligible(l,{...q,departureTime:time(15)},now),false);
  assert.equal(liveEligible(l,{...q,timeMode:'arrive'},now),false);
});
test('offline and quota references exclude confirmed cancellations before truncation',async()=>{
  const req={...q,origin:{lat:36.207272,lng:127.0925},destination:{lat:36.1839972,lng:127.1568266},departureTime:at(20)};
  const search=createNonsanPlanner(catalog,{network});
  const r=await search({...req,offline:true});
  assert.ok(r.reference.length>3);
  assert.ok(r.reference.every(x=>x.rides.every(l=>l.number!=='422')));
  const rules={[pattern('419').id]:{all:{skip:[pattern('419').stops[26]]}}};
  const ref=await referenceForFailure({...req,rules},{reason:'quota'},{load:async()=>({network,search})});
  assert.equal(ref.items.length,3);
  assert.ok(ref.items.flat().every(l=>l.plan.status!=='off'&&l.number!=='422'));
  assert.equal(courseTiming(r,req,{now}).valid,false);
});
test('verified middle stop, egress and latest feasible return use complete calls only',()=>{
  const p=pattern('419');
  const fixture=(id,min)=>({id,pattern:p.id,verified:true,source:'fixture',service:{add:['2026-12-14']},
    calls:[1,4,26].map((order,i)=>({stopId:p.stops[order],order,arrival:32400+(min+5*i)*60,departure:32400+(min+5*i)*60}))});
  const trips=[fixture('first',5),fixture('last',15)];
  const walks=[{from:p.stops[26],to:'site',source:'fixture',verified:true,durationS:300,distanceM:310}];
  const request={...q,origin:{stopId:p.stops[4]},destination:{id:'site'},arriveBy:time(30)};
  const [r]=planScheduled(network,request,{trips,walks});
  assert.equal(r.legs[0].tripId,'last');
  assert.equal(r.leaveAt,time(20));
  assert.equal(r.arrivalAt,time(30));
  assert.equal(r.waitS,1200);
  assert.equal(r.transferWaitS,0);
  assert.equal(planScheduled(network,{...request,arriveBy:time(29)},{trips,walks})[0].legs[0].tripId,'first');
  assert.deepEqual(planScheduled(network,request,{trips}),[]);
  for(const skip of [p.stops[4],p.stops[26]]){
    assert.deepEqual(planScheduled(network,{...request,rules:{[p.id]:{all:{skip:[skip]}}}},{trips,walks}),[]);
  }
  assert.deepEqual(planScheduled(network,request,{trips:[{...trips[0],routeId:'wrong'}],walks}),[]);
});

test('TAGO quota stops later lookups and concurrent trackers share one request',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now});
  const element=()=>({dataset:{},replaceChildren(){},append(){},closest(){return null;},dispatchEvent(){}});
  const oldDocument=globalThis.document,oldWindow=globalThis.window;
  let calls=0;
  globalThis.document={hidden:false,createElement:element,addEventListener(){}};
  globalThis.window={MUSUBU_ACCOUNT:{db:{functions:{invoke:async()=>{
    calls++;
    return {data:{ok:false,reason:'quota'}};
  }}}}};
  const cache=new Map();
  const entries=['419','301'].map(label=>({leg:{...bus(5,10,label),boardPoint:[127,36],alightPoint:[127.1,36]},element:element()}));
  const start=()=>trackArrivals(entries,{...q,lang:'ko'},cache);
  const a=start(),b=start();
  t.after(()=>{a();b();globalThis.document=oldDocument;globalThis.window=oldWindow;});
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls,1);
  t.mock.timers.tick(180000);
  assert.equal(calls,1);
});
test('a timed run removed on the operating day cannot reappear through the next-day scan',()=>{
  const p=pattern('419');
  const trip={id:'late',pattern:p.id,verified:true,source:'fixture',service:{add:['2026-12-14'],remove:['2026-12-14']},
    calls:[1,2].map((order,i)=>({stopId:p.stops[order],order,arrival:87000+i*60,departure:87000+i*60}))};
  const query={...q,origin:{stopId:p.stops[1]},destination:{stopId:p.stops[2]},departureTime:at(15)};
  assert.deepEqual(planScheduled(network,query,{trips:[trip]}),[]);
  trip.service.remove=[];
  assert.equal(planScheduled(network,query,{trips:[trip]})[0].serviceDate,'2026-12-14');
});
test('the course adapter leaves a Fukuoka interval shuttle unconfirmed',()=>{
  const shuttle={...bus(9,19),mode:'shuttle',interval:true};
  const r={...trip(shuttle),provider:'fukuoka-subway'};
  const check=courseTiming(r,{...q,region:'fukuoka'},{now,serviceVerified:true,arrivalVerified:true});
  assert.equal(check.valid,false);
  assert.equal(check.source,'fukuoka-subway');
  const rail=(a,b)=>({...bus(a,b),mode:'rail'});
  const route={...r,legs:[rail(4,15),walk,rail(24,29)],leaveAt:time(1),arrivalAt:time(29)};
  const result=courseTiming(route,{...q,region:'fukuoka'},{now});
  assert.equal(result.transferWaitS,240);
  assert.equal(result.waitS,480);
  const broken={...route,legs:[rail(4,15),walk,rail(19,29)]};
  assert.equal(courseTiming(broken,{...q,region:'fukuoka'},{now}).arrivalAt,null);
});

test('bounded reference panel matches unrestricted order after known cancellations',async()=>{
  const search=createNonsanPlanner(catalog,{network});
  for(const destination of [{lat:36.18832,lng:127.11315},{lat:36.1839972,lng:127.1568266}]){
    const req={...q,offline:true,origin:{lat:36.207272,lng:127.0925},destination,departureTime:at(20)};
    const all=await search(req);
    const few=await search({...req,referenceLimit:3});
    assert.deepEqual(few.reference,all.reference.slice(0,3));
  }
});
