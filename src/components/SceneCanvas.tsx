'use client';

import { useEffect, useRef } from 'react';
import type { WeatherScene } from '@/engine/scene';
import { buildWeatherState } from '@/lib/weather/manual';
import type { WeatherKind } from '@/lib/weather/kinds';
import type { WeatherState } from '@/lib/weather/model';
import { useWeather } from '@/store/weather';

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

interface Props {
  weather: WeatherState;
  cutId: number;
  /** True once real (or demo) forecast data has arrived; the first time, the scene jumps to it without a transition. */
  hasData: boolean;
  pixel: boolean;
  pixelSize: number;
  onReady: () => void;
}

/** Mounts the imperative Three.js engine and feeds it the current weather. */
export function SceneCanvas({ weather, cutId, hasData, pixel, pixelSize, onReady }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<WeatherScene | null>(null);
  const latest = useRef({ weather, pixel, pixelSize, onReady });
  useEffect(() => {
    latest.current = { weather, pixel, pixelSize, onReady };
  });
  const lastCut = useRef(cutId);

  useEffect(() => {
    let disposed = false;
    let scene: WeatherScene | null = null;
    const test = window.location.hash === '#test';
    // three.js is heavy and browser-only: load it after the shell has painted
    import('@/engine/scene').then(({ createWeatherScene }) => {
      if (disposed || !canvasRef.current) return;
      const l = latest.current;
      scene = createWeatherScene(canvasRef.current, {
        initialWeather: l.weather,
        modelUrl: `${BASE_PATH}/assets/meimei.glb`,
        pixel: l.pixel,
        pixelSize: l.pixelSize,
        test,
        onReady: () => latest.current.onReady(),
      });
      sceneRef.current = scene;
      if (test) exposeTestApi(scene);
    });
    return () => {
      disposed = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  const snapped = useRef(false);
  useEffect(() => {
    const cut = cutId !== lastCut.current;
    lastCut.current = cutId;
    const snap = hasData && !snapped.current;
    if (snap) snapped.current = true;
    sceneRef.current?.setWeather(weather, { cut, snap });
  }, [weather, cutId, hasData]);

  useEffect(() => sceneRef.current?.setPixel(pixel), [pixel]);
  useEffect(() => sceneRef.current?.setPixelSize(pixelSize), [pixelSize]);

  return <canvas ref={canvasRef} className="scene" aria-label="3D weather scene" />;
}

/** `#test` hash: deterministic stepping + presets for the screenshot test suite. */
function exposeTestApi(scene: WeatherScene) {
  const snap = () => scene.setWeather(buildWeatherState(useWeather.getState()), { snap: true });
  const api = {
    ...scene.debug,
    step: (n = 1) => scene.step(n),
    set: (k: WeatherKind, h: number, t: number, w?: number) => {
      useWeather.getState().setPreset(k === 'clear' ? [] : [k], h, t, w ?? 8);
      snap();
    },
    combo: (on: WeatherKind[], h: number, t: number, w?: number) => {
      useWeather.getState().setPreset(on, h, t, w);
      snap();
    },
    season: (v: 'spring' | 'summer' | 'autumn' | 'winter') => {
      useWeather.getState().setSeason(v);
      snap();
    },
  };
  (window as unknown as { APP: typeof api }).APP = api;
}
