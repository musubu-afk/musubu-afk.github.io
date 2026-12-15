import test from 'node:test';
import assert from 'node:assert/strict';
import {approvedShops,refreshShops} from '../approved-shops.js';
import {officialMatch} from '../visit/official.js';
import {inspectExisting} from '../proposals/tourapi.mjs';
const regions={nonsan:{bounds:[[36,127],[37,128]]}};
const shop={shop_id:'m',category:'gift',region:'nonsan',latitude:36.18,longitude:127.15,name:'Fixture',address:'Road',status:'approved',is_demo:false};
const query={...shop,point:{lat:36.18,lng:127.15}};
test('only reviewed merchants with distinct ids and sites survive',()=>{
 const list=(rows,places=[],existing=[])=>approvedShops(rows,places,existing,regions);
 assert.equal(list([shop])[0].shop_id,'m');
 for(const edit of [{is_demo:true},{status:null},{latitude:20},{category:'local'},{is_test:true}]){
  assert.deepEqual(list([{...shop,...edit}]),[]);
 }
 assert.deepEqual(list([shop,shop]),[]);
 assert.deepEqual(list([shop],[{...shop,id:'p',shop_id:null}]),[]);
 assert.deepEqual(list([shop],[],[{shop_id:'m',is_demo:true}]),[]);
});
test('late and failed refresh preserve demo identity and do not resurrect listings',async()=>{
 const demo={shop_id:'demo'},shops=[demo,{directory:true}];
 const db={rpc:()=>({abortSignal:async()=>({error:true})})};
 await refreshShops(db,shops,[],regions,()=>false);
 assert.equal(shops.length,2);
 globalThis.document=new EventTarget();
 await refreshShops(db,shops,[],regions,()=>true);
 assert.deepEqual(shops,[demo]);assert.equal(shops[0],demo);
});
const record={...shop,reviewed:true,checked:new Date().toISOString().slice(0,10),url:'https://example.invalid/',hours:'10-18'};
test('official facts need exact location, fresh attribution and explicit review',()=>{
 assert.deepEqual(officialMatch(query,[{...record,website:'javascript:evil'}]).values,{hours:'10-18',category:'gift'});
 assert.equal(officialMatch(query,[record,record]),null);
 for(const edit of [{address:''},{name:'other'},{latitude:36.2},{reviewed:false},{checked:'2000-01-01'},{url:'http://example.invalid'}]){
  assert.equal(officialMatch(query,[{...record,...edit}]),null);
 }
});
test('single authorized content id, no GPS or user fields in provider requests, output remains unpublished',async()=>{
 let count=0;
 const args={contentId:'1',url:record.url,key:'fixture',rightsConfirmed:true,request:async endpoint=>{
  count++;assert.equal(endpoint.searchParams.has('mapX'),false);
  const item={contentid:'1',contenttypeid:'14',title:'Fixture',addr1:'Road',mapx:127.15,mapy:36.18,usetimeculture:'10-18',usefee:'무료'};
  return {ok:true,json:async()=>({response:{body:{items:{item:[item]}}}})};
 }};
 assert.equal(await inspectExisting(query,{...args,rightsConfirmed:false}),null);assert.equal(count,0);
 const p=await inspectExisting(query,args);assert.equal(count,2);
 assert.equal(p.reviewed,false);assert.equal(p.fee,'무료');assert.equal(p.hours,'10-18');
 assert.equal(await inspectExisting({...query,name:'other'},args),null);assert.equal(count,3);
});
test('directory ignores unreviewed attributes even on a reviewed row',()=>{
 const [row]=approvedShops([{...shop,category_version:3,phone:'private',products:[{name:'private'}],
   business_hours:'private',description:'private',external_url:'https://private.invalid/'}],[],[],regions);
 assert.equal(row.category_version,3);
 assert.equal(JSON.stringify(row).includes('private'),false);
});
