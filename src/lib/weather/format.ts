import { KINDS } from './kinds';
import { phaseOf, type Season, type WeatherState } from './model';

export const pad = (n: number) => String(n).padStart(2, '0');

/** Decimal hours → "HH:MM". */
export function fmtHour(h: number): string {
  h = ((h % 24) + 24) % 24;
  return `${pad(Math.floor(h))}:${pad(Math.round((h % 1) * 60) % 60)}`;
}

export function aqiColor(a: number): string {
  if (a <= 50) return '#5ad16a';
  if (a <= 100) return '#f4d03f';
  if (a <= 150) return '#f39c12';
  if (a <= 200) return '#e74c3c';
  if (a <= 300) return '#a569bd';
  return '#7b241c';
}

export function zhAir(a: number | null): string {
  if (a == null) return '';
  if (a <= 50) return '空气优';
  if (a <= 100) return '空气良';
  if (a <= 150) return '轻度污染';
  if (a <= 200) return '中度污染';
  if (a <= 300) return '重度污染';
  return '严重污染';
}

export const ZH_TAG: Record<string, string> = {
  windy: '有风',
  fog: '有雾',
  smog: '有霾',
  rain: '有雨',
  snow: '有雪',
  sleet: '雨夹雪',
  thunder: '雷电',
  hail: '冰雹',
  icy: '结冰',
  blizzard: '暴雪',
  heat: '高温',
  frost: '霜冻',
  dust: '沙尘',
  drizzle: '小雨',
};

export const SEASON_LABEL: Record<Season, string> = {
  spring: '🌱 Spring',
  summer: '🌻 Summer',
  autumn: '🍂 Autumn',
  winter: '❄️ Winter',
};

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function dayName(date: string, i: number): string {
  if (i === 0) return 'Today';
  return WD[new Date(`${date}T12:00`).getDay()];
}

/** Weather icon, using the moon for clear nights. */
export function weatherIcon(s: WeatherState): string {
  const k = KINDS[s.kind];
  return phaseOf(s.hour, s.sr, s.ss) === 'night' && k.nicon ? k.nicon : k.icon;
}
