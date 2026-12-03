import { kindFromCode, type Layers, type WeatherKind } from './kinds';
import { clamp, type Season } from './model';

export interface ForecastHour {
  t: string;
  date: string;
  h: number;
  layers: Layers;
  kind: WeatherKind;
  code: number;
  temp: number;
  app: number;
  hum: number;
  wind: number;
  pp: number;
  uv: number;
  aqi: number | null;
  pm25: number | null;
}

export interface ForecastDay {
  date: string;
  code: number;
  kind: WeatherKind;
  tmin: number;
  tmax: number;
  sr: number;
  ss: number;
  pp: number;
}

export interface Forecast {
  demo: boolean;
  city: string;
  lat: number;
  /** UTC offset of the location, seconds. */
  off: number;
  hours: ForecastHour[];
  days: ForecastDay[];
  /** Index of the current hour in `hours`. */
  nowIdx: number;
  season?: Season;
}

export interface Place {
  lat: number;
  lon: number;
  name: string;
}

export class CityNotFoundError extends Error {
  constructor() {
    super('City not found');
  }
}

export const DEFAULT_PLACE: Place = { lat: 49.948, lon: 82.628, name: 'Ust-Kamenogorsk' };

const pad = (n: number) => String(n).padStart(2, '0');
const hm = (s: string) => parseInt(s.slice(11, 13)) + parseInt(s.slice(14, 16)) / 60;

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json() as Promise<T>;
}

interface OMForecast {
  utc_offset_seconds: number;
  current: { time: string };
  hourly: {
    time: string[];
    temperature_2m: number[];
    apparent_temperature: number[];
    relative_humidity_2m: number[];
    weather_code: number[];
    wind_speed_10m: number[];
    wind_gusts_10m: (number | null)[];
    precipitation_probability: (number | null)[];
    uv_index: (number | null)[];
    cloud_cover: (number | null)[];
    rain: (number | null)[];
    showers: (number | null)[];
    snowfall: (number | null)[];
    visibility: (number | null)[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    sunrise: string[];
    sunset: string[];
    precipitation_probability_max: (number | null)[];
  };
}
interface OMAir {
  hourly?: { time: string[]; pm2_5: (number | null)[]; us_aqi: (number | null)[] };
}

/** Loads a 7-day hourly forecast plus air quality from Open-Meteo and maps it to weather layers. */
export async function loadForecast(place: Place, signal?: AbortSignal): Promise<Forecast> {
  const { lat, lon, name } = place;
  const u =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,weather_code` +
    `&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation_probability,uv_index,cloud_cover,rain,showers,snowfall,visibility` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=auto&forecast_days=7`;
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=pm2_5,pm10,us_aqi&timezone=auto&forecast_days=5`;
  const [d, aq] = await Promise.all([
    getJson<OMForecast>(u, signal),
    getJson<OMAir>(aqUrl, signal).catch(() => null),
  ]);
  const H = d.hourly;
  const D = d.daily;
  const AQ: Record<string, { pm25: number | null; aqi: number | null }> = {};
  if (aq?.hourly)
    aq.hourly.time.forEach((t, i) => (AQ[t] = { pm25: aq.hourly!.pm2_5[i], aqi: aq.hourly!.us_aqi[i] }));

  const layersAt = (i: number): Layers => {
    const code = H.weather_code[i];
    const vis = H.visibility[i] ?? 20000;
    const gust = H.wind_gusts_10m[i] ?? H.wind_speed_10m[i];
    const rn = (H.rain[i] ?? 0) + (H.showers[i] ?? 0);
    const sn = H.snowfall[i] ?? 0;
    const temp = H.temperature_2m[i];
    const hum = H.relative_humidity_2m[i];
    const cc = H.cloud_cover[i] ?? 50;
    const a = AQ[H.time[i]];
    return {
      oc: (cc / 100) * 0.95,
      rain: rn > 0 ? clamp(0.35 + rn / 4, 0, 1) : 0,
      snow: sn > 0 ? clamp(0.4 + sn / 1.2, 0, 1) : 0,
      storm: code >= 95 ? 1 : 0,
      wind: clamp((gust - 28) / 40, 0, 1),
      fog: vis < 1000 ? 1 : vis < 5000 ? ((5000 - vis) / 4000) * 0.7 : 0,
      smog: a && a.pm25 != null ? clamp((a.pm25 - 25) / 100, 0, 1) : 0,
      drizzle: code >= 51 && code <= 55 ? 0.85 : 0,
      ice: code === 56 || code === 57 || code === 66 || code === 67 ? 1 : 0,
      hail: code === 96 || code === 99 ? 1 : 0,
      blizzard: sn > 0 && gust >= 45 ? clamp((gust - 40) / 25, 0.5, 1) : 0,
      heat: clamp((temp - 28) / 8, 0, 1),
      frost: temp <= -12 && cc < 40 ? 1 : temp <= -1 && hum > 85 && rn === 0 && sn === 0 ? 0.55 : 0,
      dust: gust >= 55 && rn === 0 && sn === 0 && temp > 12 && hum < 40 ? 0.7 : 0,
    };
  };

  const hours: ForecastHour[] = H.time.map((t, i) => {
    const L = layersAt(i);
    const a = AQ[t];
    let kind = kindFromCode(H.weather_code[i], H.wind_speed_10m[i]);
    if ((L.fog ?? 0) > 0.6 && (kind === 'clear' || kind === 'cloudy')) kind = 'fog';
    if ((L.smog ?? 0) > 0.5 && (kind === 'clear' || kind === 'cloudy')) kind = 'smog';
    if (kind === 'cloudy' && (L.oc ?? 0) >= 0.88 && !L.rain && !L.snow) kind = 'overcast';
    if (L.hail) kind = 'hail';
    else if ((L.blizzard ?? 0) > 0.5) kind = 'blizzard';
    else if (L.ice) kind = 'ice';
    else if ((L.dust ?? 0) > 0.5) kind = 'dust';
    else if (L.drizzle && kind === 'rain') kind = 'drizzle';
    else if ((kind === 'clear' || kind === 'cloudy') && (L.heat ?? 0) > 0.5) kind = 'heat';
    else if (kind === 'clear' && (L.frost ?? 0) > 0.6) kind = 'frost';
    return {
      t,
      date: t.slice(0, 10),
      h: hm(t),
      layers: L,
      kind,
      code: H.weather_code[i],
      temp: H.temperature_2m[i],
      app: H.apparent_temperature[i],
      hum: H.relative_humidity_2m[i],
      wind: H.wind_speed_10m[i],
      pp: H.precipitation_probability[i] ?? 0,
      uv: H.uv_index[i] ?? 0,
      aqi: a ? a.aqi : null,
      pm25: a ? a.pm25 : null,
    };
  });
  const days: ForecastDay[] = D.time.map((t, i) => ({
    date: t,
    code: D.weather_code[i],
    kind: kindFromCode(D.weather_code[i], 0),
    tmin: D.temperature_2m_min[i],
    tmax: D.temperature_2m_max[i],
    sr: hm(D.sunrise[i]),
    ss: hm(D.sunset[i]),
    pp: D.precipitation_probability_max[i] ?? 0,
  }));
  const nowIdx = Math.max(
    0,
    hours.findIndex((x) => x.t.slice(0, 13) === d.current.time.slice(0, 13)),
  );
  return { demo: false, city: name, lat, off: d.utc_offset_seconds, hours, days, nowIdx };
}

export async function geocode(q: string, signal?: AbortSignal): Promise<Place> {
  const r = await getJson<{ results?: { latitude: number; longitude: number; name: string }[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en`,
    signal,
  );
  const g = r.results?.[0];
  if (!g) throw new CityNotFoundError();
  return { lat: g.latitude, lon: g.longitude, name: g.name };
}

export function geoLocate(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((res) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => res(null),
      { timeout: 5000, maximumAge: 600000 },
    );
  });
}

export async function reverseName(lat: number, lon: number): Promise<string> {
  try {
    const r = await getJson<{ city?: string; locality?: string; principalSubdivision?: string }>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
    );
    return r.city || r.locality || r.principalSubdivision || 'My location';
  } catch {
    return 'My location';
  }
}

/** Local hour (decimal) at the forecast location right now. */
export function liveHour(fc: Forecast): number {
  const d = new Date(Date.now() + fc.off * 1000);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
}

export function forecastHour(fc: Forecast, offset: number): ForecastHour {
  return fc.hours[clamp(fc.nowIdx + offset, 0, fc.hours.length - 1)];
}

/** Offline fallback: a scripted week that shows off most of the scene. */
export function makeDemoForecast(city = DEFAULT_PLACE.name): Forecast {
  const now = new Date();
  const plan: [WeatherKind, number, number][] = [
    ['clear', 19, 27],
    ['wind', 16, 22],
    ['rain', 12, 17],
    ['storm', 15, 23],
    ['clear', 18, 29],
    ['smog', 14, 24],
    ['fog', 10, 16],
  ];
  const PL: Layers[] = [
    {},
    { oc: 0.55, wind: 1 },
    { rain: 0.8, wind: 0.8 },
    {},
    {},
    { smog: 0.9 },
    { fog: 1, rain: 0.4 },
  ];
  const codes: Partial<Record<WeatherKind, number>> = {
    clear: 0,
    cloudy: 3,
    rain: 63,
    storm: 95,
    wind: 2,
    fog: 45,
    snow: 73,
    smog: 1,
  };
  const days: ForecastDay[] = [];
  const hours: ForecastHour[] = [];
  for (let di = 0; di < 7; di++) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + di);
    const date = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    const [k, lo, hi] = plan[di];
    days.push({
      date,
      code: codes[k] ?? 0,
      kind: k,
      tmin: lo,
      tmax: hi,
      sr: 5.2,
      ss: 20.6,
      pp: ({ rain: 85, storm: 90, fog: 20, cloudy: 15 } as Record<string, number>)[k] ?? 5,
    });
    for (let h = 0; h < 24; h++) {
      let kk: WeatherKind = k;
      if (k === 'storm' && (h < 12 || h > 19)) kk = h < 12 ? 'cloudy' : 'rain';
      if (k === 'fog' && h > 11) kk = 'cloudy';
      if (k === 'rain' && h > 18) kk = 'cloudy';
      const temp = lo + (hi - lo) * (0.5 + 0.5 * Math.sin(((h - 9) / 24) * Math.PI * 2));
      const L0: Layers = { ...PL[di] };
      if (k === 'smog') L0.smog = 0.55 + 0.4 * Math.max(0, Math.cos(((h - 8) / 24) * Math.PI * 2));
      const pm = 8 + (L0.smog ?? 0) * 130;
      const aqi = Math.round(
        pm < 12
          ? pm * 4.2
          : pm < 35
            ? 50 + (pm - 12) * 2.1
            : pm < 55
              ? 100 + (pm - 35) * 2.5
              : 150 + (pm - 55) * 1.1,
      );
      hours.push({
        layers: L0,
        aqi,
        pm25: pm,
        t: `${date}T${pad(h)}:00`,
        date,
        h,
        temp,
        app: temp - (kk === 'wind' ? 4 : 1),
        hum: ({ rain: 92, storm: 88, fog: 97, cloudy: 70 } as Record<string, number>)[kk] ?? 48,
        code: codes[kk] ?? 0,
        kind: kk,
        wind: L0.wind ? 42 : kk === 'storm' ? 38 : k === 'smog' ? 3 : 9,
        pp: ({ rain: 85, storm: 80, fog: 10, cloudy: 12 } as Record<string, number>)[kk] ?? 3,
        uv: h > 6 && h < 19 && kk === 'clear' ? Math.round(7 * Math.sin(((h - 6) / 13) * Math.PI)) : 1,
      });
    }
  }
  return { demo: true, city, lat: 49.95, off: 0, hours, days, nowIdx: now.getHours(), season: 'summer' };
}
