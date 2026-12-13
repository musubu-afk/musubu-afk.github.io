// Local spatial evidence. Optional stdin contains a JSON array of public non-demo
// business coordinates only [{lat,lng}]. Neither contacts nor keys are needed.
import {readFileSync} from 'node:fs';
import {createNetwork} from '../../routes/nonsan-network.js';
import {terminalPlan} from '../../routes/nonsan-day.js';
import {checks} from './places.mjs';

const catalog=JSON.parse(readFileSync(new URL('../../routes/data/nonsan/catalog.json',import.meta.url)));
const net=createNetwork(catalog);
if(process.argv.includes("--public"))net.reviewCity=false;
const points=new Map(checks.filter(([name])=>name.startsWith('station-')).map(([name,,to])=>[name.slice(8),to]));
points.set('gyeonhwon',{lat:36.119134,lng:127.083746});
points.set('onbit',{lat:36.206668,lng:127.25154});
if(process.argv.includes('--businesses')){
  const rows=JSON.parse(readFileSync(0,'utf8'));
  rows.forEach((p,i)=>points.set('business-'+(i+1),p));
}
const starts=[['station',checks[0][1]],['terminal',{stopId:'TSB290000347'}],['hall',checks[1][1]]];
for(const [name,origin] of starts){
  for(const [place,destination] of points){
    const routes=net.reference({origin,destination,radius:800});
    const direct=routes.filter(r=>r.rides.length===1);
    const count=date=>direct.filter(({rides:[l]})=>terminalPlan(net,l.pattern,date+'T00:00:00+09:00',{
      stopId:l.board,order:l.from,alightId:l.alight,to:l.to
    }).status==='scheduled').length;
    console.log([name,place,direct.length,routes.length-direct.length,count('2026-12-14'),count('2026-12-20'),
      count('2026-12-25'),direct.map(x=>x.rides[0].number).join('|')].join(','));
  }
}
