import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const T=require('../place-type.js');

test('type: explicit place_type wins, else category (meal/dessert/gift/stay = business), else spot', () => {
  assert.equal(T.typeOf({place_type:'business',category:'scenery'}),'business');
  assert.equal(T.typeOf({category:'meal'}),'business');
  assert.equal(T.typeOf({category:'stay'}),'business');
  assert.equal(T.typeOf({category:'scenery'}),'spot');
  assert.equal(T.typeOf({}),'spot'); // rows without a type default to 관광지
  assert.deepEqual(T.categoriesFor('business'),['meal','dessert','gift','stay']);
  assert.ok(!T.categoriesFor('spot').some(c=>T.BUSINESS.includes(c)));
});

test('history: changes are labelled per version; edits without type inherit', () => {
  const place={category:'scenery'};
  const versions=[ // newest first, as place_edits is read
    {id:4,place_type:'spot',category:'scenery'},
    {id:3,name:'only text'},
    {id:2,place_type:'business',category:'meal'},
    {id:1,name:'first text edit'}];
  const {base,rows}=T.historyTypes(place,versions);
  assert.equal(base,'spot');
  assert.deepEqual(rows.get(1),{from:'spot',to:'spot',changed:false});
  assert.deepEqual(rows.get(2),{from:'spot',to:'business',changed:true});
  assert.deepEqual(rows.get(3),{from:'business',to:'business',changed:false});
  assert.deepEqual(rows.get(4),{from:'business',to:'spot',changed:true});
  // The original type comes from the category before any wiki overlay.
  assert.equal(T.historyTypes({category:'meal',category_original:'scenery'},[]).base,'spot');
});

test('details: only the chosen type keys, trimmed, empty dropped, bad phone and unknown codes removed', () => {
  assert.deepEqual(T.cleanDetails('spot',{fee:' 무료 ',hours:'',stay:'30',phone:'092-000-0000',menu:'x'}),{fee:'무료',stay:'30'});
  assert.deepEqual(T.cleanDetails('business',{hours:'17-24',closed:['sun','sun','funday'],payments:['cash','paypay'],phone:'call me',fee:'x'}),
    {hours:'17-24',closed:['sun'],payments:['cash','paypay']});
  assert.equal(T.cleanDetails('business',{hours:' ',closed:[]}),null);
  assert.equal(T.cleanDetails('spot',{fee:'a'.repeat(300)}).fee.length,200);
});

test('detail rows: 관광지 shows admission first, 가맹점 shows hours and price first', () => {
  const spot=T.detailRows('spot',{stay:'30',fee:'무료',hours:'09:00–17:00'}).map(r=>r.key);
  assert.deepEqual(spot,['fee','hours','stay']);
  const biz=T.detailRows('business',{phone:'092-000-0000',payments:['card'],price:'1000-2000',hours:'10-20',closed:['mon']});
  assert.deepEqual(biz.map(r=>r.key),['hours','closed','price','payments','phone']);
  assert.equal(biz.find(r=>r.key==='price').text,'1,000엔 – 2,000엔');
  assert.equal(T.detailRows('spot',null).length,0);
  // A place switched to business does not show its old admission fee.
  assert.deepEqual(T.detailRows('business',{fee:'무료'}),[]);
});
