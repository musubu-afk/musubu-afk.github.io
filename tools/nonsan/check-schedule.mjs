// Only aggregate results may leave this local historical comparison.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {checks} from './places.mjs';
import {createNetwork,metres,publishedSection} from '../../routes/nonsan-network.js';
import {reviewCheckpoints} from '../../routes/nonsan-schedule.js';
import {createNonsanPlanner} from '../../routes/nonsan-transit.js';

const root = new URL('../../routes/data/nonsan/',import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file,root)));
const data = read('catalog.json'), city = read('../../../.github/review/nonsan/municipal.json');
const network = createNetwork(data), schedule = network.schedule;
const check = reviewCheckpoints(network,schedule,city);
const numbers = new Set(Object.values(city.municipalSchedules).flatMap(x=>x.mentions));
const rows = ['number,routeId,level,hold,cityMention,patterns,dayRows,usableWindows,checkpointPairs,checked'];
let windows = 0;
for (const [id,{level,reasons}] of schedule.levels) {
  const {number,turn,hours} = data.routes[id];
  const count = schedule.windows(id+'/0').length + schedule.windows(id+'/1').length;
  rows.push([number,id,level,reasons.join('|'),+numbers.has(number),turn==null?1:2,hours.length,
    count,check.accepted.filter(x=>x.number===number).length,data.checked].join(','));
  windows += count;
}
const csv = rows.join('\n')+'\n';
const target = new URL('levels.csv',root);
if (process.argv.includes('--write')) writeFileSync(target,csv);
else assert.equal(readFileSync(target,'utf8'),csv);
console.log('routes, terminal windows, checkpoint pairs',rows.length-1,windows,check.accepted.length);
if (process.argv.includes('--lines')) {
  const shapes = JSON.parse(readFileSync(process.argv[process.argv.indexOf('--lines')+1]));
  let directions=0, sections=0;
  for (const p of network.patterns.values()) {
    const line = shapes[p.routeId];
    if (!line || p.orderReview) continue;
    if (publishedSection(line,p.start,p.end)) directions++;
    for(let i=p.start;i<p.end;i++) for(let j=i+1;j<=p.end;j++) {
      if(p.stops[i]!==p.stops[j] && publishedSection(line,i,j)) sections++;
    }
  }
  console.log('local shapes, directions, subsections',Object.keys(shapes).length,directions,sections);
}
if (!process.argv.includes('--ktdb')) process.exit(0);
const file = process.argv[process.argv.indexOf('--ktdb')+1];
const source = fileURLToPath(new URL('ktdb_sample.py',import.meta.url));
const feed = JSON.parse(execFileSync('python',['-B',source,file],{maxBuffer:32000000}));
const normal = text => text.normalize('NFKC').replace(/[\s.·()]/g,'');
const used = new Set(Object.values(data.routes).flatMap(r=>r.stops));
const regularStops = new Set(Object.entries(feed.calls).filter(([id])=>feed.trips[id].startsWith('BR_TAGO_'))
  .flatMap(([,records])=>records.map(x=>x[0])));
const linked = new Map(), throughOnly = new Map();
let sameId=0;
for (const [key,[name,lng,lat]] of Object.entries(feed.stops)) {
  if (!regularStops.has(key) || !key.startsWith('BS_TAGO_') || !used.has(key.slice(8))) continue;
  const stop = network.stops.get(key.slice(8));
  if (!stop) continue;
  sameId++;
  const offset=metres(stop,{lng,lat});
  if (normal(name)===normal(stop.name) && offset<=45) linked.set(key,stop.id);
  else if (offset<=1) throughOnly.set(key,stop.id); // exact ID, sub-metre precision, no stop alias
}
const totals = {regular:0,drt:0,regularCalls:0,drtCalls:0,exact:0,interior:0,tenSecondDwell:0};
const historical = [], audit = new Map(), deltas=[], samples=[];
const time = s=>Math.floor(s/3600)*60+Math.floor(s/60)%60;
const mins = s=>Number(s.slice(0,2))*60+Number(s.slice(3));
for (const [trip,line] of Object.entries(feed.trips)) {
  const records=feed.calls[trip].sort((a,b)=>a[1]-b[1]);
  if (!line.startsWith('BR_TAGO_')) {
    totals.drt++;totals.drtCalls+=records.length;
    continue;
  }
  const id=line.slice(8), r=data.routes[id];
  assert.equal(r.number,feed.lines[line]);
  const ids=records.map(x=>x[0].replace(/^BS_TAGO_/,''));
  const exact=ids.length===r.stops.length && ids.every((s,i)=>s===r.stops[i]);
  const interior=ids.length===r.stops.length && ids.slice(1,-1).every((s,i)=>s===r.stops[i+1]);
  const item=audit.get(id)||{exact:true,interior:true,starts:[],fragments:0};
  audit.set(id,item);
  item.exact &&= exact;item.interior &&= interior;item.starts.push(time(records[0][2]));
  totals.regular++;totals.regularCalls+=records.length;
  totals.tenSecondDwell+=records.filter(x=>x[3]-x[2]===10).length;
  if (exact) totals.exact++;
  if (interior) totals.interior++;
  if (schedule.levels.get(id).level!=='B') continue;
  for (const checkRow of check.accepted.filter(x=>x.number===r.number && mins(x.calls[0].departure)===time(records[0][2]))) {
    const matches=records.filter(x=>linked.get(x[0])===checkRow.calls[1].stopId);
    if (matches.length===1) {
      const delta=matches[0][2]-mins(checkRow.calls[1].pass)*60;
      deltas.push(delta);
      samples.push({number:r.number,period:records[0][2]<43200?'AM':'PM',delta});
    }
  }
  // A segment must be contiguous in both versions. No stop renumbering, ID substitution or gap joining.
  for (const side of [0,1]) {
    const p=network.patterns.get(id+'/'+side);
    if (!p) continue;
    const orders = new Map();
    for(let i=p.start;i<=p.end;i++) orders.set(p.stops[i],orders.has(p.stops[i])?null:i);
    let part=[];
    function finish() {
      while (part.length && !part[0].pickup) part.shift();
      while (part.length && !part.at(-1).dropoff) part.pop();
      if (part.length>=2) {
        historical.push({fragmentOf:trip,pattern:p.id,id:trip+'-'+side+'-'+part[0].order,calls:part});
        item.fragments++;
      }
      part=[];
    }
    for(const [i,[key,seq,arrival,departure,pickup,dropoff,point]] of records.entries()) {
      const stopId=linked.get(key) ?? throughOnly.get(key),order=orders.get(stopId);
      const canUse=linked.has(key);
      // A renamed point may be passed only inside a contiguous run of unchanged IDs.
      // Never allow passengers to board, transfer or alight at that point.
      if (!canUse && (order==null || order<=p.start || order>=p.end ||
          ids[i-1]!==p.stops[order-1] || ids[i+1]!==p.stops[order+1])) {finish();continue;}
      if (order==null || point!=='1' || departure<arrival) {finish();continue;}
      if(part.length && (part.at(-1).order+1!==order || records[i-1][1]+1!==seq ||
          part.at(-1).departure>=arrival)) finish();
      part.push({order,stopId,arrival,departure,pickup:canUse && pickup==='0',dropoff:canUse && dropoff==='0'});
    }
    finish();
  }
}
const stats=[...audit.values()];
const boundaries=[...audit].filter(([id,x])=>{
  const h=network.terminalHours(id,'평일');
  return h && h.count===x.starts.length && mins(h.start.first)===Math.min(...x.starts) &&
    mins(h.start.last)===Math.max(...x.starts);
});
console.log(totals,{lines:Object.keys(feed.lines).length,regularIds:audit.size,stops:Object.keys(feed.stops).length,
  regularStops:regularStops.size,sameId,linked:linked.size,throughOnly:throughOnly.size,exactRoutes:stats.filter(x=>x.exact).length,interiorRoutes:stats.filter(x=>x.interior).length,
  withFragments:stats.filter(x=>x.fragments).length,fragments:historical.length,weekdayBoundsAndCount:boundaries.length,
  checkpointDeltaSeconds:deltas});
assert.equal(audit.size,132);
for(const field of ['period','number']){
  for(const [name,group] of Map.groupBy(samples,x=>x[field])){
    const errors=group.map(x=>Math.abs(x.delta)).sort((a,b)=>a-b);
    console.log('source gap',name,errors.length,errors.reduce((a,b)=>a+b,0)/errors.length,errors.at(-1));
  }
}
const diff = deltas.map(Math.abs).sort((a,b)=>a-b);
console.log('median absolute gap', (diff[Math.floor((diff.length-1)/2)]+diff[Math.floor(diff.length/2)])/2);
console.log('cross-source absolute differences only, mean / p90 / max seconds',
  diff.reduce((a,b)=>a+b,0)/diff.length,diff[Math.ceil(diff.length*0.9)-1],diff.at(-1));
// Fixed test epoch, not an assertion that the survey occurred on this particular weekday.
// No historical journey or feed object is exported to the application.
const day='2025-03-05';
const trips=historical.map(x=>({...x,verified:true,service:{add:[day]},source:'KTDB-202503-simulation'}));
let requests=0;
const search=createNonsanPlanner(data,{network,trips,external:async()=>{requests++;return {ok:false,reason:'quota'};}});
const query={region:'nonsan',mode:'transit',localFirst:true,origin:{stopId:'TSB290001311'},destination:{stopId:'TSB290000880'}};
// Use the first reference pair for each destination, without inventing walking legs.
for (const [label,origin,destination] of [...checks,['two-transfer',{stopId:'TSB290001323'},{stopId:'TSB290001286'}]]) {
  const [candidate]=network.reference({origin,destination,twoChanges:true});
  if (!candidate) { console.log(label,'no reference'); continue; }
  const board=candidate.rides[0].board, alight=candidate.rides.at(-1).alight;
  const result=await search({...query,origin:{stopId:board},destination:{stopId:alight},offline:true,
    departureTime:day+'T05:00:00+09:00'});
  console.log(label,board,alight,result.ok?result.legs.map(l=>l.label).join(' + '):'not connected');
}
const start=performance.now();
let answered=0;
for(let i=0;i<100;i++){
  const departureTime=new Date(Date.parse(day+'T08:00:00+09:00')+60000*i).toISOString();
  const result=await search({...query,departureTime});
  if(result.ok){
    answered++;
    assert.ok(result.legs.every(leg=>leg.geometry===null && leg.source==='KTDB-202503-simulation'));
    assert.ok(result.durationS>=result.movementS);
  }
}
console.log('historical stop pair: 100 queries, answered, mock calls, ms',answered,requests,Math.round(performance.now()-start));
const current=await search({...query,offline:true,departureTime:data.checked+'T08:00:00+09:00'});
assert.equal(current.ok,false);
assert.equal(current.arrivalAt,undefined);
assert.equal(answered,100);
assert.equal(requests,0);
assert.equal((await search({...query,offline:true,departureTime:day+'T23:59:00+09:00'})).ok,false);
