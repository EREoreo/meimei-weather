import { CONFLICT, KINDS, LAYER, PRIO, WMO, type Layers, type WeatherKind } from './kinds';
import { forecastHour, liveHour, type Forecast } from './forecast';
import { layersOf, primaryKind, seasonFor, type Season, type WeatherState } from './model';

/** Weather picked by hand in the settings panel. */
export interface ManualWeather {
  on: WeatherKind[];
  layers: Layers;
  kind: WeatherKind;
  hour: number;
  temp: number;
  wind: number;
  hum: number;
  min: number;
  max: number;
  desc: string;
  sr: number;
  ss: number;
  city: string;
}

export type SeasonSetting = Season | 'auto';
export type Mode = 'manual' | 'forecast';

export function initialManual(now = new Date()): ManualWeather {
  const summer = now.getMonth() >= 4 && now.getMonth() <= 8;
  return {
    on: [],
    layers: {},
    kind: 'clear',
    hour: 13,
    temp: 22,
    wind: 8,
    hum: 55,
    min: 18,
    max: 25,
    desc: 'Clear',
    sr: summer ? 5.2 : 7.9,
    ss: summer ? 20.6 : 17.2,
    city: 'Ust-Kamenogorsk',
  };
}

export const withMinMax = (m: ManualWeather): ManualWeather => ({ ...m, min: m.temp - 3, max: m.temp + 4 });

/** Applies a set of active kinds, adjusting temperature and wind so the combination makes sense. */
export function setLayers(m0: ManualWeather, on: WeatherKind[]): ManualWeather {
  const m = { ...m0, on };
  const L: Layers = {};
  for (const k of on)
    for (const [kk, v] of Object.entries(LAYER[k] ?? {}) as [keyof Layers, number][])
      L[kk] = Math.max(L[kk] ?? 0, v);
  m.layers = L;
  m.kind = PRIO.find((p) => on.includes(p)) ?? 'clear';
  m.desc = on.length ? KINDS[PRIO.filter((p) => on.includes(p))[0]].word : 'Clear';
  m.wind = on.includes('wind') ? 50 : on.includes('storm') ? 40 : 8;
  if (on.includes('blizzard') && m.temp > -5) m.temp = -12;
  if (on.includes('ice')) m.temp = -1;
  if (on.includes('frost') && m.temp > -12) m.temp = -22;
  if (on.includes('heat') && m.temp < 30) m.temp = 34;
  if (on.includes('dust') && m.temp < 20) m.temp = 27;
  if (on.includes('hail') && (m.temp < 6 || m.temp > 26)) m.temp = 15;
  if (on.includes('drizzle') && m.temp < 2) m.temp = 8;
  if (on.includes('blizzard')) m.wind = 62;
  if (on.includes('dust')) m.wind = 58;
  if (on.includes('heat') || on.includes('frost')) m.wind = Math.min(m.wind, 6);
  if (on.includes('snow') && m.temp > 1) m.temp = -5;
  if (on.includes('rain') && !on.includes('snow') && m.temp < 3) m.temp = 10;
  return withMinMax(m);
}

/** Toggling a chip: "clear" resets, otherwise add (dropping conflicting kinds) or remove. */
export function toggleKind(on: WeatherKind[], k: WeatherKind): WeatherKind[] {
  if (k === 'clear') return [];
  if (on.includes(k)) return on.filter((x) => x !== k);
  const bad = CONFLICT[k] ?? [];
  return [...on.filter((x) => !bad.includes(x)), k];
}

export interface WeatherInputs {
  mode: Mode;
  manual: ManualWeather;
  forecast: Forecast | null;
  offset: number;
  season: SeasonSetting;
}

/** Derives the moment to render from either the forecast timeline or the manual settings. */
export function buildWeatherState({
  mode,
  manual,
  forecast: fc,
  offset,
  season,
}: WeatherInputs): WeatherState {
  let st: Omit<WeatherState, 'season'> & { autoSeason: Season };
  if (mode === 'forecast' && fc) {
    const hr = forecastHour(fc, offset);
    const day = fc.days.find((d) => d.date === hr.date) ?? fc.days[0];
    const hour =
      offset === 0 && !fc.demo ? liveHour(fc) : offset === 0 ? hr.h + new Date().getMinutes() / 60 : hr.h;
    const kind = primaryKind(hr.layers, hr.kind);
    st = {
      layers: hr.layers,
      aqi: hr.aqi,
      pm25: hr.pm25,
      kind,
      hour,
      temp: hr.temp,
      app: hr.app,
      wind: hr.wind,
      hum: hr.hum,
      pp: hr.pp,
      uv: hr.uv,
      min: day.tmin,
      max: day.tmax,
      desc: fc.demo || kind !== hr.kind ? KINDS[kind].word : (WMO[hr.code] ?? KINDS[hr.kind].word),
      sr: day.sr,
      ss: day.ss,
      city: fc.city,
      date: hr.date,
      autoSeason: fc.season ?? seasonFor(hr.date, fc.lat),
    };
  } else {
    const smog = manual.layers.smog ?? 0;
    const pp: Partial<Record<WeatherKind, number>> = {
      rain: 80,
      storm: 90,
      snow: 70,
      fog: 20,
      cloudy: 15,
      overcast: 20,
      drizzle: 65,
      hail: 90,
      ice: 85,
      blizzard: 90,
      smog: 0,
    };
    st = {
      ...manual,
      aqi: smog ? Math.round(60 + smog * 190) : 35,
      pm25: smog ? Math.round(25 + smog * 120) : 8,
      app: manual.temp - (manual.wind > 25 ? 3 : 1),
      pp: pp[manual.kind] ?? 0,
      uv: manual.kind === 'clear' ? 6 : 2,
      autoSeason: 'summer',
    };
  }
  const { autoSeason, ...rest } = st;
  return { ...rest, season: season === 'auto' ? autoSeason : season };
}

/** Freezes the current forecast moment into manual settings so it can be tweaked by hand. */
export function manualFromState(m: ManualWeather, st: WeatherState): ManualWeather {
  const L = layersOf(st);
  const on = PRIO.filter((p) =>
    p === 'cloudy'
      ? L.oc > 0.45 && !L.rain && !L.snow
      : p === 'storm'
        ? L.storm > 0.5
        : p === 'wind'
          ? L.wind > 0.45
          : (L[p as keyof typeof L] ?? 0) > 0.3,
  );
  return {
    ...m,
    on,
    layers: { ...st.layers },
    kind: st.kind,
    hour: st.hour,
    temp: st.temp,
    wind: st.wind,
    hum: st.hum,
    min: st.min,
    max: st.max,
    desc: st.desc,
    sr: st.sr,
    ss: st.ss,
    city: st.city,
  };
}
