// MLIT P11-22, subset from PR #53. A shared system name is not a directed
// connection. Never export these records as legs, boarding points or a fare.
import {metres} from './fukuoka-subway.js?v=tf1';

let pending;
export function loadHistoricalStops(){
  return pending??=fetch(new URL('./data/fukuoka-bus-stops-2022.json?v=final1',import.meta.url))
    .then(r=>{if(!r.ok)throw Error('P11');return r.json();})
    .catch(e=>{pending=null;throw e;});
}

export function historicalStops(data,q){
  const nearby=point=>{
    const names=new Map();
    for(const stop of data.stops){
      if(stop.o!=='西日本鉄道（株）'||!stop.n)continue;
      const distance=metres(point,stop);
      if(!(distance<=500))continue;
      const item=names.get(stop.n)||{name:stop.n,distance,ids:new Set()};
      item.distance=Math.min(distance,item.distance);
      for(const id of stop.s)item.ids.add(id);
      names.set(stop.n,item);
    }
    return [...names.values()].sort((a,b)=>a.distance-b.distance).slice(0,3);
  };
  const from=nearby(q.origin),to=nearby(q.destination);
  const common=new Set();
  for(const a of from)for(const b of to){
    if(a.name===b.name)continue;
    for(const id of a.ids)if(b.ids.has(id)){
      const [operator,name]=data.systems[id];
      if(operator==='西日本鉄道（株）'&&name&&!/[←→]/.test(name))common.add(name);
    }
  }
  const format=stops=>stops.map(s=>({name:s.name,metres:Math.round(s.distance/10)*10}));
  return {from:format(from),to:format(to),systems:[...common].slice(0,5),asOf:data.source.asOf,valid:false,verification:'reference'};
}
