// 2차 집중 프로젝트 B-2: municipal bicycle parking facts and the recorded rule geometry decision.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BIKE_PARKING,bikeParkingNear} from '../routes/bike-parking.js';
import {BIKE_RULES} from '../routes/bike-rules.js';
import {labels} from '../routes/labels.js';
import {straightMetres} from '../routes/bike-ports.js';

test('bicycle parking: official page, date, no invented position, never ¥0',()=>{
  for(const l of BIKE_PARKING){
    assert.match(l.source.url,/^https:\/\/www\.city\.fukuoka\.lg\.jp\//);assert.match(l.checked,/^\d{4}-\d{2}-\d{2}$/);
    assert.equal(l.lat,undefined);assert.equal(l.lng,undefined);assert.ok(['drawing','text'].includes(l.position));
    assert.ok(l.feeYen===null||l.feeYen>0);
    for(const k of ['ja','ko','en'])assert.ok(l.names[k]);
  }
  const hakata=bikeParkingNear({lat:33.5897,lng:130.4207},'ko');
  assert.deepEqual(hakata.map(l=>l.id),['hakata-station-street']);
  assert.equal(hakata[0].capacity,404);assert.equal(hakata[0].feeYen,100);assert.equal(hakata[0].mopeds,false);
  assert.deepEqual(bikeParkingNear({lat:33.5862,lng:130.3765}).map(l=>l.id),[],'none recorded at Ohori');
  assert.deepEqual(bikeParkingNear({lat:NaN,lng:1}),[]);
});

test('Tenjin push section: ends match the official length, not drawn, route unchanged; Ohori ban is for cars and motorcycles',()=>{
  const tj=BIKE_RULES.find(r=>r.id==='tenjin-watanabe');
  const m=straightMetres(tj.ends[0],tj.ends[1]);
  assert.ok(Math.abs(m-tj.lengthM)<=60,'ends '+m+' m vs official about '+tj.lengthM+' m');
  assert.equal(tj.drawn,false);assert.equal(tj.routing,'note-only');assert.equal(tj.penalty,false);
  assert.ok(tj.status.includes('push')&&!tj.status.includes('no_riding'));
  const centre=BIKE_RULES.find(r=>r.id==='ohori-centre');
  assert.deepEqual(centre.status,['unknown']);assert.match(centre.guide.quote,/車・バイク/);assert.doesNotMatch(centre.guide.quote,/自転車/);
});

test('labels and source guard for the parking section',()=>{
  for(const lang of ['ko','ja','en']){const t=labels(lang);for(const k of ['parkTitle','parkNotPort','park24h','parkCapacity','parkFee24h','parkFeeDay','parkFeeUnknown','parkWhere'])assert.ok(t(k)&&t(k)!==k,lang+' '+k);}
  const ui=readFileSync(new URL('../routes/interface.js',import.meta.url),'utf8');
  assert.match(ui,/bikeParkingNear\(q\.destination,lang\)/);assert.match(ui,/parkNotPort/);
});
