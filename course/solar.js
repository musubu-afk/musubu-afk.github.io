// Sunrise and sunset by astronomical calculation (NOAA solar position equations; accuracy about
// ±2 minutes at these latitudes). No network: it works for any date, unlike a weather forecast.
// Output matches what visit/planning.js scheduleDay() expects for 'daylight' places:
// {date, sunrise:'YYYY-MM-DDTHH:MM', sunset:'YYYY-MM-DDTHH:MM', basis:'astronomical'} in the zone's local time.
import {zoneOffset, clock} from './constraints.js?v=p07f';

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
export function solarTimes(date, lat, lng, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const noonUtc = Date.parse(date + 'T12:00:00Z');
  const jd = noonUtc / 86400000 + 2440587.5, t = (jd - 2451545) / 36525;
  const L0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const C = Math.sin(rad(M)) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * t) + Math.sin(rad(3 * M)) * 0.000289;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * t));
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(125.04 - 1934.136 * t));
  const decl = deg(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTime = 4 * deg(y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0))
    - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M)));
  const cosH = (Math.cos(rad(90.833)) - Math.sin(rad(lat)) * Math.sin(rad(decl))) / (Math.cos(rad(lat)) * Math.cos(rad(decl)));
  if (cosH > 1 || cosH < -1) return null; // polar day/night: not relevant here
  const ha = deg(Math.acos(cosH));
  const offset = zoneOffset(timeZone, new Date(noonUtc));
  const noon = 720 - 4 * lng - eqTime + offset;
  const at = m => date + 'T' + clock(Math.round(m));
  return {date, sunrise: at(noon - 4 * ha), sunset: at(noon + 4 * ha), basis: 'astronomical'};
}
