# MeiMei Weather 🐆

[![Deploy](https://github.com/EREoreo/meimei-weather/actions/workflows/deploy.yml/badge.svg)](https://github.com/EREoreo/meimei-weather/actions/workflows/deploy.yml)

A live **3D weather forecast** in the browser. Instead of icons, the forecast is a stylised road scene that changes with the real weather, the time of day, the season and the air quality, watched over by **MeiMei**, a fluffy snow-leopard mascot who reacts to it all.

**Live:** https://ereoreo.github.io/meimei-weather/

## Features

- **Real data** from [Open-Meteo](https://open-meteo.com/): 7-day hourly forecast and air quality for the visitor's location (Ust-Kamenogorsk by default). Falls back to a scripted demo week when the API can't be reached.
- **16 weather kinds that combine**: clear, cloudy, overcast, drizzle, rain, storm with lightning, hail, snow and blizzard, freezing rain, frost, fog, wind, heat haze, dust storm and smog (НМУ), when a factory chimney on the horizon starts smoking.
- **Day/night cycle** from real sunrise/sunset times: sky, sun, moon, stars, fireflies.
- **Seasons**: bare trees and snowdrifts in winter, puddles and petals in spring, sunflowers in summer, hay bales and falling leaves in autumn.
- **MeiMei**, a rigged snow leopard with shell-rendered fur. She breathes, looks around, tilts her head and boops the camera; flattens her ears in the rain, shivers in the frost, gets sleepy at night and jumps at thunder. Her fur blows in the wind, collects snow and goes damp in the rain.
- Big Chinese weather headline (晴 / 雨 / 雪 …), English UI, TV-style ticker, 7-day strip and hourly timeline.
- Pixel-art post filter, bloom, SMAA, cloud shadows, adaptive quality on slower GPUs.

## Tech stack

| Layer | |
| --- | --- |
| App | [Next.js 16](https://nextjs.org/) (App Router, static export), React 19, TypeScript |
| State | [Zustand](https://zustand.docs.pmnd.rs/) with persisted UI preferences |
| 3D | [Three.js](https://threejs.org/) r160: custom shaders, instancing, post-processing |
| Model | Blender: modelled, furred, rigged, exported to glTF |
| Quality | ESLint, Prettier, `tsc --noEmit` in CI |
| Hosting | GitHub Pages via GitHub Actions |

## Architecture

```
src/
  app/                 Next.js entry (layout, page, global styles)
  components/
    WeatherApp.tsx     composes the scene and the HUD
    SceneCanvas.tsx    mounts the 3D engine, feeds it the current weather
    hud/               Headline, Ticker, TopBar, ForecastBar
  hooks/               useWeatherState: derived "moment on screen"
  store/weather.ts     Zustand store: mode, forecast, manual settings, actions
  lib/weather/         pure, framework-free domain logic
    kinds.ts           weather vocabulary, WMO codes, conflicts
    model.ts           layer blending, headline priority, descriptions
    forecast.ts        Open-Meteo client + demo forecast
    manual.ts          manual mode and building the WeatherState
    format.ts          formatting helpers
  engine/scene.js      imperative Three.js scene (typed via scene.d.ts)
public/assets/meimei.glb   the snow leopard model
```

The data flow is one-way: the store holds *inputs* (forecast or manual settings), `buildWeatherState` turns them into one `WeatherState`, React renders the HUD from it and passes it to the engine through `setWeather()`. The engine never touches the DOM outside its canvas, so it could be dropped into any other framework.

## Development

```bash
npm install
npm run dev        # http://localhost:3000
npm run lint
npm run typecheck
npm run build      # static site in ./out
```

Append `#test` to the URL for deterministic mode (no animation loop). `window.APP` then exposes `set(kind, hour, temp, wind)`, `step(frames)` and camera helpers for screenshot tests.

## Deployment

Every push to `main` runs lint, type check and build, then publishes `out/` to GitHub Pages. The base path (`/meimei-weather`) is injected through `NEXT_PUBLIC_BASE_PATH`. In the repository settings, Pages must use **GitHub Actions** as its source.

## Credits

Weather data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Reverse geocoding: BigDataCloud.
Made by [Karen Balmochnykh](https://github.com/EREoreo).
