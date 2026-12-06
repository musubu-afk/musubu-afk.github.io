import assert from 'node:assert/strict';
import test from 'node:test';
import {directionMarkers} from './route-map-style.js';

test('arrows continue at equal intervals through a visible section far from the route start',()=>{
  const arrows=directionMarkers([{x:-20000,y:60},{x:480,y:60}],360,120);
  assert.ok(arrows.length>=3&&arrows.length<=5);
  assert.ok(arrows.every(a=>a.x>=-12&&a.x<=372&&a.y===60&&a.angle===0));
  assert.equal(arrows[1].x-arrows[0].x,96);
});

test('arrows follow the local segment through a turn in screen coordinates',()=>{
  const arrows=directionMarkers([{x:20,y:20},{x:116,y:20},{x:116,y:116}],180,180);
  assert.deepEqual(arrows,[{x:68,y:20,angle:0},{x:116,y:68,angle:90}]);
  const atVertex=directionMarkers([{x:20,y:20},{x:68,y:20},{x:68,y:116}],180,180);
  assert.equal(atVertex.filter(a=>a.x===68&&a.y===20).length,1);
});
