import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ride} from './boarding.js';
import {legDepartures,boardedService} from './fukuoka-subway.js';
const data=JSON.parse(readFileSync('routes/data/fukuoka-subway.json'));
const points=[7,6,5].map(i=>data.stations[i]),start=Date.parse('2026-12-14T09:00:00+09:00');
const sample=(i,s,accuracy=10)=>({...points[i],at:start+s*1000,accuracy});
test('waiting near Tenjin does not board. Sequential evidence advances and cancel resets',()=>{
 const m=ride(points),s=m.state;
 m.update(sample(0,1));m.update(sample(0,6));assert.equal(s.current,-1);
 m.board(start);assert.equal(s.current,0);assert.equal(s.at,start);
 m.update(sample(2,55));m.update(sample(2,60));assert.equal(s.current,0);assert.equal(s.suspect,true);
 m.update(sample(1,100));m.update(sample(1,104));assert.equal(s.current,1);
 m.update(sample(0,175));m.update(sample(0,181));assert.equal(s.current,1);assert.equal(s.suspect,true);
 m.update(sample(2,250));m.update(sample(2,254,95));assert.equal(s.arrived,false);
 m.update(sample(2,258));m.update(sample(2,264));assert.equal(s.arrived,true);
 m.cancel();assert.equal(s.current,-1);m.board(start+10000);m.alight();assert.equal(s.arrived,true);
});
test('a new tap matches the timetable for its own direction and time only',()=>{
 const runs=legDepartures(data,{date:'2026-12-14',board:7,alight:5,fromS:32000,count:20});
 const leg={boardStation:7,stopStations:[6],alightStation:5,lines:data.patterns.find(p=>p.s.includes(7)&&p.s.indexOf(5)>p.s.indexOf(7)).l.slice(0,1)};
 const candidates=runs.map(r=>boardedService(data,leg,r.departAt)).filter(Boolean);
 assert.ok(candidates.length>1);
 const latest=candidates.at(-1);assert.notEqual(candidates[0].departure,latest.departure);
 assert.equal(boardedService(data,{...leg,lines:['other']},latest.departure),null);
 assert.equal(boardedService(data,{...leg,stopStations:[]},latest.departure),null);
 assert.equal(boardedService(data,leg,start-6*3600000),null);
});
