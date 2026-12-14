#!/usr/bin/env bash
# From the project root, pass the path to a clean baseline archive.
set -e
export NODE_NO_WARNINGS=1
for round in 1 2 3; do
 for dir in "${1:?baseline folder}" "$PWD"; do
 (
  cd "$dir"
  echo "$round $dir"
  node tools/nonsan/check.mjs
  node tools/nonsan/check-integration.mjs
  node --input-type=module - <<'JS'
import fs from 'node:fs';
import {createNetwork} from './routes/nonsan-network.js';
import {planSubway} from './routes/fukuoka-subway.js';
const read=name=>JSON.parse(fs.readFileSync('routes/data/'+name+'.json'));
const a=performance.now();const net=createNetwork(read('nonsan/catalog'));
const b=performance.now();const sub=read('fukuoka-subway');const c=performance.now();
for(let i=0;i<20;i++)planSubway(sub,{origin:{lat:33.589995,lng:130.42056},destination:{lat:33.5864,lng:130.3764},departAt:Date.parse('2026-12-15T09:00+09:00')+i*60000});
const d=performance.now();
const bus=fs.existsSync('routes/data/fukuoka-bus-gtfs.json')&&read('fukuoka-bus-gtfs');
console.log('nonsan-index,subway-load,subway-20,bus-load',[b-a,c-b,d-c,bus?performance.now()-d:null].map(x=>x==null?null:+x.toFixed(2)));
JS
 )
 done
done
