// Apply the optional patch only to disposable copies. No Edge deployment or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('review patch times each stage, reuses stop order only and reserves every fresh prediction',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'musubu-review-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const folder='supabase/functions/travel-route';
  cpSync(new URL('../'+folder,import.meta.url),join(dir,folder),{recursive:true});
  execFileSync('git',['apply',fileURLToPath(new URL('../tools/nonsan/edge-review/tago-perf.patch',import.meta.url))],{cwd:dir});
  const source=readFileSync(join(dir,folder,'index.ts'),'utf8');
  assert.match(source,/await db\.auth\.getUser\(token\)/);
  assert.match(source,/await db\.rpc\('reserve_travel_route'/);
  const {localBus}=await import(pathToFileURL(join(dir,folder,'tago.js')));
  const query={line:'101',board:[127,36],alight:[127.02,36]};
  const mock={
    getCtyCodeList:[{cityname:'논산시',citycode:'34060'}],
    getRouteNoList:[{routeno:'101',routeid:'test-route'}],
    getRouteAcctoThrghSttnList:[1,0].map(n=>({nodeid:'test'+n,nodeord:1+n,gpslong:127+n*.02,gpslati:36,nodenm:'test'+n})),
    getSttnAcctoSpcifyRouteBusArvlPrearngeInfoList:[{nodeid:'test0',routeid:'test-route',routeno:101,arrtime:120}]
  };
  let requests=0,reservations=0;
  t.mock.method(globalThis,'fetch',async url=>{
    requests++;
    const item=mock[new URL(url).pathname.split('/').at(-1)];
    return Response.json({response:{header:{resultCode:'00'},body:{items:{item},totalCount:item.length}}});
  });
  const reserve=async()=>!!++reservations;
  const first={},second={};
  for(const stats of [first,second]){
    assert.equal((await localBus(query,'testing',reserve,false,stats)).ok,true);
    for(const k of ['cityMs','lineMs','stopsMs','matchMs','arrivalMs'])assert.ok(stats[k]>=0);
    assert.doesNotMatch(JSON.stringify(stats),/testing|test-route|test0/);
  }
  assert.equal(second.orderHits,1);
  assert.equal(second.catalogHits,3);
  assert.deepEqual([requests,reservations],[5,5]);
  assert.equal((await localBus({...query,board:query.alight,alight:query.board},'testing',reserve)).reason,'no_match');
  await assert.rejects(localBus(query,'testing',async()=>false),/quota/);
  assert.equal(requests,5);
});
