import {terminalPlan} from '../../../routes/nonsan-day.js?v=tf1';

// City table 0507040211.html, outbound only. A pass is neither a pickup nor an ETA.
// Keep the departure keys explicit so a changed departure cannot shift later rows.
const checkpoint = 'TSB290001360'; // 국방대(양촌방면)
const rows = new Map([
  ['TSB290000060/0',[37,{'10:25':'11:00','17:00':'17:35','19:25':'19:55'}]], // 302
  ['TSB290000362/0',[26,{'20:20':'20:50'}]], // 306
  ['TSB290000087/0',[32,{'07:50':'08:20','16:00':'16:35'}]], // 315
  ['TSB290000363/0',[37,{'11:35':'12:10'}]], // 317
  ['TSB290000096/0',[32,{'07:00':'07:30','12:50':'13:25','18:40':'19:15'}]], // 320
  ['TSB290000098/0',[32,{'08:45':'09:20','12:40':'13:15'}]], // 321
]);

export function checkpointPlan(net,pattern,instant,{stopId,order,temporary,rules}={}){
  if(net.reviewCity===false)return null;
  const p=net.patterns.get(pattern),row=rows.get(pattern);
  if(!row||!p||p.start!==0||order!==row[0]||order>=p.end||stopId!==checkpoint||
     p.stops[order]!==checkpoint||net.stops.get(checkpoint)?.name!=='국방대(양촌방면)'||
     p.stops.slice(1,p.end).filter(id=>net.stops.get(id)?.name.startsWith('국방대')).length!==1)return null;
  const plan=terminalPlan(net,pattern,instant,{stopId:p.stops[0],order:0,alightId:stopId,to:order,temporary,rules});
  if(!plan.complete||plan.status!=='scheduled'||plan.source!=='city+TS-BIS')return null;
  for(const trip of plan.departures){
    const pass=row[1][trip.time];
    if(trip.status!=='scheduled'||!pass||pass<=trip.time)continue;
    const passAt=plan.day.date+'T'+pass+':00+09:00';
    if(Date.parse(passAt)>=Date.parse(instant))return {
      pattern,stopId,order,departAt:trip.at,passAt,timing:'checkpoint-only',
      source:plan.source,page:11,verified:false
    };
  }
  return null;
}
