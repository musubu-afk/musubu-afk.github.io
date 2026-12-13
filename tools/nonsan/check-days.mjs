import {readFileSync} from 'node:fs';
import {createNetwork} from '../../routes/nonsan-network.js';
import {terminalPlan} from '../../routes/nonsan-day.js';
import {cityClocks} from '../../.github/review/nonsan/nonsan-clocks.js';
const net=createNetwork(JSON.parse(readFileSync(new URL('../../routes/data/nonsan/catalog.json',import.meta.url))));
const origins=[...net.patterns.values()].filter(p=>!p.start);
for(const date of ['2026-12-14','2026-12-19','2026-12-20','2026-12-25','2027-05-03']){
  const plans=origins.map(p=>terminalPlan(net,p.id,date+'T00:00:00+09:00',{order:0,stopId:p.stops[0]}));
  const timed=plans.filter(p=>p.next);
  console.log(date,{scheduled:plans.filter(p=>p.status==='scheduled').length,
    off:plans.filter(p=>p.status==='off').length,full:timed.length,city:timed.filter(p=>p.page).length,
    outbound:timed.reduce((n,p)=>n+p.departures.filter(x=>x.status==='scheduled').length,0)});
}
for(const p of net.patterns.values()){
  if(!cityClocks[p.number]?.[p.start?2:1])continue;
  if(!terminalPlan(net,p.id,'2026-12-14T00:00:00+09:00').page)console.log('not matched',p.id,p.number);
}
console.log('city facts',Object.values(cityClocks).flatMap(r=>r.slice(1)).filter(Boolean).join(' ').split(' ').length);

// Optional KASI getRestDeInfo XML exports, previously downloaded by the
// operator. Compare, never replace a reviewed snapshot automatically.
if(process.argv.length>2){
  const {serviceDay}=await import('../../routes/nonsan-day.js');
  const {execFileSync}=await import('node:child_process');
  for(const path of process.argv.slice(2)){
    const dates=JSON.parse(execFileSync('python',['-c',`
import sys,json,xml.etree.ElementTree as ET
root=ET.parse(sys.argv[1])
rows=root.findall('.//item')
if root.findtext('.//resultCode') not in ('00','0000') or len(rows)!=int(root.findtext('.//totalCount')):
    raise ValueError('failed or incomplete export')
print(json.dumps([i.findtext('locdate') for i in rows if i.findtext('isHoliday')=='Y']))
`,path],{encoding:'utf8'}));
    for(const d of new Set(dates)){
      if(!/^\d{8}$/.test(d))throw Error('invalid date');
      const date=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
      if(!serviceDay(date+'T00:00:00+09:00')?.holiday){
        console.warn('review additional holiday',date);
        process.exitCode=1;
      }
    }
  }
}
