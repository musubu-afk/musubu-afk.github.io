// 2차 집중 프로젝트 C-2: own bus engine over the official 今宿姪浜線 GTFS (CC BY 4.0) and its link with the subway.
// Expected times below are cells of the city's timetable flyer (2025-04-01 dia), read independently of the GTFS.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planBus,serviceRuns,connections,busFare,busDepartures,interchanges,stopsNear,busGtfsOn,BUS_GTFS_DEFAULT} from '../routes/bus-gtfs.js';
import {planBusSubway} from '../routes/bus-route.js';
import {relabel,fare as subwayFare} from '../routes/fukuoka-subway.js';

const bus=JSON.parse(readFileSync(new URL('../routes/data/fukuoka-bus-gtfs.json',import.meta.url),'utf8'));
const sub=JSON.parse(readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const stop=id=>bus.stops.find(s=>s.id===id);
const at=(s)=>Date.parse(s+'+09:00');
const hm=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(11,16);
const rides=o=>o.legs.filter(l=>l.mode==='bus'||l.mode==='rail');

test('provenance: official feed, licence, checksum, validity; nothing dropped or filled',()=>{
  const f=bus.feeds[0];
  assert.equal(f.licence,'CC BY 4.0');assert.equal(f.publisher,'福岡市');assert.match(f.sha256,/^[0-9a-f]{64}$/);
  assert.equal(f.validFrom,'20250401');assert.equal(f.validTo,'20270331');
  assert.deepEqual(bus.problems,[]);
  for(const t of bus.trips){for(const [,a,d] of t.st){assert.ok(Number.isFinite(a)&&Number.isFinite(d));}
    for(let k=1;k<t.st.length;k++)assert.ok(t.st[k][1]>=t.st[k-1][2],t.id+' times go forward');}
  assert.equal(bus.trips.reduce((n,t)=>n+t.st.length,0),658);
});

test('timetable cells match the official flyer (weekday and 土日祝)',()=>{
  const dep=(trip,name)=>{const t=bus.trips.find(x=>x.id===trip);const s=t.st.find(x=>bus.stops[x[0]].name.ja===name);return s&&new Date(s[2]*1000).toISOString().slice(11,16);};
  assert.equal(dep('WD_O02','今宿駅'),'07:53');assert.equal(dep('WD_O03','小戸公園'),'09:44');assert.equal(dep('WD_O09','姪の浜'),'19:03');
  assert.equal(dep('WD_I01','今宿駅'),'07:23');assert.equal(dep('WD_I09','今宿野外活動センター'),'19:44');
  assert.equal(dep('HD_O01','今宿野外活動センター'),'08:15');assert.equal(dep('HD_I05','姪浜駅北口'),'14:00');assert.equal(dep('HD_I05','小戸公園'),'14:08');
});

test('calendar: weekdays, weekends, public holidays and 年末年始 from the feed itself; outside the feed → no answer',()=>{
  const wd=bus.services.weekday,hd=bus.services.holiday;
  assert.ok(serviceRuns(wd,'2026-12-10')&&!serviceRuns(hd,'2026-12-10'),'Thursday');
  assert.ok(serviceRuns(hd,'2026-12-12')&&!serviceRuns(wd,'2026-12-12'),'Saturday');
  for(const d of ['2026-12-30','2026-12-31','2027-01-01'])assert.ok(serviceRuns(hd,d)&&!serviceRuns(wd,d),d+' runs the 土日祝 dia (flyer: 12/30–1/3)');
  assert.ok(serviceRuns(hd,'2027-01-11')&&!serviceRuns(wd,'2027-01-11'),'成人の日');
  assert.ok(connections(bus,'2026-12-10').length>connections(bus,'2026-12-12').length);
  assert.equal(planBus(bus,{origin:stop('S09_out'),destination:stop('S20'),departAt:at('2027-04-01T09:00:00')}).reason,'outside_feed');
});

test('bus only: earliest published bus, the nearest boarding point, the right direction',()=>{
  const r=planBus(bus,{origin:stop('S09_out'),destination:stop('S20'),departAt:at('2026-12-10T09:00:00')});
  assert.ok(r.ok);const [o]=r.options,[b]=rides(o);
  assert.equal(b.board,'今宿駅');assert.equal(b.alight,'姪浜駅北口');assert.equal(hm(b.departAt),'09:30');assert.equal(hm(b.arriveAt),'09:51');
  assert.equal(r.options[1]&&hm(rides(r.options[1])[0].departAt),'10:57');
  assert.ok(r.options.every(x=>rides(x).length===1),'no riding away and back');
  // The other way round uses the inbound trips (姪浜駅北口 08:24 → 今宿駅 08:51).
  const back=planBus(bus,{origin:stop('S20'),destination:stop('S09_in'),departAt:at('2026-12-10T08:00:00')});
  const rb=rides(back.options[0])[0];assert.equal(hm(rb.departAt),'08:24');assert.equal(hm(rb.arriveAt),'08:51');
  assert.equal(bus.trips.find(t=>t.id===rb.trip).dir,0);
});

test('late evening: the next service day, never a filled-in time',()=>{
  const r=planBus(bus,{origin:stop('S09_out'),destination:stop('S20'),departAt:at('2026-12-10T20:30:00')});
  assert.ok(r.ok);assert.equal(r.options[0].nextDay,true);assert.equal(r.options[0].serviceDate,'2026-12-11');
  assert.equal(hm(rides(r.options[0])[0].departAt),'07:53','07:22 bus ends at 今宿駅, so 07:53 is the first to 姪浜');
});

test('the bus line is cut from the published shape — never a straight line between stops',()=>{
  const r=planBus(bus,{origin:stop('S01'),destination:stop('S20'),departAt:at('2026-12-12T08:00:00')});
  const b=rides(r.options[0])[0],shape=bus.shapes[bus.trips.find(t=>t.id===b.trip).shape];
  assert.ok(b.geometry.length>20);
  const keys=new Set(shape.map(p=>p.join(',')));assert.ok(b.geometry.every(p=>keys.has(p.join(','))),'every point is a published shape point');
  assert.ok(b.distanceM>8000&&b.distanceM<14000);
});

test('fares: zones from the feed, adult and child, unknown → null (never ¥0)',()=>{
  const t=bus.trips.find(x=>x.id==='WD_O02'),ix=name=>t.st.findIndex(s=>bus.stops[s[0]].name.ja===name);
  assert.deepEqual(busFare(bus,t,ix('今宿駅'),ix('姪浜駅北口')),{adult:260,child:160});
  assert.deepEqual(busFare(bus,t,ix('今宿野外活動センター'),ix('姪浜駅北口')),{adult:360,child:210});
  assert.deepEqual(busFare(bus,t,ix('小戸公園'),ix('姪浜駅北口')),{adult:160,child:110});
  const broken={...bus,stops:bus.stops.map(s=>({...s,zone:'Z9'}))};
  assert.deepEqual(busFare(broken,t,0,3),{adult:null,child:null});
});

test('bus → subway at 姪浜 (110 m), fares added, walks marked as estimates',()=>{
  assert.deepEqual(interchanges(bus,sub).map(x=>[bus.stops[x.stop].name.ja,sub.stations[x.station].ja]),[['姪浜駅北口','姪浜']]);
  const tenjin={lat:33.59132167,lng:130.39850167};
  const r=planBusSubway(bus,sub,{origin:stop('S09_out'),destination:tenjin,departAt:at('2026-12-10T09:00:00')});
  assert.ok(r.ok);const o=r.options[0],[b,s]=rides(o);
  assert.equal(b.mode,'bus');assert.equal(hm(b.departAt),'09:30');assert.equal(s.mode,'rail');
  assert.ok(Date.parse(s.departAt)>=Date.parse(b.arriveAt)+2*60e3,'time to walk to the platform');
  const meino=sub.stations.findIndex(x=>x.ja==='姪浜'),tj=sub.stations.findIndex(x=>x.ja==='天神');
  assert.equal(o.fare,260+subwayFare(sub,meino,tj).adult);assert.equal(o.childFare,160+subwayFare(sub,meino,tj).child);
  assert.equal(o.live,false);assert.ok(o.legs.filter(l=>l.mode==='walk').every(l=>l.estimated));
});

test('subway → bus on a Saturday: the 14:00 bus from 姪浜駅北口 to 小戸公園',()=>{
  const r=planBusSubway(bus,sub,{origin:{lat:33.589995,lng:130.42056},destination:stop('S16_out'),departAt:at('2026-12-12T13:00:00')});
  const [s,b]=rides(r.options[0]);assert.equal(s.mode,'rail');assert.equal(b.mode,'bus');
  assert.equal(hm(b.departAt),'14:00');assert.equal(hm(b.arriveAt),'14:08');
});

test('no stop near either end → no bus answer; departures list; English relabel; flag off by default',()=>{
  assert.equal(planBusSubway(bus,sub,{origin:{lat:33.59132167,lng:130.39850167},destination:{lat:33.589995,lng:130.42056},departAt:at('2026-12-10T09:00:00')}).reason,'no_bus_nearby');
  assert.deepEqual(stopsNear(bus,{lat:33.5862,lng:130.3765}),[]);
  const list=busDepartures(bus,{date:'2026-12-10',boardStop:'S09_out',alightStop:'S20',fromS:9*3600,count:3});
  assert.deepEqual(list.map(d=>hm(new Date(d.departAt).toISOString())),['09:30','10:57','12:24']);
  const r=planBus(bus,{origin:stop('S09_out'),destination:stop('S20'),departAt:at('2026-12-10T09:00:00')});
  const en=relabel(sub,r.options[0],'en'),b=rides(en)[0];assert.equal(b.board,'Imajuku-eki');assert.match(b.label,/Imajuku/);
  assert.equal(BUS_GTFS_DEFAULT,false);assert.equal(busGtfsOn(''),false);assert.equal(busGtfsOn('?busgtfs=1'),true);
});
