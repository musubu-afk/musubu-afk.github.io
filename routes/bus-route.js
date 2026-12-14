// Adapted from PR #53 (5ddd750). Nagisa and the subway share a result card.
// Only the published 姪浜駅北口 stop and 姪浜 station are linked. The walk
// between them and the time inside the station remain estimates.
import {planSubway,loadSubway,SUBWAY_PROVIDER} from './fukuoka-subway.js?v=tf1';
import {BUS_ESTIMATE,loadBusGtfs,planBus,interchanges,stopsNear,jstDate,feedValid} from './bus-gtfs.js?v=final1';
import {atIntl} from './subway-route.js?v=tf1';

const leave=o=>Date.parse(o.leaveAt),arrive=o=>Date.parse(o.arrivalAt);
const sumOrNull=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a+b:null;
const compare=(a,b)=>arrive(a)-arrive(b)||a.transfers-b.transfers||leave(b)-leave(a);
const isRide=leg=>leg.mode==='bus'||leg.mode==='rail';
// Additional slack after estimated walking, never added to travel time.
const buffer=BUS_ESTIMATE.transferS*1000;
const meaningful=leg=>isRide(leg)||leg.durationS>0;
const asCard=o=>({...o,provider:SUBWAY_PROVIDER,legs:o.legs.filter(meaningful)});

function join(bus,subway,busFirst,interchange,departAt){
  const [first,second]=busFirst?[bus,subway]:[subway,bus];
  if(subway.reference||first.serviceDate!==second.serviceDate||leave(second)<arrive(first)+buffer)return null;
  const walk=busFirst?subway.legs[0]:subway.legs.at(-1);
  if(walk?.station!==interchange.station||walk.mode!=='walk'||!(walk.durationS>0))return null;
  if(subway.warnings.some(w=>w.startsWith('beforeTimetable')||w==='holidaysUnknown'))return null;
  const legs=[...first.legs,...second.legs].filter(meaningful).map(l=>l===walk?
    {...l,role:'transfer',transferAt:'姪浜',interchange:true}:l);
  const durationS=(arrive(second)-leave(first))/1000;
  const waitS=durationS-legs.reduce((n,l)=>n+l.durationS,0);
  if(!Number.isFinite(waitS)||waitS<0)return null;
  return {
    ok:true,provider:SUBWAY_PROVIDER,busGtfs:true,timing:'schedule',legs,
    fare:sumOrNull(bus.fare,subway.fare),childFare:sumOrNull(bus.childFare,subway.childFare),currency:'JPY',
    busFare:bus.fare,subwayFare:subway.fare,
    transfers:legs.filter(isRide).length-1,rideS:first.rideS+second.rideS,
    walkS:first.walkS+second.walkS,stationS:subway.stationS,
    transferS:legs.filter(l=>l.role==='transfer').reduce((n,l)=>n+l.durationS,0),
    waitS,startWaitS:(leave(first)-departAt)/1000,
    leaveAt:first.leaveAt,arrivalAt:second.arrivalAt,durationS,distanceM:null,
    serviceDate:first.serviceDate,nextDay:jstDate(departAt)!==first.serviceDate,
    validFrom:subway.validFrom,validTo:subway.validTo,calendarThrough:subway.calendarThrough,checkedAt:subway.checkedAt,
    dayType:subway.dayType,busDayType:bus.busDayType,warnings:subway.warnings,
    key:first.key+'>'+second.key,estimated:true,walkUnconfirmed:true,live:false,
  };
}

export function planBusSubway(bus,subway,{origin,destination,departAt,lang='ja'},{maxOptions=3}={}){
  if(!Number.isFinite(departAt))return {ok:false,reason:'invalid'};
  if(!feedValid(bus,jstDate(departAt)))return {ok:false,reason:'outside_feed'};
  const nearO=stopsNear(bus,origin).length>0,nearD=stopsNear(bus,destination).length>0;
  if(!nearO&&!nearD)return {ok:false,reason:'no_bus_nearby'};
  if(nearO&&nearD){
    const direct=planBus(bus,{origin,destination,departAt,lang,maxOptions});
    return direct.ok?{ok:true,options:direct.options.map(asCard)}:direct;
  }
  const x=interchanges(bus,subway).find(x=>bus.stops[x.stop].id==='S20'&&subway.stations[x.station].ja==='姪浜');
  if(!x)return {ok:false,reason:'no_interchange'};
  const stop=bus.stops[x.stop],point={lat:stop.lat,lng:stop.lng,name:lang==='en'?stop.name.en:stop.name.ja};
  const out=[];
  if(nearO){
    const buses=planBus(bus,{origin,destination:point,departAt,lang,egressPoint:x,maxOptions});
    for(const b of buses.options||[]){
      const s=planSubway(subway,{origin:point,destination,departAt:arrive(b)+buffer,lang,maxOptions:1});
      if(s.ok)out.push(join(b,s.options[0],true,x,departAt));
    }
  }else{
    // Never combine a last train with tomorrow's bus. Look for tomorrow's
    // train only when no connection remains on the requested service day.
    for(let day=0;day<=1&&!out.some(Boolean);day++){
      const start=day?Date.parse(jstDate(departAt)+'T00:00:00+09:00')+86400000:departAt;
      if(!feedValid(bus,jstDate(start)))break;
      const trainsAt=time=>planSubway(subway,{origin,destination:point,departAt:time,lang}).options||[];
      for(const s of trainsAt(start)){
        const b=planBus(bus,{origin:point,destination,departAt:arrive(s)+buffer,lang,accessPoint:x,maxOptions:1,daysAhead:0});
        if(b.ok)out.push(join(b.options[0],s,false,x,departAt));
      }
      // A sparse timetable can leave the first train waiting for hours.
      // One more search near the connection can move that wait to home.
      const first=out.filter(Boolean).sort(compare)[0];
      if(first){
        const ride=first.legs.find(l=>l.gtfs);
        const train=first.legs.findLast(l=>l.mode==='rail');
        const slack=Date.parse(ride.departAt)-Date.parse(train.arriveAt)-first.legs.find(l=>l.interchange).durationS*1000-buffer;
        if(slack>15*60000){
          for(const s of trainsAt(leave(first)+slack-10*60000)){
            const b=planBus(bus,{origin:point,destination,departAt:arrive(s)+buffer,lang,accessPoint:x,maxOptions:1,daysAhead:0});
            if(b.ok&&b.options[0].legs.find(l=>l.gtfs).trip===ride.trip)out.push(join(b.options[0],s,false,x,departAt));
          }
        }
      }
    }
  }
  const valid=[...new Map(out.filter(o=>o&&leave(o)>=departAt).map(o=>[o.key,o])).values()];
  const options=valid.filter(o=>!valid.some(x=>leave(x)>=leave(o)&&arrive(x)<=arrive(o)&&x.transfers<=o.transfers&&
    (leave(x)>leave(o)||arrive(x)<arrive(o)||x.transfers<o.transfers))).sort(compare).slice(0,maxOptions);
  return options.length?{ok:true,options}:{ok:false,reason:'no_route'};
}

// Bounds include the 800 m access radius. Other parts of the prefecture
// should never have to wait for this western Fukuoka feed.
const inArea=p=>p?.lat>=33.54&&p.lat<=33.61&&p.lng>=130.26&&p.lng<=130.35;
export async function withBus(q,result,{signal,loadBus=loadBusGtfs,loadRail=loadSubway}={}){
  signal?.throwIfAborted();
  if(![q.origin,q.destination].some(inArea)||[q.origin,q.destination].some(atIntl))return result;
  try{
    const bus=await loadBus();
    signal?.throwIfAborted();
    const nearO=stopsNear(bus,q.origin).length>0,nearD=stopsNear(bus,q.destination).length>0;
    if(!nearO&&!nearD)return result;
    const subway=nearO&&nearD?null:await loadRail();
    signal?.throwIfAborted();
    const b=planBusSubway(bus,subway,{...q,departAt:Date.parse(q.departureTime)});
    if(!b.ok)return result;
    const existing=result.ok?[{...result,alternatives:undefined},...(result.alternatives||[])]:[];
    const [main,...alternatives]=[...existing,...b.options].sort(compare).slice(0,4);
    return {...main,alternatives,queriedAt:main.queriedAt||new Date().toISOString()};
  }catch{
    signal?.throwIfAborted();
    return result;
  }
}
