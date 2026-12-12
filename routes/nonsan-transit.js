import {createNetwork, isWalk, metres} from './nonsan-network.js?v=ni2';

const DAY = 86400000;
const iso = ms => new Date(ms).toISOString();
const kstDay = ms => iso(ms + 9 * 3600000).slice(0, 10);

function runs(service, date) {
  if (service.remove?.includes(date)) return false;
  if (service.add?.includes(date)) return true;
  return date >= service.start && date <= service.end &&
    service.weekdays?.includes(new Date(date + 'T00:00:00Z').getUTCDay());
}

// Stop calls must come from a reviewed trip with its own service calendar.
// Terminal departure ranges and waypoint pass times never enter this scan.
function connections(network, trips, start) {
  const edges = [];
  const midnight = Date.parse(kstDay(start) + 'T00:00:00+09:00');
  for (const trip of trips) {
    const pattern = network.patterns.get(trip.pattern);
    if (!pattern || pattern.review || network.schedule.levels.get(pattern.routeId)?.level === 'D' || trip.verified !== true || !trip.source || !trip.service || !trip.id || !Array.isArray(trip.calls) || trip.calls.length < 2) continue;
    let lastOrder = pattern.start-1, lastTime = -1;
    const valid = trip.calls.every(call => {
      const good = Number.isInteger(call.order) && call.order > lastOrder && call.order <= pattern.end &&
        pattern.stops[call.order] === call.stopId && Number.isInteger(call.arrival) &&
        Number.isInteger(call.departure) && call.arrival >= 0 && call.arrival > lastTime &&
        call.departure >= call.arrival && call.departure < 172800;
      lastOrder = call.order;
      lastTime = call.departure;
      return good;
    });
    if (!valid) continue;
    for (const offset of [-1, 0, 1]) {
      const day = midnight + offset * DAY;
      if (!runs(trip.service, kstDay(day))) continue;
      const run = {trip, pattern, day};
      for (let i = 1; i < trip.calls.length; i++) {
        const from = trip.calls[i-1], to = trip.calls[i];
        const departure = day + from.departure * 1000;
        if (departure < start || departure >= midnight + 2*DAY) continue;
        edges.push({run, from, to, departure, arrival:day + to.arrival * 1000});
      }
    }
  }
  return edges.sort((a,b) => a.departure-b.departure);
}

function geometry(path, a, b) {
  if (!Array.isArray(path) || path.length < 3 || !path.every(p => Array.isArray(p) && p.length === 2 &&
      p.every(Number.isFinite) && p[0] > 124 && p[0] < 132 && p[1] > 33 && p[1] < 39)) return null;
  const near = (xy, p) => p && metres({lng:xy[0], lat:xy[1]}, p) <= 60;
  return near(path[0], a) && near(path.at(-1), b) ? path : null;
}

function walkLeg(edge, a, b) {
  return {mode:'walk', distanceM:edge.distanceM, durationS:edge.durationS, source:edge.source,
    geometry:edge.displayAllowed === true ? geometry(edge.geometry, a, b) : null};
}

function busLeg(network, edge, boarded) {
  const {from, departure, run} = boarded;
  const a = network.stops.get(from.stopId), b = network.stops.get(edge.to.stopId);
  const section = run.trip.sections?.find(s => s.from === from.order && s.to === edge.to.order);
  return {mode:'bus', label:run.pattern.number, routeId:run.pattern.routeId, tripId:run.trip.id,
    board:a.name, alight:b.name, boardId:a.id, alightId:b.id, boardPoint:[a.lng,a.lat], alightPoint:[b.lng,b.lat],
    departAt:iso(departure), arriveAt:iso(edge.arrival), stops:edge.to.order-from.order,
    durationS:(edge.arrival-departure)/1000, source:run.trip.source,
    distanceM:section?.verified === true && section.source && Number.isFinite(section.distanceM) &&
      section.distanceM > 0 ? section.distanceM : null,
    geometry:section?.verified === true && section.source && section.displayAllowed === true ? geometry(section.geometry, a, b) : null};
}

function addLabel(labels, key, label) {
  const previous = labels.get(key) || [];
  const dominates = (a,b) => a.at <= b.at && a.rides <= b.rides && a.walk <= b.walk && a.run === b.run;
  if (previous.some(old => dominates(old,label))) return;
  labels.set(key, [...previous.filter(old => !dominates(label,old)), label]);
}

function pointKey(p) {
  return p.stopId || p.id;
}

function verifiedAccess(network, point, edges, inbound) {
  if (point.stopId && network.stops.has(point.stopId)) {
    return [{from:point.stopId, to:point.stopId, durationS:0, distanceM:0}];
  }
  const id = pointKey(point);
  return edges.filter(e => isWalk(e) && (inbound ? e.to === id && network.stops.has(e.from) :
    e.from === id && network.stops.has(e.to)));
}

export function planScheduled(network, query, {trips = [], walks = [], transferS = 60, maxTransfers = 2} = {}) {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(query.departureTime)) return [];
  const start = Date.parse(query.departureTime);
  if (!Number.isFinite(start) || !Number.isInteger(maxTransfers) || maxTransfers < 0 || !Number.isFinite(transferS) || transferS < 0) return [];
  const labels = new Map(), onboard = new Map(), options = [];
  const {origin, destination} = query;
  const exits = verifiedAccess(network, destination, walks, true);
  for (const edge of verifiedAccess(network, origin, walks, false)) {
    const legs = edge.durationS ? [walkLeg(edge, origin, network.stops.get(edge.to))] : [];
    addLabel(labels, edge.to, {at:start+edge.durationS*1000, rides:0, walk:edge.distanceM, legs});
  }
  if (!labels.size || !exits.length) return [];
  for (const edge of connections(network, trips, start)) {
    const {run, from, to} = edge;
    if (from.pickup !== false && network.stops.has(from.stopId)) {
      for (const label of labels.get(from.stopId) || []) {
        if (label.at > edge.departure || label.rides > maxTransfers || label.run === run) continue;
        // Never rejoin another surviving fragment of the same incomplete service.
        if (run.trip.fragmentOf && label.run?.day === run.day &&
            label.run.trip.fragmentOf === run.trip.fragmentOf) continue;
        // Past transfers do not affect onward boarding once on this vehicle.
        addLabel(onboard, run, {...label, run, at:edge.departure, boarded:edge});
      }
    }
    if (to.dropoff === false || !network.stops.has(to.stopId)) continue;
    for (const label of onboard.get(run) || []) {
      if (to.stopId === label.boarded.from.stopId) continue;
      const legs = [...label.legs, busLeg(network, edge, label.boarded)];
      const stop = network.stops.get(to.stopId);
      for (const exit of exits.filter(w => w.from === stop.id)) {
        const arrival = edge.arrival + exit.durationS*1000;
        const parts = exit.durationS ? [...legs, walkLeg(exit, stop, destination)] : legs;
        const movementS = parts.reduce((sum,l) => sum+l.durationS, 0);
        options.push({ok:true, provider:'nonsan-bus', timing:'schedule', arrivalAt:iso(arrival),
          transfers:label.rides, distanceM:parts.every(l => Number.isFinite(l.distanceM)) ?
            parts.reduce((sum,l) => sum+l.distanceM,0) : null, walkM:label.walk+exit.distanceM,
          durationS:(arrival-start)/1000, movementS, fare:null, geometry:null, legs:parts});
      }
      if (label.rides >= maxTransfers) continue;
      const next = {run, rides:label.rides+1, at:edge.arrival+transferS*1000, walk:label.walk, legs};
      addLabel(labels, stop.id, next);
      for (const walk of walks) {
        if (!isWalk(walk) || walk.from !== stop.id || !network.stops.has(walk.to)) continue;
        addLabel(labels, walk.to, {...next, at:next.at+walk.durationS*1000, walk:label.walk+walk.distanceM,
          legs:[...legs, walkLeg(walk, stop, network.stops.get(walk.to))]});
      }
    }
  }
  const rank = {transfers:'transfers', walk:'walkM', earliest:'durationS', recommended:'durationS'}[query.sort] || 'durationS';
  return options.sort((a,b) => a[rank]-b[rank] || a.durationS-b.durationS || a.transfers-b.transfers || a.walkM-b.walkM);
}

// Standalone composition for course planning. The production service is injected, never replaced.
export function createNonsanPlanner(catalog, {external, trips = [], walks = [], transferS, network = createNetwork(catalog)} = {}) {
  const pending = new Map();
  async function resolve(q, signal) {
    const local = () => planScheduled(network, q, {trips, walks, transferS});
    const scheduled = options => ({...options[0], alternatives:options.slice(1)});
    if (q.localFirst) {
      const options = local();
      if (options.length) return scheduled(options);
    }
    let failed;
    if (external && !q.offline) {
      try {
        failed = await external(q, {signal});
        if (signal?.aborted) throw signal.reason;
        if (failed?.ok) return failed;
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') throw error;
      }
    }
    if (signal?.aborted) throw signal.reason;
    const options = q.localFirst ? [] : local();
    if (options.length) return scheduled(options);
    return {...failed, ok:false, reason:failed?.reason || 'unverified_schedule',
      reference:network.reference({...q, transfers:walks})};
  }
  return function search(q, {signal} = {}) {
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (q.region !== 'nonsan' || q.mode !== 'transit' || q.via?.length) {
      return external && !q.offline ? external(q, {signal}) : Promise.resolve({ok:false, reason:'unsupported'});
    }
    // Cancellable requests are coalesced by the existing page cache at the caller.
    if (signal) return resolve(q, signal);
    const key = JSON.stringify(q);
    if (!pending.has(key)) pending.set(key, resolve(q).finally(() => pending.delete(key)));
    return pending.get(key);
  };
}
