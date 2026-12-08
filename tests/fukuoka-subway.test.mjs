import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {planSubway,dayType,fare,metres,ESTIMATE,SUBWAY_SOURCES,code,relabel} from '../routes/fukuoka-subway.js';
import {subwayRoute} from '../routes/subway-route.js';
import {labels} from '../routes/labels.js';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
// Official data, converted by tools/subway/build_fukuoka_subway.py (no synthetic timetable).
const data=JSON.parse(read('routes/data/fukuoka-subway.json'));
const N=data.stations.map(s=>s.ja),idx=n=>N.indexOf(n);
const jst=iso=>Date.parse(iso);
const hhmm=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(11,19);
const P={
  hakata:{lat:33.589995,lng:130.42056},ohori:{lat:33.5862,lng:130.3764},airport:{lat:33.59732,lng:130.44818},
  tenjin:{lat:33.5911,lng:130.3990},fukudai:{lat:33.5490,lng:130.3637},
  ksu:{lat:33.6702,lng:130.4447},yufuin:{lat:33.26245,lng:131.355}
};
const plan=(a,b,when,extra={})=>planSubway(data,{origin:P[a],destination:P[b],departAt:jst(when),lang:'ja',...extra});
const rails=o=>o.legs.filter(l=>l.mode==='rail');
function departures(day,station,toward){
  const out=[];
  for(const t of data.trips[day]){
    const p=data.patterns[t[0]],tt=[t[1],t[1]];let c=t[1];for(const x of t.slice(2)){c+=x;tt.push(c);}
    const i=p.s.indexOf(idx(station));
    if(i>=0&&i<p.s.length-1&&p.s.slice(i+1).includes(idx(toward)))out.push(tt[2*i+1]);
  }
  return out.sort((a,b)=>a-b);
}
const clock=s=>[Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');

test('official data: 36 stations on 3 lines, station numbers, 6 fare zones of 2026-04-01', () => {
  assert.equal(data.stations.length,36);
  assert.deepEqual(Object.keys(data.lines),['airport','hakozaki','nanakuma']);
  assert.equal(data.lines.airport.order.length,13);assert.equal(data.lines.hakozaki.order.length,7);assert.equal(data.lines.nanakuma.order.length,18);
  assert.deepEqual(data.stations[idx('博多')].code,['K11','N18']);
  assert.deepEqual(data.stations[idx('中洲川端')].code,['K09','H01']);
  assert.equal(code(data,idx('博多'),'nanakuma'),'N18');
  assert.deepEqual(data.fares.adult,[210,260,300,340,360,380]);
  assert.deepEqual(data.fares.child,[110,130,150,170,180,190]);
  for(let a=0;a<36;a++)for(let b=0;b<36;b++)assert.equal(data.fares.zones[a][b],data.fares.zones[b][a]);
  assert.deepEqual(data.validFrom,{airport:'2026-04-01',hakozaki:'2026-04-01',nanakuma:'2026-11-21'});
  for(const s of ['timetableAirportHakozaki','timetableNanakuma','fares','shapes'])assert.match(data.sources[s].url,/^https:\/\//);
});

test('every trip runs forward in time and stays on the official station order', () => {
  for(const [day,list] of Object.entries(data.trips)){
    for(const t of list){
      const p=data.patterns[t[0]];
      assert.ok(t.slice(2).every(d=>d>=0),day);
      assert.equal(t.length,2*p.s.length);
      for(const [i,line] of p.l.entries()){
        const order=data.lines[line].order,a=order.indexOf(p.s[i]),b=order.indexOf(p.s[i+1]);
        assert.equal(Math.abs(a-b),1,day+' '+N[p.s[i]]+'→'+N[p.s[i+1]]);
      }
    }
  }
});

test('matches the official station timetables (first and last trains, Midnight Train Mon–Sat)', () => {
  // 七隈線 博多 平日 橋本方面 (official station PDF, 令和8年11月21日改正): 5:30 first, 24:30 last.
  const nk=departures('weekday','博多','橋本');
  assert.equal(clock(nk[0]),'05:30:30');assert.equal(clock(nk.at(-1)),'24:30:00');
  // Holiday: 24:30 runs on Saturdays only.
  assert.equal(clock(departures('holiday','博多','橋本').at(-1)),'24:13:00');
  assert.equal(clock(departures('saturday','博多','橋本').at(-1)),'24:30:00');
  // 空港線 博多 姪浜方面 (official station PDF, 令和8年4月1日改正).
  const kw=departures('weekday','博多','姪浜');
  assert.equal(clock(kw[0]),'05:30:00');assert.equal(clock(kw.at(-1)),'24:40:00');
  assert.equal(clock(departures('holiday','博多','姪浜').at(-1)),'24:06:00');
});

test('fastest rides equal the official route map travel times', () => {
  const fastest=(a,b)=>{let best=Infinity;for(const t of data.trips.weekday){const p=data.patterns[t[0]],tt=[t[1],t[1]];let c=t[1];for(const x of t.slice(2)){c+=x;tt.push(c);}
    const i=p.s.indexOf(idx(a)),j=p.s.indexOf(idx(b));if(i>=0&&j>i)best=Math.min(best,tt[2*j]-tt[2*i+1]);}return best/60;};
  assert.equal(fastest('福岡空港','博多'),5);assert.equal(fastest('福岡空港','天神'),11);assert.equal(fastest('天神','博多'),5);
});

test('day types: weekday, Saturday, Sunday and national holidays; cautions for New Year, Obon and unknown dates', () => {
  assert.equal(dayType(data,'2026-12-09').type,'weekday');
  assert.equal(dayType(data,'2026-12-12').type,'saturday');
  assert.equal(dayType(data,'2026-12-13').type,'holiday');
  assert.equal(dayType(data,'2026-11-23').type,'holiday');// 勤労感謝の日 (Monday)
  assert.equal(dayType(data,'2027-01-11').type,'holiday');// 成人の日
  assert.deepEqual(dayType(data,'2026-12-31').warnings,['yearEnd']);
  assert.deepEqual(dayType(data,'2027-08-14').warnings,['obon']);
  assert.ok(dayType(data,'2027-12-24').warnings.includes('holidaysUnknown'));
  assert.ok(dayType(data,'2026-11-01').warnings.includes('beforeTimetable:nanakuma'));
});

test('博多 → 大濠公園: Airport Line, official fare, departure time respected, JST times', () => {
  const r=plan('hakata','ohori','2026-12-09T10:00:00+09:00');
  assert.ok(r.ok);
  const o=r.options[0],ride=rails(o)[0];
  assert.equal(ride.board,'博多 (K11)');assert.equal(ride.alight,'大濠公園 (K06)');
  assert.equal(hhmm(ride.departAt),'10:08:00');assert.equal(ride.stops,5);
  assert.equal(o.fare,260);assert.equal(o.childFare,130);assert.equal(o.transfers,0);
  assert.ok(Date.parse(o.leaveAt)>=jst('2026-12-09T10:00:00+09:00'));
  assert.equal(o.dayType,'weekday');assert.deepEqual(o.warnings,[]);
  assert.equal(o.provider,'fukuoka-subway');assert.equal(o.timing,'schedule');
});

test('after midnight the previous service day’s Midnight Train is used; Sunday night has none', () => {
  const wed=plan('hakata','ohori','2026-12-10T00:30:00+09:00');
  assert.equal(hhmm(rails(wed.options[0])[0].departAt),'00:40:00');
  assert.equal(wed.options[0].serviceDate,'2026-12-09');
  const mon=plan('hakata','ohori','2026-12-14T00:30:00+09:00');
  assert.equal(hhmm(rails(mon.options[0])[0].departAt),'05:30:00');// first train
  assert.equal(mon.options[0].serviceDate,'2026-12-14');
});

test('a line change at 博多 adds an estimated transfer walk and one fare for the whole trip', () => {
  const r=plan('airport','fukudai','2026-12-09T10:00:00+09:00');
  const o=r.options[0],legs=o.legs.map(l=>l.role||l.mode);
  assert.deepEqual(legs,['access','rail','transfer','rail','egress']);
  assert.equal(o.transfers,1);
  const transfer=o.legs.find(l=>l.role==='transfer');
  assert.equal(transfer.estimated,true);assert.equal(transfer.durationS,ESTIMATE.transfer['博多']);assert.equal(transfer.geometry,null);
  const [a,b]=rails(o);
  assert.ok(Date.parse(b.departAt)-Date.parse(a.arriveAt)>=transfer.durationS*1000);
  assert.equal(o.fare,fare(data,idx('福岡空港'),idx('福大前')).adult);
  assert.equal(o.fare,340);
});

test('rail geometry follows the N02 track between the real platforms; walks are never straight lines', () => {
  const o=plan('airport','fukudai','2026-12-09T10:00:00+09:00').options[0];
  for(const ride of rails(o)){
    const pts=ride.geometry.map(([lng,lat])=>({lat,lng}));
    assert.ok(pts.length>10);
    const start={lat:ride.boardPoint[1],lng:ride.boardPoint[0]},end={lat:ride.alightPoint[1],lng:ride.alightPoint[0]};
    assert.ok(metres(pts[0],start)<80&&metres(pts.at(-1),end)<80);
    for(let i=1;i<pts.length;i++)assert.ok(metres(pts[i-1],pts[i])<700,'no long straight jump');
    assert.ok(ride.distanceM>=metres(start,end));
  }
  for(const walk of o.legs.filter(l=>l.mode==='walk'))assert.equal(walk.geometry,null);
});

test('options: no duplicates, none dominated, sorted by arrival', () => {
  for(const [a,b] of [['hakata','ohori'],['tenjin','hakata'],['airport','fukudai']]){
    const {options}=plan(a,b,'2026-12-09T10:00:00+09:00');
    assert.equal(new Set(options.map(o=>o.key)).size,options.length);
    for(const o of options)for(const x of options)if(x!==o)assert.ok(!(Date.parse(x.leaveAt)>=Date.parse(o.leaveAt)&&Date.parse(x.arrivalAt)<=Date.parse(o.arrivalAt)&&x.transfers<=o.transfers&&(x.leaveAt!==o.leaveAt||x.arrivalAt!==o.arrivalAt||x.transfers!==o.transfers)));
    for(let i=1;i<options.length;i++)assert.ok(Date.parse(options[i].arrivalAt)>=Date.parse(options[i-1].arrivalAt));
  }
});

test('no subway near KSU or Yufuin, invalid coordinates and very short trips are refused clearly', () => {
  assert.equal(plan('ksu','hakata','2026-12-09T10:00:00+09:00').reason,'no_subway_nearby');
  assert.equal(plan('hakata','yufuin','2026-12-09T10:00:00+09:00').reason,'no_subway_nearby');
  assert.equal(planSubway(data,{origin:{lat:NaN,lng:1},destination:P.hakata,departAt:Date.now()}).reason,'invalid');
  assert.equal(planSubway(data,{origin:{lat:200,lng:130},destination:P.hakata,departAt:Date.now()}).reason,'invalid');
  assert.equal(planSubway(data,{origin:P.hakata,destination:{lat:33.5905,lng:130.4215},departAt:jst('2026-12-09T10:00:00+09:00')}).reason,'walk_closer');
});

test('English uses the official English station and line names', () => {
  const o=plan('airport','fukudai','2026-12-09T10:00:00+09:00',{lang:'en'}).options[0];
  const [a,b]=rails(o);
  assert.equal(a.board,'Fukuoka Airport (K13)');assert.equal(a.label,'Airport Line');
  assert.equal(b.board,'Hakata (N18)');assert.equal(b.alight,'Fukuoka University (N06)');assert.equal(b.label,'Nanakuma Line');
});

test('a found route is relabelled in another language without a new search', () => {
  const ja=plan('airport','fukudai','2026-12-09T10:00:00+09:00').options[0];
  const en=relabel(data,{...ja,alternatives:[ja]},'en');
  const [a,b]=rails(en);
  assert.equal(a.board,'Fukuoka Airport (K13)');assert.equal(a.label,'Airport Line');assert.equal(b.alight,'Fukuoka University (N06)');
  assert.equal(b.headsign,'Hashimoto');assert.ok(b.stopNames.includes('Nanakuma'));
  assert.equal(en.legs.find(l=>l.role==='transfer').transferAt,'Hakata');
  assert.equal(rails(en.alternatives[0])[0].board,'Fukuoka Airport (K13)');
  assert.equal(a.departAt,rails(ja)[0].departAt);
  const back=relabel(data,en,'ko');assert.equal(rails(back)[0].board,'福岡空港 (K13)');
});

const fakeWalk=calls=>async(w)=>{calls.push(w);return {ok:true,provider:'ors',durationS:420,distanceM:520,geometry:[[w.origin.lng,w.origin.lat],[130.4,33.59],[w.destination.lng,w.destination.lat]]};};
const q={region:'fukuoka',country:'JP',mode:'transit',lang:'ja',departureTime:'2026-12-09T10:00:00+09:00',
  origin:{...P.hakata,name:'博多駅',kind:'search'},destination:{...P.ohori,id:'5a3e1d2c-0000-4000-8000-000000000001',name:'大濠公園'}};

test('subwayRoute confirms only the two walking parts of the recommended option with ORS', async () => {
  const calls=[];
  const r=await subwayRoute(q,{walk:fakeWalk(calls),load:async()=>data,gap:0});
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>c.mode==='walk'));
  assert.equal(calls[0].destination.kind,'pin');assert.equal(calls[0].destination.id,q.destination.id);
  assert.equal(calls[1].origin.kind,'pin');assert.equal(calls[1].destination,q.destination);
  const access=r.legs.find(l=>l.role==='access');
  assert.equal(access.estimated,false);assert.equal(access.confirmedBy,'ors');assert.equal(access.walkS,420);assert.equal(access.geometry.length,3);
  assert.equal(r.walkUnconfirmed,false);
});

test('an edited destination still sends the card place id the server checks, not the edited place id', async () => {
  const calls=[];
  const edited={...q,destination:{...q.destination,placeId:'Q137752767',kind:'pin',edited:true}};
  await subwayRoute(edited,{walk:fakeWalk(calls),load:async()=>data,gap:0});
  assert.equal(calls[0].destination.id,q.destination.id);
  assert.notEqual(calls[0].destination.id,'Q137752767');
});

test('an origin at the boarding station itself is not sent to ORS (zero-length walk) and the total distance is known', async () => {
  const calls=[];
  const tenjin=data.stations.find(s=>s.ja==='天神');
  const fromStation={...q,origin:{lat:tenjin.lat,lng:tenjin.lng,name:'天神駅',kind:'search'}};
  const r=await subwayRoute(fromStation,{walk:fakeWalk(calls),load:async()=>data,gap:0});
  assert.equal(calls.length,1);
  assert.equal(calls[0].origin.kind,'pin');
  const access=r.legs.find(l=>l.role==='access');
  assert.equal(access.estimated,false);assert.equal(access.distanceM,0);assert.equal(access.geometry,null);
  assert.equal(r.walkUnconfirmed,false);
  assert.ok(Number.isFinite(r.distanceM));
});

test('if a confirmed walk changes the best station, that station is confirmed too (at most four walks)', async () => {
  const calls=[];
  // The first walk to 博多 station is reported as very long, so another boarding station becomes best.
  const walk=async w=>{calls.push(w);const far=calls.length===1;return {ok:true,provider:'ors',durationS:far?2400:400,distanceM:far?3000:500,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]};};
  const r=await subwayRoute(q,{walk,load:async()=>data,gap:0});
  assert.ok(calls.length>2&&calls.length<=4);
  const access=r.legs.find(l=>l.role==='access');
  assert.notEqual(access.station,data.stations.findIndex(s=>s.ja==='博多'));
  assert.equal(access.estimated,false);
  assert.ok(Number.isFinite(r.distanceM));
});

test('walking requests are spaced so the per-visitor one-per-second limit is respected', async () => {
  const starts=[];
  await subwayRoute(q,{walk:async w=>{starts.push(Date.now());return {ok:true,provider:'ors',durationS:300,distanceM:300,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]};},load:async()=>data,gap:150});
  assert.equal(starts.length,2);assert.ok(starts[1]-starts[0]>=140);
});

test('when ORS is unavailable the walking parts stay estimates without a line', async () => {
  const r=await subwayRoute(q,{walk:async()=>({ok:false,reason:'quota'}),load:async()=>data,gap:0});
  assert.ok(r.ok);assert.equal(r.walkUnconfirmed,true);
  assert.ok(r.legs.filter(l=>l.mode==='walk').every(l=>l.geometry===null&&l.estimated));
});

test('Fukuoka transit never calls the travel-route provider for transit (NAVITIME stays at 0 calls)', async () => {
  const {calculateRoute}=await import('../routes/service.js');
  const bodies=[];
  const account={ensure:async()=>{},db:{functions:{invoke:async(name,{body})=>{bodies.push(body);
    return {data:{ok:true,provider:'ors',durationS:300,distanceM:400,geometry:[[body.origin.lng,body.origin.lat],[body.destination.lng,body.destination.lat]]}};}}}};
  globalThis.fetch=async()=>({ok:true,json:async()=>data});
  const r=await calculateRoute(q,{account});
  assert.equal(r.provider,'fukuoka-subway');assert.ok(r.ok);
  assert.ok(bodies.length<=2);assert.ok(bodies.every(b=>b.mode==='walk'));
  assert.ok(r.externalLinks.some(l=>l.label==='JR九州')&&r.externalLinks.some(l=>l.label==='西鉄時刻表')&&r.externalLinks.some(l=>l.label==='Google Maps'));
  // A trip far from the subway: no provider call at all, external links remain.
  bodies.length=0;
  const far=await calculateRoute({...q,origin:{...P.ksu,kind:'search'}},{account});
  assert.equal(far.ok,false);assert.equal(far.reason,'subway_none');assert.equal(bodies.length,0);
  assert.ok(far.externalLinks.length>=4);
});

test('required notices and new labels exist in Korean, Japanese and English', () => {
  const ko=labels('ko');
  assert.equal(ko('subwayBasis'),'후쿠오카시 지하철 공식 시간표 기반');
  assert.equal(ko('subwayNoLive'),'실시간 운행정보는 반영되지 않습니다.');
  assert.equal(ko('subwayScope'),'JR·시내버스 등 일부 교통수단은 검색 범위에 포함되지 않습니다.');
  assert.equal(ko('subwayExternal'),'전체 대중교통 경로는 외부 길찾기에서 확인할 수 있습니다.');
  const keys=['subwayBasis','subwayNoLive','subwayScope','subwayExternal','subwayEstimate','subwayTimetable','day_weekday','day_saturday','day_holiday',
    'warn_yearEnd','warn_obon','warn_holidaysUnknown','warn_beforeTimetable','subwayFare','childFare','rideTime','waitTime','stationTime','transferWalk',
    'walkUnconfirmed','walkFaster','throughTrain','subway_none','subway_walk','subway_no_route'];
  for(const lang of ['ko','ja','en'])for(const k of keys)assert.notEqual(labels(lang)(k),k,lang+' '+k);
});

test('attribution names every official source and the N02 edit note', () => {
  const text=SUBWAY_SOURCES.map(s=>s.label).join(' ');
  assert.match(text,/福岡市交通局/);assert.match(text,/BODIK/);assert.match(text,/国土数値情報/);assert.match(text,/加工/);
  const planner=read('routes/interface.js');
  assert.match(planner,/r\.provider==='fukuoka-subway'/);
  assert.match(planner,/subway_none/);
});

test('the summary walk total counts walking only; estimated in-station time is listed separately', async () => {
  const {routeInfo}=await import('../routes/summary.js');
  const {labels:lab}=await import('../routes/labels.js');
  const r=await subwayRoute(q,{walk:fakeWalk([]),load:async()=>data,gap:0});
  const walkS=r.legs.filter(l=>l.mode==='walk').reduce((a,l)=>a+(Number.isFinite(l.walkS)?l.walkS:l.durationS),0);
  const withStation=r.legs.filter(l=>l.mode==='walk').reduce((a,l)=>a+l.durationS,0);
  assert.ok(withStation>walkS);
  const cost=routeInfo(r,q,lab('ko')).cost;
  assert.match(cost,new RegExp('도보 '+Math.ceil(walkS/60)+'분'));
});
