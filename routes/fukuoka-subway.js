// Fukuoka City Subway journey planner that runs in the browser on official open data.
// Data: routes/data/fukuoka-subway.json, built by tools/subway/build_fukuoka_subway.py from
//   福岡市交通局 時刻表 (Excel, Fukuoka City open-data terms / CC BY 4.0), BODIK station list (CC BY),
//   the official fare table (令和8年4月1日), MLIT 国土数値情報 鉄道データ N02 (CC BY 4.0, processed) and
//   the Cabinet Office holiday list.
// Scope: the three subway lines only (空港線・箱崎線・七隈線). No realtime data. JR, Nishitetsu and buses are
// not searched. Walking and transfer times here are estimates until a walking route is confirmed.

export const SUBWAY_PROVIDER = 'fukuoka-subway';
const DAY = 86400;
const JST = 9 * 3600 * 1000;
// Estimates (no official figure is published): labelled as such wherever they are shown.
export const ESTIMATE = {
  walkSpeed: 1.2,          // m/s (about 4.3 km/h)
  detour: 1.3,             // straight line × detour factor, used only to pre-select stations
  entry: 120,              // station entrance → platform
  exit: 60,                // platform → station exit
  sameLine: 60,            // change trains on the same line at one station
  transfer: { '中洲川端': 120, '博多': 360 }, // between lines inside the gates
  accessRadius: 1500,      // straight-line metres for candidate stations
  maxAccess: 2500,         // beyond this no station is offered
};

let pending = null;
export function loadSubway(fetchImpl = globalThis.fetch) {
  if (!pending) {
    const url = new URL('./data/fukuoka-subway.json?v=sub1', import.meta.url);
    pending = fetchImpl(url).then(r => { if (!r.ok) throw new Error('subway_data'); return r.json(); })
      .catch(e => { pending = null; throw e; });
  }
  return pending;
}

const rad = d => d * Math.PI / 180;
export function metres(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export function walkEstimate(a, b) { return Math.round(metres(a, b) * ESTIMATE.detour / ESTIMATE.walkSpeed); }

// --- calendar -------------------------------------------------------------------------------
const pad = n => String(n).padStart(2, '0');
export function jstDate(ms) { const d = new Date(ms + JST); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
export function jstSeconds(ms) { const d = new Date(ms + JST); return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds(); }
function shiftDate(date, days) { const d = new Date(Date.parse(date + 'T00:00:00Z') + days * DAY * 1000); return d.toISOString().slice(0, 10); }
function serviceMidnight(date) { return Date.parse(date + 'T00:00:00+09:00'); }

// Cabinet Office 祝日法 Art. 3(2)/(3). These distinctions are not in the CSV,
// which just says 休日. See tools/subway/CALENDAR.md for operator notices.
const holidayKind = new Map([
  ['2026-05-06', 'substitute'], ['2026-09-22', 'citizensHoliday'], ['2027-03-22', 'substitute']
]);
const extraServices = new Map([['2026-07-15', 2300], ['2026-11-08', 2351]]);

// Fukuoka City Subway only. Other operators resolve their own service dates.
// YYYY-MM-DD is the service date, including any departures after 24:00.
export function dayType(data, date) {
  const ms = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date)
    return { type: null, calendarDay: 'unknown', warnings: ['holidaysUnknown'] };
  const warnings = [];
  const weekday = new Date(ms).getUTCDay();
  const holiday = data.holidays.includes(date);
  const calendarDay = holiday ? holidayKind.get(date) || 'holiday'
    : weekday === 0 ? 'sunday' : weekday === 6 ? 'saturday' : 'weekday';
  const special = date >= '2026-08-13' && date <= '2026-08-15';
  const type = special || holiday || weekday === 0 ? 'holiday' : calendarDay;
  const md = date.slice(5);
  if (md >= '12-29' || md <= '01-03') warnings.push('yearEnd');
  if (!special && md >= '08-13' && md <= '08-15') warnings.push('obon');
  const reference = warnings.length > 0;
  // Extra trains are not in the regular feed. Don't invent times or repeat the event annually.
  const notice = special ? 2322 : extraServices.get(date);
  if (extraServices.has(date)) warnings.push('extraTrains');
  const known = date >= '2026-01-01' && date <= data.holidaysThrough;
  if (!known) warnings.push('holidaysUnknown');
  const unavailable = new Set();
  for (const [line, from] of Object.entries(data.validFrom)) {
    if (date < from) warnings.push('beforeTimetable:' + line);
    const to = typeof data.validTo === 'string' ? data.validTo : data.validTo?.[line];
    if (date < from || (to && date > to)) unavailable.add(line);
  }
  return { type: known ? type : null, calendarDay: known ? calendarDay : 'unknown', warnings, reference, unavailable,
    notice: notice ? 'https://subway.city.fukuoka.lg.jp/topics/detail.php?id=' + notice : null };
}

// --- network --------------------------------------------------------------------------------
const prepared = new WeakMap();
function model(data) {
  let m = prepared.get(data);
  if (m) return m;
  const lineAt = data.stations.map(s => s.lines);
  const connections = {};
  const trips = {};
  for (const [day, list] of Object.entries(data.trips)) {
    const out = [], expanded = [];
    for (const [id, row] of list.entries()) {
      const p = data.patterns[row[0]];
      const times = [row[1], row[1]];
      let cur = row[1];
      for (const d of row.slice(2)) { cur += d; times.push(cur); }
      const arr = p.s.map((_, i) => times[2 * i]), dep = p.s.map((_, i) => times[2 * i + 1]);
      expanded.push({ s: p.s, arr, dep, lines: p.l, headsign: p.h, usedLines: [...new Set(p.l)] });
      for (let i = 0; i < p.s.length - 1; i++) out.push([dep[i], arr[i + 1], p.s[i], p.s[i + 1], id, i, p.l[i]]);
    }
    out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    connections[day] = out; trips[day] = expanded;
  }
  m = { lineAt, connections, trips };
  prepared.set(data, m);
  return m;
}

export function transferSeconds(data, station, fromLine, toLine) {
  if (fromLine === toLine) return ESTIMATE.sameLine;
  return ESTIMATE.transfer[data.stations[station].ja] ?? 300;
}

// Earliest-arrival search with at most `maxRides` trains (round-based connection scan).
// access: [{station, ready}] seconds of the service day; returns labels per round.
function scan(data, m, day, access, maxRides, excluded, exits) {
  let bestArrival = Infinity;
  const cons = m.connections[day], trips = m.trips[day];
  const rounds = [];
  let ready = new Map();
  for (const a of access) {
    const cur = ready.get(a.station);
    const entry = { time: a.ready, line: null, label: null, access: a };
    if (!cur || cur.time > a.ready) ready.set(a.station, entry);
  }
  for (let k = 1; k <= maxRides; k++) {
    const best = new Map();
    const boarded = new Map();
    const readyAt = (station, line) => {
      const r = ready.get(station);
      if (!r) return Infinity;
      if (!r.label) return r.time; // from the street: any line
      return r.time + transferSeconds(data, station, r.label.line, line);
    };
    // Each round starts with an empty onboard set. Skip departures before
    // anyone can reach a platform and stop once even a zero-time ride would
    // be slower than the best door-to-door arrival already found.
    let earliest = Infinity;
    for (const r of ready.values()) earliest = Math.min(earliest, r.time);
    let lo = 0, hi = cons.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cons[mid][0] < earliest) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < cons.length && cons[i][0] <= bestArrival; i++) {
      const [dep, arr, from, to, trip, hop, line] = cons[i];
      if (excluded?.has(trip)) continue;
      let b = boarded.get(trip);
      if (!b && readyAt(from, line) <= dep) {
        b = { hop, from, prev: ready.get(from) };
        boarded.set(trip, b);
      }
      if (!b) continue;
      const exit = exits.get(to);
      if (exit) bestArrival = Math.min(bestArrival, arr + ESTIMATE.exit + exit.walk);
      const cur = best.get(to);
      if (!cur || arr < cur.time) best.set(to, { time: arr, label: { trip, boardHop: b.hop, alightHop: hop + 1, line, prev: b.prev, day } });
    }
    rounds.push(best);
    // Next round may start from a station reached in this round (with transfer time) — keep the earlier label.
    const next = new Map();
    for (const [s, v] of best) next.set(s, { time: v.time, label: v.label });
    ready = next;
    if (!best.size) break;
  }
  return { rounds, trips };
}

function chain(label) {
  const rides = [];
  let cur = { label };
  while (cur && cur.label) { rides.unshift(cur.label); cur = cur.label.prev; }
  return { rides, access: cur?.access };
}

// --- geometry -------------------------------------------------------------------------------
function slice(shape, a, b) {
  const pts = shape.p, out = [];
  const at = x => { const i = Math.min(Math.floor(x), pts.length - 2), f = x - i; const p = pts[i], q = pts[i + 1]; return [p[1] + (q[1] - p[1]) * f, p[0] + (q[0] - p[0]) * f]; };
  const lo = Math.min(a, b), hi = Math.max(a, b);
  out.push(at(lo));
  for (let i = Math.ceil(lo); i <= Math.floor(hi); i++) if (i > lo && i < hi) out.push([pts[i][1], pts[i][0]]);
  out.push(at(hi));
  return a <= b ? out : out.reverse();
}
function pathLength(coords) {
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += metres({ lat: coords[i - 1][1], lng: coords[i - 1][0] }, { lat: coords[i][1], lng: coords[i][0] });
  return Math.round(m);
}
function stationOnLine(data, station, line) {
  const order = data.lines[line].order, i = order.indexOf(station), sh = data.shapes[line];
  return { pos: sh.at[i], point: [sh.platform[i][1], sh.platform[i][0]] };
}
export function code(data, station, line) {
  const codes = data.stations[station].code;
  const prefix = { airport: 'K', hakozaki: 'H', nanakuma: 'N' }[line];
  return codes.find(c => c.startsWith(prefix)) || codes[0];
}

// --- departure board ------------------------------------------------------------------------
// Trains of one service day that call at `board` and then, later on the same train, at `alight` (so a train that
// terminates short of `alight`, turns off on another branch or runs the other way is never listed). Times are
// seconds of that service day (24:xx after midnight stays above 86400) from the official timetable; no realtime.
export function legDepartures(data, { date, board, alight, fromS = -Infinity, count = 3 }) {
  if (!Number.isInteger(board) || !Number.isInteger(alight) || typeof date !== 'string') return [];
  const day = dayType(data, date);
  const trips = model(data).trips[day.type] || [];
  const midnight = serviceMidnight(date), list = [];
  for (const t of trips) {
    if (day.unavailable.size && t.usedLines.some(l => day.unavailable.has(l))) continue;
    const i = t.s.indexOf(board);
    if (i < 0 || i === t.s.length - 1) continue;
    const j = t.s.indexOf(alight, i + 1);
    if (j < 0 || t.dep[i] < fromS) continue;
    list.push({ departS: t.dep[i], arriveS: t.arr[j], headsign: t.headsign, stops: j - i,
      departAt: midnight + t.dep[i] * 1000, arriveAt: midnight + t.arr[j] * 1000 });
  }
  list.sort((a, b) => a.departS - b.departS || a.arriveS - b.arriveS);
  // Two trips leaving at the same minute towards the same place are one row for the visitor.
  return list.filter((d, k) => !k || d.departS !== list[k - 1].departS).slice(0, count);
}
export function nextServiceDate(date) { return shiftDate(date, 1); }

// --- planning -------------------------------------------------------------------------------
function candidates(data, point, override) {
  const list = data.stations.map((s, station) => {
    const d = metres(point, s);
    const fixed = override?.[station];
    return { station, straight: d, walk: Number.isFinite(fixed) ? fixed : walkEstimate(point, s), confirmed: Number.isFinite(fixed) };
  }).filter(c => c.straight <= ESTIMATE.maxAccess).sort((a, b) => a.straight - b.straight);
  return list.filter((c, i) => c.straight <= ESTIMATE.accessRadius || i < 2);
}

function ride(data, day, trips, r, lang) {
  const t = trips[r.trip];
  const from = t.s[r.boardHop], to = t.s[r.alightHop];
  const lines = t.lines.slice(r.boardHop, r.alightHop);
  const name = s => lang === 'en' ? data.stations[s].en : data.stations[s].ja;
  const geometry = [];
  let i = r.boardHop;
  while (i < r.alightHop) {
    const line = t.lines[i];
    let j = i;
    while (j < r.alightHop && t.lines[j] === line) j++;
    const a = stationOnLine(data, t.s[i], line).pos, b = stationOnLine(data, t.s[j], line).pos;
    const part = slice(data.shapes[line], a, b);
    geometry.push(...(geometry.length ? part.slice(1) : part));
    i = j;
  }
  const first = lines[0], last = lines[lines.length - 1];
  const midnight = serviceMidnight(day.date);
  const lineNames = [...new Set(lines)].map(l => lang === 'en' ? data.lines[l].en : data.lines[l].ja);
  const headsign = data.stations.find(s => s.ja === t.headsign);
  return {
    mode: 'rail', serviceDate: day.date, line: first, lines: [...new Set(lines)], color: data.lines[first].color,
    label: lineNames.join(' → '),
    headsign: lang === 'en' && headsign ? headsign.en : t.headsign,
    board: `${name(from)} (${code(data, from, first)})`, alight: `${name(to)} (${code(data, to, last)})`,
    boardStation: from, alightStation: to,
    checkpoints: t.s.slice(r.boardHop, r.alightHop + 1).map((index, j) => ({
      lat: data.stations[index].lat, lng: data.stations[index].lng,
      scheduled: midnight + (j ? t.arr[r.boardHop+j] : t.dep[r.boardHop]) * 1000
    })),
    boardPoint: stationOnLine(data, from, first).point, alightPoint: stationOnLine(data, to, last).point,
    departAt: new Date(midnight + t.dep[r.boardHop] * 1000).toISOString(),
    arriveAt: new Date(midnight + t.arr[r.alightHop] * 1000).toISOString(),
    departS: t.dep[r.boardHop], arriveS: t.arr[r.alightHop],
    stops: r.alightHop - r.boardHop,
    stopNames: t.s.slice(r.boardHop + 1, r.alightHop).map(name), stopStations: t.s.slice(r.boardHop + 1, r.alightHop),
    headsignJa: t.headsign,
    durationS: t.arr[r.alightHop] - t.dep[r.boardHop],
    distanceM: pathLength(geometry), geometry,
    agencies: [{ name: lang === 'en' ? 'Fukuoka City Subway' : '福岡市地下鉄', uri: 'https://subway.city.fukuoka.lg.jp/' }],
    through: t.headsign && !data.stations.some(s => s.ja === t.headsign),
  };
}

export function fare(data, from, to) {
  const zone = data.fares.zones[from][to];
  if (!zone) return null;
  return { zone, adult: data.fares.adult[zone - 1], child: data.fares.child[zone - 1] };
}

function build(data, day, trips, label, egress, origin, destination, lang) {
  const { rides, access } = chain(label);
  const legs = [], name = s => lang === 'en' ? data.stations[s].en : data.stations[s].ja;
  const railLegs = rides.map(r => ride(data, day, trips, r, lang));
  const firstRail = railLegs[0], lastRail = railLegs[railLegs.length - 1];
  const st = data.stations;
  // Walking legs include the estimated time between the street and the platform (stationS).
  legs.push({ mode: 'walk', durationS: access.walk + ESTIMATE.entry, walkS: access.walk, stationS: ESTIMATE.entry,
    distanceM: null, estimated: !access.confirmed, geometry: null,
    walkFrom: origin, walkTo: { lat: st[firstRail.boardStation].lat, lng: st[firstRail.boardStation].lng, name: name(firstRail.boardStation) },
    station: firstRail.boardStation, role: 'access' });
  let transferS = 0;
  for (const [i, leg] of railLegs.entries()) {
    if (i) {
      const prev = railLegs[i - 1], seconds = transferSeconds(data, leg.boardStation, prev.lines.at(-1), leg.line);
      transferS += seconds;
      // A change of line inside the gates is a short walk (estimated); the same line changes on the platform.
      if (prev.lines.at(-1) !== leg.line) legs.push({ mode: 'walk', role: 'transfer', durationS: seconds, distanceM: null,
        estimated: true, geometry: null, station: leg.boardStation, transferAt: name(leg.boardStation) });
    }
    legs.push(leg);
  }
  legs.push({ mode: 'walk', durationS: egress.walk + ESTIMATE.exit, walkS: egress.walk, stationS: ESTIMATE.exit,
    distanceM: null, estimated: !egress.confirmed, geometry: null,
    walkFrom: { lat: st[lastRail.alightStation].lat, lng: st[lastRail.alightStation].lng, name: name(lastRail.alightStation) }, walkTo: destination,
    station: lastRail.alightStation, role: 'egress' });
  const midnight = serviceMidnight(day.date);
  const leaveAt = firstRail.departS - ESTIMATE.entry - access.walk;
  const arriveS = lastRail.arriveS + ESTIMATE.exit + egress.walk;
  const rideS = railLegs.reduce((n, l) => n + l.durationS, 0);
  const waitS = railLegs.reduce((n, l, i) => n + (i ? l.departS - railLegs[i - 1].arriveS : 0), 0) - transferS;
  const f = fare(data, firstRail.boardStation, lastRail.alightStation);
  const used = new Set(railLegs.flatMap(l => l.lines));
  const starts = [...used].map(l => data.validFrom[l]).sort();
  const ends = [...used].map(l => data.validTo?.[l]).filter(Boolean).sort();
  return {
    ok: true, provider: SUBWAY_PROVIDER, timing: 'schedule', legs,
    fare: f ? f.adult : null, childFare: f ? f.child : null, fareZone: f ? f.zone : null, currency: 'JPY',
    transfers: railLegs.length - 1,
    rideS, waitS: Math.max(0, waitS), transferS, walkS: access.walk + egress.walk, stationS: ESTIMATE.entry + ESTIMATE.exit,
    startWaitS: Math.max(0, leaveAt - day.now),
    leaveAt: new Date(midnight + leaveAt * 1000).toISOString(),
    arrivalAt: new Date(midnight + arriveS * 1000).toISOString(), arriveS: arriveS + (day.offset || 0),
    durationS: arriveS - leaveAt,
    distanceM: null,
    serviceDate: day.date, dayType: day.type, calendarDay: day.calendarDay,
    checkedAt: data.generated, validFrom: starts.at(-1), validTo: typeof data.validTo === 'string' ? data.validTo : ends[0] || null,
    calendarThrough: data.holidaysThrough, notice: day.notice, reference: day.reference,
    warnings: day.warnings.filter(w => !w.startsWith('beforeTimetable:') || used.has(w.split(':')[1])),
    key: rides.map(r => day.date + ':' + r.trip + ':' + r.boardHop + '-' + r.alightHop).join('|'),
    estimated: legs.some(l => l.estimated),
  };
}

// Plan door-to-door options. departAt: epoch ms. override: {access:{station:seconds}, egress:{station:seconds}}
// confirmed walking times (from a routing service) that replace the estimates for those stations.
export function planSubway(data, { origin, destination, departAt, lang = 'ja', override = {}, maxOptions = 3, maxRides = 3 }) {
  const valid = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
  if (!valid(origin) || !valid(destination) || !Number.isFinite(departAt)) return { ok: false, reason: 'invalid' };
  const m = model(data);
  const from = candidates(data, origin, override.access), to = candidates(data, destination, override.egress);
  if (!from.length || !to.length) return { ok: false, reason: 'no_subway_nearby', origin: !from.length, destination: !to.length };
  const toMap = new Map(to.map(c => [c.station, c]));
  if (from.length && to.length && from[0].station === to[0].station && metres(origin, destination) < 1200)
    return { ok: false, reason: 'walk_closer' };
  const today = jstDate(departAt), now = Math.ceil((departAt - serviceMidnight(today)) / 1000);
  // After midnight the previous service day's late trains (24:xx) may still run.
  const days = [{ date: shiftDate(today, -1), offset: -DAY, now: now + DAY }, { date: today, offset: 0, now }]
    .map(d => ({ ...d, ...dayType(data, d.date) }));
  const options = [], seen = new Set();
  for (const day of days) {
    // Most requests cannot reach yesterday's final train. Don't scan those
    // connections or apply a later timetable to an earlier service date.
    if (!day.type || day.now + ESTIMATE.entry > m.connections[day.type].at(-1)?.[0]) continue;
    const excluded = day.unavailable.size ? new Set() : null;
    if (excluded) m.trips[day.type].forEach((trip, id) => {
      if (trip.usedLines.some(l => day.unavailable.has(l))) excluded.add(id);
    });
    let minBoard = -Infinity;
    for (let n = 0; n < maxOptions + 1 && options.length < 12; n++) {
      const access = from.map(c => ({ station: c.station, ready: Math.max(day.now + c.walk + ESTIMATE.entry, minBoard + 1), walk: c.walk, confirmed: c.confirmed }));
      const { rounds, trips } = scan(data, m, day.type, access, maxRides, excluded, toMap);
      let found = null;
      let bestArrival = Infinity;
      for (const round of rounds) {
        for (const [station, v] of round) {
          const e = toMap.get(station);
          if (!e) continue;
          const total = v.time + ESTIMATE.exit + e.walk;
          // A later round (more transfers) must be strictly earlier to be offered.
          if (total < bestArrival) { bestArrival = total; found = { v, e }; }
        }
      }
      if (!found) break;
      const option = build(data, day, trips, found.v.label, found.e, origin, destination, lang);
      if (!seen.has(option.key)) { seen.add(option.key); options.push(option); }
      minBoard = option.legs.find(l => l.mode === 'rail').departS;
      // Fewer-transfer alternative for the same departure window.
      if (n === 0 && option.transfers > 0) {
        for (let k = 0; k < rounds.length && k < option.transfers; k++) {
          let alt = null, at = Infinity;
          for (const [station, v] of rounds[k]) { const e = toMap.get(station); if (e && v.time + ESTIMATE.exit + e.walk < at) { at = v.time + ESTIMATE.exit + e.walk; alt = { v, e }; } }
          if (alt) { const o = build(data, day, trips, alt.v.label, alt.e, origin, destination, lang); if (!seen.has(o.key)) { seen.add(o.key); options.push(o); } }
        }
      }
    }
  }
  if (!options.length) return { ok: false, reason: 'no_route' };
  // Keep only departures not before the requested time; order by arrival, then fewer transfers.
  const usable = options.filter(o => Date.parse(o.leaveAt) >= departAt)
    .sort((a, b) => Date.parse(a.arrivalAt) - Date.parse(b.arrivalAt) || a.transfers - b.transfers);
  if (!usable.length) return { ok: false, reason: 'no_route' };
  // Drop an option when another one leaves no earlier, arrives no later and changes trains no more often.
  const kept = usable.filter(o => !usable.some(x => x !== o && Date.parse(x.leaveAt) >= Date.parse(o.leaveAt) &&
    Date.parse(x.arrivalAt) <= Date.parse(o.arrivalAt) && x.transfers <= o.transfers &&
    (Date.parse(x.leaveAt) > Date.parse(o.leaveAt) || Date.parse(x.arrivalAt) < Date.parse(o.arrivalAt) || x.transfers < o.transfers)));
  const directWalk = walkEstimate(origin, destination);
  // A short trip that is quicker on foot than by any subway option is answered with "walk" instead.
  if (kept.length && metres(origin, destination) < 1500 && directWalk <= kept[0].durationS) return { ok: false, reason: 'walk_closer', directWalkS: directWalk };
  const picked = kept.slice(0, maxOptions).map(o => ({ ...o, walkFaster: directWalk <= o.durationS }));
  return { ok: true, options: picked, directWalkS: directWalk };
}

// Station and line names in another language for a result already found (no new search, no provider call).
export function relabel(data, route, lang) {
  const name = s => lang === 'en' ? data.stations[s].en : data.stations[s].ja;
  const line = l => lang === 'en' ? data.lines[l].en : data.lines[l].ja;
  const legs = (route.legs || []).map(leg => {
    if (leg.mode === 'rail' && Number.isInteger(leg.boardStation)) {
      const head = data.stations.find(s => s.ja === leg.headsignJa);
      const stops = Array.isArray(leg.stopStations) ? leg.stopStations.map(name) : leg.stopNames;
      return { ...leg, label: leg.lines.map(line).join(' → '), board: `${name(leg.boardStation)} (${code(data, leg.boardStation, leg.lines[0])})`,
        alight: `${name(leg.alightStation)} (${code(data, leg.alightStation, leg.lines.at(-1))})`, stopNames: stops,
        headsign: lang === 'en' && head ? head.en : leg.headsignJa ?? leg.headsign,
        agencies: [{ name: lang === 'en' ? 'Fukuoka City Subway' : '福岡市地下鉄', uri: 'https://subway.city.fukuoka.lg.jp/' }] };
    }
    if (leg.role === 'transfer' && Number.isInteger(leg.station)) return { ...leg, transferAt: name(leg.station) };
    if ((leg.mode === 'shuttle' || leg.gtfs) && leg.i18n?.[lang]) return { ...leg, ...leg.i18n[lang] };
    return leg;
  });
  return { ...route, legs, ...(route.alternatives ? { alternatives: route.alternatives.map(a => relabel(data, a, lang)) } : {}) };
}

// Shared attribution for every subway result (CC BY 4.0 requires source and an edit note).
export const SUBWAY_SOURCES = [
  { label: '福岡市交通局 時刻表・運賃表 (オープンデータ)', url: 'https://subway.city.fukuoka.lg.jp/subway/about/data/' },
  { label: 'BODIK 福岡市地下鉄駅一覧 (CC BY)', url: 'https://data.bodik.jp/' },
  { label: '国土数値情報 鉄道データ N02 (国土交通省, CC BY 4.0) を加工して作成', url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html' },
];

// A tap is reliable evidence of intent, not a train identifier. Search the
// service day on both sides of midnight and reject ambiguous departures.
export function boardedService(data,leg,at){
  const stations=[leg.boardStation,...leg.stopStations,leg.alightStation];
  const candidates=[];
  for(const date of [jstDate(at-DAY*1000),jstDate(at)]){
    const day=dayType(data,date);
    if(!day.type||day.reference)continue;
    const base=serviceMidnight(date);
    for(const trip of model(data).trips[day.type]||[]){
      const i=trip.s.indexOf(stations[0]),end=i+stations.length-1;
      if(i<0||!stations.every((s,j)=>s===trip.s[i+j]))continue;
      const lines=[...new Set(trip.lines.slice(i,end))];
      if(lines.join()!==leg.lines.join()||lines.some(l=>day.unavailable.has(l)))continue;
      const departure=base+trip.dep[i]*1000;
      if(Math.abs(at-departure)>90000)continue;
      const times=stations.map((_,j)=>base+trip.arr[i+j]*1000);
      if(times.every(Number.isFinite)&&times.at(-1)>at)candidates.push({departure,times});
    }
  }
  return candidates.length===1?candidates[0]:null;
}
