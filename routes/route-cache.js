// Same-condition route reuse for the open page only (memory; nothing is written to storage or the DB).
// - Road routes from openrouteservice (car, walk, bike) are kept for at most 5 minutes.
// - Transit (Google, TAGO, NAVITIME) is never kept: those providers limit caching of their content.
// - Identical requests already on the way are shared, whatever the mode, so a double click or a search
//   right after the automatic one does not ask the server twice.
export const ROUTE_TTL_MS = 5 * 60 * 1000;
const fixed = n => Number.isFinite(n) ? n.toFixed(6) : '';
const point = p => p ? [fixed(p.lat), fixed(p.lng), p.kind || '', p.placeId || p.id || ''].join(',') : '';
// Language is not part of the key: road steps carry both street names and English instructions
// (labelLang tells older responses apart), and transit is only shared while it is on the way.
export function routeKey(q) {
  return JSON.stringify([q.region, q.mode, point(q.origin), point(q.destination), (q.via || []).map(point),
    q.avoidTolls === true, q.allowLoggedOrigin === true, q.separateWalk === true, q.arrivalId || '']);
}
export function cacheable(q, r) {
  return !!r && r.ok === true && r.provider === 'ors' && q.mode !== 'transit';
}
function abortError() { return new DOMException('Aborted', 'AbortError'); }
export function createRouteCache({ ttl = ROUTE_TTL_MS, max = 30, now = () => Date.now() } = {}) {
  const store = new Map(), flights = new Map();
  const stats = { network: 0, cached: 0, shared: 0 };
  function fresh(key) {
    const entry = store.get(key);
    if (!entry) return null;
    if (now() - entry.at >= ttl) { store.delete(key); return null; }
    return entry;
  }
  function put(key, entry) {
    store.delete(key);
    while (store.size >= max) store.delete(store.keys().next().value);
    store.set(key, entry);
  }
  // run(signal) performs the request. Each caller may abort only its own wait; the request itself
  // stops when nobody is waiting any more (after the current task, so a remount can join it).
  function fetch(q, run, { signal, refresh = false } = {}) {
    if (signal?.aborted) return Promise.reject(abortError());
    // A simultaneous search for another departure must not inherit this itinerary.
    const key = q.mode === 'transit' && q.timeMode === 'depart'
      ? JSON.stringify([routeKey(q),q.departureTime]) : routeKey(q);
    if (refresh) store.delete(key);
    else {
      const hit = fresh(key);
      if (hit) { stats.cached++; return Promise.resolve({ r: hit.r, cached: true, at: hit.at, labelLang: hit.labelLang }); }
    }
    let flight = flights.get(key);
    if (flight && refresh) flight = null;
    if (!flight) {
      const ac = new AbortController(), labelLang = q.lang;
      flight = { ac, waiters: 0, labelLang };
      stats.network++;
      flight.promise = Promise.resolve().then(() => run(ac.signal)).then(r => {
        if (cacheable(q, r)) put(key, { r, at: now(), labelLang });
        return r;
      }).finally(() => { if (flights.get(key) === flight) flights.delete(key); });
      flight.promise.catch(() => {});
      flights.set(key, flight);
    } else stats.shared++;
    const current = flight;
    current.waiters++;
    return new Promise((resolve, reject) => {
      let done = false;
      const leave = () => {
        if (done) return; done = true;
        signal?.removeEventListener('abort', onAbort);
        current.waiters--;
        if (current.waiters === 0) setTimeout(() => {
          if (current.waiters === 0 && flights.get(key) === current) { flights.delete(key); current.ac.abort(); }
        }, 0);
      };
      const onAbort = () => { leave(); reject(abortError()); };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
      current.promise.then(r => { if (done) return; leave(); resolve({ r, cached: false, labelLang: current.labelLang }); },
        e => { if (done) return; leave(); reject(e); });
    });
  }
  return { fetch, stats, clear() { store.clear(); }, has: q => !!fresh(routeKey(q)), get size() { return store.size; } };
}
