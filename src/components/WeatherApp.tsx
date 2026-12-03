'use client';

import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useWeatherState } from '@/hooks/useWeatherState';
import { phaseOf } from '@/lib/weather/model';
import { useWeather } from '@/store/weather';
import { SceneCanvas } from './SceneCanvas';
import { ForecastBar } from './hud/ForecastBar';
import { Headline } from './hud/Headline';
import { Ticker } from './hud/Ticker';
import { TopBar } from './hud/TopBar';

const SHOW_INTERVAL_MS = 5000;

export function WeatherApp() {
  const weather = useWeatherState();
  const ui = useWeather(
    useShallow((s) => ({
      mode: s.mode,
      forecast: s.forecast,
      offset: s.offset,
      status: s.status,
      cutId: s.cutId,
      showing: s.showing,
      hanzi: s.hanzi,
      pixel: s.pixel,
      pixelSize: s.pixelSize,
    })),
  );
  const actions = useWeather.getState();
  const [engineReady, setEngineReady] = useState(false);
  const hasData = ui.status !== 'idle' && ui.status !== 'loading';
  // keep the curtain up until the first forecast is in, so the scene doesn't visibly morph from the defaults
  const ready = engineReady && hasData;

  // First visit: try the visitor's location, falling back to Ust-Kamenogorsk / demo data.
  useEffect(() => {
    // screenshot tests drive the weather themselves
    if (window.location.hash === '#test') useWeather.setState({ status: 'demo' });
    else void useWeather.getState().loadMyLocation();
  }, []);

  // Demo show: cycle through weather combinations.
  useEffect(() => {
    if (!ui.showing) return;
    const id = setInterval(() => useWeather.getState().showStep(), SHOW_INTERVAL_MS);
    return () => clearInterval(id);
  }, [ui.showing]);

  useEffect(() => {
    document.body.classList.toggle('zh', ui.hanzi);
  }, [ui.hanzi]);

  // White flash when the kind of weather or the part of day changes by user action.
  const flashRef = useRef<HTMLDivElement>(null);
  const lastKey = useRef('');
  useEffect(() => {
    const key = weather.kind + phaseOf(weather.hour, weather.sr, weather.ss);
    if (lastKey.current && key !== lastKey.current && flashRef.current) {
      const el = flashRef.current;
      el.classList.remove('go');
      void el.offsetWidth;
      el.classList.add('go');
    }
    lastKey.current = key;
    // only user-driven cuts flash
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.cutId]);

  const demo = ui.status === 'demo' || (ui.mode === 'manual' && ui.status !== 'live');

  return (
    <>
      <SceneCanvas
        weather={weather}
        cutId={ui.cutId}
        hasData={hasData}
        pixel={ui.pixel}
        pixelSize={ui.pixelSize}
        onReady={() => setEngineReady(true)}
      />
      <div id="loading" className={ready ? 'done' : ''} aria-hidden={ready}>
        Building the world…
      </div>
      {/* The HUD only mounts once real data is in: no placeholder values in the static HTML that could linger */}
      {hasData && (
        <>
          <Headline weather={weather} hanzi={ui.hanzi} demo={demo} />
          <TopBar hour={weather.hour} demo={ui.status === 'demo'} />
          <Ticker weather={weather} hanzi={ui.hanzi} />
          {ui.mode === 'forecast' && ui.forecast && (
            <ForecastBar
              forecast={ui.forecast}
              offset={ui.offset}
              onSelectDay={actions.selectDay}
              onOffset={actions.setOffset}
            />
          )}
        </>
      )}
      <div id="cut" ref={flashRef} />
    </>
  );
}
