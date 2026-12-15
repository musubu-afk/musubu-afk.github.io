import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchVisit} from '../visit/registration.js';
const q={name:'탑정호',address:'내 주소',region:'nonsan',point:{lat:36.18,lng:127.15}};
const p={id:'96403b1b-e074-412f-8f9a-eb3cc8864b97',name:q.name,region:q.region,address:q.address,kind:'official',status:'approved',latitude:36.18,longitude:127.15};
test('exact match requires coordinates, region, address and unique approved identity',()=>{
 for(const rows of [[p,p],[],...[{latitude:37},{region:'fukuoka'},{address:'다름'},{is_demo:true},{status:'pending'},{name:'탑정호 2'}].map(change=>[{...p,...change}])])assert.equal(matchVisit(q,rows,'ko'),null);
 const m=matchVisit(q,[p],'ko');assert.match(m.values.hours,/09:00/);assert.match(m.values.fee,/무료/);assert.ok(m.sources[0].checked);
});
test('unverified hours and fees stay empty, shop facts require a match',()=>{
 const {values}=matchVisit(q,[{...p,kind:'resident',id:'new',shop_id:'test',phone:'0123',external_url:'javascript:bad'}],'en');
 assert.ok(!values.hours&&!values.fee&&!values.website);assert.equal(values.phone,'0123');
});
