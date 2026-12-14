// Course ↔ route-engine boundary. The course engine only sees CourseLeg objects. The route engine
// (routes/service.js calculateRoute and routes/course-timing.js courseTiming, maintained elsewhere)
// is injected at integration time and converted here. Nothing in this file imports routes/.
//
// CourseLeg (times are ISO strings with offset; durations are minutes; unknown = null, never 0):
// {
//   status: verified | scheduled | provider | estimated | reference | unknown | not_running | needs_refresh,
//   available,                 // a usable time exists (verified/scheduled/provider/estimated)
//   mode, when: 'now'|'future'|null, timeDependent,
//   searchAt,                  // the time the request starts from (= course "ready to leave" time)
//   leaveAt,                   // when the traveller must start moving (≥ searchAt)
//   boardAt, arriveAt,         // first boarding; arrival at the destination (final walk included)
//   totalMinutes,              // arriveAt − searchAt (pre-departure waiting included)
//   moveMinutes, walkMinutes, waitMinutes, preWaitMinutes, transferWaitMinutes, transferWalkMinutes,
//   transfers, distanceMetres,
//   fare: {amount, currency, basis:'official'|'provider', per:'person', child?} | null,
//   vehicleCosts: {toll?, parking?, fuel?} | null,   // per vehicle, never multiplied by people
//   source: {provider, kind:'official'|'provider'|'realtime'|'engine'|'test', label, mock},
//   serviceDate, validUntil, queriedAt, realtime, running, refresh, reason
// }
export const LEG_STATUS = Object.freeze({
  VERIFIED: 'verified',          // service and arrival individually confirmed (injected, never automatic)
  SCHEDULED: 'scheduled',        // official timetable for this departure (e.g. Fukuoka subway tables)
  PROVIDER: 'provider',          // the route provider's planned times (e.g. Google Routes transit)
  ESTIMATED: 'estimated',        // grounded estimate (road/walk/bike engine, average or headway timing)
  REFERENCE: 'reference',        // a reference route only: no usable time
  UNKNOWN: 'unknown',            // no usable information (engine pending, budget, error, departure unknown)
  NOT_RUNNING: 'not_running',    // the provider says there is no service
  NEEDS_REFRESH: 'needs_refresh' // missed, stale or contradictory: search again
});
const TIMED = ['verified', 'scheduled', 'provider', 'estimated'];
export const usable = leg => !!leg && TIMED.includes(leg.status) && Number.isFinite(leg.totalMinutes ?? leg.moveMinutes);

// Which provider names count as which kind of source. Unknown providers are treated as 'provider'.
export const SOURCE_KINDS = {ors: 'engine', openrouteservice: 'engine', google: 'provider', navitime: 'provider',
  'fukuoka-subway': 'official', subway: 'official', 'airport-shuttle': 'official', shuttle: 'official',
  tago: 'realtime', 'nonsan-gtfs': 'official', mock: 'test'};
export const sourceKind = provider => SOURCE_KINDS[String(provider || '').toLowerCase()] || 'provider';

// Cache policy by mode and source kind.
//  - Road/walk/bike results do not depend on the departure time: reuse for 5 minutes in page memory
//    (the same rule as routes/route-cache.js).
//  - Transit: only official timetables computed locally (and test data) are stored, and a stored
//    journey is reused only while it is still boardable (see reusable()). Provider (Google) and
//    realtime (TAGO) results are never stored beyond the in-flight request, as in the route planner.
export const DEFAULT_POLICY = {
  timeless: {modes: ['car', 'walk', 'bike'], ttlMs: 5 * 60000},
  transit: {storeKinds: ['official', 'test'], ttlMs: 10 * 60000, realtimeStaleMs: 180000, nowWindowMs: 5 * 60000}
};

const minutesOf = s => Number.isFinite(s) ? Math.round(s / 60) : null;
const iso = ms => Number.isFinite(ms) ? new Date(ms).toISOString() : null;

export function unknownLeg(request, reason = 'engine_pending') {
  return {status: 'unknown', available: false, mode: request?.mode || null, when: request?.when || null,
    timeDependent: request?.mode === 'transit', searchAt: request?.departAt || null, leaveAt: null, boardAt: null, arriveAt: null,
    totalMinutes: null, moveMinutes: null, walkMinutes: null, waitMinutes: null, preWaitMinutes: null,
    transferWaitMinutes: null, transferWalkMinutes: null, transfers: null, distanceMetres: null, fare: null, vehicleCosts: null,
    source: {provider: null, kind: null, label: null, mock: false}, serviceDate: null, validUntil: null, queriedAt: null,
    realtime: false, running: null, refresh: false, reason};
}

// Pair key: same endpoints, mode and language. The exact departure minute is added for transit.
const pointKey = x => x?.placeId || (Number.isFinite(x?.lat) ? x.lat.toFixed(5) + ',' + x.lng.toFixed(5) : 'none');
export const pairKey = req => [req.region, req.mode, pointKey(req.origin), pointKey(req.destination), req.lang || 'ko'].join('|');
export function requestKey(req) {
  if (req.mode !== 'transit') return pairKey(req) + '|any';
  const t = Date.parse(req.departAt || '');
  return pairKey(req) + '|' + (Number.isFinite(t) ? Math.floor(t / 60000) : 'none');
}

// A stored transit journey found for departure time T0 can serve a later request T (T0 ≤ T) only
// while T is not after its leave time: the journey is still catchable and, being the earliest
// arrival from T0, nothing better exists from T. A departed or stale journey is never reused.
export function reusable(entry, request, now, policy = DEFAULT_POLICY) {
  const leg = entry.leg;
  // Data validity carried by the leg itself (e.g. PR #70 validUntil = leave time) always wins.
  if (leg.validUntil && Number.isFinite(Date.parse(leg.validUntil)) && now >= Date.parse(leg.validUntil) && request.mode !== 'transit') return false;
  if (request.mode !== 'transit') return now - entry.at < policy.timeless.ttlMs;
  if (now - entry.at >= policy.transit.ttlMs) return false;
  if (leg.status === 'not_running') return Date.parse(entry.request.departAt) === Date.parse(request.departAt);
  const t0 = Date.parse(entry.request.departAt), t = Date.parse(request.departAt), leave = Date.parse(leg.leaveAt);
  if (![t0, t, leave].every(Number.isFinite)) return false;
  if (leg.realtime && now - Date.parse(leg.queriedAt || 0) >= policy.transit.realtimeStaleMs) return false;
  return t >= t0 && t <= leave && leave > now;
}

// In-flight sharing key. Transit uses the exact millisecond so that 09:00:00 and 09:00:40 never share
// one search (a bus leaving at 09:00:20 suits only the first). Stored results are matched by reusable().
const flightKey = req => req.mode !== 'transit' ? requestKey(req) : pairKey(req) + '|' + Date.parse(req.departAt || '');

// A transit result whose vehicle left while the search was running (or while a caller waited on a
// shared search) must not be used as catchable. A leave time already past when the search started is
// the provider's own judgement (PR #70 answers such searches with recheck) and is left to it.
function departed(leg, request, now, since) {
  if (request.mode !== 'transit' || !TIMED.includes(leg.status)) return false;
  const leave = Date.parse(leg.leaveAt || '');
  return Number.isFinite(leave) && leave < now && leave >= since;
}
const staleLeg = (leg, request) => ({...unknownLeg(request, 'departed'), status: 'needs_refresh', refresh: true,
  source: leg.source, queriedAt: leg.queriedAt});

// createRouteAdapter({provider, service, maxCalls, maxCallsByMode, production, policy, now})
//  provider(request, {signal}) → CourseLeg | Promise<CourseLeg>
//  service: a PR #70 createCourseRoutes() object. Its provider is used as is (no second wrapper) and
//    its Edge budget is the one that counts: the outer call budget is then unlimited unless given.
//  maxCalls: hard budget per adapter (planner page). Over budget → unknown('budget'), no call.
//  production: true refuses mock providers (mock results never reach visitors).
export function createRouteAdapter({provider = null, service = null, maxCalls, maxCallsByMode = {}, production = true,
  policy = DEFAULT_POLICY, now = () => Date.now()} = {}) {
  if (service && typeof service.provider === 'function') provider = service.provider;
  if (maxCalls === undefined) maxCalls = service ? Infinity : 24;
  const store = new Map(), inflight = new Map();
  const stats = {calls: 0, hits: 0, shared: 0, blocked: 0, overBudget: 0, skipped: 0, departed: 0, budget: maxCalls, byMode: {},
    get edge() { return service?.stats || null; }};
  const stamp = request => {
    const t = Date.parse(request.departAt || '');
    return {...request, when: request.mode !== 'transit' || !Number.isFinite(t) ? null : t <= now() + policy.transit.nowWindowMs ? 'now' : 'future'};
  };
  const lookup = request => (store.get(pairKey(request)) || []).find(e => reusable(e, request, now(), policy)) || null;
  const keep = (request, leg) => {
    const timeless = policy.timeless.modes.includes(request.mode);
    if (!timeless && !policy.transit.storeKinds.includes(leg.source?.kind)) return;
    if (!(TIMED.includes(leg.status) || leg.status === 'not_running')) return;
    const key = pairKey(request), maxAge = Math.max(policy.timeless.ttlMs, policy.transit.ttlMs);
    const list = (store.get(key) || []).filter(e => now() - e.at < maxAge);
    list.push({request, leg, at: now()});
    store.set(key, list.slice(-8));
  };
  // Each caller waits on the shared job through its own signal. The job itself is aborted only when
  // every caller has gone, so one cancelled screen never cancels another caller's search.
  function subscribe(flight, signal, request) {
    flight.users++;
    return new Promise(resolve => {
      let done = false;
      const leave = v => { if (done) return; done = true; flight.users--; resolve(v); };
      const onAbort = () => {
        leave(unknownLeg(request, 'aborted'));
        if (flight.users === 0 && !flight.settled) { flight.controller.abort(); if (inflight.get(flight.key) === flight) inflight.delete(flight.key); }
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, {once: true});
      flight.job.then(v => { signal?.removeEventListener('abort', onAbort);
        if (v && departed(v, request, now(), flight.startedAt)) { stats.departed++; v = staleLeg(v, request); }
        leave(v); });
    });
  }
  async function get(raw, {signal} = {}) {
    if (!raw?.origin || !raw?.destination) return unknownLeg(raw, 'endpoint');
    const request = stamp(raw);
    if (![request.origin, request.destination].every(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))) return unknownLeg(request, 'no_location');
    // A timetable search needs a departure time: never query transit from an unknown time.
    if (request.mode === 'transit' && !Number.isFinite(Date.parse(request.departAt || ''))) { stats.skipped++; return unknownLeg(request, 'departure_unknown'); }
    if (!provider) return unknownLeg(request, 'engine_pending');
    if (production && provider.mock) { stats.blocked++; return unknownLeg(request, 'mock_blocked'); }
    const hit = lookup(request);
    if (hit) { stats.hits++; return rebase(hit.leg, request); }
    const key = flightKey(request);
    if (inflight.has(key)) { stats.shared++; return subscribe(inflight.get(key), signal, request); }
    const modeUsed = stats.byMode[request.mode] || 0;
    if (stats.calls >= maxCalls || (Number.isFinite(maxCallsByMode[request.mode]) && modeUsed >= maxCallsByMode[request.mode])) {
      stats.overBudget++; return unknownLeg(request, 'budget');
    }
    if (signal?.aborted) return unknownLeg(request, 'aborted');
    stats.calls++; stats.byMode[request.mode] = modeUsed + 1;
    const flight = {key, users: 0, settled: false, startedAt: now(), controller: new AbortController()};
    flight.job = (async () => {
      try {
        const leg = await provider(request, {signal: flight.controller.signal});
        if (flight.controller.signal.aborted) return unknownLeg(request, 'aborted');
        const out = leg && typeof leg === 'object' ? {...unknownLeg(request, null), ...leg, when: request.when} : unknownLeg(request, 'empty');
        if (out.status === 'unknown' && !out.reason) out.reason = 'empty';
        out.available = usable(out);
        if (!departed(out, request, now(), flight.startedAt)) keep(request, out);
        return out;
      } catch (e) {
        return unknownLeg(request, flight.controller.signal.aborted || e?.name === 'AbortError' ? 'aborted' : 'error');
      } finally { flight.settled = true; if (inflight.get(key) === flight) inflight.delete(key); }
    })();
    inflight.set(key, flight);
    return subscribe(flight, signal, request);
  }
  return {get, stats, policy, service,
    invalidate(pred) {
      for (const [k, list] of [...store]) { const rest = pred ? list.filter(e => !pred(e)) : []; if (rest.length) store.set(k, rest); else store.delete(k); }
    },
    get remaining() { return service ? service.remaining : Math.max(0, maxCalls - stats.calls); }};
}

// PR #70 hookup in one line: createRouteAdapter for a createCourseRoutes() object.
export const courseServiceAdapter = (service, options = {}) => createRouteAdapter({...options, service});

// A reused transit journey keeps its vehicle times; its searchAt and pre-departure wait follow the
// new request. Road results keep their durations and carry no absolute times.
function rebase(leg, request) {
  const out = {...leg, searchAt: request.departAt || leg.searchAt, when: request.when, reused: true};
  if (request.mode === 'transit' && leg.leaveAt && leg.arriveAt && request.departAt) {
    const pre = Math.round((Date.parse(leg.leaveAt) - Date.parse(request.departAt)) / 60000);
    const inRoute = Math.max(0, (leg.waitMinutes ?? 0) - (leg.preWaitMinutes ?? 0));
    Object.assign(out, {preWaitMinutes: pre, waitMinutes: pre + inRoute,
      totalMinutes: Math.round((Date.parse(leg.arriveAt) - Date.parse(request.departAt)) / 60000)});
  }
  return out;
}

// TEST ONLY. table: 'originPlaceId>destPlaceId|mode' → partial leg (or function(request) → partial leg),
// or table itself a function(request). Marked mock: the production adapter refuses it.
export function mockProvider(table, {defaultMinutes = null} = {}) {
  const fn = async request => {
    const k = (request.origin.placeId || 'origin') + '>' + (request.destination.placeId || 'destination') + '|' + request.mode;
    let row = typeof table === 'function' ? table(request) : table[k];
    if (typeof row === 'function') row = row(request);
    row ??= defaultMinutes == null ? null : {status: 'estimated', totalMinutes: defaultMinutes, moveMinutes: defaultMinutes};
    if (!row) return unknownLeg(request, 'mock_missing');
    if (row.departAt && !row.leaveAt) row = {...row, leaveAt: row.departAt}; // 03-A test rows
    return {...unknownLeg(request, null), ...row, available: TIMED.includes(row.status),
      source: {provider: 'mock', kind: 'test', label: 'TEST DATA', mock: true}, queriedAt: row.queriedAt || new Date().toISOString()};
  };
  fn.mock = true;
  return fn;
}

// Gaps between vehicles minus the walking between them (same rule as routes/course-timing.js).
// The first platform wait is not a transfer. null when timestamps contradict each other.
export function transferWaitSeconds(legs) {
  let previous = null, walk = 0, total = 0;
  for (const leg of legs) {
    if (leg.mode === 'walk') { walk += leg.durationS || 0; continue; }
    const board = Date.parse(leg.departAt), alight = Date.parse(leg.arriveAt);
    if (!Number.isFinite(board) || !Number.isFinite(alight) || alight <= board) return null;
    if (previous !== null) { const wait = (board - previous) / 1000 - walk; if (!(wait >= 0)) return null; total += wait; }
    previous = alight; walk = 0;
  }
  return total;
}

// calculateRoute() result (main 9a729fc shape) → CourseLeg. When routes/course-timing.js is
// available, pass its output as options.timing: it then decides the times and verification.
// serviceVerified / arrivalVerified: only from an explicit per-trip review (never automatic).
// A realtime arrival alone (live:true) does not verify the journey.
export function fromRouteResult(r, request, {now = Date.now(), timing = null, serviceVerified = false, arrivalVerified = false,
  policy = DEFAULT_POLICY} = {}) {
  const base = unknownLeg(request, null);
  if (!r || r.ok === false) {
    const noService = ['no_service', 'not_running', 'no_route_time', 'service_ended'].includes(r?.reason);
    return {...base, status: r?.reference ? 'reference' : noService ? 'not_running' : 'unknown', running: noService ? false : null,
      reason: r?.reason || 'unavailable', source: {provider: r?.provider || null, kind: r?.provider ? sourceKind(r.provider) : null, label: r?.provider || null, mock: false}};
  }
  const provider = r.provider || null, kind = sourceKind(provider);
  const legs = Array.isArray(r.legs) ? r.legs : [];
  const rides = legs.filter(l => l.mode && l.mode !== 'walk');
  const first = legs.findIndex(l => l.mode && l.mode !== 'walk'), last = legs.findLastIndex(l => l.mode && l.mode !== 'walk');
  const walkS = legs.filter(l => l.mode === 'walk').reduce((a, l) => a + (Number.isFinite(l.walkS) ? l.walkS : l.durationS || 0), 0);
  // Ride time from the vehicle's own timestamps when given (durationS may include platform waiting).
  const rideS = l => { const d = (Date.parse(l.arriveAt || '') - Date.parse(l.departAt || '')) / 1000; return Number.isFinite(d) && d >= 0 ? d : l.durationS || 0; };
  const moveS = walkS + rides.reduce((a, l) => a + rideS(l), 0);
  const common = {...base, mode: request?.mode || null, transfers: rides.length ? rides.length - 1 : Number.isFinite(r.transfers) ? r.transfers : null,
    distanceMetres: Number.isFinite(r.distanceM) ? r.distanceM : null,
    fare: Number.isFinite(r.fare) && r.currency ? {amount: r.fare, currency: r.currency, basis: kind === 'official' ? 'official' : 'provider', per: 'person',
      ...(Number.isFinite(r.fareChild) ? {child: r.fareChild} : {})} : null,
    vehicleCosts: r.vehicleCosts && typeof r.vehicleCosts === 'object' ? r.vehicleCosts : null,
    source: {provider, kind, label: provider, mock: false}, queriedAt: r.queriedAt || null, running: true,
    realtime: r.live === true && request?.when !== 'future'};

  // Time-independent modes (car/walk/bike): a duration from the engine, no timetable.
  if (request?.mode !== 'transit') {
    const total = minutesOf(r.durationS);
    return {...common, status: Number.isFinite(total) ? 'estimated' : 'unknown', available: Number.isFinite(total), timeDependent: false,
      totalMinutes: total, moveMinutes: total, walkMinutes: request?.mode === 'walk' ? total : minutesOf(walkS) || 0,
      waitMinutes: 0, preWaitMinutes: 0, transferWaitMinutes: 0, transferWalkMinutes: 0, reason: Number.isFinite(total) ? null : 'no_duration',
      validUntil: iso(Date.parse(r.queriedAt || '') + policy.timeless.ttlMs)};
  }
  if (timing) return fromCourseTiming(timing, r, request, {now, common, policy});
  if (!rides.length) {
    // A transit search that only found a walk: usable as an engine estimate with no timetable.
    const total = minutesOf(r.durationS);
    return {...common, status: r.walkOnly && Number.isFinite(total) ? 'estimated' : 'unknown', available: !!r.walkOnly && Number.isFinite(total),
      timeDependent: false, totalMinutes: total, moveMinutes: total, walkMinutes: total, waitMinutes: 0, preWaitMinutes: 0,
      transferWaitMinutes: 0, transferWalkMinutes: 0, reason: r.walkOnly ? null : 'no_rides'};
  }

  const searchAt = Date.parse(request?.departAt || r.queriedAt || '');
  const walkBefore = legs.slice(0, first).reduce((a, l) => a + (l.durationS || 0), 0);
  const walkAfter = legs.slice(last + 1).reduce((a, l) => a + (l.durationS || 0), 0);
  const boardAt = Date.parse(rides[0].departAt || ''), alightAt = Date.parse(rides.at(-1).arriveAt || '');
  const leaveAt = Date.parse(r.leaveAt || '') || (Number.isFinite(boardAt) ? boardAt - walkBefore * 1000 : NaN);
  // Arrival is at the destination point, so the walk after the last vehicle is included.
  const arriveAt = Date.parse(r.arrivalAt || '') || (Number.isFinite(alightAt) ? alightAt + walkAfter * 1000 : NaN);
  const transferS = transferWaitSeconds(legs);
  const timed = [searchAt, leaveAt, boardAt, arriveAt].every(Number.isFinite) && arriveAt > leaveAt && transferS !== null;
  if (!timed) {
    return {...common, status: r.reference ? 'reference' : 'unknown', available: false, timeDependent: true,
      moveMinutes: minutesOf(moveS), walkMinutes: minutesOf(walkS), reason: transferS === null ? 'inconsistent_times' : 'no_times'};
  }
  const estimatedParts = r.timing === 'average' || legs.some(l => l.interval || l.estimated);
  let status = estimatedParts ? 'estimated' : kind === 'official' ? 'scheduled' : 'provider';
  if (serviceVerified === true && arrivalVerified === true && !estimatedParts && !r.warnings?.length && !r.reference) status = 'verified';
  let reason = null;
  if (leaveAt < searchAt) { status = 'needs_refresh'; reason = 'leave_before_ready'; }
  if (request?.when !== 'future' && boardAt < now) { status = 'needs_refresh'; reason = 'missed'; }
  if (common.realtime && now - Date.parse(r.queriedAt || 0) >= policy.transit.realtimeStaleMs) { status = 'needs_refresh'; reason = 'stale_realtime'; }
  const preWait = Math.max(0, leaveAt - searchAt) / 60000, span = (arriveAt - leaveAt) / 60000;
  const transferWalkS = legs.slice(first + 1, last).filter(l => l.mode === 'walk').reduce((a, l) => a + (l.durationS || 0), 0);
  return {...common, status, available: TIMED.includes(status), timeDependent: true, searchAt: iso(searchAt), leaveAt: iso(leaveAt),
    boardAt: iso(boardAt), arriveAt: iso(arriveAt), totalMinutes: Math.round((arriveAt - searchAt) / 60000), moveMinutes: minutesOf(moveS),
    walkMinutes: minutesOf(walkS), preWaitMinutes: Math.round(preWait), waitMinutes: Math.round(preWait + Math.max(0, span - moveS / 60)),
    transferWaitMinutes: minutesOf(transferS), transferWalkMinutes: minutesOf(transferWalkS),
    serviceDate: r.serviceDate || null, refresh: status === 'needs_refresh', reason,
    validUntil: iso(common.realtime ? Date.parse(r.queriedAt) + policy.transit.realtimeStaleMs : leaveAt)};
}

// routes/course-timing.js courseTiming() output (PR #67, ec8f856: searchAt, source, serviceDate, requiresRequery,
// valid, verification, leaveAt, arrivalAt, durationS, movementS, walkS, transferWalkS, waitS, transferWaitS) → CourseLeg.
export function fromCourseTiming(t, route, request, {now = Date.now(), common = null, policy = DEFAULT_POLICY} = {}) {
  void now;
  const base = common || {...unknownLeg(request, null), source: {provider: t.source || route?.provider || null,
    kind: sourceKind(t.source || route?.provider), label: t.source || route?.provider || null, mock: false}, queriedAt: route?.queriedAt || null, running: true};
  const kind = base.source?.kind;
  const planned = kind === 'official' ? 'scheduled' : 'provider';
  // verification 'verified' needs valid === true (set only from an explicit review); otherwise planned.
  const map = {verified: t.valid === true ? 'verified' : planned, scheduled: planned, recheck: 'needs_refresh', reference: 'reference', unknown: 'unknown'};
  let status = t.requiresRequery ? 'needs_refresh' : map[t.verification] || 'unknown';
  const has = Number.isFinite(t.durationS) && !!t.leaveAt && !!t.arrivalAt;
  if (!has && TIMED.includes(status)) status = 'unknown';
  const leave = Date.parse(t.leaveAt || ''), search = Date.parse(t.searchAt || request?.departAt || '');
  const firstRide = (route?.legs || []).find(l => l.mode && l.mode !== 'walk');
  return {...base, status, available: TIMED.includes(status), timeDependent: true,
    searchAt: Number.isFinite(search) ? iso(search) : null, leaveAt: t.leaveAt || null, boardAt: firstRide?.departAt || null, arriveAt: t.arrivalAt || null,
    totalMinutes: minutesOf(t.durationS), moveMinutes: minutesOf(t.movementS), walkMinutes: minutesOf(t.walkS),
    waitMinutes: minutesOf(t.waitS), preWaitMinutes: Number.isFinite(leave) && Number.isFinite(search) ? Math.max(0, Math.round((leave - search) / 60000)) : null,
    transferWaitMinutes: minutesOf(t.transferWaitS), transferWalkMinutes: minutesOf(t.transferWalkS),
    serviceDate: t.serviceDate || null, refresh: status === 'needs_refresh', reason: status === 'needs_refresh' ? 'recheck' : has ? null : 'no_times',
    validUntil: iso(base.realtime ? Date.parse(base.queriedAt || 0) + policy.transit.realtimeStaleMs : leave)};
}

// Integration hook. calculateRoute(q, {signal, ...extra}) from routes/service.js; courseTiming from
// routes/course-timing.js (optional, transit only). extra: what the route planner passes today (account, walk).
export function routesServiceProvider(calculateRoute, {now = () => Date.now(), courseTiming = null, extra = {}, timingCache} = {}) {
  return async (request, {signal} = {}) => {
    const end = p => ({id: p.placeId || null, lat: p.lat, lng: p.lng, kind: p.placeId ? 'place' : 'point', name: p.name || ''});
    const q = {region: request.region, country: request.region === 'fukuoka' ? 'JP' : 'KR', mode: request.mode,
      origin: end(request.origin), destination: end(request.destination), lang: request.lang || 'ko',
      departureTime: request.departAt || undefined, timeMode: request.when === 'future' ? 'depart' : 'now',
      when: request.departAt || undefined, searchedAt: request.departAt || undefined};
    const route = await calculateRoute(q, {...extra, signal});
    const t = now();
    const timing = courseTiming && request.mode === 'transit' && route?.ok ? courseTiming(route, q, {now: t, cache: timingCache}) : null;
    return fromRouteResult(route, request, {now: t, timing});
  };
}
