// 9단계: one time base for every card — pre-departure wait, total from the search (or chosen) time, arrival, ranking,
// missed vehicles and date labels. Fixed clocks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {journeyTimes,baseTime,timeLabel,timeSegments,routeInfo,sortedIndices} from '../routes/summary.js';
import {cardTimes,routeShape,reuseWalks,nextSameRoute} from '../routes/journey-time.js';
import {recommendedOrder,trackArrivals} from '../routes/live-arrivals.js';
import {subwayRoute} from '../routes/subway-route.js';
import {labels} from '../routes/labels.js';

const kst=(s,d='2026-12-09')=>Date.parse(d+'T'+s+':00+09:00');
const iso=ms=>new Date(ms).toISOString();
const t=labels('ko');
const nonsanQ=(extra={})=>({lang:'ko',region:'nonsan',country:'KR',mode:'transit',departureTime:iso(kst('17:06')),...extra});
// 논산역 → 탑정호 as recorded in production: leave 19:09, bus 407 at 19:10, arrive 20:33 (₩1,500).
const bus407={provider:'google',timing:'schedule',fare:1500,currency:'KRW',legs:[
  {mode:'walk',durationS:60},
  {mode:'bus',label:'407',durationS:4500,departAt:iso(kst('19:10')),arriveAt:iso(kst('20:25')),stops:25,board:'논산역',alight:'탑정호'},
  {mode:'walk',durationS:480}]};

test('17:05 search → leave 19:09 → bus 19:10 → arrive 20:33: total 3h28m with 2h04m wait before leaving', () => {
  const now=kst('17:05')+20000,q=nonsanQ();
  const x=journeyTimes(bus407,q,now);
  assert.equal(x.preWaitMin,124);assert.equal(x.routeMin,84);assert.equal(x.totalMin,208);assert.equal(x.missed,false);
  assert.equal(x.preWaitMin+x.routeMin,x.totalMin,'parts add up, nothing counted twice');
  const info=routeInfo(bus407,q,t,now);
  assert.equal(info.time,'총 3시간 28분');
  const c=cardTimes(bus407,q,t,now,info);
  assert.equal(c.headline,'총 3시간 28분');
  assert.equal(c.arrive,'20:33 도착 예정');
  assert.equal(c.split,'출발 전 대기 2시간 4분 · 경로 소요 1시간 24분');
  assert.equal(c.start,'19:09 이동 시작 권장 · 19:10 버스 탑승 예정');
  assert.equal(info.fareText,'₩1,500');
  // Waiting in the facts line = everything not moving (before leaving + on the way): 208 - 84 = 124 min.
  assert.ok(c.facts.includes('대기 2시간 4분'));
});

test('the old card bug is gone: the headline is never only the 1h24m route time when leaving later', () => {
  const now=kst('17:05');
  assert.notEqual(routeInfo(bus407,nonsanQ(),t,now).time,'총 1시간 24분');
  // Without a base (old callers) the route alone is described, as before.
  assert.equal(journeyTimes(bus407).totalMin,84);
});

test('ranking: A (30 min moving, 90 min wait before) comes after B (45 min moving, 5 min wait)', () => {
  const now=kst('10:00'),q=nonsanQ({departureTime:iso(kst('10:01'))});
  const ride=(dep,arr,min)=>({provider:'google',legs:[{mode:'bus',durationS:min*60,departAt:iso(kst(dep)),arriveAt:iso(kst(arr))}]});
  const A=ride('11:30','12:00',30),B=ride('10:05','10:50',45);
  const a=journeyTimes(A,q,now),b=journeyTimes(B,q,now);
  assert.equal(a.preWaitMin,90);assert.equal(a.totalMin,120);assert.equal(b.preWaitMin,5);assert.equal(b.totalMin,50);
  const ranked=[{...A,name:'A',rankS:a.totalS},{...B,name:'B',rankS:b.totalS}];
  assert.deepEqual(sortedIndices(ranked,'rankS').map(i=>ranked[i].name),['B','A']);
  assert.deepEqual(recommendedOrder(ranked,q).map(r=>r.name),['B','A'],'arrival order agrees');
});

test('missed: past the planned start the old total and arrival are withdrawn (갱신 필요)', () => {
  const q=nonsanQ(),late=kst('19:11');
  const x=journeyTimes(bus407,q,late);
  assert.equal(x.missed,true);assert.equal(x.totalMin,null);assert.equal(x.totalS,null);
  const c=cardTimes(bus407,q,t,late,{});
  assert.equal(c.headline,'갱신 필요');assert.equal(c.arrive,'');assert.match(c.warn,/19:10/);
  assert.equal(routeInfo(bus407,q,t,late).time,'갱신 필요');
  // One minute of grace: still shown at 19:10 (the visitor may already be on the way).
  assert.equal(journeyTimes(bus407,q,kst('19:10')).missed,false);
});

test('the total follows the clock: later, the wait before leaving shrinks and the arrival stays', () => {
  const q=nonsanQ();
  const at18=journeyTimes(bus407,q,kst('18:00'));
  assert.equal(at18.preWaitMin,69);assert.equal(at18.totalMin,153);assert.equal(at18.arriveAt,iso(kst('20:33')));
});

test('dates: 24-hour clock, tomorrow, a later date; Korean, Japanese and English; KST and JST', () => {
  const now=kst('17:05'),q={lang:'ko',region:'nonsan'},jq={lang:'ja',region:'fukuoka'},eq={lang:'en',region:'fukuoka'};
  assert.equal(timeLabel(kst('16:05'),q,t,now),'16:05');
  assert.equal(timeLabel(kst('06:15','2026-12-10'),q,t,now),'내일 06:15');
  assert.equal(timeLabel(kst('09:00','2026-12-15'),q,t,now),'12월 15일 09:00');
  assert.equal(timeLabel(kst('06:15','2026-12-10'),jq,labels('ja'),now),'明日 06:15');
  assert.equal(timeLabel(kst('09:00','2026-12-15'),jq,labels('ja'),now),'12月15日 09:00');
  assert.equal(timeLabel(kst('06:15','2026-12-10'),eq,labels('en'),now),'06:15 tomorrow');
  assert.equal(timeLabel(kst('09:00','2026-12-15'),eq,labels('en'),now),'15 Dec 09:00');
  assert.doesNotMatch(timeLabel(kst('13:05'),q,t,now),/오후|PM|午後/);
  // After midnight local time the day is the local one (UTC is still the previous day).
  assert.equal(timeLabel(kst('00:30','2026-12-10'),q,t,kst('23:50')),'내일 00:30');
  assert.equal(timeLabel(kst('00:30','2026-12-10'),q,t,kst('00:10','2026-12-10')),'00:30');
  assert.equal(timeLabel(NaN,q,t,now),'');
});

test('chosen departure time: counts from that time while it is ahead, from the clock once it has passed', () => {
  const q=nonsanQ({timeMode:'depart',when:iso(kst('08:00','2026-12-10'))});
  assert.equal(baseTime(q,kst('17:00')),kst('08:00','2026-12-10'));
  assert.equal(baseTime(q,kst('09:00','2026-12-10')),kst('09:00','2026-12-10'));
  const morning={provider:'google',legs:[{mode:'walk',durationS:120},{mode:'bus',durationS:1800,departAt:iso(kst('08:12','2026-12-10')),arriveAt:iso(kst('08:42','2026-12-10'))}]};
  const x=journeyTimes(morning,q,kst('17:00'));
  assert.equal(x.preWaitMin,10);assert.equal(x.totalMin,42);
  const c=cardTimes(morning,q,t,kst('17:00'),{});
  assert.equal(c.arrive,'내일 08:42 도착 예정');assert.equal(c.start,'내일 08:10 이동 시작 권장 · 내일 08:12 버스 탑승 예정');
  assert.equal(baseTime({timeMode:'depart',when:'bad'},5),5);
});

test('time gauge: real parts only, in order, adding up to the total; no gauge when the parts do not fit', () => {
  const q=nonsanQ(),now=kst('17:05')+20000;
  const parts=timeSegments(bus407,journeyTimes(bus407,q,now));
  assert.deepEqual(parts.map(p=>p.type==='leg'?p.leg.mode:p.type),['prewait','walk','bus','walk']);
  const total=parts.reduce((n,p)=>n+p.seconds,0);assert.ok(Math.abs(total-(kst('20:33')-now)/1000)<=60,'within the minute rounding');
  assert.equal(parts[0].seconds,124*60,'pre-wait part = the 2 h 4 min shown in the text');
  // Two rides with a 7-minute wait between them: the wait is its own part.
  const two={legs:[{mode:'bus',durationS:600,departAt:iso(kst('10:00')),arriveAt:iso(kst('10:10'))},{mode:'walk',durationS:180},
    {mode:'bus',durationS:600,departAt:iso(kst('10:20')),arriveAt:iso(kst('10:30'))}]};
  const p2=timeSegments(two,journeyTimes(two,nonsanQ(),kst('10:00')));
  assert.deepEqual(p2.map(p=>p.type==='leg'?p.leg.mode:p.type),['bus','walk','wait','bus']);assert.equal(p2[2].seconds,420);
  assert.equal(timeSegments(bus407,null),null);
  assert.equal(timeSegments({legs:[{mode:'bus',durationS:600,departAt:iso(kst('10:00')),arriveAt:iso(kst('10:30'))}]},{missed:false,preWaitS:0,leaveAt:iso(kst('10:00')),arriveAt:iso(kst('10:30'))}),null,'parts that do not fit draw no gauge');
});

const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const hakata={lat:33.589995,lng:130.42056,name:'博多駅',kind:'search'};
const ohori={lat:33.5856,lng:130.3763,name:'大濠公園',kind:'search'};
const airport={lat:33.5973,lng:130.4469,name:'福岡空港駅',kind:'search'};
const nest={lat:33.591597,lng:130.415971,id:'5a3e1d2c-0000-4000-8000-000000000002',name:'Nest'};
const tenjin={lat:33.5913,lng:130.3989,name:'天神',kind:'search'};
let walks=0;
const walk=async w=>{walks++;return {ok:true,provider:'ors',durationS:300,distanceM:350,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]};};
const opts={walk,load:async()=>data,gap:0};
const fq=(o,d,time,lang='ko')=>({origin:o,destination:d,departureTime:iso(kst(time)),lang,mode:'transit',region:'fukuoka',country:'JP'});
const plan=(q,o)=>subwayRoute(q,{...o,load:async()=>data});

test('Fukuoka routes: Hakata → Ohori, Airport → Hakata, Nest → Tenjin: parts add up from the search time', async () => {
  for(const [o,d] of [[hakata,ohori],[airport,hakata],[nest,tenjin]]){
    const q=fq(o,d,'10:41'),r=await subwayRoute(q,opts);assert.equal(r.ok,true);
    const now=kst('10:41')-90000,x=journeyTimes(r,q,now);
    assert.equal(x.totalMin,x.preWaitMin+x.routeMin);assert.ok(x.preWaitMin<=10,'leaves soon after the search');
    const c=cardTimes(r,q,t,now,routeInfo(r,q,t,now));
    assert.match(c.arrive,/^\d{2}:\d{2} 도착 예정$/);assert.match(c.start,/지하철 탑승 예정$/);
    assert.doesNotMatch(JSON.stringify(c),/undefined|NaN|null"/);
  }
});

test('missed train in Fukuoka: the same trip from now is planned in the browser with the shown walks (no request)', async () => {
  const q=fq(hakata,ohori,'10:41'),r=await subwayRoute(q,opts);
  const shape=routeShape(r);assert.match(shape,/^rail:\d+>\d+$/);
  const before=walks,later=Date.parse(r.leaveAt)+5*60000;
  assert.equal(journeyTimes(r,q,later).missed,true);
  const next=await nextSameRoute(r,q,later,plan);
  assert.equal(walks,before,'no walking request: the walks of the shown route are reused');
  assert.ok(next,'a later train on the same route');assert.equal(routeShape(next),shape);
  assert.ok(Date.parse(next.legs.find(l=>l.mode==='rail').departAt)>Date.parse(r.legs.find(l=>l.mode==='rail').departAt));
  assert.equal(journeyTimes(next,q,later).missed,false);
  // The reused walks are the confirmed ones (same duration), not estimates.
  const w=await reuseWalks(r)({destination:r.legs[0].walkTo});assert.equal(w.durationS,r.legs[0].walkS);
  assert.equal(await reuseWalks(r)({destination:{lat:0,lng:0}}),null);
});

test('after the last train: the next morning is used and its long wait is counted, never hidden', async () => {
  const q=fq(hakata,ohori,'00:40'),r=await subwayRoute({...q,departureTime:iso(kst('00:40','2026-12-10'))},opts);
  assert.equal(r.ok,true);
  const now=kst('00:39','2026-12-10'),x=journeyTimes(r,{...q},now);
  assert.ok(x.preWaitMin>=240,'hours of waiting before the first train');
  assert.equal(x.totalMin,x.preWaitMin+x.routeMin);
  assert.match(cardTimes(r,q,t,now,{}).split,/^출발 전 대기 \d+시간/);
});

test('airport shuttle: interval hours give an estimated "leave by" line, listed hours the bus time', async () => {
  const INTL={lat:33.5866,lng:130.4508};
  const {landmarks}=await import('../routes/landmarks.js');
  const intl=landmarks.find(l=>l.id==='lm-fukuoka-airport-international');
  const day=await subwayRoute(fq({lat:intl.lat,lng:intl.lng,id:intl.id,name:'국제선'},nest,'10:41'),opts);
  const c=cardTimes(day,fq(intl,nest,'10:41'),t,kst('10:40'),{});
  assert.match(c.start,/5~6분 간격 · 늦어도 \d{2}:\d{2} 출발\(추정\)/);
  const late=await subwayRoute(fq({lat:intl.lat,lng:intl.lng,id:intl.id,name:'국제선'},nest,'20:00'),opts);
  const c2=cardTimes(late,fq(intl,nest,'20:00'),t,kst('20:00'),{});
  assert.match(c2.start,/셔틀버스 탑승 예정$/);assert.ok(INTL);
});

test('a chosen departure time never gets live TAGO data (no request, a plain notice)', async t2 => {
  const listeners=[];
  class El{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.textContent='';}
    replaceChildren(...c){this.children=c;} append(...c){this.children.push(...c);} closest(){return null;} dispatchEvent(){} get text(){return this.children.map(c=>c.textContent).join('\n');}}
  globalThis.document={hidden:false,createElement:tag=>new El(tag),addEventListener:(type,fn)=>listeners.push(fn)};
  t2.mock.timers.enable({apis:['setTimeout','Date'],now:kst('10:00')});
  let calls=0;globalThis.window={MUSUBU_ACCOUNT:{db:{functions:{invoke:async()=>{calls++;return {data:{ok:true}};}}}}};
  const leg={mode:'bus',label:'419',boardPoint:{lat:36.2,lng:127.1},alightPoint:{lat:36.21,lng:127.11},stops:25,board:'논산역',alight:'탑정호',
    departAt:iso(kst('10:30')),arriveAt:iso(kst('11:00'))};
  const el=new El('div');
  const stop=trackArrivals([{leg,element:el}],{lang:'ko',region:'nonsan',mode:'transit',timeMode:'depart',when:iso(kst('10:25'))},new Map());
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls,0);assert.equal(el.dataset.kind,'provider_estimate');assert.ok(el.text.includes(t('noLiveFuture')));
  stop();delete globalThis.window;delete globalThis.document;
});

test('one page clock drives every card and the departure boards; stopping it clears everything', async t2 => {
  const listeners=[];
  globalThis.document={hidden:false,addEventListener:(type,fn,opt)=>{listeners.push(fn);opt?.signal?.addEventListener('abort',()=>listeners.splice(listeners.indexOf(fn),1));}};
  t2.mock.timers.enable({apis:['setTimeout','Date'],now:kst('10:00')});
  const {createClock}=await import('../routes/journey-time.js');
  const clock=createClock();let a=0,b=0;
  const offA=clock.add(()=>a++);clock.add(()=>b++);
  t2.mock.timers.tick(15000);assert.equal(a,1);assert.equal(b,1,'both cards painted on the same tick');
  offA();t2.mock.timers.tick(15000);assert.equal(a,1);assert.equal(b,2);
  document.hidden=true;t2.mock.timers.tick(15000);assert.equal(b,2,'no repaint while hidden');
  document.hidden=false;listeners[0]();assert.equal(b,3,'repaint at once when visible again');
  clock.stop();t2.mock.timers.tick(60000);assert.equal(b,3);assert.equal(listeners.length,0);assert.equal(clock.size,0);
  delete globalThis.document;
});

test('subway options of the same lines and stations at a later train are folded into one card', async () => {
  const src=await import('node:fs').then(fs=>fs.readFileSync(new URL('../routes/interface.js',import.meta.url),'utf8'));
  assert.match(src,/r\.provider!=='fukuoka-subway'\)return true;const k=routeShape\(o\)/);
  const {routeShape}=await import('../routes/journey-time.js');
  const a={legs:[{mode:'walk'},{mode:'subway',boardStation:'K11',alightStation:'K06'},{mode:'walk'}]};
  const later={legs:[{mode:'walk',durationS:60},{mode:'subway',boardStation:'K11',alightStation:'K06',departAt:'x'},{mode:'walk'}]};
  const other={legs:[{mode:'subway',boardStation:'K11',alightStation:'K08'},{mode:'subway',boardStation:'N16',alightStation:'N11'}]};
  assert.equal(routeShape(a),routeShape(later));assert.notEqual(routeShape(a),routeShape(other));
});
