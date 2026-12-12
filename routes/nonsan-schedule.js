// Public TS-BIS terminal records are reference clocks, not scheduled rides.
const clock = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const days = new Set(['매일','평일','토요일','공휴일']);
const holds = new Map([
  ['408-3','holiday-direction'], ['513','return-boundary'],
  ['201','return-stop-or-clock'], ['102-1','origin-direction']
]);

export function createSchedule(data, network) {
  const levels = new Map(), byPattern = new Map();
  for (const [id, route] of Object.entries(data.routes)) {
    const reasons = new Set();
    if (route.status !== 'listed') reasons.add('not-listed');
    if (route.review) reasons.add(route.review);
    if (route.orderReview) reasons.add('order');
    if (route.stops.some(id => !network.stops.has(id))) reasons.add('coordinates');
    if (holds.has(route.number)) reasons.add(holds.get(route.number));
    const seen = new Set(), rows = [];
    for (const [day,count,first,last,backFirst,backLast] of route.hours || []) {
      if (!days.has(day) || seen.has(day) || !Number.isInteger(count) || count < 1) reasons.add('calendar');
      seen.add(day);
      for (const [side,a,b] of [[0,first,last],[1,backFirst,backLast]]) {
        if (a == null && b == null) continue;
        const pattern = network.patterns.get(id+'/'+side);
        if (!pattern || !clock(a) || !clock(b) || a > b) {
          reasons.add('window');
          continue;
        }
        rows.push({pattern:pattern.id, stopId:pattern.stops[pattern.start], day,
          first:a,last:b,back:!!side,timing:'terminal-only'});
      }
    }
    if (seen.has('매일') && seen.size > 1) reasons.add('calendar');
    const level = reasons.size ? 'D' : rows.length ? 'B' : 'C';
    levels.set(id,{level,reasons:[...reasons]});
    if (level === 'B') for (const row of rows) {
      if (!byPattern.has(row.pattern)) byPattern.set(row.pattern,[]);
      byPattern.get(row.pattern).push(row);
    }
  }
  const windows = pattern => byPattern.get(pattern) || [];
  // The caller must resolve holidays explicitly. Never interpolate using headways.
  function boundary(pattern, stopId, day, after) {
    if (!days.has(day) || !clock(after)) return null;
    const row = windows(pattern).find(h => h.stopId === stopId && (h.day === day || h.day === '매일'));
    if (!row) return null;
    const status = after <= row.first ? 'first' : after > row.last ? 'past-last' :
      after === row.last ? 'last' : 'between-unknown';
    return {...row,status};
  }
  return {levels,windows,boundary};
}

// Cross-check a local municipal extract. No implied calendar, pickup or arrival.
// A checkpoint in the opposite pattern must not resolve an outbound event.
export function reviewCheckpoints(network, schedule, city) {
  const accepted = [], rejected = [];
  const groups = Map.groupBy(city.outboundCheckpoints, ([number]) => number);
  for (const [number, rows] of groups) {
    const choices = [...network.patterns.values()].filter(p => p.start === 0 && p.number === number);
    const p = choices.length === 1 && choices[0];
    const hours = p && network.terminalHours(p.routeId,'매일');
    const ordered = rows.map(r => r[1]).sort();
    const stops = [];
    if (p) for (let i=1;i<=p.end;i++) {
      const stop = network.stops.get(p.stops[i]);
      if (stop?.name.startsWith(city.checkpoint+'(')) stops.push({stopId:stop.id,order:i});
    }
    if (!hours || !schedule.windows(p.id).length || stops.length !== 1 ||
        hours.count !== rows.length || new Set(ordered).size !== rows.length ||
        hours.start.first !== ordered[0] || hours.start.last !== ordered.at(-1) ||
        rows.some(([,a,b]) => !clock(a) || !clock(b) || b <= a)) {
      rejected.push({number,count:rows.length});
      continue;
    }
    for (const [,departure,pass] of rows) {
      accepted.push({number,pattern:p.id,source:city.cityRoot+'0507040211.html',
        timing:'checkpoint-only',verified:false,
        calls:[{order:0,stopId:p.stops[0],departure},{...stops[0],pass}]});
    }
  }
  return {accepted,rejected};
}
