'use client';

import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { buildWeatherState } from '@/lib/weather/manual';
import type { WeatherState } from '@/lib/weather/model';
import { useWeather } from '@/store/weather';

/** The weather moment on screen. Re-evaluated every 30 s so "now" keeps following the clock. */
export function useWeatherState(): WeatherState {
  const inputs = useWeather(
    useShallow((s) => ({
      mode: s.mode,
      manual: s.manual,
      forecast: s.forecast,
      offset: s.offset,
      season: s.season,
    })),
  );
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => buildWeatherState(inputs), [inputs, tick]);
}
