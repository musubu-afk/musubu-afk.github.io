import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileSummary} from '../routes/mobile-cards.js';
import {labels} from '../routes/labels.js';
import {routeInfo} from '../routes/summary.js';

function makeNode(text=''){
  return {
    textContent:text,
    childNodes:[],
    dataset:{},
    style:{},
    setAttribute(){},
    append(...children){this.childNodes.push(...children);},
    prepend(...children){this.childNodes.unshift(...children);}
  };
}
const textOf=node=>node.textContent+node.childNodes.map(textOf).join('');
const child=(node,cls)=>node.childNodes.find(n=>n.className===cls);

test('mobile transfer summary keeps all six timed segments and only short bus labels', t=>{
  const previous=globalThis.document;
  globalThis.document={createElement:()=>makeNode(),createElementNS:()=>makeNode(),createTextNode:makeNode};
  t.after(()=>{globalThis.document=previous;});
  const now=Date.parse('2026-12-11T15:00:00+09:00');
  const at=m=>new Date(now+m*60000).toISOString();
  const q={mode:'transit',region:'nonsan',lang:'ko',timeMode:'now'};
  const route={distanceM:16700,travelDurationS:81*60,legs:[
    {mode:'walk',durationS:120},
    {mode:'bus',label:'802((순)보건소.관촉사)',durationS:900,departAt:at(22),arriveAt:at(37)},
    {mode:'walk',durationS:120},
    {mode:'bus',label:'307（부적）',durationS:1980,departAt:at(140),arriveAt:at(173)},
    {mode:'walk',durationS:1740}
  ]};
  const word=labels('ko');
  const result=mobileSummary(route,q,word,routeInfo(route,q,word,now),null,now);
  const gauge=child(child(result,'mobile-gauge'),'mobile-gauge-track');
  assert.deepEqual(gauge.childNodes.map(n=>[n.dataset.mode,textOf(n)]),[
    ['walk','2분'],['bus','15분'],['walk','2분'],['wait','101분'],['bus','33분'],['walk','29분']
  ]);
  const chain=child(result,'mobile-chain');
  assert.equal(textOf(chain),'→802→→307→');
  assert.equal(chain.childNodes.filter(n=>n.className==='mobile-chain-leg').length,5);
  assert.match(textOf(result),/3시간 2분/);
  assert.match(textOf(result),/18:22 도착 예정/);
  assert.doesNotMatch(textOf(result),/보건소|부적|출발 전 대기/);
});
