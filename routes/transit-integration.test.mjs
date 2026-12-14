import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historicalStops} from './bus-reference.js';
import {fukuokaConnections} from './fukuoka-connections.js';
import {vanTimes} from './dazaifu.js';
import {dayType,planSubway} from './fukuoka-subway.js';
import {nextShuttle} from './airport-shuttle.js';
import {busDepartures,serviceRuns} from './bus-gtfs.js';
import {courseTiming} from './course-timing.js';
import {createNetwork} from './nonsan-network.js';
import {serviceDay,nextBoarding,terminalPlan} from './nonsan-day.js';
import {planRoundTrip,planScheduled} from './nonsan-transit.js';

const read=name=>JSON.parse(readFileSync(new URL('./data/'+name+'.json',import.meta.url)));
const net=createNetwork(read('nonsan/catalog'));
net.reviewCity=false;
const at=hm=>'2026-12-14T'+hm+':00+09:00';
const sub=read('fukuoka-subway'),bus=read('fukuoka-bus-gtfs'),rail=read('fukuoka-rail-stations');
const origin={lat:33.67149,lng:130.447301},hakata={lat:33.589995,lng:130.42056};
const tenjin={lat:33.59132,lng:130.39850},ohori={lat:33.586,lng:130.376};
const jp={mode:'transit',country:'JP',region:'fukuoka',origin,destination:hakata,lang:'ko'};
test('historic P11 contains 1803 records but no actionable direction, boarding time or price',()=>{
  const data=read('fukuoka-bus-stops-2022');
  assert.deepEqual([data.stops.length,data.systems.length],[1803,492]);
  const record=historicalStops(data,jp);
  assert.equal(record.from[0].name,'九州産業大学南口');
  assert.equal(record.valid,false);
  assert.equal(record.asOf,'2022-08');
  assert.doesNotMatch(JSON.stringify(record),/board|arriv|depart|fare|geometry|duration/i);
});
for(const lang of ['ko','ja','en'])test(lang+' campus, JR, Nishitetsu train/bus and reserved express references',()=>{
  for(const [a,b,key] of [[origin,hakata,'ksu-jr'],[origin,tenjin,'ksu-bus'],[origin,ohori,'ksu-jr'],
    [origin,{lat:33.598304,lng:130.447073},'ksu-jr'],[hakata,{lat:33.26245,lng:131.355},'yufuin'],
    [tenjin,{lat:33.51834,lng:130.5312},'dazaifu-train']]){
    const guide=fukuokaConnections({...jp,lang,origin:a,destination:b},rail);
    assert.equal(guide.topic,key);
    assert.equal(guide.valid,false);
    assert.ok(guide.links.every(l=>l.url.startsWith('https://')&&l.label));
    assert.equal(guide.arrivalAt,undefined);
    if(key==='ksu-bus')assert.doesNotMatch(guide.note,/21A/);
  }
  assert.match(fukuokaConnections({...jp,lang,origin:tenjin,destination:origin}).note,/21A/);
  assert.equal(fukuokaConnections({...jp,mode:'car'}),null);
});
test('Dazaifu support vans respect stop order, holiday exclusions, pickup and expiry',()=>{
  const data=read('dazaifu');
  assert.equal(data.trips.flatMap(t=>t.calls).length,290);
  const get=day=>vanTimes(data,{...jp,origin:data.stops.NDE_w,destination:data.stops.NGE,departureTime:day+'T09:00:00+09:00'});
  const trip=get('2026-12-15').find(r=>r.to==='西鉄五条駅');
  assert.deepEqual([trip.depart,trip.arrive,trip.fare,trip.valid],['09:00','09:27',200,false]);
  for(const d of ['2026-12-13','2026-12-29','2027-02-11','2027-04-01'])assert.deepEqual(get(d),[]);
  assert.deepEqual(vanTimes(data,{...jp,departureTime:at('09:00')}),[]);
});
test('Japanese legal holidays and operator-specific changes do not replace Korean weekdays',()=>{
  for(const [d,kind] of [['2026-09-22','citizensHoliday'],['2027-03-22','substitute'],['2026-05-06','substitute']]){
    assert.equal(dayType(sub,d).calendarDay,kind);
    assert.equal(dayType(sub,d).type,'holiday');
  }
  assert.equal(serviceDay('2026-09-22T12:00:00+09:00').calendarDay,'weekday');
  const special=dayType(sub,'2026-08-13');
  assert.equal(special.type,'holiday');
  assert.match(special.notice,/2322/);
  assert.equal(dayType(sub,'2027-08-13').reference,true);
  assert.ok(dayType(sub,'2026-11-08').warnings.includes('extraTrains'));
  assert.equal(dayType(sub,'2028-01-01').type,null);
  assert.equal(dayType(sub,'2026-02-30').type,null);
});
test('unconfirmed subway New Year does not suppress the operator-specific Nagisa holiday feed',()=>{
  const date='2026-12-30',departureTime=date+'T09:00:00+09:00';
  const result=planSubway(sub,{origin:hakata,destination:ohori,departAt:Date.parse(departureTime)}).options[0];
  assert.equal(result.reference,true);
  assert.equal(courseTiming(result,{...jp,departureTime}).arrivalAt,null);
  assert.ok(serviceRuns(bus.services.holiday,date));
  assert.ok(busDepartures(bus,{date,boardStop:'S09_out',alightStop:'S20'}).length);
  assert.deepEqual(busDepartures(bus,{date:'2027-04-01',boardStop:'S09_out',alightStop:'S20'}),[]);
});
test('airport interval ends at the published evening service, after midnight uses its own service day',()=>{
  const next=t=>nextShuttle('domestic',Date.parse(at(t)));
  assert.equal(next('18:59').departAt,Date.parse(at('19:00')));
  assert.equal(next('23:55').serviceDate,'2026-12-15');
  assert.equal(nextShuttle('international',Date.parse('2024-01-01T08:00Z')),null);
});
test('TS-only evidence allows the first or exact last boundary, never fills an unknown gap',()=>{
  const id='TSB290000001/0',origin={stopId:net.patterns.get(id).stops[0]};
  const get=t=>nextBoarding(net,id,at(t),{origin});
  assert.equal(get('06:04').departAt,at('06:05'));
  assert.equal(get('06:06'),null);
  assert.equal(get('21:50').departAt,at('21:50'));
  assert.equal(get('21:51'),null);
});
test('no municipal rows in any public-mode weekday, Saturday, Sunday or holiday result',()=>{
  for(const day of [14,19,20,25])for(const p of net.patterns.values()){
    const plan=terminalPlan(net,p.id,'2026-12-'+day+'T00:00:00+09:00');
    assert.equal(plan.page??null,null);
    assert.ok(plan.departures.length<=2);
    if([20,25].includes(day)&&['307','316','801','802','706'].includes(p.number))assert.equal(plan.status,'unknown');
  }
});

// Explicit synthetic trips only, used for reviewing the stop-call contract.
const trip=(id,side,a,b,h)=>{const p=net.patterns.get('TSB290000151/'+side);
  return {id,pattern:p.id,source:'test',verified:true,service:{add:['2026-12-14']},
    calls:[a,b].map((order,i)=>({order,stopId:p.stops[order],arrival:h*3600+i*600,departure:h*3600+i*600}))};};
test('reviewed intermediate calls require a permitted pickup, a valid service date and enough access time',()=>{
  const t=trip('a',0,1,5,10);
  const query={origin:{stopId:t.calls[0].stopId},destination:{stopId:t.calls[1].stopId},departureTime:at('09:59')};
  const get=(data,bufferS=60)=>planScheduled(net,query,{trips:[data],bufferS});
  const [leg]=get(t);
  assert.equal(leg.transferWaitS,0);
  assert.equal(Date.parse(leg.boardAt),Date.parse(at('10:00')));
  assert.equal(Date.parse(leg.arrivalAt),Date.parse(at('10:10')));
  assert.equal(get(t,61).length,0);
  for(const change of [{estimated:true},{useAllowed:false},{calls:[{...t.calls[0],pickup:false},t.calls[1]]},
    {service:{...t.service,start:'2026-01-01',end:'2026-12-13'}}])assert.deepEqual(get({...t,...change}),[]);
});
test('return search requires a verified connection in each direction, dwell and latest feasible departure',()=>{
  const out=trip('out',0,0,35,9),back=trip('back',1,35,70,11),later=trip('late',1,35,70,12);
  const q={origin:{id:'hotel'},destination:{stopId:out.calls[1].stopId},departureTime:at('08:00'),stayS:3600,returnBy:at('12:16')};
  const walks=[{from:'hotel',to:out.calls[0].stopId},{from:back.calls[1].stopId,to:'hotel'}]
    .map(e=>({...e,verified:true,source:'test',durationS:300,distanceM:300}));
  const opts={trips:[out,back,later],walks};
  const result=planRoundTrip(net,q,opts);
  assert.equal(result.returnPossible,true);
  assert.equal(Date.parse(result.latestLeaveAt),Date.parse(at('12:00')));
  assert.equal(Date.parse(result.inbound.arrivalAt),Date.parse(at('12:15')));
  assert.equal(planRoundTrip(net,q,{...opts,walks:walks.slice(0,1)}).returnPossible,null);
  assert.equal(planRoundTrip(net,{...q,returnBy:at('11:14')},opts).returnPossible,null);
  assert.equal(planRoundTrip(net,q,{}).returnPossible,null);
});
