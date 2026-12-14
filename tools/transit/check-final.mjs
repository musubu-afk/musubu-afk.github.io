// Offline public-mode checks for Nonsan and the Fukuoka test corridors.
import {readFileSync} from 'node:fs';
import {loadSubway} from '../../routes/fukuoka-subway.js?v=tf1';
import {loadBusGtfs} from '../../routes/bus-gtfs.js?v=final1';
import {createNetwork} from '../../routes/nonsan-network.js';
import {terminalPlan,nextBoarding} from '../../routes/nonsan-day.js';
import {createCourseRoutes} from '../../routes/course-service.js';
import {stations} from '../../routes/service.js?v=tf1';
import {landmarks} from '../../routes/landmarks.js';
import {fukuokaConnections} from '../../routes/fukuoka-connections.js';
const read=async url=>({ok:true,json:()=>JSON.parse(readFileSync(url))});
const net=createNetwork(JSON.parse(readFileSync(new URL('../../routes/data/nonsan/catalog.json',import.meta.url))));
net.reviewCity=false;
const origins=[...net.patterns.values()].filter(p=>p.start===0);
for(const date of ['2026-12-14','2026-12-19','2026-12-20','2026-12-25','2027-05-03']){
  const zero=date+'T00:00:00+09:00';
  const plans=origins.map(p=>terminalPlan(net,p.id,zero,{order:0,stopId:p.stops[0]}));
  const timed=plans.filter(p=>p.next);
  const first=origins.filter(p=>nextBoarding(net,p.id,zero,{origin:{stopId:p.stops[0]}}));
  console.log(date,'scheduled',plans.filter(p=>p.status==='scheduled').length,'full',timed.length,
    'first',first.length,'municipal',plans.filter(p=>p.page).length);
}
await loadSubway(read);
const bus=await loadBusGtfs(read);
const station=id=>[...stations,...landmarks].find(p=>p.id===id);
const hakata=station('Q137752767'),ksu=station('lm-kyushu-sangyo-university'),tenjin=station('lm-tenjin-subway');
const intl=station('lm-fukuoka-airport-international'),ohori={lat:33.586,lng:130.376};
const imajuku=bus.stops.find(s=>s.id==='S09_out'),meino=bus.stops.find(s=>s.id==='S20');
const session=createCourseRoutes({now:()=>Date.parse('2026-12-14T00:00:00Z'),maxCalls:0});
const clock=iso=>iso?new Date(Date.parse(iso)+32400000).toISOString().slice(11,16):'-';
for(const [name,origin,destination] of [['KSU-Hakata',ksu,hakata],['KSU-Tenjin',ksu,tenjin],['KSU-Ohori',ksu,ohori],
  ['KSU-airport',ksu,station('lm-fukuoka-airport-domestic')],['Hakata-Ohori',hakata,ohori],['Hakata-international',hakata,intl],
  ['Hakata-Yufuin',hakata,station('osm-11889150036')],['Tenjin-Dazaifu',tenjin,{lat:33.51834,lng:130.5312}],
  ['Imajuku-Meinohama',imajuku,meino],['Imajuku-Tenjin',imajuku,tenjin]]){
  const q={region:'fukuoka',country:'JP',mode:'transit',lang:'ko',origin,destination,departAt:'2026-12-15T09:00:00+09:00'};
  const t=await session.search(q);
  console.log(name,t.verification,clock(t.boardAt),clock(t.arrivalAt),t.transfers,t.fare,t.reason||'-',fukuokaConnections(q)?.topic||'-');
}
console.log('Edge calls',session.stats.calls);
