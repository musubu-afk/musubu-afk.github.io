import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {planSubway,legDepartures,nextServiceDate} from '../routes/fukuoka-subway.js?v=dep8';
import {shuttleBoard} from '../routes/airport-shuttle.js?v=dep8';
import {subwayRecord,shuttleRecord,providerRecord,liveRecord,boardLines,countdown,arrivalRecord,KINDS,LIVE_MAX_AGE_S} from '../routes/departures.js?v=dep8';
import {orderReversed} from '../routes/stops.js?v=dep8';
import {labels} from '../routes/labels.js?v=dep8';
import {trackArrivals,scheduled} from '../routes/live-arrivals.js?v=dep8';

// 8단계: departure board. Official timetable only (no synthetic times); a Wednesday in December 2026 unless noted.
const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const N=data.stations.map(s=>s.ja),idx=n=>N.indexOf(n);
const at=(time,date='2026-12-09')=>Date.parse(date+'T'+time+':00+09:00');
const hhmm=ms=>new Date(ms+9*3600e3).toISOString().slice(11,16);
const ko=labels('ko'),ja=labels('ja'),en=labels('en');
const QK={lang:'ko',region:'fukuoka'};
const ohori={lat:33.5862,lng:130.3764},hakata={lat:33.589995,lng:130.42056};
const ohoriToHakata=now=>{const p=planSubway(data,{origin:ohori,destination:hakata,departAt:now,lang:'ko'});return {...p,...p.options[0]};};

test('legDepartures: only trains that call at both stations, in that order, from the given time', () => {
  const list=legDepartures(data,{date:'2026-12-09',board:idx('博多'),alight:idx('姪浜'),fromS:16*3600,count:6});
  assert.equal(list.length,6);
  assert.ok(list.every(d=>d.stops===10&&d.departS>=16*3600));
  assert.ok(list.every((d,i)=>!i||d.departS>list[i-1].departS),'sorted, no duplicates');
  // Through trains to JR 筑肥線 (筑前前原・筑前深江・西唐津) call at 姪浜 and are kept; the headsign is the official one.
  assert.ok(list.some(d=>d.headsign==='姪浜')&&list.some(d=>d.headsign!=='姪浜'));
  // Opposite direction: 姪浜 → 博多 trains are never listed as 博多 → 姪浜.
  const back=legDepartures(data,{date:'2026-12-09',board:idx('姪浜'),alight:idx('博多'),fromS:16*3600,count:3});
  assert.ok(back.length&&back.every(d=>!['姪浜','筑前前原','筑前深江','西唐津'].includes(d.headsign)),'westbound headsigns never appear eastbound');
  // A short-running train that does not reach the destination is not offered.
  const toAirport=legDepartures(data,{date:'2026-12-09',board:idx('天神'),alight:idx('福岡空港'),fromS:6*3600,count:30});
  assert.ok(toAirport.every(d=>d.stops===5));
  for(const d of toAirport)assert.notEqual(d.headsign,'博多');
  assert.deepEqual(legDepartures(data,{date:'2026-12-09',board:1.5,alight:2}),[]);
});

test('legDepartures: weekday and holiday timetables differ; next service day after the last train', () => {
  const wd=legDepartures(data,{date:'2026-12-09',board:idx('天神'),alight:idx('博多'),fromS:8*3600,count:6});
  const sun=legDepartures(data,{date:'2026-12-13',board:idx('天神'),alight:idx('博多'),fromS:8*3600,count:6});
  assert.notDeepEqual(wd.map(d=>d.departS),sun.map(d=>d.departS));
  const late=legDepartures(data,{date:'2026-12-09',board:idx('天神'),alight:idx('博多'),fromS:23*3600+50*60,count:6});
  assert.ok(late.length>0&&late.length<6,'only the last few trains of the service day');
  assert.equal(nextServiceDate('2026-12-31'),'2027-01-01');
});

test('subway board: walk is counted — searched 16:00 with an 11 min walk, the 16:17 train is the one to catch', () => {
  const route=ohoriToHakata(at('16:00'));const li=route.legs.findIndex(l=>l.mode==='rail');
  assert.equal(route.legs[0].mode,'walk');
  const rec=subwayRecord(data,route,li,at('16:00'));
  assert.equal(rec.kind,'scheduled');assert.equal(rec.catchable,true);
  assert.equal(hhmm(rec.recommended.departAt),'16:17');
  assert.ok(rec.following.length>=4&&rec.following.every((r,i)=>!i||r.departAt>rec.following[i-1].departAt));
  // The first departure at the station after "now" is not offered if the walk makes it unreachable.
  assert.ok(rec.firstCatchable.departAt>=at('16:00')+rec.leadS*1000);
  const lines=boardLines(rec,at('16:00'),QK,ko);
  assert.equal(lines[0].role,'main');assert.equal(lines[0].text,'17분 후 출발 예정 · 16:17');
  assert.match(lines.find(l=>l.role==='next').text,/^후속 16:22 · 22분 후 \/ 16:27 · 27분 후$/);
  assert.equal(lines.at(-1).text,ko('timetableBasis'));
  // Five minutes later the same stored times give a new countdown (no new data).
  assert.equal(boardLines(rec,at('16:05'),QK,ko)[0].text,'12분 후 출발 예정 · 16:17');
});

test('subway board: once the walk no longer reaches the train, a warning names the first catchable one', () => {
  const route=ohoriToHakata(at('16:00'));const li=route.legs.findIndex(l=>l.mode==='rail');
  const now=at('16:08');
  const rec=subwayRecord(data,route,li,now);
  assert.equal(rec.catchable,false);
  assert.ok(rec.firstCatchable.departAt>rec.recommended.departAt);
  const warn=boardLines(rec,now,QK,ko).find(l=>l.role==='warn');
  assert.ok(warn&&warn.text.includes(hhmm(rec.firstCatchable.departAt)),warn?.text);
  // The catchable train is named once: the "following" line starts after it.
  const next=boardLines(rec,now,QK,ko).find(l=>l.role==='next');
  assert.ok(!next||!next.text.includes(hhmm(rec.firstCatchable.departAt)),next?.text);
  for(const [t,q] of [[ja,{lang:'ja',region:'fukuoka'}],[en,{lang:'en',region:'fukuoka'}]])
    assert.ok(boardLines(rec,now,q,t).some(l=>l.role==='warn'));
});

test('subway board: the last train is marked and followed by the next day\'s first train', () => {
  const route=ohoriToHakata(at('23:55'));
  const li=route.legs.findIndex(l=>l.mode==='rail');
  assert.ok(li>=0);
  const rec=subwayRecord(data,route,li,at('23:55'));
  assert.equal(rec.last,true);
  assert.ok(rec.following.some(r=>r.last));
  const next=rec.following.find(r=>r.nextDay);
  assert.ok(next&&hhmm(next.departAt)<'07:00');
  const text=boardLines(rec,at('23:55'),QK,ko).map(l=>l.text).join('\n');
  assert.match(text,/막차/);
});

test('past midnight within the countdown range no "tomorrow" is added; further away it is', () => {
  const rec={kind:'scheduled',mode:'rail',recommended:{departAt:at('00:01','2026-12-10')},following:[{departAt:at('00:01','2026-12-10'),recommended:true}]};
  assert.equal(boardLines(rec,at('23:40'),QK,ko)[0].text,'21분 후 출발 예정 · 00:01');
  const far={kind:'scheduled',mode:'rail',recommended:{departAt:at('05:30','2026-12-10')},following:[]};
  assert.equal(boardLines(far,at('23:40'),QK,ko)[0].text,'내일 05:30 출발 예정');
  // The initial line (before tracking starts, other route cards) uses the same 24-hour clock.
  assert.equal(scheduled({departAt:new Date(at('16:26')).toISOString()},QK,at('16:00')),'16:26 출발 예정');
});

test('countdown: whole minutes left (floor), under a minute, passed; far-off times show the clock only', () => {
  assert.equal(countdown(at('16:05'),at('16:00')-1000,ko),'5분 후 출발 예정');
  assert.equal(countdown(at('16:05'),at('16:00')+30000,ko),'4분 후 출발 예정');
  assert.equal(countdown(at('16:05'),at('16:04')+30000,ko),'1분 이내 출발 예정');
  assert.equal(countdown(at('16:05'),at('16:06'),ko),ko('timeReached'));
  assert.equal(countdown(at('18:00'),at('16:00'),ko),'');
  assert.equal(countdown(at('16:05'),at('16:00'),ja,true),'5分後');
  assert.equal(countdown(NaN,at('16:00'),ko),'');
});

test('shuttle: listed hours give the official times with countdown; interval hours give spacing only, never a time', () => {
  // 06:20 at the international terminal: listed departures (目安).
  let b=shuttleBoard('international',at('06:20'));
  assert.equal(b.interval,false);assert.deepEqual(b.departures.map(d=>hhmm(d.departAt)),['06:24','06:30','06:36']);
  // 06:50: only two listed buses are left before 7:00, then the 5–6 min spacing (no times) is announced.
  b=shuttleBoard('international',at('06:50'));
  assert.deepEqual(b.departures.map(d=>hhmm(d.departAt)),['06:53','06:58']);
  assert.equal(b.intervalFrom,at('07:00'));
  // 10:00: only the spacing is published.
  b=shuttleBoard('international',at('10:00'));
  assert.equal(b.interval,true);assert.deepEqual(b.headwayS,[300,360]);assert.ok(!('departures' in b));
  // After the last bus: tomorrow's first buses.
  b=shuttleBoard('domestic',at('23:50'));
  assert.equal(b.nextDay,true);assert.ok(b.departures[0].departAt>at('23:50'));
  b=shuttleBoard('international',at('22:00'));
  assert.ok(b.departures.length>0&&b.departures.every(d=>d.departAt>=at('22:00')));
});

test('shuttle record: interval hours are a headway estimate with no countdown and no "soon"', () => {
  const leg={mode:'shuttle',from:'international',board:'国際線',alight:'国内線',departAt:new Date(at('10:06')).toISOString(),arriveAt:new Date(at('10:16')).toISOString()};
  const route={legs:[leg]};
  const rec=shuttleRecord(route,0,at('10:00'));
  assert.equal(rec.kind,'headway_estimate');
  const lines=boardLines(rec,at('10:00'),QK,ko).map(l=>l.text);
  assert.equal(lines[0],'공식 배차 간격 약 5~6분');
  // 9.1 (spec 6-3): the free fare is part of the shuttle line.
  assert.equal(lines[1],'예상 대기 0~6분 · 예상 탑승 약 10분 · 무료');
  assert.ok(lines.every(x=>!/분 후|곧|まもなく|soon/.test(x)));
  // Listed hours: official time with a countdown and the basis note.
  const late={...leg,departAt:new Date(at('21:20')).toISOString(),arriveAt:new Date(at('21:30')).toISOString()};
  const r2=shuttleRecord({legs:[late]},0,at('21:12'));
  assert.equal(r2.kind,'scheduled');
  const l2=boardLines(r2,at('21:12'),QK,ko);
  assert.match(l2[0].text,/^\d+분 후 출발 예정 · \d\d:\d\d$/);
  assert.equal(l2.at(-1).text,ko('shuttleBasisShort'));
});

test('kinds: scheduled, provider and unavailable records never claim to be live', () => {
  assert.deepEqual(KINDS,['realtime','provider_estimate','scheduled','headway_estimate','unavailable']);
  assert.equal(arrivalRecord({kind:'bogus'}).kind,'unavailable');
  assert.deepEqual(boardLines(arrivalRecord({}),at('10:00'),QK,ko).map(l=>l.text),[ko('arrivalUnavailable')]);
  const g={mode:'bus',label:'419(논산)',board:'논산역',alight:'탑정호',departAt:new Date(at('10:30')).toISOString(),arriveAt:new Date(at('11:00')).toISOString()};
  const p=providerRecord(g);assert.equal(p.kind,'provider_estimate');
  const lines=boardLines(p,at('10:20'),{lang:'ko',region:'nonsan'},ko).map(l=>l.text);
  assert.ok(lines.every(x=>!/실시간|곧 도착/.test(x)));
  assert.equal(lines.at(-1),ko('providerBasis'));
});

test('TAGO live record: only fresh, non-negative predictions; otherwise null (falls back to the schedule)', () => {
  const leg={label:'419',board:'논산역',alight:'탑정호'};
  const now=at('10:00');
  const fresh={ok:true,queriedAt:new Date(now-30000).toISOString(),arrivals:[{seconds:400,remainingStops:'3'},{seconds:1500,remainingStops:9}]};
  const rec=liveRecord(leg,fresh,now);
  assert.equal(rec.kind,'realtime');assert.equal(rec.remainingStops,3);
  const lines=boardLines(rec,now,{lang:'ko',region:'nonsan'},ko).map(l=>l.text);
  assert.equal(lines[0],'6분 후 도착 · 3개 정류장 전');
  assert.match(lines.at(-1),/^실시간 정보 · 09:59 갱신$/);
  assert.equal(liveRecord(leg,{...fresh,queriedAt:new Date(now-(LIVE_MAX_AGE_S+1)*1000).toISOString()},now),null);
  assert.equal(liveRecord(leg,{ok:true,queriedAt:fresh.queriedAt,arrivals:[]},now),null);
  assert.equal(liveRecord(leg,{ok:false,reason:'no_match'},now),null);
  assert.equal(liveRecord(leg,{ok:true,queriedAt:new Date(now-120000).toISOString(),arrivals:[{seconds:60}]},now),null,'prediction already passed');
  assert.equal(liveRecord(leg,{ok:true,queriedAt:fresh.queriedAt,arrivals:[{seconds:-5}]},now),null);
});

test('307 type mismatch: TAGO order with the boarding stop after every alighting stop is reported, not guessed', () => {
  // Evidence returned by travel-route for 307 (디지털프라자 → 논산역, 2026-12-09): boarding order 51, alighting 19 / 39.
  assert.equal(orderReversed([{routeId:'TSB290000072',board:[{order:51}],alight:[{order:19},{order:39}]}]),true);
  // 201: boarding at 1 or 71, alighting at 42 — a valid order exists.
  assert.equal(orderReversed([{routeId:'x',board:[{order:1},{order:71}],alight:[{order:42}]}]),false);
  assert.equal(orderReversed([{routeId:'y',board:[],alight:[{order:3}]}]),false,'missing stop is not "reversed"');
  assert.equal(orderReversed(null),false);
  for(const t of [ko,ja,en])assert.ok(t('stopOrderReversed')!=='stopOrderReversed'&&t('liveNoMatch')!=='liveNoMatch');
});

// Minimal DOM for trackArrivals: enough to render lines, count timers and requests.
function fakeDom(){
  const listeners=[];
  class El{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.textContent='';this.className='';}
    replaceChildren(...c){this.children=c;} append(...c){this.children.push(...c);} closest(){return null;}
    dispatchEvent(){} get text(){return this.children.map(c=>c.textContent).join('\n');}}
  globalThis.document={hidden:false,createElement:tag=>new El(tag),
    addEventListener:(type,fn,opt)=>{listeners.push(fn);opt?.signal?.addEventListener('abort',()=>listeners.splice(listeners.indexOf(fn),1));}};
  return {El,listeners};
}

test('trackArrivals: no network in Fukuoka, countdown repaints from the clock, stop() clears every timer', async t => {
  const {El,listeners}=fakeDom();
  t.mock.timers.enable({apis:['setTimeout','Date'],now:at('10:00')});
  let calls=0;globalThis.window={MUSUBU_ACCOUNT:{db:{functions:{invoke:async()=>{calls++;return {data:{}};}}}}};
  // The route planned at 21:12 boards the official 21:17 bus (a listed time).
  const leg={mode:'shuttle',from:'international',board:'国際線',alight:'国内線',departAt:new Date(at('21:17')).toISOString(),arriveAt:new Date(at('21:27')).toISOString()};
  const el=new El('div');
  t.mock.timers.setTime(at('21:12'));
  const stop=trackArrivals([{leg,element:el,route:{legs:[leg]},legIndex:0}],{lang:'ko',region:'fukuoka',mode:'transit'},new Map());
  await Promise.resolve();
  assert.equal(el.dataset.kind,'scheduled');assert.equal(el.dataset.live,'false');
  assert.equal(el.children[0].textContent,'5분 후 출발 예정 · 21:17');
  t.mock.timers.tick(60000);
  assert.equal(el.children[0].textContent,'4분 후 출발 예정 · 21:17');
  assert.equal(calls,0,'Fukuoka never calls a service for the board');
  assert.equal(listeners.length,1);
  stop();
  assert.equal(listeners.length,0,'visibility listener removed');
  const before=el.children[0].textContent;t.mock.timers.tick(600000);
  assert.equal(el.children[0].textContent,before,'no repaint after stop');
  delete globalThis.window;delete globalThis.document;
});

test('trackArrivals: a TAGO no_match is asked once per page, never again on the 90 s refresh', async t => {
  const {El}=fakeDom();
  t.mock.timers.enable({apis:['setTimeout','Date'],now:at('10:00')});
  let calls=0;globalThis.window={MUSUBU_ACCOUNT:{db:{functions:{invoke:async()=>{calls++;return {data:{ok:false,reason:'no_match'}};}}}}};
  const leg={mode:'bus',label:'307(논산)',boardPoint:{lat:36.2,lng:127.1},alightPoint:{lat:36.21,lng:127.11},stops:12,board:'디지털프라자',alight:'논산역',
    departAt:new Date(at('10:20')).toISOString(),arriveAt:new Date(at('10:45')).toISOString()};
  const el=new El('div'),cache=new Map(),q={lang:'ko',region:'nonsan',mode:'transit'};
  const stop=trackArrivals([{leg,element:el}],q,cache);
  for(let i=0;i<5;i++)await Promise.resolve();
  assert.equal(calls,1);
  t.mock.timers.tick(90000*3);for(let i=0;i<5;i++)await Promise.resolve();
  assert.equal(calls,1,'not requested again');
  assert.equal(el.dataset.kind,'provider_estimate');
  assert.ok(el.text.includes(ko('liveNoMatch')));
  stop();
  // A second tracker on the same page (route re-opened) reuses the cached answer.
  const stop2=trackArrivals([{leg,element:new El('div')}],q,cache);for(let i=0;i<5;i++)await Promise.resolve();
  assert.equal(calls,1);stop2();
  delete globalThis.window;delete globalThis.document;
});

test('trackArrivals: a hidden page makes no TAGO request; coming back repaints and refreshes once', async t => {
  const {El,listeners}=fakeDom();
  t.mock.timers.enable({apis:['setTimeout','Date'],now:at('10:00')});
  let calls=0;globalThis.window={MUSUBU_ACCOUNT:{db:{functions:{invoke:async()=>{calls++;return calls===1?{data:{ok:true,provider:'tago',queriedAt:new Date(Date.now()).toISOString(),arrivals:[{seconds:300,remainingStops:2}]}}:{error:new Error('offline')};}}}}};
  const leg={mode:'bus',label:'419(논산)',boardPoint:{lat:36.2,lng:127.1},alightPoint:{lat:36.21,lng:127.11},stops:25,board:'논산역',alight:'탑정호',
    departAt:new Date(at('10:05')).toISOString(),arriveAt:new Date(at('10:40')).toISOString()};
  const el=new El('div');
  const stop=trackArrivals([{leg,element:el}],{lang:'ko',region:'nonsan',mode:'transit'},new Map());
  for(let i=0;i<5;i++)await Promise.resolve();
  assert.equal(calls,1);assert.equal(el.dataset.kind,'realtime');assert.equal(el.children[0].textContent,'5분 후 도착 · 2개 정류장 전');
  document.hidden=true;t.mock.timers.tick(90000*4);for(let i=0;i<5;i++)await Promise.resolve();
  assert.equal(calls,1,'no request while hidden');
  // Six minutes later the old prediction is not shown as live any more, and the failed renewal falls back to the
  // scheduled time with a notice instead of keeping the stale countdown.
  document.hidden=false;listeners[0]();for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls,2);assert.equal(el.dataset.kind,'provider_estimate');assert.equal(el.dataset.live,'false');
  // 9단계: the notice says the failure is temporary and when it is asked again (the 90 s retry), 24-hour clock.
  assert.ok(el.text.includes(ko('liveRetry').split(' · ')[0]));assert.match(el.text,/\d{2}:\d{2}에 다시 확인/);
  stop();delete globalThis.window;delete globalThis.document;
});

test('rail card buttons outrank the generic .visit-info link colour (white text on green)',()=>{
  const css=fs.readFileSync(new URL('../routes/routes.css',import.meta.url),'utf8');
  const visit=fs.readFileSync(new URL('../visit/visit.css',import.meta.url),'utf8');
  // .visit-info a (0,1,1) is loaded after routes.css, so an equal-weight a.journey-rail-cta loses to it.
  assert.match(visit,/\.visit-info a \{color:#305b42;text-decoration:underline\}/);
  assert.match(css,/\.journey-rail-card a\.journey-rail-cta\{[^}]*color:white[^}]*text-decoration:none/);
  assert.match(css,/\.journey-rail-card a\.journey-rail-link\{[^}]*text-decoration:none/);
  assert.doesNotMatch(css,/(^|\})a\.journey-rail-(cta|link)\{/m);
  // 사용자 검수 1차: cache tag u1 (was t91).
  assert.match(visit,/routes\.css\?v=u1/);
  assert.match(fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),/visit\/visit\.css\?v=u23-tf1/);
});
