// Trip budget from a computed itinerary. Unknown is never 0: amounts are split into
//   confirmed  — official entrance fees / official fares (operator data)
//   estimated  — route-provider fares (e.g. Google), shown as estimates
//   user       — amounts the user typed (meals, other, vehicle costs)
//   unknown    — no amount; listed, never summed
// Per currency (KRW/JPY), no exchange rates. Per-person amounts are multiplied by the party size;
// per-vehicle amounts (fuel, parking, tolls) are counted once per vehicle, never per person.
export const CURRENCY = {nonsan: 'KRW', fukuoka: 'JPY'};
export const COST_KIND = ['confirmed', 'estimated', 'user', 'unknown'];

const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };

// itinerary: computeItinerary() result.
// item: {kind:'entrance'|'transport'|'vehicle'|'meal'|'shop'|'other', day, placeId?, from?, to?, label?,
//        amount|null, currency, cost:'confirmed'|'estimated'|'user'|'unknown', status (03-A field), per:'person'|'vehicle'|'group',
//        unit? (per-person amount), reason?, optional?, mock?}
export function computeBudget(itinerary, {party = itinerary?.plan?.party || {adults: 1, children: 0}, vehicles = 1} = {}) {
  const plan = itinerary.plan, currency = CURRENCY[plan.region], items = [];
  const adults = Math.max(1, party.adults || 1), children = Math.max(0, party.children || 0), people = adults + children;
  const push = (x, cost) => items.push({...x, cost, status: cost === 'unknown' ? (x.status || 'unknown') : x.status || (cost === 'confirmed' ? 'confirmed' : cost)});
  for (const day of itinerary.days) for (const e of day.entries) {
    if (e.type === 'visit') {
      const f = e.info.fee, base = {kind: 'entrance', day: day.index, placeId: e.placeId, currency: f.currency, per: 'person'};
      if (f.status === 'free') push({...base, amount: 0, unit: 0, status: 'free'}, 'confirmed');
      // Child fares are not in the catalog: with children the entrance is not confirmable.
      else if (f.status === 'paid' && !children) push({...base, amount: f.amount * adults, unit: f.amount}, 'confirmed');
      else if (f.status === 'paid') push({...base, amount: null, reason: 'childFare', adultAmount: f.amount}, 'unknown');
      else push({...base, amount: null, status: f.status === 'conflict' ? 'conflict' : 'unknown', reason: f.status === 'conflict' ? 'feeConflict' : 'feeUnknown'}, 'unknown');
      for (const x of f.extras || []) push({...base, label: x.label, amount: x.amount, optional: true, status: 'optional'}, 'confirmed');
    } else if (e.type === 'meal') {
      const v = Number.isFinite(e.amount) ? e.amount : null;
      push({kind: 'meal', day: day.index, item: e.uid, amount: v, currency, per: 'group', userInput: true}, v == null ? 'unknown' : 'user');
    }
  }
  for (const l of itinerary.legs) {
    const mode = l.leg?.mode || plan.mode, base = {kind: 'transport', day: l.day, from: l.from, to: l.to, currency};
    if (mode === 'walk') continue; // walking has no fare
    if (mode === 'car' || mode === 'bike') {
      // Vehicle costs only when the route provider or the user supplies them (never estimated here).
      const vc = l.leg?.vehicleCosts;
      const known = vc && ['toll', 'parking', 'fuel'].filter(k => Number.isFinite(vc[k]));
      if (known?.length) for (const k of known) push({...base, kind: 'vehicle', label: k, amount: vc[k] * vehicles, per: 'vehicle'}, 'estimated');
      else push({...base, amount: null, per: mode === 'car' ? 'vehicle' : 'person', reason: mode === 'car' ? 'carCosts' : 'bikeRental'}, 'unknown');
      continue;
    }
    const fare = l.leg?.fare;
    if (!fare || !Number.isFinite(fare.amount)) { push({...base, amount: null, per: 'person', reason: 'fareUnknown'}, 'unknown'); continue; }
    const childOk = !children || Number.isFinite(fare.child);
    if (!childOk) { push({...base, amount: null, per: 'person', reason: 'childFare', adultAmount: fare.amount, currency: fare.currency}, 'unknown'); continue; }
    const amount = fare.amount * adults + (children ? fare.child * children : 0);
    push({...base, amount, unit: fare.amount, per: 'person', currency: fare.currency, mock: !!l.leg.source?.mock},
      fare.basis === 'official' ? 'confirmed' : 'estimated');
  }
  for (const o of plan.budget?.other || []) {
    const v = Number(o.amount), ok = o.amount !== null && o.amount !== '' && Number.isFinite(v);
    push({kind: o.kind === 'shop' ? 'shop' : o.kind === 'vehicle' ? 'vehicle' : 'other', label: o.label || '', amount: ok ? v : null, currency,
      per: o.kind === 'vehicle' ? 'vehicle' : 'group', userInput: true}, ok ? 'user' : 'unknown');
  }

  const totals = {}, byCost = {confirmed: {}, estimated: {}, user: {}}, byDay = itinerary.days.map(() => ({}));
  for (const i of items) {
    if (i.cost === 'unknown' || i.optional || !Number.isFinite(i.amount)) continue; // optional extras stay outside the total
    add(totals, i.currency, i.amount); add(byCost[i.cost], i.currency, i.amount);
    if (Number.isFinite(i.day) && byDay[i.day]) add(byDay[i.day], i.currency, i.amount);
  }
  if (!Object.keys(totals).length) totals[currency] = 0;
  const perPerson = Object.fromEntries(Object.entries(totals).map(([c, v]) => [c, Math.round(v / people)]));
  const unknown = items.filter(i => i.cost === 'unknown');
  const limit = Number(plan.budget?.limit);
  const overLimit = Number.isFinite(limit) && limit > 0 ? (totals[currency] || 0) > limit : false;
  return {currency, totals, byCost, byDay, perPerson, people, items, unknown, complete: !unknown.length,
    optional: items.filter(i => i.optional), limit: Number.isFinite(limit) && limit > 0 ? limit : null, overLimit,
    // Over the limit with unknown items still open: the real total can only be higher.
    atLeast: unknown.length > 0};
}

export function formatMoney(amount, currency, lang = 'ko') {
  const locale = {ko: 'ko-KR', ja: 'ja-JP', en: 'en-US'}[lang] || 'ko-KR';
  return new Intl.NumberFormat(locale, {style: 'currency', currency, maximumFractionDigits: 0}).format(amount);
}
