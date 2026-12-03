'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SHOW_COMBOS, SHOW_TEMP, type WeatherKind } from '@/lib/weather/kinds';
import {
  CityNotFoundError,
  DEFAULT_PLACE,
  geoLocate,
  geocode,
  loadForecast,
  makeDemoForecast,
  reverseName,
  type Forecast,
  type Place,
} from '@/lib/weather/forecast';
import {
  buildWeatherState,
  initialManual,
  manualFromState,
  setLayers,
  toggleKind,
  withMinMax,
  type ManualWeather,
  type Mode,
  type SeasonSetting,
} from '@/lib/weather/manual';
import type { WeatherState } from '@/lib/weather/model';

export type DataStatus = 'idle' | 'loading' | 'live' | 'demo' | 'not-found';

interface WeatherStore {
  mode: Mode;
  manual: ManualWeather;
  forecast: Forecast | null;
  /** Hours ahead of "now" on the forecast timeline. */
  offset: number;
  season: SeasonSetting;
  status: DataStatus;
  /** Increments on every user-driven change; the scene plays a flash transition on it. */
  cutId: number;
  showing: boolean;

  // persisted UI preferences
  hanzi: boolean;
  pixel: boolean;
  pixelSize: number;

  loadCity(query: string): Promise<void>;
  loadMyLocation(): Promise<void>;
  goLive(): void;
  toggleKind(k: WeatherKind): void;
  setHour(h: number): void;
  setTemp(t: number): void;
  setSeason(s: SeasonSetting): void;
  setOffset(o: number): void;
  selectDay(i: number): void;
  setPreset(on: WeatherKind[], hour: number, temp: number, wind?: number): void;
  showStep(): void;
  setShowing(on: boolean): void;
  setHanzi(on: boolean): void;
  setPixel(on: boolean): void;
  setPixelSize(px: number): void;
}

let showIndex = 0;
let controller: AbortController | null = null;

export const useWeather = create<WeatherStore>()(
  persist(
    (set, get) => {
      /** Switches to manual mode, carrying over the moment currently shown. */
      const toManual = (): ManualWeather => {
        const s = get();
        if (s.mode === 'forecast' && s.forecast) {
          const st = buildWeatherState(s);
          const manual = manualFromState(s.manual, st);
          set({ mode: 'manual', manual, season: s.season === 'auto' ? st.season : s.season });
          return manual;
        }
        set({ mode: 'manual' });
        return s.manual;
      };
      const cut = () => set((s) => ({ cutId: s.cutId + 1 }));

      const load = async (resolve: (signal: AbortSignal) => Promise<Place | null>, fallbackCity?: string) => {
        controller?.abort();
        controller = new AbortController();
        const { signal } = controller;
        set({ status: 'loading' });
        try {
          const place = (await resolve(signal)) ?? DEFAULT_PLACE;
          const forecast = await loadForecast(place, signal);
          set({ forecast, mode: 'forecast', offset: 0, status: 'live', showing: false });
          cut();
        } catch (e) {
          if (signal.aborted) return;
          if (e instanceof CityNotFoundError) {
            set({ status: 'not-found' });
            return;
          }
          // network blocked / API down: keep the site alive with the scripted demo week
          set({
            forecast: makeDemoForecast(fallbackCity || DEFAULT_PLACE.name),
            mode: 'forecast',
            offset: 0,
            status: 'demo',
            showing: false,
          });
          cut();
        }
      };

      return {
        mode: 'manual',
        manual: initialManual(),
        forecast: null,
        offset: 0,
        season: 'auto',
        status: 'idle',
        cutId: 0,
        showing: false,
        hanzi: true,
        pixel: true,
        pixelSize: 2,

        loadCity: (query) =>
          load((signal) => (query ? geocode(query, signal) : Promise.resolve(null)), query),
        loadMyLocation: () =>
          load(async () => {
            const p = await geoLocate();
            return p ? { ...p, name: await reverseName(p.lat, p.lon) } : null;
          }),
        goLive: () => {
          if (get().forecast) {
            set({ mode: 'forecast', offset: 0, showing: false });
            cut();
          } else void get().loadCity(get().manual.city);
        },
        toggleKind: (k) => {
          const m = toManual();
          set({ manual: setLayers(m, toggleKind(m.on, k)), showing: false });
          cut();
        },
        setHour: (hour) => {
          const m = toManual();
          set({ manual: { ...m, hour } });
        },
        setTemp: (temp) => {
          const m = toManual();
          set({ manual: withMinMax({ ...m, temp }) });
        },
        setSeason: (season) => {
          set({ season });
          cut();
        },
        setOffset: (offset) => set({ offset, mode: 'forecast', showing: false }),
        selectDay: (i) => {
          const fc = get().forecast;
          if (!fc) return;
          const d = fc.days[i];
          let offset = 0;
          if (i > 0) {
            const idx = fc.hours.findIndex((h) => h.date === d.date && h.h === 13);
            offset = Math.max(0, idx - fc.nowIdx);
          }
          set({ offset, mode: 'forecast', showing: false });
          cut();
        },
        setPreset: (on, hour, temp, wind) => {
          const m = setLayers({ ...get().manual, temp }, on);
          set({
            mode: 'manual',
            showing: false,
            manual: withMinMax({ ...m, hour, temp, wind: wind ?? m.wind }),
          });
        },
        showStep: () => {
          const on = SHOW_COMBOS[showIndex++ % SHOW_COMBOS.length];
          const m = setLayers({ ...get().manual, hour: 13 }, on);
          const temp = SHOW_TEMP[m.kind] ?? 24;
          const wind =
            ({ blizzard: 62, dust: 58, wind: 50, storm: 40 } as Record<string, number>)[m.kind] ?? 4;
          set({ mode: 'manual', manual: withMinMax({ ...m, temp, wind }) });
          cut();
        },
        setShowing: (on) => {
          if (on) toManual();
          set({ showing: on });
          if (on) get().showStep();
        },
        setHanzi: (hanzi) => set({ hanzi }),
        setPixel: (pixel) => set({ pixel }),
        setPixelSize: (pixelSize) => set({ pixelSize, pixel: true }),
      };
    },
    {
      name: 'meimei-weather',
      partialize: (s) => ({ hanzi: s.hanzi, pixel: s.pixel, pixelSize: s.pixelSize }),
      version: 2,
      // v1 also stored the season override, which must not stick now that there is no UI to reset it
      migrate: (p) => {
        const o = (p ?? {}) as Partial<Pick<WeatherStore, 'hanzi' | 'pixel' | 'pixelSize'>>;
        return { hanzi: o.hanzi ?? true, pixel: o.pixel ?? true, pixelSize: o.pixelSize ?? 2 };
      },
    },
  ),
);

/** The moment currently on screen. */
export const selectWeather = (s: WeatherStore): WeatherState => buildWeatherState(s);
