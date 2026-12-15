import test from 'node:test';
import assert from 'node:assert/strict';
import {places, ID, MON, memoryStorage} from './fixtures.mjs';
import {createContext, createPlan} from '../planner.js';
import {createRouteAdapter} from '../route-adapter.js';
import {emptyPlan, addVisit, computeItinerary, moveItem} from '../itinerary.js';
import {createStore} from '../storage.js';
import {rouletteItems} from '../roulette.js';
import {liveRows} from '../integration/host.js';
import {validCode} from '../reasons.js';

test('only approved live candidates can join café and shopping filters', () => {
  const source = places.find(p => p.id === ID.ohori);
  const rows = ['dessert','gift'].map((category,i)=>({...source,kind:'resident',name:category,translations:{},category,id:'fixture0'+i,status:'approved'}));
  const ctx = createContext(()=>liveRows(rows),{includeUserPlaces:true});
  for (const [k,type] of ['cafe','shopping'].entries()) {
    const {recommendation} = createPlan({region:'fukuoka',date:MON,purposes:[type]},ctx);
    assert.deepEqual(recommendation.selected.map(p=>p.id),[rows[k].id]);
    assert.ok(validCode('purpose:'+type));
    assert.deepEqual(rouletteItems(ctx.candidates('fukuoka'),{type}).map(p=>p.id),[rows[k].id]);
  }
  for (const change of [{is_active:false},{is_example:true},{is_demo:true},{is_test:true},{hidden:true},{status:'pending'}])
    assert.equal(liveRows([{...rows[0],...change}]).length,0);
});

test('preferred visit times follow a stop through edits, saving and restoration',async()=>{
  const ctx=createContext(places);
  const adapter=createRouteAdapter({});
  const store=createStore(memoryStorage());
  const p=addVisit(emptyPlan({region:'fukuoka',date:MON}),ID.ohori);
  const legacy=store.save(p);
  assert.equal(legacy.items[0].visitAt,undefined);
  const later=addVisit(p,ID.yufuin);
  later.items[0].visitAt='11:30';
  const moved=moveItem(later,p.items[0].uid,1);
  assert.equal(moved.items[1].visitAt,'11:30');
  const unknown=await computeItinerary(moved,ctx,adapter);
  assert.equal(unknown.days[0].entries[1].start,null);
  store.save(later);
  const restored=store.load(p.id);
  assert.equal(restored.items[0].visitAt,'11:30');
  const it=await computeItinerary(restored,ctx,adapter);
  assert.equal(it.days[0].entries[0].start,690);
  restored.items[0].visitAt='08:00';
  const late=await computeItinerary(restored,ctx,adapter);
  assert.ok(late.conflicts.some(c=>c.type==='lateVisit'));
  assert.equal(late.days[0].entries[0].start,540);
});

test('recommendations and restored days request the trip region explicitly',async()=>{
  const calls=[];
  const ctx=createContext(places,{weather:(date,region)=>{calls.push(region);return null;}});
  const {plan}=createPlan({date:MON,region:'fukuoka'},ctx);
  assert.deepEqual(calls,['fukuoka']);
  const it=await computeItinerary(plan,ctx,createRouteAdapter({}));
  assert.deepEqual(calls,['fukuoka','fukuoka']);
  assert.equal(it.days[0].weather,null);
});
