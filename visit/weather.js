const ttl = 15 * 60_000;
const entries = new Map();
const fields = ['temperature_2m','weather_code','is_day','precipitation_probability','precipitation','wind_speed_10m'];

export function validCoordinates(lat, lon) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
}
export function sky(code, day) {
  if (![0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(code)) return 'unknown';
  if (code === 0) return day === 0 ? 'moon' : 'sun';
  if (code < 4) return day === 0 ? 'nightCloud' : code === 3 ? 'cloud' : 'partly';
  if (code < 50) return 'fog';
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return 'rain';
}

function normalize(raw) {
  const {current, hourly, daily} = raw;
  if (!current?.time || !Number.isFinite(current.temperature_2m) || !hourly?.time?.length ||
      !daily?.time?.length) throw new Error('Incomplete forecast');
  const hours = hourly.time.map((time,i) => ({
    time, temp:hourly.temperature_2m?.[i], code:hourly.weather_code?.[i], day:hourly.is_day?.[i],
    rainChance:hourly.precipitation_probability?.[i], rain:hourly.precipitation?.[i], wind:hourly.wind_speed_10m?.[i]
  }));
  return {current:{time:current.time,temp:current.temperature_2m,code:current.weather_code,day:current.is_day},
    hours, days:daily.time.map((date,i)=>({date,sunrise:daily.sunrise?.[i],sunset:daily.sunset?.[i]})),
    fetchedAt:Date.now(), provider:'Open-Meteo'};
}

async function request(params) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), 9000);
  try {
    const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
      signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer'
    });
    if (!response.ok) throw new Error('Weather HTTP ' + response.status);
    return normalize(await response.json());
  } finally { clearTimeout(timer); }
}

// The public forecast concerns the attraction's coordinates, never device geolocation.
export function forecast({latitude, longitude, timezone}) {
  if (!validCoordinates(latitude, longitude) || !timezone) return Promise.reject(new Error('Missing location'));
  const params = new URLSearchParams({latitude:latitude.toFixed(2), longitude:longitude.toFixed(2), timezone,
    current:'temperature_2m,weather_code,is_day', hourly:fields.join(','), daily:'sunrise,sunset',
    wind_speed_unit:'kmh', temperature_unit:'celsius', precipitation_unit:'mm', forecast_days:'2'});
  const key=params.toString(), now=Date.now();
  for (const [id,entry] of entries) if (entry.until <= now) entries.delete(id);
  if (entries.has(key)) return entries.get(key).promise;
  const entry = {until:now+ttl};
  entry.promise = request(params).catch(error=>{
    entry.until=Date.now()+(error.message.includes('429') ? 5*60_000 : 60_000);
    throw error;
  });
  entries.set(key,entry);
  return entry.promise;
}
