import type { WeatherState } from '@/lib/weather/model';

export interface SceneOptions {
  initialWeather: WeatherState;
  /** URL of the snow leopard glTF model. */
  modelUrl: string;
  pixel?: boolean;
  pixelSize?: number;
  /** Deterministic mode for screenshot tests: no rAF loop, advance with `step`. */
  test?: boolean;
  onReady?: () => void;
}

export interface WeatherScene {
  /** Sets the weather to render. `cut` marks a user-driven change, `snap` skips the transition. */
  setWeather(state: WeatherState, opts?: { cut?: boolean; snap?: boolean }): void;
  setPixel(on: boolean): void;
  setPixelSize(px: number): void;
  step(frames?: number): void;
  /** Camera / mascot helpers used by tests and the dev console. */
  debug: Record<string, (...args: never[]) => unknown>;
  dispose(): void;
}

export function createWeatherScene(canvas: HTMLCanvasElement, opts: SceneOptions): WeatherScene;
