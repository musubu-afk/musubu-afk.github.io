// Weather for course planning. Reuses visit/weather.js forecast() output (Open-Meteo, today and
// tomorrow only) read-only; no other or paid weather service. A date outside the forecast is
// "unknown" — never filled from climate averages or guesses.
//
// Thresholds are MUSUBU planning criteria (not official warnings), shown as such in the UI:
//   rainy: any hour 08–20 with precipitation probability ≥ 60 %, or ≥ 1 mm summed over 08–20
//   windy: any hour 08–20 with 10 m wind ≥ 36 km/h
//   storm: any hour 08–20 with a thunderstorm weather code (≥ 95)
//   hot ≥ 33 °C, cold ≤ 0 °C (hourly temperature, 08–20)
export const WEATHER_CRITERIA = Object.freeze({rainChance: 60, rainMm: 1, windKmh: 36, hot: 33, cold: 0, from: 8, to: 20});

const num = v => Number.isFinite(v) ? v : null;

// forecast: visit/weather.js forecast() result. Returns {provider, fetchedAt, byDate:{date: summary}}
export function fromVisitForecast(forecast, criteria = WEATHER_CRITERIA) {
  const byDate = {};
  if (!forecast || !Array.isArray(forecast.hours)) return {provider: null, fetchedAt: null, byDate};
  for (const h of forecast.hours) {
    const date = String(h.time || '').slice(0, 10), hour = Number(String(h.time || '').slice(11, 13));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(hour >= criteria.from && hour <= criteria.to)) continue;
    const d = byDate[date] ||= {date, hours: 0, rainChanceMax: null, rainMm: null, windMax: null, tempMin: null, tempMax: null, storm: false};
    d.hours++;
    const rc = num(h.rainChance), rain = num(h.rain), wind = num(h.wind), temp = num(h.temp);
    if (rc != null) d.rainChanceMax = Math.max(d.rainChanceMax ?? 0, rc);
    if (rain != null) d.rainMm = Math.round(((d.rainMm ?? 0) + rain) * 10) / 10;
    if (wind != null) d.windMax = Math.max(d.windMax ?? 0, wind);
    if (temp != null) { d.tempMin = Math.min(d.tempMin ?? temp, temp); d.tempMax = Math.max(d.tempMax ?? temp, temp); }
    if (Number.isFinite(h.code) && h.code >= 95) d.storm = true;
  }
  for (const d of Object.values(byDate)) {
    // A day needs most of the 08–20 window to be summarised; a partial day stays unknown.
    d.complete = d.hours >= (criteria.to - criteria.from + 1) - 2;
    d.rainy = (d.rainChanceMax ?? 0) >= criteria.rainChance || (d.rainMm ?? 0) >= criteria.rainMm;
    d.windy = (d.windMax ?? 0) >= criteria.windKmh;
    d.hot = (d.tempMax ?? -99) >= criteria.hot;
    d.cold = (d.tempMin ?? 99) <= criteria.cold;
    const sun = (forecast.days || []).find(x => x.date === d.date);
    d.sunrise = sun?.sunrise || null; d.sunset = sun?.sunset || null;
    d.outdoorRisk = d.complete && (d.rainy || d.windy || d.storm);
  }
  for (const [k, d] of Object.entries(byDate)) if (!d.complete) delete byDate[k];
  return {provider: forecast.provider || null, fetchedAt: forecast.fetchedAt || null, byDate};
}

// lookup(date) for the planner/itinerary: a summary or null (= unknown, not "fine").
export const weatherLookup = summary => date => summary?.byDate?.[date] || null;

// Suggestions for one day's visits from the weather and the place data. Never removes anything.
// entries: itinerary day entries; returns [{type, item, place}] where type is
// 'outdoorInRain' | 'outdoorInWind' | 'storm' | 'heat'.
export function weatherAdvice(day) {
  const w = day?.weather, out = [];
  if (!w) return out;
  for (const e of day.entries || []) {
    if (e.type !== 'visit' || e.info.outdoor !== true) continue;
    if (w.storm) out.push({type: 'storm', item: e.uid, place: e.placeId});
    else if (w.rainy) out.push({type: 'outdoorInRain', item: e.uid, place: e.placeId});
    else if (w.windy) out.push({type: 'outdoorInWind', item: e.uid, place: e.placeId});
    if (w.hot) out.push({type: 'heat', item: e.uid, place: e.placeId});
  }
  return out;
}
