import test from 'node:test';
import assert from 'node:assert/strict';
import {japaneseTransit,japaneseOption,navitimeRequest,routeProvider,registeredGoal} from '../supabase/functions/travel-route/providers.js';
import {routeInfo,averageSegments,moneyText} from '../routes/summary.js';
import {labels} from '../routes/labels.js';
import {externalLinks} from '../routes/service.js';

// MOCK: synthetic data shaped like the NAVITIME route_transit response observed on 2026-12-07
// (items[].summary.move, alternating point/move sections, transport.self_name/line_name, calling_at, reference_fare).
// Names and numbers are invented; no NAVITIME response is stored in this repository.
const point=(name,extra={})=>({type:'point',name,coord:{lat:33.59,lon:130.4},...extra});
const walk=(time,distance)=>({type:'move',move:'walk',line_name:'徒歩',time,distance,from_time:'2026-12-07T19:40',to_time:'2026-12-07T19:43'});
const ride=(move,line,time,distance,fare,extra={})=>({type:'move',move,line_name:line,time,distance,from_time:'2026-12-07T19:45',to_time:'2026-12-07T19:55',
  transport:{name:line,type:'普通',company:{name:'テスト交通'},fare,calling_at:[{name:'中間駅1',coord:{lat:1,lon:1}},{name:'中間駅2',coord:{lat:1,lon:1}}],links:[{name:line,destination:{name:'終点駅'}}],...extra}});
const item=(no,sections,move)=>({summary:{no,start:{type:'point'},goal:{type:'point'},move:{type:'move',from_time:'2026-12-07T19:40',to_time:'2026-12-07T20:10',...move}},sections});
const direct=item('1',[point('start'),walk(3,94),point('テスト駅A',{node_id:'1',gateway:'1番口'}),ride('local_train','テスト空港線',10,4400,{unit_0:260}),point('テスト駅B',{node_id:'2'}),walk(13,800),point('goal')],
  {time:30,distance:5294,transit_count:0,walk_distance:894,fare:{unit_0:260},reference_fare:{lowest_total_ticket:260,lowest_total_ic:260}});
const express=item('2',[point('start'),walk(21,1527),point('テスト駅C'),ride('ultraexpress_train','テスト本線',8,8400,{unit_0:270},{self_name:'テスト特急'}),point('テスト駅A'),
  ride('local_train','テスト空港線',10,4400,{unit_0:260}),point('テスト駅B'),walk(12,800),point('goal')],
  {time:76,distance:15127,transit_count:1,walk_distance:2327,fare:{unit_0:530},reference_fare:{lowest_total_ticket:1030,lowest_total_ic:1030}});
const walkOnly=item('3',[point('start'),walk(37,2850),point('goal')],{time:37,distance:2850,transit_count:0,walk_distance:2850});
const q={origin:{lat:33.589995,lng:130.42056,name:'博多駅'},destination:{lat:33.5864,lng:130.3764,id:'ceb3134d-f2f8-4203-b3ac-4df8a935edd0',name:'大濠公園'},
  country:'JP',region:'fukuoka',lang:'ko',mode:'transit',departureTime:'2026-12-07T10:30:00Z'};
const goal={lat:33.5864,lng:130.3764};
function mock(t,body,status=200){return t.mock.method(globalThis,'fetch',async()=>Response.json(body,{status}));}

test('Fukuoka transit goes to NAVITIME; Nonsan transit, TAGO and roads keep their providers', () => {
  assert.equal(routeProvider({mode:'transit',country:'JP',ors:'k'}),'navitime');
  assert.equal(routeProvider({mode:'transit',country:'KR',ors:'k'}),'google');
  assert.equal(routeProvider({mapping:{},mode:'transit',country:'KR'}),'tago');
  assert.equal(routeProvider({mode:'car',country:'JP',ors:'k'}),'ors');
  assert.equal(routeProvider({mode:'walk',country:'KR',ors:null}),'fossgis');
  // Kill switch (Edge env JP_TRANSIT_PROVIDER): previous Google provider, or external links only. Nonsan is unaffected.
  assert.equal(routeProvider({mode:'transit',country:'JP',ors:'k',jpTransit:'google'}),'google');
  assert.equal(routeProvider({mode:'transit',country:'JP',ors:'k',jpTransit:' OFF '}),'off');
  assert.equal(routeProvider({mode:'transit',country:'KR',ors:'k',jpTransit:'off'}),'google');
  assert.equal(routeProvider({mode:'car',country:'JP',ors:'k',jpTransit:'off'}),'ors');
});

test('only an official place read from the DB gives the goal, and the goal is the stored coordinate', () => {
  const official={kind:'official',is_example:false,latitude:33.5864,longitude:130.3764};
  assert.deepEqual(registeredGoal(official,{lat:33.5864,lng:130.3764}),{lat:33.5864,lng:130.3764});
  // An access pin within 300 m still sends the stored place coordinate, not the request coordinate.
  assert.deepEqual(registeredGoal(official,{lat:33.5880,lng:130.3770}),{lat:33.5864,lng:130.3764});
  assert.equal(registeredGoal(official,{lat:33.5900,lng:130.3764}),null,'moved about 400 m away: not the place');
  assert.equal(registeredGoal({...official,kind:'resident'},{lat:33.5864,lng:130.3764}),null,'visitor-made places are not used');
  assert.equal(registeredGoal({...official,is_example:true},{lat:33.5864,lng:130.3764}),null,'example places are not used');
  assert.equal(registeredGoal(null,{lat:33.5864,lng:130.3764}),null);
});

test('request uses only BASIC-plan parameters: average times, no lang, no shape, no timetable', () => {
  const {url,host}=navitimeRequest({...q,destination:{...q.destination,lat:1,lng:2}},goal,Date.parse('2026-12-07T10:00:00Z'));
  assert.equal(host,'navitime-route-totalnavi.p.rapidapi.com');
  assert.equal(url.pathname,'/route_transit');
  const p=url.searchParams;
  assert.equal(p.get('start'),'33.589995,130.42056');assert.equal(p.get('goal'),'33.5864,130.3764');
  assert.equal(p.get('start_time'),'2026-12-07T19:30:00','departure time is sent in JST');
  assert.equal(p.get('train_data'),'average');assert.equal(p.get('bus_data'),'none');assert.equal(p.get('limit'),'5');
  assert.equal(p.get('options'),'railway_calling_at');
  for(const k of ['lang','shape','first_operation','last_operation'])assert.equal(p.has(k),false,k);
  // A past departure time is moved to now rather than sent as-is.
  assert.equal(navitimeRequest({...q,departureTime:'2020-01-01T00:00:00Z'},goal,Date.parse('2026-12-07T10:00:00Z')).url.searchParams.get('start_time'),'2026-12-07T19:00:00');
});

test('one call returns rail routes first, then walking-only routes, with Japanese names and no shown clock times', async t => {
  const f=mock(t,{items:[walkOnly,direct,express],unit:{currency:'JPY'}});
  const r=await japaneseTransit(q,'test-key',goal);
  assert.equal(f.mock.callCount(),1);
  const headers=f.mock.calls[0].arguments[1].headers;assert.equal(headers['x-rapidapi-host'],'navitime-route-totalnavi.p.rapidapi.com');
  assert.equal(r.alternatives.length,2);
  assert.equal(r.timing,'average');assert.equal(r.durationS,1800);assert.equal(r.transfers,0);assert.equal(r.fare,260);assert.equal(r.currency,'JPY');
  assert.equal(r.arrivalAt,null);
  assert.deepEqual(r.legs.map(l=>l.mode),['walk','rail','walk']);
  const rail=r.legs[1];
  assert.equal(rail.label,'テスト空港線');assert.equal(rail.board,'テスト駅A');assert.equal(rail.alight,'テスト駅B');
  assert.deepEqual(rail.stopNames,['中間駅1','中間駅2']);assert.equal(rail.stops,3);
  for(const leg of [r,...r.alternatives].flatMap(x=>x.legs)){
    assert.equal(leg.departAt,undefined,'no departure clock time');assert.equal(leg.arriveAt,undefined,'no arrival clock time');
    assert.equal(leg.geometry,null,'no straight or provider shape on the map');assert.equal(leg.boardPoint,null);assert.equal(leg.alightPoint,null);
  }
  assert.equal(r.geometry,null);
  // Display priority self_name > line_name, total fare includes the limited-express charge (reference_fare).
  const e=r.alternatives[0];
  assert.equal(e.legs[1].label,'テスト特急');assert.equal(e.fare,1030);assert.equal(e.fareIncludesCharge,true);assert.equal(e.transfers,1);
  // Walk-only alternative has no fare and no rail leg.
  const w=r.alternatives[1];assert.equal(w.fare,null);assert.equal(w.walkOnly,true);assert.equal(r.walkOnly,false);assert.deepEqual(w.legs.map(l=>l.mode),['walk']);
  await assert.rejects(japaneseTransit(q,'k',null),/destination/,'no goal from the DB: no call');assert.equal(f.mock.callCount(),1);
});

test('incomplete items are dropped; empty result, quota and auth errors are distinguished', async t => {
  assert.equal(japaneseOption({summary:{},sections:[]}),null);
  assert.equal(japaneseOption({sections:[point('a')]}),null);
  mock(t,{items:[]});await assert.rejects(japaneseTransit(q,'k',goal),/no_route/);
  t.mock.restoreAll();mock(t,{message:'You have exceeded the MONTHLY quota'},429);await assert.rejects(japaneseTransit(q,'k',goal),/quota/);
  t.mock.restoreAll();mock(t,{message:'Invalid API key'},403);await assert.rejects(japaneseTransit(q,'k',goal),/provider_auth/);
  t.mock.restoreAll();mock(t,{message:'error'},500);await assert.rejects(japaneseTransit(q,'k',goal),/upstream/);
});

test('summary shows the NAVITIME average total, JPY fare, transfers and charge note in ko/ja/en', async t => {
  mock(t,{items:[direct,express]});
  const r=await japaneseTransit(q,'k',goal);
  const routes=[r,...r.alternatives].map(o=>({...r,...o,provider:'navitime',travelDurationS:o.durationS}));
  const expected={ko:['30분','예상 교통비','환승 0회','평균 소요시간'],ja:['30分','運賃の目安','乗換 0回','平均所要時間'],en:['30 min','Estimated fare','Transfers 0','Average travel time']};
  for(const [lang,[time,fare,transfers,note]] of Object.entries(expected)){
    const t1=labels(lang),info=routeInfo(routes[0],{...q,lang},t1);
    assert.equal(info.time.replace(/\s/g,''),time.replace(/\s/g,''));assert.match(info.cost,new RegExp(fare));assert.match(info.cost,new RegExp(transfers));
    assert.match(info.cost,/¥260(?!\d)/);assert.doesNotMatch(info.cost,/JP¥|￥/,'one yen style in every language');assert.equal(info.timeNote,note);
    assert.doesNotMatch(info.cost,/19:4|20:1|19:5/,'no clock time');
    const charged=routeInfo(routes[1],{...q,lang},t1).cost;assert.match(charged,/¥1,030/);assert.match(charged,new RegExp(t1('fareCharge')));
  }
});

test('Fukuoka transit offers Google Maps (origin/destination), Nishitetsu bus and official timetables; Nonsan unchanged', () => {
  const jp=externalLinks(q);
  const google=new URL(jp[0].url);
  assert.equal(google.searchParams.get('travelmode'),'transit');assert.equal(google.searchParams.get('origin'),'33.589995,130.42056');
  assert.deepEqual(jp.map(l=>l.label),['Google Maps','西鉄時刻表','福岡市地下鉄','JR九州']);
  const kr=externalLinks({...q,country:'KR',region:'nonsan',origin:{lat:36.2,lng:127.09,name:'논산역'},destination:{lat:36.18,lng:127.15,name:'탑정호'}});
  assert.deepEqual(kr.map(l=>l.label),['Google Maps','NAVER Map (App)']);
});

test('a missing or zero fare on a train route is unknown, not 0 yen; KRW keeps its format', () => {
  const zero=japaneseOption(item('9',direct.sections,{time:30,distance:5294,transit_count:0,fare:{unit_0:0}}));
  assert.equal(zero.fare,null);assert.equal(zero.currency,null);
  const info=routeInfo({...zero,provider:'navitime',travelDurationS:1800},q,labels('ko'));assert.doesNotMatch(info.cost,/¥0|0엔/);
  assert.equal(moneyText(1030,'JPY','ja'),'¥1,030');assert.equal(moneyText(1030,'JPY','ko'),'¥1,030');
  assert.match(moneyText(1500,'KRW','ko'),/₩1,500/);
});

test('total time vs steps: gaps come only from NAVITIME times or transfer_seconds; the rest is "other"', () => {
  const at=(h,m)=>`2026-12-07T${h}:${String(m).padStart(2,'0')}:00+09:00`;
  // Steps 3 + 10 + 13 = 26 min, total 30 min. Provider times put 2 min between the walk and the train.
  const legs=[{mode:'walk',durationS:180,startAt:at(19,40),endAt:at(19,43)},{mode:'rail',durationS:600,startAt:at(19,45),endAt:at(19,55)},
    {mode:'walk',durationS:780,startAt:at(19,55),endAt:at(20,8)}];
  const parts=averageSegments({timing:'average',durationS:1800,legs});
  assert.deepEqual(parts.map(p=>[p.type,p.seconds]),[['leg',180],['other',120],['leg',600],['leg',780],['other',120]]);
  assert.equal(parts.reduce((n,p)=>n+p.seconds,0),1800,'the parts add up to the total');
  // Live shape (2026-12-07, Kyusan → Ohori): 6 min transfer_seconds but 10 min between the trains → transfer 6 + other 4.
  const transfer=averageSegments({timing:'average',durationS:3840,legs:[{mode:'walk',durationS:420,startAt:at(20,24),endAt:at(20,31)},
    {mode:'rail',durationS:840,transferS:360,startAt:at(20,41),endAt:at(20,55)},{mode:'rail',durationS:600,startAt:at(21,5),endAt:at(21,15)},
    {mode:'walk',durationS:780,startAt:at(21,15),endAt:at(21,28)}]});
  assert.deepEqual(transfer.map(p=>[p.type,p.seconds]),[['leg',420],['other',600],['leg',840],['transfer',360],['other',240],['leg',600],['leg',780]]);
  assert.equal(transfer.reduce((n,p)=>n+p.seconds,0),3840);
  // Without times, transfer_seconds marks the transfer; nothing is labelled as waiting.
  const noTimes=averageSegments({timing:'average',durationS:3840,legs:[{mode:'walk',durationS:420},{mode:'rail',durationS:840,transferS:360},{mode:'rail',durationS:600},{mode:'walk',durationS:780}]});
  assert.deepEqual(noTimes.map(p=>[p.type,p.seconds]),[['leg',420],['leg',840],['transfer',360],['leg',600],['leg',780],['other',840]]);
  // Other providers are untouched.
  assert.deepEqual(averageSegments({legs:[{mode:'bus',durationS:60}]}).map(p=>p.type),['leg']);
});

test('a walking-only route shows no transfer count', () => {
  const info=routeInfo({timing:'average',walkOnly:true,durationS:2520,distanceM:3212,transfers:0,fare:null,legs:[{mode:'walk',durationS:2520}],provider:'navitime',travelDurationS:2520},q,labels('ko'));
  assert.doesNotMatch(info.cost,/환승/);assert.match(info.cost,/도보 42분/);
});
