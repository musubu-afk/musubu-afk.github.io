// Stop timestamps anchor waits. Suppress the breakdown if it cannot explain the published total.
export function scheduledWaits(q, route) {
  if (route.provider !== 'google' || q.mode !== 'transit') return {};
  const start = Date.parse(q.departureTime);
  let clock = start;
  const waits = {};
  for (const [i, leg] of route.legs.entries()) {
    if (!Number.isFinite(leg.durationS)) return {};
    if (leg.mode === 'walk') { clock += leg.durationS * 1000; continue; }
    const departure = Date.parse(leg.departAt), arrival = Date.parse(leg.arriveAt);
    if (![clock, departure, arrival].every(Number.isFinite) || departure < clock - 1000 || arrival < departure) return {};
    waits[i] = Math.max(0, (departure - clock) / 1000);
    clock = arrival;
  }
  const explained = route.legs.reduce((sum, leg, i) => sum + leg.durationS + (waits[i] || 0), 0);
  return Number.isFinite(route.durationS)
    && Math.abs(explained - route.durationS) <= 60
    && Math.abs((clock - start) / 1000 - route.durationS) <= 60 ? waits : {};
}
