import test from 'node:test';
import assert from 'node:assert/strict';
import {busStatus} from '../routes/mobile-cards.js';
import {busQuery} from '../routes/stops.js';
import {labels} from '../routes/labels.js';

const now=Date.parse('2026-12-10T11:00:00+09:00');
const q={region:'nonsan',lang:'ko',timeMode:'now'};
const leg={mode:'bus',label:'A',board:'One',alight:'Two',boardPoint:[127,36],alightPoint:[127.01,36],departAt:new Date(now+420000).toISOString()};
const data={ok:true,queriedAt:new Date(now).toISOString(),arrivals:[{seconds:420}]};
const cache=new Map([[JSON.stringify(busQuery(leg)),{data}]]);
const status=(ride=leg,query=q,time=now)=>busStatus({legs:[{mode:'walk'},ride]},query,labels(query.lang),cache,time);

test('only a fresh prediction for this boarding stop and bus is shown as live',()=>{
 assert.match(status(),/다음 버스 도착시간 7분/);
 assert.equal(status({...leg,boardPoint:[128,35]}),'11:07 탑승 예정');
 assert.equal(status({...leg,boardPoint:[128,35],departAt:null}),'실시간 도착정보 확인 불가');
 assert.equal(status(leg,q,now+181000),'11:07 탑승 예정');
});

test('future searches and tomorrow’s departures keep their timetable basis',()=>{
 assert.equal(status(leg,{...q,timeMode:'depart'}),'11:07 탑승 예정');
 assert.equal(status({...leg,departAt:new Date(now+86400000).toISOString()}),'내일 11:00 탑승 예정');
 assert.equal(status({...leg,mode:'rail'}),'11:07 탑승 예정');
 assert.equal(status({...leg,mode:'rail',departAt:null}),'');
});
