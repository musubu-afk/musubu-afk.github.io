// Course ↔ route-engine boundary. The course engine only ever sees CourseLeg objects (below); the
// route engine (routes/service.js calculateRoute, maintained elsewhere) is injected at integration
// time and converted here. Nothing in this file imports routes/.
//
// CourseLeg = {
//   status: 'verified'|'scheduled'|'estimated'|'unknown'|'not_running'|'needs_refresh',
//   available: boolean,            // a usable time exists
//   mode, departAt, boardAt, arriveAt (ISO with offset or null),
//   totalMinutes, moveMinutes, walkMinutes, waitMinutes, transferMinutes, transfers,
//   fare: {amount, currency} | null,  // null = unknown (never 0 for unknown)
//   source: {provider, label, mock}, queriedAt, running: true|false|null, refresh: boolean, reason
// }
export const LEG_STATUS = Object.freeze({
  VERIFIED: 'verified',          // live / operator-confirmed for this departure
  SCHEDULED: 'scheduled',        // official or provider timetable for this departure
  ESTIMATED: 'estimated',        // computed travel time (road/walk engine, average timing)
  UNKNOWN: 'unknown',            // no usable information (engine pending, budget, error)
  NOT_RUNNING: 'not_running',    // the provider says there is no service
  NEEDS_REFRESH: 'needs_refresh' // a timed result whose departure was missed or is stale
});
const TIMED = ['verified', 'scheduled', 'estimated'];
export const usable = leg => !!leg && TIMED.includes(leg.status) && Number.isFinite(leg.totalMinutes);

export function unknownLeg(request, reason = 'engine_pending') {
  return {status: 'unknown', available: false, mode: request?.mode || null, departAt: null, boardAt: null, arriveAt: null,
    totalMinutes: null, moveMinutes: null, walkMinutes: null, waitMinutes: null, transferMinutes: null, transfers: null,
    fare: null, source: {provider: null, label: null, mock: false}, queriedAt: null, running: null, refresh: false, reason};
}

// Request key: same endpoints, mode and 15-minute departure bucket share one request.
export function requestKey(req) {
  const p = x => x?.placeId || (Number.isFinite(x?.lat) ? x.lat.toFixed(5) + ',' + x.lng.toFixed(5) : 'none');
  // Only timetable modes depend on the departure time; road/walk/bike results are reused for any time.
  const t = req.mode === 'transit' && req.departAt ? Math.floor(Date.parse(req.departAt) / 900000) : 'any';
  return [req.region, req.mode, p(req.origin), p(req.destination), t, req.lang || 'ko'].join('|');
}

// createRouteAdapter({provider, maxCalls, production, ttlMs, now})
//  provider(request, {signal}) → CourseLeg | Promise<CourseLeg>
//  maxCalls: hard budget per adapter (planner session). Over budget → unknown('budget'), no call.
//  production: true refuses mock providers (mock results never reach visitors).
export function createRouteAdapter({provider = null, maxCalls = 12, production = true, ttlMs = 10 * 60000, now = () => Date.now()} = {}) {
  const cache = new Map(), inflight = new Map(), stats = {calls: 0, hits: 0, shared: 0, blocked: 0, budget: maxCalls};
  async function get(request, {signal} = {}) {
    if (!request?.origin || !request?.destination) return unknownLeg(request, 'endpoint');
    if (!provider) return unknownLeg(request, 'engine_pending');
    if (production && provider.mock) { stats.blocked++; return unknownLeg(request, 'mock_blocked'); }
    const key = requestKey(request), hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) { stats.hits++; return hit.leg; }
    if (inflight.has(key)) { stats.shared++; return inflight.get(key); }
    if (stats.calls >= maxCalls) return unknownLeg(request, 'budget');
    if (signal?.aborted) return unknownLeg(request, 'aborted');
    stats.calls++;
    const job = (async () => {
      try {
        const leg = await provider(request, {signal});
        const out = leg && typeof leg === 'object' ? leg : unknownLeg(request, 'empty');
        if (TIMED.includes(out.status) || out.status === 'not_running') cache.set(key, {leg: out, at: now()});
        return out;
      } catch (e) {
        return unknownLeg(request, signal?.aborted || e?.name === 'AbortError' ? 'aborted' : 'error');
      } finally { inflight.delete(key); }
    })();
    inflight.set(key, job);
    return job;
  }
  return {get, stats, invalidate(pred) { for (const k of [...cache.keys()]) if (!pred || pred(k)) cache.delete(k); },
    get remaining() { return Math.max(0, maxCalls - stats.calls); }};
}

// TEST ONLY. table: key(origin.placeId|destination.placeId|mode) → partial leg. Marked mock: the
// production adapter refuses it, and every leg it returns carries source.mock=true.
export function mockProvider(table, {defaultMinutes = null} = {}) {
  const fn = async request => {
    const k = (request.origin.placeId || 'origin') + '>' + (request.destination.placeId || 'destination') + '|' + request.mode;
    const row = table[k] ?? (defaultMinutes == null ? null : {status: 'estimated', totalMinutes: defaultMinutes});
    if (!row) return unknownLeg(request, 'mock_missing');
    return {...unknownLeg(request, null), available: TIMED.includes(row.status), ...row,
      source: {provider: 'mock', label: 'TEST DATA', mock: true}, queriedAt: new Date().toISOString()};
  };
  fn.mock = true;
  return fn;
}

// Converts a routes/service.js calculateRoute() result (shape read on main 9a729fc) into a CourseLeg.
// Known fields: ok, provider, distanceM, durationS, fare, currency, transfers, arrivalAt, leaveAt,
// legs[{mode, durationS, departAt, arriveAt, walkS, role}], queriedAt, timing ('average'), live, reason.
export function fromRouteResult(r, request, {now = Date.now(), staleMinutes = 30} = {}) {
  if (!r || r.ok === false) {
    const noService = ['no_service', 'not_running', 'no_route_time'].includes(r?.reason);
    return {...unknownLeg(request, r?.reason || 'unavailable'), status: noService ? 'not_running' : 'unknown', running: noService ? false : null};
  }
  const legs = Array.isArray(r.legs) ? r.legs : [];
  const rides = legs.filter(l => l.mode && l.mode !== 'walk');
  const min = s => Number.isFinite(s) ? Math.round(s / 60) : null;
  const walkS = legs.filter(l => l.mode === 'walk').reduce((a, l) => a + (Number.isFinite(l.walkS) ? l.walkS : l.durationS || 0), 0);
  const moveS = legs.reduce((a, l) => a + (Number.isFinite(l.durationS) ? l.durationS : 0), 0);
  const leave = Date.parse(r.leaveAt || rides[0]?.departAt || ''), arrive = Date.parse(r.arrivalAt || rides.at(-1)?.arriveAt || '');
  const timed = rides.length && Number.isFinite(leave) && Number.isFinite(arrive) && arrive > leave;
  const total = timed ? Math.round((arrive - leave) / 60000) : min(r.durationS);
  let status = rides.length ? (r.live === true ? 'verified' : timed && r.timing !== 'average' ? 'scheduled' : 'estimated') : 'estimated';
  if (!Number.isFinite(total)) status = 'unknown';
  const boardAt = rides[0]?.departAt || null;
  const queried = Date.parse(r.queriedAt || '');
  if ((status === 'scheduled' || status === 'verified') && ((boardAt && Date.parse(boardAt) < now) ||
    (Number.isFinite(queried) && now - queried > staleMinutes * 60000))) status = 'needs_refresh';
  const transferS = legs.filter(l => l.role === 'transfer').reduce((a, l) => a + (l.durationS || 0), 0);
  return {status, available: TIMED.includes(status), mode: request?.mode || null,
    departAt: timed ? new Date(leave).toISOString() : null, boardAt, arriveAt: timed ? new Date(arrive).toISOString() : (r.arrivalAt || null),
    totalMinutes: total, moveMinutes: min(moveS) ?? min(r.durationS), walkMinutes: min(walkS),
    waitMinutes: timed ? Math.max(0, total - Math.round(moveS / 60)) : null, transferMinutes: min(transferS),
    transfers: rides.length ? rides.length - 1 : Number.isFinite(r.transfers) ? r.transfers : null,
    fare: Number.isFinite(r.fare) && r.currency ? {amount: r.fare, currency: r.currency} : null,
    source: {provider: r.provider || null, label: r.provider || null, mock: false}, queriedAt: r.queriedAt || null,
    running: true, refresh: status === 'needs_refresh', reason: null, distanceMetres: Number.isFinite(r.distanceM) ? r.distanceM : null};
}

// Integration hook: wraps calculateRoute(q,{signal}) from routes/service.js. Not used in this branch.
export function routesServiceProvider(calculateRoute, {now = () => Date.now()} = {}) {
  return async (request, {signal} = {}) => {
    const end = p => ({id: p.placeId || null, lat: p.lat, lng: p.lng, kind: p.placeId ? 'place' : 'point', name: p.name || ''});
    const q = {region: request.region, country: request.region === 'fukuoka' ? 'JP' : 'KR', mode: request.mode,
      origin: end(request.origin), destination: end(request.destination), lang: request.lang || 'ko', departureTime: request.departAt || undefined};
    return fromRouteResult(await calculateRoute(q, {signal}), request, {now: now()});
  };
}
