import { KINDS, PRIO, type Layers, type WeatherKind } from './kinds';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Phase = 'dawn' | 'day' | 'dusk' | 'night';

/** Everything the scene and the HUD need to render one moment of weather. */
export interface WeatherState {
  kind: WeatherKind;
  layers: Layers;
  hour: number;
  temp: number;
  app: number;
  wind: number;
  hum: number;
  pp: number;
  uv: number;
  min: number;
  max: number;
  desc: string;
  /** Sunrise / sunset, decimal hours local time. */
  sr: number;
  ss: number;
  city: string;
  aqi: number | null;
  pm25: number | null;
  season: Season;
  date?: string;
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function phaseOf(h: number, sr: number, ss: number): Phase {
  if (Math.abs(h - sr) < 0.75) return 'dawn';
  if (Math.abs(h - ss) < 0.75) return 'dusk';
  return h > sr && h < ss ? 'day' : 'night';
}

const SEASON_BY_MONTH: Season[] = [
  'winter',
  'winter',
  'spring',
  'spring',
  'spring',
  'summer',
  'summer',
  'summer',
  'autumn',
  'autumn',
  'autumn',
  'winter',
];
const FLIP: Record<Season, Season> = {
  winter: 'summer',
  summer: 'winter',
  spring: 'autumn',
  autumn: 'spring',
};

export function seasonFor(dateStr?: string, lat = 50): Season {
  const m = dateStr ? parseInt(dateStr.slice(5, 7)) - 1 : new Date().getMonth();
  const s = SEASON_BY_MONTH[m];
  return lat < 0 ? FLIP[s] : s;
}

/** Picks the kind that should name the weather when several layers are active. */
export function primaryKind(L: Layers | undefined, k: WeatherKind): WeatherKind {
  if (!L) return k;
  const n = (x?: number) => x ?? 0;
  const t: [WeatherKind, boolean][] = [
    ['hail', n(L.hail) > 0.3],
    ['blizzard', n(L.blizzard) > 0.5],
    ['storm', n(L.storm) > 0.5],
    ['ice', n(L.ice) > 0.3],
    ['dust', n(L.dust) > 0.5],
    ['snow', n(L.snow) > 0.3],
    ['rain', n(L.rain) > 0.3 && !L.drizzle],
    ['drizzle', n(L.drizzle) > 0.3],
    ['fog', n(L.fog) > 0.55],
    ['smog', n(L.smog) > 0.5],
    ['heat', n(L.heat) > 0.5],
    ['frost', n(L.frost) > 0.6],
    ['wind', n(L.wind) > 0.6],
  ];
  const order = PRIO.indexOf(k) < 0 ? 99 : PRIO.indexOf(k);
  for (const [name, ok] of t) if (ok && PRIO.indexOf(name) < order) return name;
  if ((k === 'clear' || k === 'cloudy') && n(L.oc) >= 0.88) return 'overcast';
  return k;
}

export type ResolvedLayers = Required<Layers>;

/** Merges the base kind with its extra layers and applies the physical couplings between them. */
export function layersOf(s: Pick<WeatherState, 'kind' | 'layers'>): ResolvedLayers {
  const b = KINDS[s.kind] ?? KINDS.clear;
  const L = s.layers ?? {};
  const keys = [
    'oc',
    'cl',
    'rain',
    'snow',
    'wind',
    'fog',
    'storm',
    'smog',
    'drizzle',
    'hail',
    'ice',
    'blizzard',
    'heat',
    'frost',
    'dust',
  ] as const;
  const r = {} as ResolvedLayers;
  for (const key of keys) r[key] = Math.max(b[key] ?? 0, L[key] ?? 0);
  if (r.drizzle) {
    r.rain = Math.max(r.rain, r.drizzle * 0.32);
    r.oc = Math.max(r.oc, 0.7);
  }
  if (r.blizzard) {
    r.snow = Math.max(r.snow, 1);
    r.wind = Math.max(r.wind, 1);
  }
  if (r.dust) r.wind = Math.max(r.wind, 0.9);
  if (r.hail) r.oc = Math.max(r.oc, 0.85);
  if (r.oc > 0.3) r.cl = Math.max(r.cl, Math.min(1, r.oc * 1.3));
  if (r.rain || r.snow || r.storm) r.oc = Math.max(r.oc, 0.75);
  if (r.smog) r.oc = Math.max(r.oc, 0.25 * r.smog);
  return r;
}

/** Secondary conditions shown next to the headline ("rain + windy + fog"). */
export function describe(s: Pick<WeatherState, 'kind' | 'layers'>): string[] {
  const k = layersOf(s);
  const t: string[] = [];
  const kind = s.kind;
  if (k.rain && k.snow) t.push('sleet');
  else {
    if (k.rain > 0.3 && !['rain', 'storm', 'drizzle', 'ice', 'hail'].includes(kind) && !k.drizzle)
      t.push('rain');
    if (k.snow > 0.3 && kind !== 'snow') t.push('snow');
  }
  if (k.hail > 0.3 && kind !== 'hail') t.push('hail');
  if (k.ice > 0.3 && kind !== 'ice') t.push('icy');
  if (k.blizzard > 0.3 && kind !== 'blizzard') t.push('blizzard');
  if (k.heat > 0.3 && kind !== 'heat') t.push('heat');
  if (k.frost > 0.3 && kind !== 'frost') t.push('frost');
  if (k.dust > 0.3 && kind !== 'dust') t.push('dust');
  if (k.drizzle > 0.3 && kind !== 'drizzle' && !k.rain) t.push('drizzle');
  if (k.wind > 0.45 && kind !== 'wind' && kind !== 'blizzard' && kind !== 'dust') t.push('windy');
  if (k.fog > 0.35 && kind !== 'fog') t.push('fog');
  if (k.smog > 0.3 && kind !== 'smog') t.push('smog');
  if (k.storm && kind !== 'storm') t.push('thunder');
  return t;
}

/** Air is "stagnant" (NMU): high AQI or calm smog. */
export function isAirAlert(s: WeatherState): boolean {
  return (s.aqi ?? 0) >= 150 || (layersOf(s).smog > 0.55 && s.wind < 18);
}
