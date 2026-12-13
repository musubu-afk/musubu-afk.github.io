import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNetwork} from './nonsan-network.js';
import {cityClocks,citySundayOrigins,citySuspensions} from '../.github/review/nonsan/nonsan-clocks.js';
import {checkpointPlan} from '../.github/review/nonsan/nonsan-checkpoints.js';

const load=file=>JSON.parse(readFileSync(new URL('./data/nonsan/'+file,import.meta.url)));
const data=load('catalog.json'),net=createNetwork(data);
const byNumber=n=>Object.values(data.routes).filter(r=>r.number===n);
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));

function checkOrigin(n,times,day){
  const routes=byNumber(n);
  assert.equal(routes.length,1,n);
  const row=routes[0].hours.find(x=>x[0]===day||x[0]==='매일');
  const gaps=times.slice(1).map((t,i)=>minutes(t)-minutes(times[i]));
  assert.deepEqual([times.length,times[0],times.at(-1)],row.slice(1,4),n);
  if(gaps.length)assert.deepEqual([Math.min(...gaps),Math.max(...gaps)],row.slice(6),n);
  return row;
}

test('municipal departures match unique TS origins, both bounds and headway extrema',()=>{
  let count=0,back=0;
  for(const [n,[page,outbound,reverse]] of Object.entries(cityClocks)){
    assert.ok(page>=2&&page<=11);
    const times=outbound.split(' ');
    for(const day of ['평일','토요일']){
      const row=checkOrigin(n,times,day);
      if(reverse){
        const returning=reverse.split(' ');
        assert.deepEqual([returning[0],returning.at(-1)],row.slice(4,6),n);
        assert.ok(byNumber(n)[0].turn>0,n);
      }
    }
    count+=times.length;
    if(reverse)back+=reverse.split(' ').length;
  }
  assert.deepEqual([Object.keys(cityClocks).length,count,back],[103,324,222]);
});

test('Sunday origin review requires explicit exclusions and matching TS holiday evidence',()=>{
  assert.equal(citySundayOrigins.size,10);
  for(const n of citySundayOrigins){
    const remove=citySuspensions[n][0].split(' '),times=cityClocks[n][1].split(' ');
    assert.ok(remove.length&&remove.every(t=>times.includes(t)),n);
    assert.equal(checkOrigin(n,times.filter(t=>!remove.includes(t)),'공휴일')[0],'공휴일');
  }
  for(const n of ['307','316','801-2','802','401','406-1'])assert.ok(!citySundayOrigins.has(n));
  assert.equal(citySuspensions['802-1'][0],'18:05 20:30');
  assert.equal(citySuspensions['422'][1],'20:45');
});

const at=t=>'2026-12-20T'+t+':00+09:00';
const stopId='TSB290001360';
test('checkpoint clocks match the city pass table on six outbound patterns only',()=>{
  const table=JSON.parse(readFileSync(new URL('../.github/review/nonsan/municipal.json',import.meta.url))).outboundCheckpoints;
  const matches=[];
  for(const p of net.patterns.values()){
    const order=p.stops.indexOf(stopId);
    for(const [number,start,pass] of table){
      if(p.number!==number)continue;
      const result=checkpointPlan(net,p.id,at(start),{stopId,order});
      if(!result)continue;
      assert.equal(result.passAt,at(pass));
      assert.equal(result.departAt,at(start));
      assert.equal(result.timing,'checkpoint-only');
      assert.equal(result.verified,false);
      assert.equal(result.arrivalAt,undefined);
      assert.ok(p.start===0&&order>0&&order<p.end);
      matches.push(number);
    }
  }
  assert.equal(matches.length,12);
  assert.equal(new Set(matches).size,6);
});

test('a pass after origin departure remains visible unless cancelled, skipped or out of scope',()=>{
  const id='TSB290000060/0',opts={stopId,order:37};
  const get=(t,options)=>checkpointPlan(net,id,at(t),{...opts,...options});
  assert.equal(get('10:59').passAt,at('11:00'));
  assert.equal(get('11:01').passAt,at('17:35'));
  assert.equal(get('10:00',{rules:{[id]:{'10:25':{skip:[stopId]}}}}).passAt,at('17:35'));
  assert.equal(get('10:00',{rules:{[id]:{all:{dates:{'2026-12-20':false}}}}}),null);
  assert.equal(get('19:56'),null);
  assert.equal(get('10:00',{order:38}),null);
  assert.equal(get('10:00',{stopId:'TSB290001359'}),null);
  assert.equal(checkpointPlan(net,id,'2028-12-20T00:00:00Z',opts),null);
});

test('307 holiday headway and boundaries leave multiple cancellation candidates',()=>{
  const [,count,first,last,,,min,max]=byNumber('307')[0].hours.find(([d])=>d==='공휴일');
  const times=cityClocks['307'][1].split(' ');
  const possible=times.filter(skip=>{
    const day=times.filter(t=>t!==skip);
    const gaps=day.slice(1).map((t,i)=>minutes(t)-minutes(day[i]));
    return day.length===count&&day[0]===first&&day.at(-1)===last&&
      Math.min(...gaps)===min&&Math.max(...gaps)===max;
  });
  assert.deepEqual(possible,['13:00','14:20']);
  assert.equal(citySuspensions['307'],undefined);
});

test('all city red marks have a unique reviewed branch and lie inside normal bounds',()=>{
  let marks=0;
  for(const [n,sides] of Object.entries(citySuspensions)){
    const routes=byNumber(n);
    assert.equal(routes.length,1,n);
    const row=routes[0].hours.find(([d])=>d==='매일'||d==='평일');
    for(const [side,value] of sides.entries()){
      if(!value)continue;
      const times=value.split(' '),i=2+2*side;
      assert.deepEqual(times,[...new Set(times)].sort(),n);
      assert.ok(times.every(t=>t>=row[i]&&t<=row[i+1]),n);
      if(cityClocks[n]?.[side+1])assert.ok(times.every(t=>cityClocks[n][side+1].split(' ').includes(t)),n);
      marks+=times.length;
    }
  }
  assert.equal(marks,56);
});
