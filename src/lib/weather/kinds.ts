/** Weather vocabulary shared by the UI, the forecast parser and the 3D engine. */

export const WEATHER_KINDS = [
  'clear',
  'cloudy',
  'overcast',
  'rain',
  'drizzle',
  'snow',
  'blizzard',
  'storm',
  'hail',
  'ice',
  'wind',
  'fog',
  'smog',
  'dust',
  'heat',
  'frost',
] as const;

export type WeatherKind = (typeof WEATHER_KINDS)[number];

/** Intensities of the individual weather layers, 0..1. */
export type Layers = Partial<
  Record<
    | 'oc'
    | 'cl'
    | 'rain'
    | 'snow'
    | 'storm'
    | 'wind'
    | 'fog'
    | 'smog'
    | 'drizzle'
    | 'hail'
    | 'ice'
    | 'blizzard'
    | 'heat'
    | 'frost'
    | 'dust',
    number
  >
>;

export interface KindInfo extends Layers {
  word: string;
  icon: string;
  nicon?: string;
}

export const KINDS: Record<WeatherKind, KindInfo> = {
  clear: { word: 'Clear', icon: '☀️', nicon: '🌙', oc: 0, cl: 0.35 },
  cloudy: { word: 'Cloudy', icon: '⛅', oc: 0.6, cl: 1 },
  overcast: { word: 'Overcast', icon: '☁️', oc: 1, cl: 1 },
  rain: { word: 'Rain', icon: '🌧️', oc: 0.82, cl: 1, rain: 0.75 },
  storm: { word: 'Storm', icon: '⛈️', oc: 0.95, cl: 1, rain: 1, wind: 0.6, storm: 1 },
  snow: { word: 'Snow', icon: '❄️', oc: 0.7, cl: 1, snow: 1 },
  wind: { word: 'Windy', icon: '💨', oc: 0.2, cl: 0.7, wind: 1 },
  fog: { word: 'Fog', icon: '🌫️', oc: 0.65, cl: 0.5, fog: 1 },
  smog: { word: 'Smog', icon: '🏭', oc: 0.35, cl: 0.45, smog: 0.85 },
  drizzle: { word: 'Drizzle', icon: '🌦️', oc: 0.75, cl: 1, drizzle: 1 },
  hail: { word: 'Hail', icon: '🧊', oc: 0.9, cl: 1, hail: 1, rain: 0.45, storm: 0.7 },
  ice: { word: 'Freezing rain', icon: '🥶', oc: 0.85, cl: 1, rain: 0.5, ice: 1 },
  blizzard: { word: 'Blizzard', icon: '🌬️', oc: 0.9, cl: 1, snow: 1, wind: 1, blizzard: 1 },
  heat: { word: 'Heat', icon: '🔥', oc: 0, cl: 0.12, heat: 1 },
  frost: { word: 'Frost', icon: '✨', oc: 0.05, cl: 0.15, frost: 1 },
  dust: { word: 'Dust storm', icon: '🏜️', oc: 0.35, cl: 0.4, wind: 1, dust: 1 },
};

/** WMO weather interpretation codes used by Open-Meteo. */
export const WMO: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Dense drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Rain showers',
  81: 'Rain showers',
  82: 'Violent showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Thunderstorm with hail',
};

export function kindFromCode(c: number, wind: number): WeatherKind {
  let k: WeatherKind = 'cloudy';
  if (c <= 1) k = 'clear';
  else if (c === 2) k = 'cloudy';
  else if (c === 3) k = 'overcast';
  else if (c === 45 || c === 48) k = 'fog';
  else if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) k = 'rain';
  else if ((c >= 71 && c <= 77) || c === 85 || c === 86) k = 'snow';
  else if (c >= 95) k = 'storm';
  if ((k === 'clear' || k === 'cloudy' || k === 'overcast') && wind >= 35) k = 'wind';
  return k;
}

/** What each toggle adds when combined manually. */
export const LAYER: Partial<Record<WeatherKind, Layers>> = {
  cloudy: { oc: 0.6 },
  overcast: { oc: 1 },
  rain: { rain: 0.75 },
  snow: { snow: 1 },
  storm: { storm: 1, rain: 1 },
  wind: { wind: 1 },
  fog: { fog: 1 },
  smog: { smog: 0.85 },
  drizzle: { drizzle: 1, oc: 0.75 },
  hail: { hail: 1, rain: 0.45, storm: 0.7 },
  ice: { ice: 1, rain: 0.5 },
  blizzard: { blizzard: 1, snow: 1, wind: 1 },
  heat: { heat: 1 },
  frost: { frost: 1 },
  dust: { dust: 1, wind: 1 },
};

/** Headline priority: the first active kind in this list names the weather. */
export const PRIO: WeatherKind[] = [
  'hail',
  'blizzard',
  'storm',
  'ice',
  'dust',
  'snow',
  'rain',
  'drizzle',
  'fog',
  'smog',
  'heat',
  'frost',
  'wind',
  'overcast',
  'cloudy',
];

/** Kinds that cannot be active together; enabling one switches the others off. */
export const CONFLICT: Partial<Record<WeatherKind, WeatherKind[]>> = {
  cloudy: ['overcast'],
  overcast: ['cloudy'],
  rain: ['drizzle', 'snow', 'blizzard', 'hail', 'ice', 'frost', 'dust', 'heat'],
  drizzle: ['rain', 'snow', 'blizzard', 'hail', 'ice', 'storm', 'frost', 'dust', 'heat'],
  snow: ['rain', 'drizzle', 'blizzard', 'hail', 'ice', 'storm', 'heat', 'dust'],
  blizzard: ['rain', 'drizzle', 'snow', 'hail', 'ice', 'storm', 'heat', 'dust', 'wind'],
  hail: ['rain', 'drizzle', 'snow', 'blizzard', 'ice', 'frost', 'dust'],
  ice: ['rain', 'drizzle', 'snow', 'blizzard', 'hail', 'storm', 'heat', 'dust', 'frost'],
  storm: ['drizzle', 'snow', 'blizzard', 'ice', 'frost', 'dust'],
  wind: ['blizzard', 'dust'],
  fog: ['dust', 'heat'],
  smog: ['dust'],
  dust: ['rain', 'drizzle', 'snow', 'blizzard', 'hail', 'ice', 'storm', 'fog', 'smog', 'frost', 'wind'],
  heat: ['snow', 'blizzard', 'ice', 'frost', 'rain', 'drizzle', 'fog'],
  frost: ['rain', 'drizzle', 'hail', 'ice', 'storm', 'heat', 'dust'],
};

/** Chinese headline: [big hanzi, longer phrase]. */
export const ZH: Record<WeatherKind, [string, string]> = {
  clear: ['晴', '晴天'],
  cloudy: ['多云', '多云'],
  overcast: ['阴', '阴天'],
  rain: ['雨', '雨天'],
  drizzle: ['小雨', '毛毛雨'],
  snow: ['雪', '雪天'],
  blizzard: ['暴雪', '暴风雪'],
  storm: ['雷雨', '雷阵雨'],
  hail: ['冰雹', '冰雹'],
  ice: ['冻雨', '冻雨'],
  wind: ['风', '大风'],
  fog: ['雾', '大雾'],
  smog: ['霾', '雾霾'],
  dust: ['沙尘', '沙尘暴'],
  heat: ['高温', '酷热'],
  frost: ['霜', '严寒'],
};

/** Demo "show" cycle: combinations shown one after another. */
export const SHOW_COMBOS: WeatherKind[][] = [
  ['snow'],
  ['blizzard'],
  ['frost'],
  ['ice'],
  ['drizzle', 'fog'],
  ['rain', 'wind'],
  ['hail'],
  ['storm'],
  ['cloudy', 'smog'],
  ['heat'],
  ['dust'],
  [],
];

export const SHOW_TEMP: Partial<Record<WeatherKind, number>> = {
  snow: -10,
  wind: 12,
  rain: 14,
  cloudy: 11,
  clear: 24,
  storm: 18,
  fog: 6,
  smog: -6,
  drizzle: 8,
  hail: 15,
  ice: -1,
  blizzard: -14,
  heat: 35,
  frost: -24,
  dust: 28,
};
