import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleDay,operatingState,recommend,localTime} from '../visit/planning.js';
import {sites,visitProfile} from '../visit/catalog.js';
import {sky,forecast,validCoordinates} from '../visit/weather.js';
const named=name=>Object.values(sites).find(p=>p.name===name);
const bridge=named('탑정호'), park=named('大濠公園');
const now='2026-12-02T09:10', date=now.slice(0,10);
const dates=[date,'2026-12-03'];
function fixture() {
  return {days:dates.map(date=>({date,sunrise:date+'T07:20',sunset:date+'T17:10'})),
    hours:dates.flatMap(date=>Array.from({length:24},(_,i)=>({time:date+'T'+String(i).padStart(2,'0')+':00',temp:17,rain:0,rainChance:5,wind:5,code:0,day:1})))};
}
test('local dates are independent of viewer timezone',()=>{
  for(const zone of ['Asia/Tokyo','Asia/Seoul'])assert.equal(localTime(new Date('2026-12-01T15:15Z'),zone),'2026-12-02T00:15');
});
test('scoped summer/winter schedules and last entry',()=>{
  for(const [month,close] of [['01','17:00'],['03','18:00'],['07','20:00'],['10','18:00'],['11','17:00']]){
    const day=scheduleDay(bridge.schedule,'2026-'+month+'-10');
    assert.equal(day.periods[0].close,close);assert.equal(operatingState(day,'09:00'),'open');
    assert.equal(operatingState(day,close),'closed');
  }
  assert.equal(operatingState(scheduleDay(bridge.schedule,date),'16:31'),'admissionEnded');
});
test('closures, overrides, daylight, unknowns and 24h sites',()=>{
  assert.equal(scheduleDay(named('선샤인랜드').schedule,date).state,'holiday');
  assert.equal(scheduleDay({...park.schedule,dates:{[date]:[]}},date).state,'holiday');
  assert.equal(scheduleDay(park.schedule,date).state,'always');
  assert.equal(scheduleDay(named('돈암서원').schedule,date).state,'confirm');
  assert.equal(scheduleDay(undefined,date).state,'unknown');
  const s=named('쌍계사').schedule;
  assert.equal(scheduleDay(s,date).state,'unknown');
  assert.equal(operatingState(scheduleDay(s,date,fixture().days[0]),'07:19'),'closed');
});
test('recommendations respect duration, daylight and the local day',()=>{
  const data=fixture();
  const r=recommend(bridge,data,now);
  assert.deepEqual([r.date,r.start,r.end],[date,'09:15','10:45']);
  assert.equal(recommend(bridge,data,date+'T16:01').reason,'noSlot');
  assert.equal(recommend(park,data,date+'T23:10').reason,'noSlot');
  assert.equal(recommend({...park,type:'night'},data,now).start,'17:15');
  assert.equal(recommend({...park,duration:null},data,now).reason,'insufficient');
  const late={...park,schedule:{rules:[{open:'09:00',close:'20:00',lastEntry:'09:00'}]}};
  assert.equal(recommend(late,data,now).reason,'noSlot');
});
test('no unsafe slots or recommendations with partial coverage',()=>{
  for(const changes of [{code:95},{temp:null},{wind:30},{rain:4},{rainChance:80}]){
    const w=fixture();w.hours.forEach(h=>Object.assign(h,changes));
    assert.equal(recommend(bridge,w,now).reason,'noSlot');
  }
  const w=fixture();w.hours.forEach(h=>h.wind=30);
  assert.ok(recommend({...park,type:'indoor'},w,now).date);
  assert.equal(recommend(bridge,{...w,hours:[]},now).reason,'noSlot');
  assert.equal(recommend({...park,schedule:{dates:Object.fromEntries(dates.map(d=>[d,[]]))}},w,now).reason,'noSlot');
});
test('coordinate eligibility, site identity and WMO states',()=>{
  assert.equal(Object.keys(sites).length,10);
  assert.equal(visitProfile({kind:'resident',id:Object.keys(sites)[0]}).schedule,undefined);
  for(const coords of [[null,0],[90,181],[NaN,0]])assert.equal(validCoordinates(...coords),false);
  assert.deepEqual([sky(0,0),sky(2,0),sky(45,1),sky(61,1),sky(71,1),sky(95,1),sky(null,1)],['moon','nightCloud','fog','rain','snow','storm','unknown']);
});
test('nearby requests share an in-flight forecast; errors back off',async t=>{
  let calls=0;
  const p={latitude:33.5864,longitude:130.3764,timezone:'Asia/Tokyo'};
  t.mock.method(globalThis,'fetch',async()=>{calls++;return {ok:false,status:429};});
  const first=forecast(p),second=forecast({...p,latitude:33.58641});
  assert.equal(first,second);await assert.rejects(first,/429/);
  await assert.rejects(forecast(p),/429/);assert.equal(calls,1);
});

test('visit access distinguishes published station walks and measured stop-to-entrance walks',()=>{
  const tap=sites['96403b1b-e074-412f-8f9a-eb3cc8864b97'],ohori=sites['ceb3134d-f2f8-4203-b3ac-4df8a935edd0'];
  assert.deepEqual(tap.transitStops.map(stop=>[stop.line.en,stop.walkMinutes]),[['Bus 419',12],['Bus 307',28]]);
  assert.deepEqual(tap.transitStops.map(({walk})=>[walk.provider,walk.stopId,walk.distanceM,walk.bridge===true]),
    [['ors','TSB290000880',961.4,true],['ors','TSB290000586',2335,false]]);
  assert.ok(tap.sources.some(s=>s.fields.includes('transitStops:walkMinutes')));
  assert.deepEqual(ohori.transitStops.map(stop=>[stop.name.ja,stop.walkMinutes]),[['大濠公園駅',7],['唐人町駅',7]]);
  assert.ok(ohori.sources.some(s=>s.url==='https://www.ohorikouen.jp/access/'&&s.fields.includes('transit')));
});

test('every stay-duration profile provides a visitor activity and preserves quantitative evidence',()=>{
  for(const site of Object.values(sites).filter(p=>p.duration)){
    for(const locale of ['ko','ja','en'])assert.ok(site.duration.activity[locale]);
  }
  const ohori=sites['ceb3134d-f2f8-4203-b3ac-4df8a935edd0'].duration;
  assert.equal(ohori.distanceMetres/1000/ohori.paceKmh*60,ohori.minutes);
  assert.match(ohori.scope.en,/2 km/);
});
