import test from 'node:test';
import assert from 'node:assert/strict';
import {routeInfo} from '../routes/summary.js';
import {labels} from '../routes/labels.js';

test('toll notice is shown only for a confirmed toll road in Fukuoka and never adds an amount', () => {
  const t=labels('ja'),base={distanceM:10000,durationS:720,geometry:[[130.42,33.59],[130.35,33.593]],legs:[]};
  const jp={mode:'car',country:'JP',lang:'ja',departureTime:'2026-12-07T03:00:00Z'};
  const yes=routeInfo({...base,usesTolls:true},jp,t).cost,no=routeInfo({...base,usesTolls:false},jp,t).cost,unknown=routeInfo(base,jp,t).cost;
  assert.match(yes,/有料道路を含む・通行料未確認/);
  assert.doesNotMatch(no,/有料道路/);assert.doesNotMatch(unknown,/有料道路/);
  assert.doesNotMatch(yes,/通行料 ￥0|通行料 0/);
  // Taxi and fuel amounts are identical with or without the notice.
  assert.equal(yes.replace('・有料道路を含む・通行料未確認','').replace(' · 有料道路を含む・通行料未確認',''),no);
  // Nonsan (KR) is unchanged even if the provider marks a toll road.
  const kr={mode:'car',country:'KR',lang:'ko',departureTime:'2026-12-07T03:00:00Z'},tk=labels('ko');
  const nb={...base,geometry:[[127.10,36.20],[127.15,36.18]]};
  assert.equal(routeInfo({...nb,usesTolls:true},kr,tk).cost,routeInfo(nb,kr,tk).cost);
});
