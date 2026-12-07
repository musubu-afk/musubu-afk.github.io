import test from 'node:test';
import assert from 'node:assert/strict';
import {japaneseTransit,japaneseOption,navitimeRequest,routeProvider} from '../supabase/functions/travel-route/providers.js';
import {routeInfo} from '../routes/summary.js';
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
function mock(t,body,status=200){return t.mock.method(globalThis,'fetch',async()=>Response.json(body,{status}));}

test('Fukuoka transit goes to NAVITIME; Nonsan transit, TAGO and roads keep their providers', () => {
  assert.equal(routeProvider({mode:'transit',country:'JP',ors:'k'}),'navitime');
  assert.equal(routeProvider({mode:'transit',country:'KR',ors:'k'}),'google');
  assert.equal(routeProvider({mapping:{},mode:'transit',country:'KR'}),'tago');
  assert.equal(routeProvider({mode:'car',country:'JP',ors:'k'}),'ors');
  assert.equal(routeProvider({mode:'walk',country:'KR',ors:null}),'fossgis');
});

test('request uses only BASIC-plan parameters: average times, no lang, no shape, no timetable', () => {
  const {url,host}=navitimeRequest(q,Date.parse('2026-12-07T10:00:00Z'));
  assert.equal(host,'navitime-route-totalnavi.p.rapidapi.com');
  assert.equal(url.pathname,'/route_transit');
  const p=url.searchParams;
  assert.equal(p.get('start'),'33.589995,130.42056');assert.equal(p.get('goal'),'33.5864,130.3764');
  assert.equal(p.get('start_time'),'2026-12-07T19:30:00','departure time is sent in JST');
  assert.equal(p.get('train_data'),'average');assert.equal(p.get('bus_data'),'none');assert.equal(p.get('limit'),'5');
  assert.equal(p.get('options'),'railway_calling_at');
  for(const k of ['lang','shape','first_operation','last_operation'])assert.equal(p.has(k),false,k);
  // A past departure time is moved to now rather than sent as-is.
  assert.equal(navitimeRequest({...q,departureTime:'2020-01-01T00:00:00Z'},Date.parse('2026-12-07T10:00:00Z')).url.searchParams.get('start_time'),'2026-12-07T19:00:00');
});

test('one call returns the selected route and all alternatives with Japanese names and no clock times', async t => {
  const f=mock(t,{items:[direct,express,walkOnly],unit:{currency:'JPY'}});
  const r=await japaneseTransit(q,'test-key');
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
  const w=r.alternatives[1];assert.equal(w.fare,null);assert.deepEqual(w.legs.map(l=>l.mode),['walk']);
});

test('incomplete items are dropped; empty result, quota and auth errors are distinguished', async t => {
  assert.equal(japaneseOption({summary:{},sections:[]}),null);
  assert.equal(japaneseOption({sections:[point('a')]}),null);
  mock(t,{items:[]});await assert.rejects(japaneseTransit(q,'k'),/no_route/);
  t.mock.restoreAll();mock(t,{message:'You have exceeded the MONTHLY quota'},429);await assert.rejects(japaneseTransit(q,'k'),/quota/);
  t.mock.restoreAll();mock(t,{message:'Invalid API key'},403);await assert.rejects(japaneseTransit(q,'k'),/provider_auth/);
  t.mock.restoreAll();mock(t,{message:'error'},500);await assert.rejects(japaneseTransit(q,'k'),/upstream/);
});

test('summary shows the NAVITIME average total, JPY fare, transfers and charge note in ko/ja/en', async t => {
  mock(t,{items:[direct,express]});
  const r=await japaneseTransit(q,'k');
  const routes=[r,...r.alternatives].map(o=>({...r,...o,provider:'navitime',travelDurationS:o.durationS}));
  const expected={ko:['30분','예상 교통비','환승 0회','평균 소요시간'],ja:['30分','運賃の目安','乗換 0回','平均所要時間'],en:['30 min','Estimated fare','Transfers 0','Average travel time']};
  for(const [lang,[time,fare,transfers,note]] of Object.entries(expected)){
    const t1=labels(lang),info=routeInfo(routes[0],{...q,lang},t1);
    assert.equal(info.time.replace(/\s/g,''),time.replace(/\s/g,''));assert.match(info.cost,new RegExp(fare));assert.match(info.cost,new RegExp(transfers));
    assert.match(info.cost,/260/);assert.equal(info.timeNote,note);
    assert.doesNotMatch(info.cost,/19:4|20:1|19:5/,'no clock time');
    const charged=routeInfo(routes[1],{...q,lang},t1).cost;assert.match(charged,/1,030|1030/);assert.match(charged,new RegExp(t1('fareCharge')));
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
