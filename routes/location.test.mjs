import test from 'node:test';
import assert from 'node:assert/strict';
import {fix,progress,orderedStops,projection} from './location.js';
const point=(meters,seconds=0,accuracy=10)=>({lat:33+meters/111195,lng:130,accuracy,at:100000+seconds*1000});
const leg=(a,b,c)=>({mode:'rail',board:'A',stopNames:['B'],alight:'C',checkpoints:[a,b,c].map(m=>({...point(m),scheduled:1}))});
test('reject stale or inaccurate readings, no heading when stationary',()=>{
 const sample={timestamp:1,coords:{latitude:36,longitude:127,accuracy:101,speed:0,heading:123}};
 assert.equal(fix(sample,1),null);sample.coords.accuracy=12;
 assert.equal(fix(sample,17000),null);assert.equal(fix(sample,2).heading,null);
 sample.coords.speed=2;assert.equal(fix(sample,2).heading,123);
});
test('projection updates distance and rough time only with actual geometry',()=>{
 const geometry=[[130,33],[130,33.01]],r=progress({geometry,durationS:600},'walk');
 assert.equal(projection([],point(0)),null);
 assert.equal(r.sample(point(0)).minutes,10);assert.equal(r.sample(point(560,300)).minutes,5);
 assert.deepEqual(progress({geometry},'transit').sample(point(100)),{});
});
test('off route requires sustained deviation and ignores impossible jumps',()=>{
 const r=progress({geometry:[[130,33],[130,33.01]]},'walk');
 assert.equal(r.sample(point(-90)).off,false);assert.equal(r.sample(point(-100,8)).off,false);
 assert.equal(r.sample(point(-100,13)).off,true);assert.equal(r.sample(point(900,14)).unknown,true);
 assert.equal(r.sample(point(0,18)).off,undefined);
});
test('reverse service, GPS loss, dwell, recovery, no advancement by clock or skipped station',()=>{
 const r=progress({legs:[leg(1200,600,0)]},'transit');
 assert.equal(r.sample(point(1200)).confirmed,-1);assert.equal(r.sample(point(1200,4)).here,0);
 assert.equal(r.sample(point(1200,90)).here,-1);
 assert.equal(r.sample(point(0,125)).confirmed,0);
 assert.equal(r.sample(point(600,150,90)).unknown,true);
 assert.equal(r.sample(point(600,155)).confirmed,0);
 assert.equal(r.sample(point(600,159)).confirmed,1);
 assert.equal(r.sample(point(1200,190)).confirmed,1);
 assert.equal(r.sample(point(0,240)).confirmed,1);
 assert.equal(r.sample(point(0,244)).confirmed,2);
});
test('transfer points are ordered with both platforms represented',()=>{
 const s=orderedStops([leg(0,500,1000),{mode:'walk'},leg(1040,1400,2100)]);
 assert.deepEqual(s.map(x=>x.transfer),[false,false,true,true,false,false]);
});
test('a single transfer station shared by two lines needs only one GPS confirmation',()=>{
 const r=progress({legs:[{...leg(0,500,1000),alightStation:4},{...leg(1000,1500,2000),boardStation:4}]},'transit');
 assert.equal(r.stops.length,5);assert.equal(r.stops[2].transfer,true);
 for(let i=0;i<5;i++){
  r.sample(point(i*500,i*20));assert.equal(r.sample(point(i*500,i*20+4)).here,i);
 }
});
