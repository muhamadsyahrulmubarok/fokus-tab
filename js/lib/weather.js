// Weather via Open-Meteo (no API key). Location: user-chosen city, browser
// geolocation, or IP lookup as a last resort.

const WMO = {
  0: ['Cerah', 'clear'],
  1: ['Cerah berawan', 'partly'],
  2: ['Berawan sebagian', 'partly'],
  3: ['Mendung', 'cloud'],
  45: ['Berkabut', 'fog'],
  48: ['Kabut beku', 'fog'],
  51: ['Gerimis ringan', 'drizzle'],
  53: ['Gerimis', 'drizzle'],
  55: ['Gerimis lebat', 'drizzle'],
  56: ['Gerimis beku', 'drizzle'],
  57: ['Gerimis beku', 'drizzle'],
  61: ['Hujan ringan', 'rain'],
  63: ['Hujan sedang', 'rain'],
  65: ['Hujan lebat', 'rain'],
  66: ['Hujan beku', 'rain'],
  67: ['Hujan beku', 'rain'],
  71: ['Salju ringan', 'snow'],
  73: ['Salju', 'snow'],
  75: ['Salju lebat', 'snow'],
  77: ['Butiran salju', 'snow'],
  80: ['Hujan lokal', 'rain'],
  81: ['Hujan lokal', 'rain'],
  82: ['Hujan deras', 'rain'],
  85: ['Hujan salju', 'snow'],
  86: ['Hujan salju lebat', 'snow'],
  95: ['Badai petir', 'storm'],
  96: ['Badai petir', 'storm'],
  99: ['Badai petir', 'storm'],
};

export function describe(code) {
  const [label, icon] = WMO[code] || ['—', 'cloud'];
  return { label, icon };
}

const CACHE_MS = 30 * 60_000;
const GEO_CACHE_MS = 6 * 60 * 60_000;

function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Geolocation tidak tersedia'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      reject,
      { timeout: 10_000, maximumAge: 60 * 60_000 },
    );
  });
}

async function bigDataCloud(lat, lon) {
  const qs = lat === undefined ? '' : `?latitude=${lat}&longitude=${lon}&localityLanguage=id`;
  const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client${qs}`);
  if (!res.ok) throw new Error('Lokasi tidak ditemukan');
  const d = await res.json();
  return {
    name: d.city || d.locality || d.principalSubdivision || d.countryName || 'Lokasi saya',
    lat: lat ?? d.latitude,
    lon: lon ?? d.longitude,
  };
}

export async function resolveLocation(settings) {
  if (settings.location) return settings.location;

  const { geoCache } = await chrome.storage.local.get('geoCache');
  if (geoCache && Date.now() - geoCache.at < GEO_CACHE_MS) return geoCache.loc;

  let loc;
  try {
    const c = await currentPosition();
    const lat = +c.latitude.toFixed(3);
    const lon = +c.longitude.toFixed(3);
    loc = await bigDataCloud(lat, lon).catch(() => ({ name: 'Lokasi saya', lat, lon }));
  } catch {
    loc = await bigDataCloud(); // IP-based fallback
  }
  await chrome.storage.local.set({ geoCache: { at: Date.now(), loc } });
  return loc;
}

export async function searchCity(query) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, count: '6', language: 'id', format: 'json' });
  const res = await fetch(url);
  if (!res.ok) throw new Error('Pencarian kota gagal');
  const data = await res.json();
  return (data.results || []).map((r) => ({
    name: r.name,
    detail: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export async function getWeather(loc, unit = 'celsius', { force = false } = {}) {
  const key = `${loc.lat},${loc.lon},${unit}`;
  const { weatherCache } = await chrome.storage.local.get('weatherCache');
  if (!force && weatherCache?.key === key && Date.now() - weatherCache.at < CACHE_MS) {
    return weatherCache.data;
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: loc.lat,
    longitude: loc.lon,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '5',
    temperature_unit: unit,
    wind_speed_unit: 'kmh',
  });
  const res = await fetch(url);
  if (!res.ok) throw new Error('Data cuaca tidak tersedia');
  const raw = await res.json();

  const data = {
    location: loc.name,
    unit: unit === 'fahrenheit' ? '°F' : '°C',
    current: {
      temp: Math.round(raw.current.temperature_2m),
      feels: Math.round(raw.current.apparent_temperature),
      humidity: raw.current.relative_humidity_2m,
      wind: Math.round(raw.current.wind_speed_10m),
      code: raw.current.weather_code,
      isDay: raw.current.is_day === 1,
    },
    daily: raw.daily.time.map((date, i) => ({
      date,
      code: raw.daily.weather_code[i],
      max: Math.round(raw.daily.temperature_2m_max[i]),
      min: Math.round(raw.daily.temperature_2m_min[i]),
      rain: raw.daily.precipitation_probability_max?.[i] ?? null,
    })),
  };
  await chrome.storage.local.set({ weatherCache: { key, at: Date.now(), data } });
  return data;
}
