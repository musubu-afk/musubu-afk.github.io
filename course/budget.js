// Trip budget from a computed itinerary. Unknown is never 0: confirmed amounts are summed per
// currency, and everything without a confirmed amount is listed separately. No exchange rates.
export const CURRENCY = {nonsan: 'KRW', fukuoka: 'JPY'};

// itinerary: computeItinerary() result. Returns {currency, totals:{[cur]: n}, items:[...], unknown:[...]}
// item: {kind:'entrance'|'transport'|'meal'|'shop'|'other', label?, placeId?, amount|null, currency,
//        status:'confirmed'|'free'|'unknown'|'conflict'|'notApplicable', per?:'adult'|'group', optional?}
export function computeBudget(itinerary, {party = itinerary?.plan?.party || {adults: 1, children: 0}} = {}) {
  const plan = itinerary.plan, currency = CURRENCY[plan.region], items = [];
  const adults = Math.max(1, party.adults || 1), children = Math.max(0, party.children || 0);
  for (const day of itinerary.days) for (const e of day.entries) {
    if (e.type === 'visit') {
      const f = e.info.fee;
      if (f.status === 'free') items.push({kind: 'entrance', placeId: e.placeId, amount: 0, currency: f.currency, status: 'free'});
      else if (f.status === 'paid' && !children) items.push({kind: 'entrance', placeId: e.placeId, amount: f.amount * adults, currency: f.currency, status: 'confirmed', per: 'adult'});
      // Child fares are not in the catalog: with children the total is not confirmable.
      else if (f.status === 'paid') items.push({kind: 'entrance', placeId: e.placeId, amount: null, currency: f.currency, status: 'unknown', reason: 'childFare', adultAmount: f.amount});
      else items.push({kind: 'entrance', placeId: e.placeId, amount: null, currency: f.currency, status: f.status === 'conflict' ? 'conflict' : 'unknown'});
      for (const x of f.extras || []) items.push({kind: 'entrance', placeId: e.placeId, label: x.label, amount: x.amount, currency: f.currency, status: 'optional', optional: true});
    } else if (e.type === 'meal') {
      items.push({kind: 'meal', item: e.uid, amount: Number.isFinite(e.amount) ? e.amount : null, currency, status: Number.isFinite(e.amount) ? 'confirmed' : 'unknown', per: 'group', userInput: true});
    }
  }
  for (const l of itinerary.legs) {
    const mode = l.leg?.mode || plan.mode;
    if (mode === 'walk') continue; // walking has no fare
    if (mode === 'car') { items.push({kind: 'transport', from: l.from, to: l.to, amount: null, currency, status: 'unknown', reason: 'carCosts'}); continue; }
    if (mode === 'bike') { items.push({kind: 'transport', from: l.from, to: l.to, amount: null, currency, status: 'unknown', reason: 'bikeRental'}); continue; }
    const fare = l.leg?.fare;
    if (fare && Number.isFinite(fare.amount) && !children) items.push({kind: 'transport', from: l.from, to: l.to, amount: fare.amount * adults, currency: fare.currency, status: 'confirmed', per: 'adult', mock: !!l.leg.source?.mock});
    else items.push({kind: 'transport', from: l.from, to: l.to, amount: null, currency, status: 'unknown', reason: fare ? 'childFare' : 'fareUnknown'});
  }
  for (const o of plan.budget?.other || []) {
    const v = Number(o.amount);
    items.push({kind: o.kind === 'shop' ? 'shop' : 'other', label: o.label || '', amount: Number.isFinite(v) ? v : null, currency, status: Number.isFinite(v) ? 'confirmed' : 'unknown', userInput: true});
  }
  const totals = {};
  for (const i of items) if (['confirmed', 'free'].includes(i.status)) totals[i.currency] = (totals[i.currency] || 0) + i.amount;
  if (!Object.keys(totals).length) totals[currency] = 0;
  const unknown = items.filter(i => ['unknown', 'conflict'].includes(i.status));
  return {currency, totals, items, unknown, complete: !unknown.length, optional: items.filter(i => i.optional)};
}

export function formatMoney(amount, currency, lang = 'ko') {
  const locale = {ko: 'ko-KR', ja: 'ja-JP', en: 'en-US'}[lang] || 'ko-KR';
  return new Intl.NumberFormat(locale, {style: 'currency', currency, maximumFractionDigits: 0}).format(amount);
}
