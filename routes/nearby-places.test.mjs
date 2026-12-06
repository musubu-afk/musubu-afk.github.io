import assert from 'node:assert/strict';
import test from 'node:test';
import {visiblePlaces} from './nearby-places.js';

test('nearby places respect zoom, viewport, reserved map markers, spacing and the marker limit',()=>{
  const viewport={width:1000,height:600,zoom:14};
  const places=Array.from({length:20},(_,i)=>({key:String(i),point:{x:30+i*45,y:250}}));
  places.push({key:'overlap',point:{x:481,y:250}},{key:'outside',point:{x:-2,y:260}});
  const reserved=[{x:480,y:250}];
  assert.deepEqual(visiblePlaces(places,reserved,p=>p,{...viewport,zoom:13}),[]);
  const result=visiblePlaces(places,reserved,p=>p,viewport);
  assert.equal(result.length,12);
  assert.ok(!result.some(p=>['10','overlap','outside'].includes(p.key)));
});
