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
import {stationLayer} from './boarding.js';
test('station overlays follow the same cursor and use only existing track geometry',()=>{
 const leg={checkpoints:points,geometry:points.map(p=>[p.lng,p.lat])};
 const before=stationLayer(leg,-1,false),middle=stationLayer(leg,1,false),after=stationLayer(leg,2,true);
 assert.deepEqual(before.segments,[]);
 assert.ok(before.dots.every(s=>s.fill==='#ffffff'));
 assert.deepEqual(middle.dots.map(p=>p.fill),['#118455','#1263cb','#ffffff']);
 assert.deepEqual(middle.segments.map(p=>p.color),['#118455','#1263cb']);
 assert.ok(after.dots.every(s=>s.fill==='#118455'));
 assert.equal(stationLayer({...leg,geometry:null},2,true).segments.length,0);
});
test('recover only after a gap with sustained precise evidence, never infer exit',()=>{
 const m=ride(points);m.board(start);m.update(null);
 m.update(sample(2,130));m.update(sample(2,133));assert.equal(m.state.current,0);
 m.update(sample(2,137));assert.equal(m.state.arrived,true);assert.equal(m.state.exited,false);
 m.alight();assert.equal(m.state.exited,true);m.cancel();assert.equal(m.state.exited,false);
});
test('poor accuracy, brief stops, wrong direction and jumps cannot recover automatically',()=>{
 const m=ride(points);m.board(start);m.update(null);
 for(const sec of [120,124,128])m.update(sample(2,sec,40));
 assert.equal(m.state.current,0);m.confirmStation(1,start+130000);m.confirmStation(0);
 assert.equal(m.state.current,1);m.update(sample(2,129));assert.equal(m.state.arrived,false);
 m.cancel();m.confirmStation(2);assert.equal(m.state.current,-1);
});
