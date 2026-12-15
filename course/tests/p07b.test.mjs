import test from 'node:test';
import assert from 'node:assert/strict';
import {places,MON,ID,memoryStorage} from './fixtures.mjs';
import {labels} from '../labels.js';
import {liveRows} from '../integration/host.js';
import {createContext} from '../planner.js';
import {addVisit,emptyPlan} from '../itinerary.js';
import {createStore} from '../storage.js';
import {prepareSubmission,sharing} from '../proposals/sharing.mjs';
import {community} from '../../visit/catalog.js';
const ctx=createContext(places);
const plan=addVisit(emptyPlan({region:'fukuoka',date:MON}),ID.ohori);
plan.name='Trip';
plan.notes='private notes';
plan.points={hotel:{lat:33,lng:130,name:'private hotel'}};
test('07B four travel labels and guides',()=>{
  assert.deepEqual(Object.values(labels.ko.travelMenu).map(m=>m.title),['코스 추천','사용자 추천','돌림판','나만의 여행코스']);
  for(const lang of ['ko','ja','en']) assert.equal(Object.keys(labels[lang].guide).length,4);
});
test('07B restricted places cannot enter the host planner',()=>{
  const base={...places.find(p=>p.id===ID.ohori),status:'approved'};
  for(const [id,item] of Object.entries(community)) if(item.restricted) assert.equal(liveRows([{...base,id}]).length,0);
  for(const flag of [{visibility:'private'},{is_private:true},{name:'TEST example'},{restricted:true}])
    assert.equal(liveRows([{...base,...flag}]).length,0);
});
test('07B private notes persist in local plans and duplicates only',()=>{
  const store=createStore(memoryStorage());
  store.save(plan);
  assert.equal(store.load(plan.id).notes,plan.notes);
  assert.equal(store.duplicate(plan.id,'copy').notes,plan.notes);
  const args={confirmed:true,owner:'me',account:{id:'me',is_anonymous:false}};
  const post=prepareSubmission(plan,ctx,args);
  assert.doesNotMatch(JSON.stringify(post),/private|points|owner|email/);
  for(const patch of [{confirmed:false},{owner:'other'},{account:{id:'me',is_anonymous:true}}])
    assert.throws(()=>prepareSubmission(plan,ctx,{...args,...patch}),/ownership/);
  assert.throws(()=>prepareSubmission(plan,createContext([]),args),/unavailable/);
});
test('07B persistence provider is disabled',async()=>{
  assert.deepEqual(await sharing.list(),[]);
  await assert.rejects(sharing.publish(),/disabled/);
});

test('home themes: castle ruins are history, shops are not nature, every course image is in the release list', async () => {
  const {readFileSync, readdirSync} = await import('node:fs');
  const {visitInfo} = await import('../visit-adapter.js');
  const row = id => ({id, kind: 'resident', region: 'fukuoka', category: 'scenery', name: 'x', latitude: 33.58, longitude: 130.38});
  assert.equal(visitInfo(row('0c42e25e-819e-413b-8459-33ddea9d4964')).themes[0], 'history');
  for (const id of ['62b84ee7-5274-4188-ab5d-d5943f4fceb7', 'b83d5804-a0b9-4632-b2b9-86804b996a6c'])
    assert.ok(!visitInfo(row(id)).themes.includes('nature'));
  const list = readFileSync(new URL('../../.github/release/runtime.txt', import.meta.url), 'utf8').split('\n');
  for (const f of readdirSync(new URL('../art/', import.meta.url))) assert.ok(list.includes('course/art/' + f), f);
});
