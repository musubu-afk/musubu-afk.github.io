import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {nextShuttle,DEPARTURES,RIDE_S,SHUTTLE_SOURCE} from '../routes/airport-shuttle.js';
import {subwayRoute,atIntl,atDomestic} from '../routes/subway-route.js';
import {relabel,metres} from '../routes/fukuoka-subway.js';
import {landmarks,rankLocal} from '../routes/landmarks.js';
import {transitTravelSeconds} from '../routes/summary.js';
import {labels} from '../routes/labels.js';

const data=JSON.parse(fs.readFileSync(new URL('../routes/data/fukuoka-subway.json',import.meta.url),'utf8'));
const hhmm=ms=>new Date(ms+9*3600e3).toISOString().slice(11,16);
const at=s=>Date.parse('2026-12-09T'+s+':00+09:00'); // a Wednesday
const INTL=landmarks.find(l=>l.id==='lm-fukuoka-airport-international');
const DOM=landmarks.find(l=>l.id==='lm-fukuoka-airport-domestic');
const nest={lat:33.591597,lng:130.415971,id:'5a3e1d2c-0000-4000-8000-000000000002',name:'Nest'};
const hakata={lat:33.589995,lng:130.42056,name:'博多駅',kind:'search'};
const fakeWalk=calls=>async w=>{calls.push(w);return {ok:true,provider:'ors',durationS:300,distanceM:350,geometry:[[w.origin.lng,w.origin.lat],[w.destination.lng,w.destination.lat]]};};
const opts=calls=>({walk:fakeWalk(calls),load:async()=>data,gap:0});

test('official shuttle times: listed departures early and late, 5–6 min interval 07:00–19:00, next day after the last bus', () => {
  assert.equal(DEPARTURES.international.length,8+10+11+6+4+2);
  assert.equal(DEPARTURES.domestic.length,10+11+11+7+4+2);
  let s=nextShuttle('international',at('06:20'));assert.equal(hhmm(s.departAt),'06:24');assert.equal(s.interval,false);
  assert.equal(s.arriveAt-s.departAt,RIDE_S*1000);
  s=nextShuttle('international',at('10:00'));assert.equal(s.interval,true);assert.equal(hhmm(s.departAt),'10:06');
  s=nextShuttle('domestic',at('21:12'));assert.equal(hhmm(s.departAt),'21:20');
  s=nextShuttle('domestic',at('23:20'));assert.equal(s.nextDay,true);assert.equal(hhmm(s.departAt),'06:00');
  assert.ok(s.departAt-at('23:20')>6*3600e3);
  s=nextShuttle('international',at('05:00'));assert.equal(hhmm(s.departAt),'06:18');
  assert.match(SHUTTLE_SOURCE.url,/^https:\/\/www\.fukuoka-airport\.jp\//);
});

test('search: airport names list both terminals; international and domestic names stay separate', () => {
  const ids=q=>rankLocal(landmarks.filter(l=>l.region==='fukuoka').filter(l=>[...l.names,...(l.aliases||[])].some(n=>n.toLowerCase().includes(q.toLowerCase()))),q).map(l=>l.id);
  for(const q of ['후쿠오카공항','福岡空港','Fukuoka Airport'])assert.deepEqual(new Set(ids(q)),new Set([INTL.id,DOM.id]));
  for(const q of ['국제선','国際線','후쿠오카공항 국제선 터미널','福岡空港国際線ターミナル','fukuoka airport international'])assert.deepEqual(ids(q),[INTL.id]);
  for(const q of ['국내선','国内線','福岡空港国内線ターミナル'])assert.deepEqual(ids(q),[DOM.id]);
  const d=metres(INTL,DOM);assert.ok(d>1200&&d<1600,String(d));
});

test('international terminal → Nest: free shuttle first (¥0, no line), then the subway from 福岡空港駅', async () => {
  const calls=[];
  const r=await subwayRoute({mode:'transit',region:'fukuoka',lang:'ko',departureTime:new Date(at('10:00')).toISOString(),
    origin:{...INTL,name:'국제선'},destination:nest},opts(calls));
  assert.equal(r.ok,true);
  assert.equal(r.legs[0].mode,'shuttle');assert.equal(r.legs[0].fare,0);assert.equal(r.legs[0].geometry,null);
  assert.equal(r.legs[0].label,'국내선·국제선');assert.equal(r.legs[0].interval,true);
  assert.ok(r.legs.some(l=>l.mode==='rail'));
  // The subway leaves after the shuttle has arrived; the access walk starts at the domestic terminal.
  const firstRail=r.legs.find(l=>l.mode==='rail');assert.ok(Date.parse(firstRail.departAt)>=Date.parse(r.legs[0].arriveAt));
  assert.ok(metres(calls[0].origin,DOM)<5);
  // Official fare table: 福岡空港 → the boarding-side station near Nest (no extra charge for the free shuttle).
  assert.equal(r.fare,260);
  assert.ok(calls.length<=4&&calls.every(c=>c.mode==='walk'));
  assert.equal(r.leaveAt,new Date(at('10:00')).toISOString());
  assert.ok(transitTravelSeconds(r.legs)>=RIDE_S);
  for(const a of r.alternatives)assert.equal(a.legs[0].mode,'shuttle');
  const sig=o=>o.legs.filter(l=>l.mode==='rail').map(l=>l.board+l.alight).join();
  assert.equal(new Set([r,...r.alternatives].map(sig)).size,1+r.alternatives.length);
});

test('博多駅 → international terminal: subway to 福岡空港駅, terminal walk (estimate), then the next shuttle after arrival', async () => {
  const calls=[];
  const dest={id:'5a3e1d2c-0000-4000-8000-000000000003',lat:INTL.lat,lng:INTL.lng,name:'国際線',kind:'pin'};
  const r=await subwayRoute({mode:'transit',region:'fukuoka',lang:'ja',departureTime:new Date(at('21:00')).toISOString(),origin:hakata,destination:dest},opts(calls));
  assert.equal(r.ok,true);
  const [walk,shuttle]=r.legs.slice(-2);
  assert.equal(walk.role,'terminal');assert.equal(walk.estimated,true);assert.equal(shuttle.mode,'shuttle');
  assert.equal(shuttle.board,DOM.names[1]);assert.equal(shuttle.alight,INTL.names[1]);
  const lastRail=r.legs.findLast(l=>l.mode==='rail');
  assert.ok(Date.parse(shuttle.departAt)>=Date.parse(lastRail.arriveAt)+180e3);
  assert.equal(r.arrivalAt,shuttle.arriveAt);
  // Walking requests keep the server-checked card place id as their destination id.
  assert.ok(calls.filter(c=>c.destination.kind==='pin').every(c=>c.destination.id===dest.id));
  const egress=calls.find(c=>metres(c.destination,DOM)<5);assert.ok(egress);
});

test('international ↔ domestic / 福岡空港駅 is the shuttle alone; both ends at the international terminal is a walk', async () => {
  const base={mode:'transit',region:'fukuoka',lang:'en',departureTime:new Date(at('22:00')).toISOString()};
  const calls=[];
  let r=await subwayRoute({...base,origin:{...INTL,name:'Intl'},destination:{lat:33.59732,lng:130.44818,name:'Fukuoka Airport Station',id:'x'}},opts(calls));
  assert.equal(r.ok,true);assert.equal(r.legs.length,1);assert.equal(r.legs[0].mode,'shuttle');assert.equal(r.fare,0);assert.equal(calls.length,0);
  assert.equal(hhmm(Date.parse(r.legs[0].departAt)),'22:07');
  r=await subwayRoute({...base,origin:{...DOM,name:'Dom'},destination:{lat:INTL.lat,lng:INTL.lng,id:'y'}},opts(calls));
  assert.deepEqual(r.legs.map(l=>l.mode),['walk','shuttle']);assert.equal(hhmm(Date.parse(r.legs[1].departAt)),'22:05');
  r=await subwayRoute({...base,origin:{...INTL},destination:{lat:INTL.lat+0.001,lng:INTL.lng,id:'z'}},opts(calls));
  assert.equal(r.ok,false);assert.equal(r.reason,'subway_walk');
  assert.ok(atIntl({id:INTL.id})&&atDomestic({lat:33.59732,lng:130.44818})&&!atIntl(hakata));
});

test('a language switch relabels the shuttle without a new search', async () => {
  const r=await subwayRoute({mode:'transit',region:'fukuoka',lang:'ko',departureTime:new Date(at('10:00')).toISOString(),origin:{...INTL},destination:nest},opts([]));
  const ja=relabel(data,r,'ja');assert.equal(ja.legs[0].label,'国内線・国際線');assert.equal(ja.legs[0].board,INTL.names[1]);
  const en=relabel(data,r,'en');assert.equal(en.legs[0].alight,DOM.names[2]);
});

test('shuttle notices exist in Korean, Japanese and English', () => {
  for(const key of ['shuttle','shuttleBasis','shuttleEstimate','shuttleInterval','shuttleNoLine','shuttleStep','warn_shuttleNextDay','airportShuttleHint','shuttleSource']){
    for(const lang of ['ko','ja','en'])assert.notEqual(labels(lang)(key),key,lang+' '+key);
  }
});
