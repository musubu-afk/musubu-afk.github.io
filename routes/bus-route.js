// 2차 집중 프로젝트 C-2: bus (official GTFS) + subway (official timetable) in one search, both computed in the browser.
// Changes happen only where a bus stop and a subway station of the two data sets are within 300 m (today: 姪浜駅北口 ↔
// 姪浜駅, 110 m). The walk between them is an estimate (straight line × 1.3 at 1.2 m/s, plus the subway's own
// entry/exit time). The subway part is planSubway itself; the bus part is planBus. No provider is called: walking parts
// stay estimates (flagged), so this adds no ORS request. Results carry provider 'fukuoka-subway' with busGtfs:true
// so the existing card, timeline and relabel code shows them; nothing here is live.
import {planSubway,SUBWAY_PROVIDER} from './fukuoka-subway.js?v=u15';
import {planBus,interchanges,stopsNear,BUS_PROVIDER} from './bus-gtfs.js?v=u15';

const L=o=>Date.parse(o.leaveAt),A=o=>Date.parse(o.arrivalAt);
const sumOrNull=xs=>xs.every(Number.isFinite)?xs.reduce((a,b)=>a+b,0):null;
function join(first,second,{busFirst}){
  // A zero-length walk at the interchange (the trip starts at the stop itself) is not a step of its own.
  const legs=[...first.legs,...second.legs].filter(l=>!(l.mode==='walk'&&l.role!=='transfer'&&l.durationS===0));
  const transfers=legs.filter(l=>l.mode==='bus'||l.mode==='rail').length-1;
  return {ok:true,provider:SUBWAY_PROVIDER,busGtfs:true,timing:'schedule',legs,
    fare:sumOrNull([first.fare,second.fare]),childFare:sumOrNull([first.childFare,second.childFare]),currency:'JPY',
    busFare:busFirst?first.fare:second.fare,subwayFare:busFirst?second.fare:first.fare,
    transfers,rideS:(first.rideS||0)+(second.rideS||0),walkS:(first.walkS||0)+(second.walkS||0),
    leaveAt:first.leaveAt,arrivalAt:second.arrivalAt,durationS:Math.round((A(second)-L(first))/1000),distanceM:null,
    serviceDate:first.serviceDate,dayType:(busFirst?second:first).dayType,warnings:[...(first.warnings||[]),...(second.warnings||[])],
    key:(first.key||'')+'>'+(second.key||''),estimated:true,live:false};
}
const asSubwayFamily=o=>({...o,provider:SUBWAY_PROVIDER,busGtfs:true});
// q: {origin, destination, departAt (ms), lang}. Returns the best options of: bus only, bus → subway, subway → bus.
export function planBusSubway(bus,subway,q,{maxOptions=3}={}){
  const {origin,destination,departAt,lang='ja'}=q;
  const out=[];
  const nearO=stopsNear(bus,origin).length>0,nearD=stopsNear(bus,destination).length>0;
  if(nearO&&nearD){const b=planBus(bus,{origin,destination,departAt,lang});if(b.ok)out.push(...b.options.map(asSubwayFamily));}
  for(const x of interchanges(bus,subway)){
    const stop=bus.stops[x.stop],stopPoint={lat:stop.lat,lng:stop.lng,name:lang==='en'?stop.name.en:stop.name.ja};
    if(nearO&&!nearD){
      // Bus to the interchange stop, then the subway from there (its walk to the station starts at the bus stop).
      const b=planBus(bus,{origin,destination:stopPoint,departAt,lang,egressPoint:{stop:x.stop}});
      for(const o of b.ok?b.options:[]){
        const s=planSubway(subway,{origin:stopPoint,destination,departAt:A(o),lang,maxOptions:1});
        if(s.ok)out.push(join(o,s.options[0],{busFirst:true}));
      }
    }
    if(nearD&&!nearO){
      // Subway to the interchange station, then the next bus from the stop.
      const s=planSubway(subway,{origin,destination:stopPoint,departAt,lang});
      for(const o of s.ok?s.options:[]){
        const b=planBus(bus,{origin:stopPoint,destination,departAt:A(o),lang,maxOptions:1});
        if(b.ok)out.push(join(o,b.options[0],{busFirst:false}));
      }
    }
  }
  if(!out.length)return {ok:false,reason:nearO||nearD?'no_route':'no_bus_nearby'};
  const kept=out.filter(o=>!out.some(x=>x!==o&&L(x)>=L(o)&&A(x)<=A(o)&&x.transfers<=o.transfers&&(L(x)>L(o)||A(x)<A(o)||x.transfers<o.transfers)));
  const seen=new Set(),uniq=kept.filter(o=>!seen.has(o.key)&&seen.add(o.key));
  uniq.sort((a,b)=>A(a)-A(b)||a.transfers-b.transfers);
  return {ok:true,options:uniq.slice(0,maxOptions)};
}
export {BUS_PROVIDER};
