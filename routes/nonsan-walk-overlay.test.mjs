import assert from 'node:assert/strict';
import test from 'node:test';
import {nonsanWalkJobs,resolveNonsanWalk} from './nonsan-walk-overlay.js';

const origin={lat:36.20,lng:127.09,stationType:'train'};
const destination={lat:36.18,lng:127.15,id:'96403b1b-e074-412f-8f9a-eb3cc8864b97'};
const q={mode:'transit',region:'nonsan',lang:'ko',origin,destination,departureTime:'2026-12-12T00:00:00Z'};
const stop=(id,name,lat,lng)=>({id,name,lat,lng});
const a=stop('a','시작',36.201,127.09),b=stop('b','환승1',36.19,127.10);
const c=stop('c','환승2',36.19,127.101),d=stop('d','하차',36.181,127.15);
const catalog=[{line:'419',board:a,alight:b},{line:'307',board:c,alight:d}];
function ride(line,board,alight,departAt,arriveAt){
  return {mode:'bus',label:line,board:board.name,alight:alight.name,departAt,arriveAt,
    boardPoint:[board.lng+.0001,board.lat],alightPoint:[alight.lng+.0001,alight.lat]};
}
const approximate={mode:'walk',geometry:[[127,36],[127.1,36.1]],durationS:80,distanceM:100};
const route={provider:'google',arrivalAt:'2026-12-12T00:30:00Z',legs:[approximate,
  ride('419',a,b,'2026-12-12T00:03:00Z','2026-12-12T00:09:00Z'),approximate,
  ride('307',c,d,'2026-12-12T00:11:00Z','2026-12-12T00:28:00Z'),approximate]};
const now=async run=>run();
const ors=(request,durationS=60)=>({ok:true,provider:'ors',durationS,
  geometry:[[request.origin.lng,request.origin.lat],[request.destination.lng,request.destination.lat]]});

test('independent stop coordinates supply all three walking roles without altering Google schedule or geometry',async()=>{
  const before=structuredClone(route), requests=[];
  const result=await resolveNonsanWalk(q,route,{catalog,run:now,walk:req=>{requests.push(req);return ors(req);}});
  assert.deepEqual(result.segments.map(part=>part.role),['access','transfer','egress']);
  assert.deepEqual(requests.map(req=>[req.origin.lng,req.destination.lng]),[[origin.lng,a.lng],[b.lng,c.lng],[d.lng,destination.lng]]);
  assert.ok(requests.every(req=>req.mode==='walk'&&req.destination.id===destination.id&&req.origin.kind==='pin'));
  assert.deepEqual(route,before);
  assert.equal(result.unresolved,0);
});
test('missing, ambiguous, unsafe, and already detailed legs are not requested',()=>{
  const catalogWithConflict=[...catalog,{line:'419',board:{...a,id:'duplicate'},alight:{...b,id:'duplicateB'}}];
  const jobs=nonsanWalkJobs({...q,origin:{...origin,kind:'gps'}},route,catalogWithConflict);
  assert.equal(jobs[0].from,null);
  assert.equal(jobs[0].to,null);
  assert.equal(jobs[1].from,null);
  assert.deepEqual(nonsanWalkJobs({...q,region:'fukuoka'},route,catalog),[]);
  assert.deepEqual(nonsanWalkJobs({...q,destination:{...destination,edited:true}},route,catalog),[]);
  assert.deepEqual(nonsanWalkJobs(q,{...route,legs:route.legs.map(leg=>leg.mode==='walk'?{...leg,confirmedBy:'ors'}:leg)},catalog),[]);
});
test('an impossible transfer, implausible endpoint, and failed request leave gaps and only suitable paths are displayed',async()=>{
  let count=0;
  const result=await resolveNonsanWalk(q,route,{catalog,run:now,walk:async req=>{
    count++;
    if(count===1)return {...ors(req),geometry:[[0,0],[1,1]]};
    return ors(req,count===2?121:245);
  }});
  assert.equal(result.unresolved,1);
  assert.equal(result.mismatched,2);
  assert.deepEqual(result.segments.map(part=>part.role),['egress']);
  const ac=new AbortController();ac.abort();
  await resolveNonsanWalk(q,route,{catalog,signal:ac.signal,run:now,walk:()=>assert.fail('aborted walk')});
});
