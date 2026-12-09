// 7.1: one time base for total/arrival, whole-trip transfers, official names, map markers, current external links.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {subwayRoute} from '../routes/subway-route.js';
import {journeyTimes,tripTransfers,transferText,routeInfo,routeBadges,transitTravelSeconds} from '../routes/summary.js';
import {SUBWAY_STATIONS,subwayStation,subwayLines,localizeSubway,rideName,railLine,railStation,railReading} from '../routes/transit-names.js';
import {routePins,mapPins} from '../routes/route-map-style.js';
import {externalLinks} from '../routes/service.js';
import {railParts} from '../routes/rail-hint.js';
import {labels} from '../routes/labels.js';
import {landmarks} from '../routes/landmarks.js';

const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const at=s=>'2026-12-09T'+s+':00+09:00';
const INTL=landmarks.find(l=>l.id==='lm-fukuoka-airport-international');
const intl={lat:INTL.lat,lng:INTL.lng,id:INTL.id,name:'국제선',kind:'search'};
const nest={lat:33.591597,lng:130.415971,id:'5a3e1d2c-0000-4000-8000-000000000002',name:'Nest'};
const hakata={lat:33.589995,lng:130.42056,name:'博多駅',kind:'search'};
const ohori={lat:33.5856,lng:130.3763,name:'大濠公園',kind:'search'};
const walk=async w=>({ok:true,provider:'ors',durationS:300,distanceM:350,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]});
const opts={walk,load:async()=>data,gap:0};
const q=(origin,destination,time,lang='ko')=>({origin,destination,departureTime:at(time),lang,mode:'transit',region:'fukuoka',country:'JP'});
const t=labels('ko');
const clock=s=>new Date(Date.parse(s)+9*3600e3).toISOString().slice(11,16);

test('total and arrival share one base; moving + waiting add up to the total shown', async () => {
  for(const [o,d,time] of [[hakata,ohori,'10:41'],[intl,nest,'10:41'],[hakata,intl,'21:05']]){
    const r=await subwayRoute(q(o,d,time),opts);assert.equal(r.ok,true);
    const x=journeyTimes(r);assert.ok(x,'times known');
    assert.equal(x.arriveAt,new Date(Date.parse(r.arrivalAt)).toISOString());
    assert.equal(x.totalMin,Math.floor(Date.parse(x.arriveAt)/60000)-Math.floor(Date.parse(x.leaveAt)/60000));
    assert.equal(x.moveMin+x.waitMin,x.totalMin);
    assert.ok(x.waitMin>=0&&x.moveS===transitTravelSeconds(r.legs));
    // The card counts from the search time (fixed clock: the search moment), so the total adds the wait before leaving.
    const now=Date.parse(at(time)),y=journeyTimes(r,q(o,d,time),now);
    assert.equal(y.totalMin,y.preWaitMin+y.routeMin);assert.equal(y.routeMin,x.totalMin);
    const info=routeInfo({...r,travelDurationS:transitTravelSeconds(r.legs)},q(o,d,time),t,now);
    assert.equal(info.time,'총 '+(y.totalMin<60?y.totalMin+'분':Math.floor(y.totalMin/60)+'시간'+(y.totalMin%60?' '+y.totalMin%60+'분':'')));
    assert.doesNotMatch([info.time,info.distance,info.cost,info.routeText].join(" "),/undefined|null|NaN|—/);
  }
});

test('shuttle: interval hours keep the search time (wait up to 6 min); listed departures start at the bus time', async () => {
  const day=await subwayRoute(q(intl,nest,'10:41'),opts);
  assert.equal(day.legs[0].interval,true);assert.equal(clock(day.leaveAt),'10:41');
  assert.ok(Date.parse(day.legs[0].departAt)-Date.parse(day.leaveAt)<=360e3);
  const late=await subwayRoute(q(intl,nest,'20:00'),opts);
  assert.equal(late.legs[0].interval,false);assert.equal(late.leaveAt,new Date(Date.parse(late.legs[0].departAt)).toISOString());
  assert.equal(late.durationS,(Date.parse(late.arrivalAt)-Date.parse(late.leaveAt))/1000);
  // After the last bus: tomorrow's first bus, and the total is the trip itself, not the night.
  const night=await subwayRoute(q(intl,nest,'23:55'),opts);
  assert.equal(night.legs[0].nextDay,true);assert.ok(journeyTimes(night).totalS<3*3600);
  assert.ok(Date.parse(night.leaveAt)>Date.parse(at('23:55')));
});

test('transfers: the whole trip counts the shuttle; walking is not a transfer; engine value unchanged', async () => {
  const r=await subwayRoute(q(intl,nest,'10:41'),opts);
  assert.equal(r.transfers,0);assert.equal(tripTransfers(r),1);
  assert.equal(transferText(r,t),'환승 1회 (무료 셔틀버스 → 지하철)');
  const plain=await subwayRoute(q(hakata,ohori,'10:41'),opts);
  assert.equal(tripTransfers(plain),plain.transfers);assert.equal(transferText(plain,t),'환승 '+plain.transfers+'회');
  assert.equal(tripTransfers({walkOnly:true,legs:[{mode:'walk'}]}),null);
});

test('times unknown: no invented total (average routes, missing times, inconsistent data)', () => {
  assert.equal(journeyTimes({timing:'average',legs:[{mode:'rail',durationS:600}]}),null);
  assert.equal(journeyTimes({legs:[{mode:'walk',durationS:60},{mode:'bus',durationS:600}]}),null);
  assert.equal(journeyTimes({legs:[{mode:'bus',durationS:3600,departAt:at('10:00'),arriveAt:at('10:20')}]}),null);
  const g=journeyTimes({legs:[{mode:'walk',durationS:300},{mode:'bus',durationS:1200,departAt:at('10:10'),arriveAt:at('10:30')},{mode:'walk',durationS:120}]});
  assert.equal(clock(g.leaveAt),'10:05');assert.equal(clock(g.arriveAt),'10:32');assert.equal(g.totalMin,27);assert.equal(g.waitMin,0);
});

test('official names: subway stations match the timetable data; Korean with Japanese, Japanese official names', () => {
  assert.deepEqual(SUBWAY_STATIONS.map(s=>s.ja),data.stations.map(s=>s.ja));
  assert.equal(subwayStation('祇園','ko'),'기온역(祇園駅)');assert.equal(subwayStation('祇園','ja'),'祇園駅');
  assert.equal(subwayStation('福岡空港','ko'),'후쿠오카 공항역(福岡空港駅)');
  assert.equal(subwayLines(['airport'],'ko'),'지하철 공항선(空港線)');assert.equal(subwayLines(['airport'],'ja'),'地下鉄空港線');
  assert.equal(railLine('鹿児島線','ko'),'가고시마본선(鹿児島本線)');assert.equal(railLine('鹿児島線','ja'),'鹿児島本線');
  assert.equal(railStation({operator:'JR九州',name:'博多'},'ko'),'하카타역(博多駅)');
  // No published Korean name (9단계): a Korean reading with the Japanese name, marked * (explained as not official).
  assert.equal(railStation({operator:'JR九州',name:'九産大前'},'ko'),'규산다이마에역(九産大前駅)*');
  assert.equal(railStation({operator:'JR九州',name:'九産大前'},'ja'),'九産大前駅');assert.equal(railReading({operator:'JR九州',name:'九産大前'}),true);
  assert.equal(railReading({operator:'JR九州',name:'博多'}),false);
  assert.equal(rideName({mode:'shuttle',from:'international'},'ko',t),'무료 셔틀버스 (국제선 → 국내선)');
  assert.equal(rideName({mode:'shuttle',from:'domestic'},'ja',labels('ja')),'無料連絡バス (国内線 → 国際線)');
});

test('language: a Korean search relabelled for ko and ja keeps times and has no undefined/null text', async () => {
  const r=await subwayRoute(q(intl,nest,'10:41'),opts);
  for(const lang of ['ko','ja']){
    const x=localizeSubway(r,lang),rail=x.legs.find(l=>l.mode==='rail');
    assert.match(rail.board,lang==='ko'?/^후쿠오카 공항역\(福岡空港駅\) K13$/:/^福岡空港駅 K13$/);
    assert.match(rail.label,lang==='ko'?/^지하철 공항선\(空港線\)/:/^地下鉄空港線/);
    assert.equal(x.arrivalAt,r.arrivalAt);
    const info=routeInfo({...x,travelDurationS:transitTravelSeconds(x.legs)},q(intl,nest,'10:41',lang),labels(lang));
    assert.doesNotMatch(info.routeText+info.cost+info.time,/undefined|null|NaN/);
    assert.match(info.routeText,lang==='ko'?/^무료 셔틀버스 \(국제선 → 국내선\) → 도보 → 지하철 공항선\(空港線\) → 도보$/:/^無料連絡バス/);
  }
});

test('markers: start and shuttle stop at the same point become one numbered marker; coordinates unchanged', async () => {
  const query=q(intl,nest,'10:41'),r=await subwayRoute(query,opts);
  const raw=routePins(query,r,t),pins=mapPins(query,raw,{t});
  assert.ok(pins.length<raw.length);
  // 9.1 (spec 7-2): the map label is one short word; the merged steps stay in the marker's full description.
  assert.equal(pins[0].label,'① 출발');
  assert.match(pins[0].full,/^출발 \/ 탑승 · 무료 셔틀버스.* · /);
  assert.equal(pins[0].point,query.origin);
  assert.match(pins.at(-1).label,/도착$/);assert.equal(pins.at(-1).point,query.destination);
  for(const p of pins)assert.ok(raw.some(x=>x.point===p.point),'a drawn marker is one of the real pins');
  // Car and walk routes keep their two pins without numbers.
  const car={...query,mode:'car'};assert.deepEqual(mapPins(car,routePins(car,{legs:[]},t)).map(p=>p.label),['출발','도착']);
});

test('one route: no comparison badges; unknown distance is never shown as "—" or ranked', () => {
  const a={durationS:600,distanceM:null,legs:[]};
  assert.deepEqual(routeBadges([a],0,t),['추천 경로']);
  assert.deepEqual(routeBadges([{...a,rankS:600,rankTransfers:0},{...a,rankS:900,rankTransfers:1}],0,t),['추천 경로','최단 시간','최소 환승']);
  assert.equal(routeInfo(a,{mode:'walk',lang:'ko',country:'JP'},t).distance,'');
});

test('external links come from the current trip: a changed destination never keeps the old one', () => {
  const ksu={lat:33.6699,lng:130.4447,name:'규슈산업대'};
  const first=new URL(externalLinks(q(hakata,ksu,'10:00'))[0].url),second=new URL(externalLinks(q(hakata,ohori,'10:00'))[0].url);
  assert.equal(first.searchParams.get('destination'),'33.6699,130.4447');assert.equal(first.searchParams.get('travelmode'),'transit');
  assert.equal(second.searchParams.get('destination'),ohori.lat+','+ohori.lng);assert.equal(second.searchParams.get('origin'),hakata.lat+','+hakata.lng);
  const p=railParts({operator:'JR九州',name:'九産大前',lines:['鹿児島線'],d:618},'ko');
  assert.deepEqual(p,{operator:'JR 규슈',station:'규산다이마에역(九産大前駅)*',lines:'가고시마본선(鹿児島本線)',metres:620});
});

test('to the international terminal after the last shuttle: the subway is planned for the next morning, not hours of waiting', async () => {
  const intlDest={...intl,name:'국제선'};
  const evening=await subwayRoute(q(hakata,intlDest,'22:30'),opts);
  assert.equal(evening.legs.at(-1).nextDay,false);assert.ok(evening.durationS<3600);
  const late=await subwayRoute(q(hakata,intlDest,'23:30'),opts);
  const bus=late.legs.at(-1);assert.equal(bus.mode,'shuttle');assert.equal(bus.nextDay,true);
  assert.ok(Date.parse(late.leaveAt)>Date.parse(at('23:30'))+5*3600e3,'leaves the next morning');
  assert.ok(late.durationS<2*3600);assert.ok(journeyTimes(late).waitS<2*3600);
});
