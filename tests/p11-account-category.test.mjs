import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {community} from '../visit/catalog.js';
const require=createRequire(import.meta.url),T=require('../place-type.js');
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

function auth(session){
  const calls=[];let active=session,listener;
  const db={auth:{onAuthStateChange(fn){listener=fn;},getUser:async()=>({data:{user:active}}),
    signInAnonymously:async()=>{calls.push('guest');active={id:'new',is_anonymous:true};return {data:{user:active}};}},
    rpc:async()=>{calls.push('rpc');return {data:{google:true,kind:'guest'}};}};
  const window={MUSUBU_EXPLORE:{makeAccountClient:()=>db,readAuthSettings:async()=>({external:{google:true}})}};
  vm.runInNewContext(read('account-auth.js'),{window,navigator:{},queueMicrotask,Event,document:{addEventListener(){},dispatchEvent(){}},URL,URLSearchParams});
  void listener;return {A:window.MUSUBU_ACCOUNT,calls};
}
test('looking at the wallet never creates an account, and Google sign-in is still offered',async()=>{
  const {A,calls}=auth(null);
  assert.equal(await A.current(),null);
  assert.deepEqual({...await A.policy()},{google:true,email:false,required:false,kind:'guest'});
  assert.deepEqual(calls,[],'no guest and no account RPC for a visitor');
  assert.equal((await A.ensure()).id,'new');assert.deepEqual(calls,['guest']);
});
test('a session already on the device is found without creating another one',async()=>{
  const {A,calls}=auth({id:'mine',is_anonymous:true});
  assert.equal((await A.current()).id,'mine');assert.deepEqual(calls,[]);
  assert.match(read('coupons.js'),/explicit\?await A\.ensure\(\):await A\.current\(\)/);
});
test('기타 with a typed name is stored as details.label and shown instead of 기타',()=>{
  const d=T.cleanDetails('spot',{label:'  #쇼핑   거리 ',fee:''});
  assert.deepEqual(d,{label:'쇼핑 거리'});
  assert.equal(T.customCategory({category:'other',details:d}),'쇼핑 거리');
  assert.equal(T.customCategory({category:'scenery',details:d}),null);
  assert.equal(T.customCategory({category:'other',details:null}),null);
  assert.equal([...T.cleanLabel('가'.repeat(40))].length,20);
  assert.equal(T.cleanDetails('business',{label:'x'}),null);
  assert.deepEqual(T.detailRows('spot',d),[],'the name is a category, not a visit detail');
  for(const f of ['discovery.js','phase-two.js','map-explorer.js','community.js','explore.js','course/integration/main.js'])assert.match(read(f),/customCategory/,f);
});
test('Hakata Station: subway hours and fares match the official timetable data',()=>{
  const data=JSON.parse(read('routes/data/fukuoka-subway.json')),at=data.stations.findIndex(s=>s.ja==='博多');
  const last={},first={};
  for(const [day,trips] of Object.entries(data.trips)){const out=[];
    for(const [p,start,...x] of trips){const s=data.patterns[p].s,k=s.indexOf(at);
      if(k>=0&&k<s.length-1)out.push(start+x.slice(0,2*k).reduce((a,b)=>a+b,0));}
    first[day]=Math.min(...out);last[day]=Math.max(...out);}
  const hm=s=>String(Math.floor(s/3600)%24).padStart(2,'0')+':'+String(Math.floor(s%3600/60)).padStart(2,'0');
  const zones=[...new Set(data.fares.zones[at])].filter(Boolean).sort((a,b)=>a-b),fare=k=>[data.fares[k][zones[0]-1],data.fares[k][zones.at(-1)-1]].join('–');
  const st=community['b83d5804-a0b9-4632-b2b9-86804b996a6c'].station;
  assert.equal(st.times[0].text.ko,`${hm(first.weekday)}–${hm(last.weekday)} (일·공휴일 막차 ${hm(last.holiday)})`);
  assert.deepEqual([first.saturday,last.saturday,first.holiday],[first.weekday,last.weekday,first.weekday]);
  assert.equal(st.costs[1].text.ko,`어른 ${fare('adult')}엔 · 어린이 ${fare('child')}엔 (거리별)`);
  for(const r of [...st.times,...st.costs])for(const l of ['ko','ja','en'])assert.ok(r.label[l]&&r.text[l]);
});
test('share: Instagram is the third option and the link can still be copied',()=>{
  const s=read('share-menu.js');
  assert.match(s,/append\(line,k,g\);else actions\.append\(k,line,g\)/);
  assert.match(s,/c\.onclick=copyNow;g\.onclick=/);assert.match(s,/https:\/\/www\.instagram\.com\/direct\/inbox\//);
});
