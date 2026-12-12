import {createSchedule} from './nonsan-schedule.js?v=ni2';
// Nonsan public stop index. Proximity is a candidate filter, never a walking route or duration.
const rad = Math.PI / 180;
export function metres(a, b) {
  const dx = (a.lng - b.lng) * Math.cos((a.lat + b.lat) * rad / 2);
  return Math.hypot(dx, a.lat - b.lat) * rad * 6371008.8;
}

const normalize = name => name.normalize('NFKC').replace(/[\s.·()]/g, '');
const isPoint = p => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);

export function createNetwork(data) {
  const stops = new Map();
  const patterns = new Map();
  const byStop = new Map();
  for (const [id, [name, lng, lat]] of Object.entries(data.stops)) {
    if (!data.conflicts[id]) stops.set(id, {id, name, lat, lng});
  }
  for (const [routeId, route] of Object.entries(data.routes)) {
    if (route.status !== 'listed') continue;
    // The turnaround can be the end of a ride or the start of a new one.
    const last = route.stops.length - 1;
    const ranges = route.turn == null ? [[0, last]] : [[0, route.turn], [route.turn, last]];
    for (const [index, [start, end]] of ranges.entries()) {
      const id = routeId + '/' + index;
      const pattern = {id, routeId, number:route.number, start, end, stops:route.stops, review:route.review, orderReview:route.orderReview};
      patterns.set(id, pattern);
      for (let order = start; order <= end; order++) {
        const key = route.stops[order];
        if (!stops.has(key)) continue;
        if (!byStop.has(key)) byStop.set(key, []);
        byStop.get(key).push({pattern, order});
      }
    }
  }

  function nearby(point, radius = 800) {
    if (point?.stopId) {
      const stop = stops.get(point.stopId);
      return stop && byStop.has(stop.id) ? [{...stop, straightM:0}] : [];
    }
    if (!isPoint(point)) return [];
    const found = [];
    for (const id of byStop.keys()) {
      const stop = stops.get(id);
      const straightM = metres(point, stop);
      if (straightM <= radius) found.push({...stop, straightM});
    }
    return found.sort((a,b) => a.straightM - b.straightM);
  }

  function candidates(end) {
    if (end?.id) {
      const stop = stops.get(end.id);
      if (!stop || (end.name && normalize(stop.name) !== normalize(end.name)) || (isPoint(end) && metres(stop, end) > 45)) return [];
      return [stop];
    }
    if (!end?.name || !isPoint(end)) return [];
    return nearby(end, 45).filter(s => normalize(s.name) === normalize(end.name));
  }

  function ride(pattern, from, to) {
    return {routeId:pattern.routeId, number:pattern.number, pattern:pattern.id, from, to,
      board:pattern.stops[from], alight:pattern.stops[to]};
  }

  function match({number, routeId, board, alight, count}) {
    const matches = [];
    const targets = new Set(candidates(alight).map(s => s.id));
    for (const start of candidates(board)) {
      for (const {pattern, order} of byStop.get(start.id) || []) {
        if (pattern.number !== String(number) || (routeId && pattern.routeId !== routeId)) continue;
        for (let i = order + 1; i <= pattern.end; i++) {
          if (!targets.has(pattern.stops[i]) || pattern.stops[i] === start.id) continue;
          if (count != null && i - order !== count) continue;
          matches.push(ride(pattern, order, i));
        }
      }
    }
    return matches.length === 1 ? {ok:true, ...matches[0]} :
      {ok:false, reason:matches.length ? 'ambiguous' : 'no_match'};
  }

  // Direct and one-change topology, with a bounded two-change fallback. Stop indexes remain in the published zero-based order.
  // Even a shared platform does not imply there is time to catch another bus.
  function reference({origin, destination, radius = 800, transfers = [], twoChanges = false}) {
    const starts = nearby(origin, radius);
    const ends = nearby(destination, radius);
    const downstream = new Map();
    for (const end of ends) {
      for (const {pattern, order} of byStop.get(end.id) || []) {
        for (let i = pattern.start; i < order; i++) {
          const id = pattern.stops[i];
          if (!stops.has(id) || id === end.id) continue;
          if (!downstream.has(id)) downstream.set(id, []);
          downstream.get(id).push({leg:ride(pattern, i, order), end});
        }
      }
    }
    const links = new Map();
    for (const edge of transfers.filter(isWalk)) {
      if (!links.has(edge.from)) links.set(edge.from, []);
      links.get(edge.from).push(edge);
    }
    const best = new Map();
    function add(start, end, rides, transfer) {
      if (rides.some(leg=>patterns.get(leg.pattern).orderReview)) return;
      const key = rides.map(r => r.pattern).join('|');
      const distance = start.straightM + end.straightM + (transfer?.distanceM || 0);
      const old = best.get(key);
      const hops = rides.reduce((n,r) => n + r.to - r.from, 0);
      if (!old || distance < old.distance || (distance === old.distance && hops < old.hops)) {
        best.set(key, {rides, transfer, accessStraightM:start.straightM, egressStraightM:end.straightM, distance, hops});
      }
    }
    for (const start of starts) {
      for (const {leg, end} of downstream.get(start.id) || []) add(start, end, [leg]);
      for (const {pattern, order} of byStop.get(start.id) || []) {
        for (let i = order+1; i <= pattern.end; i++) {
          const id = pattern.stops[i];
          if (!stops.has(id) || id === start.id) continue;
          for (const edge of [null, ...(links.get(id) || [])]) {
            for (const {leg, end} of downstream.get(edge?.to ?? id) || []) {
              if (leg.routeId === pattern.routeId || end.id === start.id || end.id === id) continue;
              add(start, end, [ride(pattern, order, i), leg], edge);
            }
          }
        }
      }
    }
    // Only try a third ride if simpler connections are absent. Both changes
    // must be on the identical platform ID, never across nearby roads.
    if(twoChanges && !best.size && downstream.size) {
      for(const start of starts) for(const {pattern:first,order} of byStop.get(start.id)||[]){
        if(first.orderReview)continue;
        for(let i=order+1;i<=first.end;i++){
          const a=first.stops[i];
          if(a===start.id)continue;
          for(const {pattern:middle,order:at} of byStop.get(a)||[]){
            if(middle.orderReview||middle.routeId===first.routeId)continue;
            for(let j=at+1;j<=middle.end;j++){
              const b=middle.stops[j];
              if(b===a||b===start.id)continue;
              for(const {leg,end} of downstream.get(b)||[]){
                if([first.routeId,middle.routeId].includes(leg.routeId)||[start.id,a].includes(end.id))continue;
                add(start,end,[ride(first,order,i),ride(middle,at,j),leg]);
              }
            }
          }
        }
      }
    }
    return Array.from(best.values()).sort((a,b) => a.rides.length-b.rides.length ||
      a.distance-b.distance || a.hops-b.hops).map(({distance, hops, ...result}) => result);
  }
  // Only first/last departures at the published terminals. Day class comes from a
  // reviewed Korean service calendar. Do not project these times onto nearby stops.
  function terminalHours(routeId, dayClass) {
    const route = data.routes[routeId];
    if (schedule.levels.get(routeId)?.level !== 'B') return null;
    const hours = route.hours.find(row => row[0] === '매일' || (dayClass && row[0] === dayClass));
    if (!hours) return null;
    const [day, count, first, last, backFirst, backLast, minHeadway, maxHeadway] = hours;
    const start = {stopId:route.stops[0], first, last};
    const turnaround = route.turn != null && backFirst && backLast ?
      {stopId:route.stops[route.turn], first:backFirst, last:backLast} : null;
    return {day, count, start, turnaround, minHeadway, maxHeadway, timing:'terminal-only'};
  }
  const byLine = (id,number) => byStop.get(id)?.some(({pattern}) => pattern.number === String(number));
  const schedule = createSchedule(data,{patterns,stops});
  return {nearby, match, reference, terminalHours, schedule, patterns, stops, byLine};
}

export function isWalk(edge) {
  return edge?.verified === true && !!edge.source && !!edge.from && !!edge.to &&
    Number.isFinite(edge.durationS) && edge.durationS >= 0 && Number.isFinite(edge.distanceM) &&
    edge.distanceM >= 0 && (edge.from === edge.to || (edge.durationS > 0 && edge.distanceM > 0));
}

// Cut on the source polyline itself. No stop-to-road connector is added.
export function publishedSection(line, from, to) {
  const a = line?.positions?.[from], b = line?.positions?.[to];
  const path = line?.shape;
  if (!Array.isArray(path) || !Number.isFinite(a) || !Number.isFinite(b) ||
      a < 0 || a >= b || b > path.length - 1) return null;
  function onLine(position) {
    const i = Math.floor(position), fraction = position - i;
    if (!fraction) return path[i];
    return path[i].map((value, k) => value + fraction * (path[i+1][k] - value));
  }
  const vertices = path.slice(Math.floor(a)+1, Math.ceil(b));
  return vertices.length ? [onLine(a), ...vertices, onLine(b)] : null;
}
