// Time model for course itineraries. Pure functions; no DOM or network.
// A trip is measured in minutes from 00:00 of the first local day ("absolute minutes").
// 1500 is day 2 01:00, so midnight crossings and multi-day trips need no special cases.
// Local dates are calendar dates in the region's zone (Asia/Seoul or Asia/Tokyo).
import {scheduleDay, operatingState} from '../visit/planning.js?v=journey-poi1';

export const ZONES = {nonsan: 'Asia/Seoul', fukuoka: 'Asia/Tokyo'};
export const DAY = 1440;

export function parseClock(text) {
  const m = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(String(text || ''));
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v <= DAY ? v : null;
}
export const clock = minutes => {
  const m = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};
export function addDays(isoDate, n) {
  const d = new Date(isoDate + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(v + 'T12:00:00Z'));

// Absolute minute → {day, date, time, minuteOfDay}
export function toLocal(startDate, abs) {
  const day = Math.floor(abs / DAY), minuteOfDay = abs - day * DAY;
  return {day, date: addDays(startDate, day), time: clock(minuteOfDay), minuteOfDay};
}
export const toAbs = (day, minuteOfDay) => day * DAY + minuteOfDay;

// Day window. An end at or before the start means the next morning (e.g. 18:00 → 01:00).
export function dayWindow(startClock, endClock, day = 0) {
  const s = parseClock(startClock), e = parseClock(endClock);
  if (s == null || e == null) return null;
  return {start: toAbs(day, s), end: toAbs(day, e > s ? e : e + DAY)};
}

// UTC offset of a zone at a given instant, in minutes (Intl; no hard-coded +09:00).
export function zoneOffset(timeZone, at = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'})
    .formatToParts(at).map(p => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}
// Local date + absolute minute → ISO string with the zone offset (e.g. 2026-12-14T09:30:00+09:00).
export function toIso(startDate, abs, timeZone) {
  const {date, minuteOfDay} = toLocal(startDate, abs);
  const guess = new Date(date + 'T' + clock(minuteOfDay) + ':00Z');
  const off = zoneOffset(timeZone, new Date(guess.getTime() - 9 * 3600000));
  const sign = off >= 0 ? '+' : '-', a = Math.abs(off);
  return date + 'T' + clock(minuteOfDay) + ':00' + sign + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
}
// ISO instant → absolute minute of the trip (in the region's zone).
export function fromIso(startDate, iso, timeZone) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}).formatToParts(new Date(t)).map(p => [p.type, p.value]));
  const date = parts.year + '-' + parts.month + '-' + parts.day;
  const days = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(startDate + 'T12:00:00Z')) / 86400000);
  return toAbs(days, Number(parts.hour) * 60 + Number(parts.minute));
}

// Can a visit of `stay` minutes start at `arrive` (absolute)? Uses the existing visit schedule.
// Returns {state, start, end, wait, issue}. `start` may be later than arrive (waiting for opening).
// issue: null | 'holiday' | 'closed' | 'lastEntry' | 'closesDuring' | 'confirm' | 'unknown'
export function fitVisit(schedule, startDate, arrive, stay, solar = null) {
  const {date, minuteOfDay, day} = toLocal(startDate, arrive);
  if (!schedule) return {state: 'unknown', start: arrive, end: arrive + stay, wait: 0, issue: 'unknown'};
  const sched = scheduleDay(schedule, date, solar);
  if (sched.state === 'confirm' || sched.state === 'unknown')
    return {state: sched.state, start: arrive, end: arrive + stay, wait: 0, issue: sched.state};
  if (sched.state === 'holiday') return {state: 'holiday', start: arrive, end: arrive + stay, wait: 0, issue: 'holiday'};
  if (sched.state === 'always') return {state: 'open', start: arrive, end: arrive + stay, wait: 0, issue: null};
  const periods = sched.periods.map(p => ({open: parseClock(p.open), close: parseClock(p.close),
    last: p.lastEntry ? parseClock(p.lastEntry) : null})).filter(p => p.open != null && p.close != null)
    .sort((a, b) => a.open - b.open);
  for (const p of periods) {
    const lastEntry = p.last ?? p.close;
    if (minuteOfDay > lastEntry) continue;
    const startM = Math.max(minuteOfDay, p.open), start = toAbs(day, startM);
    const issue = startM + stay > p.close ? 'closesDuring' : null;
    return {state: 'open', start, end: start + stay, wait: start - arrive, issue,
      close: toAbs(day, p.close), lastEntry: toAbs(day, lastEntry)};
  }
  const anyLast = periods.some(p => p.last != null && minuteOfDay > p.last && minuteOfDay < p.close);
  const state = operatingState(sched, clock(minuteOfDay));
  // The latest admission of the day (for "start N minutes earlier" suggestions).
  const latest = periods.length ? periods.reduce((a, p) => (p.last ?? p.close) > (a.last ?? a.close) ? p : a) : null;
  return {state, start: arrive, end: arrive + stay, wait: 0, issue: anyLast || state === 'admissionEnded' ? 'lastEntry' : 'closed',
    close: latest ? toAbs(day, latest.close) : null, lastEntry: latest ? toAbs(day, latest.last ?? latest.close) : null};
}

// Whole-day status for recommendation filtering: 'open' | 'holiday' | 'confirm' | 'unknown' | 'always'
export function dayState(schedule, date, solar = null) {
  if (!schedule) return 'unknown';
  const s = scheduleDay(schedule, date, solar).state;
  return s === 'scheduled' ? 'open' : s;
}
