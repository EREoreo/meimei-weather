'use client';

import { useState } from 'react';
import { KINDS, WEATHER_KINDS } from '@/lib/weather/kinds';
import { fmtHour } from '@/lib/weather/format';
import type { SeasonSetting } from '@/lib/weather/manual';
import type { WeatherState } from '@/lib/weather/model';
import { useWeather, type DataStatus } from '@/store/weather';

const STATUS_TEXT: Record<DataStatus, string> = {
  idle: '',
  loading: 'Loading forecast…',
  live: 'Data: Open-Meteo. Pick a day or drag the timeline to travel through the forecast. Weather buttons switch to manual mode.',
  demo: 'Demo mode: the weather service could not be reached, showing a scripted demo week.',
  'not-found': 'City not found, try another spelling.',
};

export function SettingsPanel({ weather }: { weather: WeatherState }) {
  const s = useWeather();
  const [city, setCity] = useState(weather.city);
  const isOn = (k: (typeof WEATHER_KINDS)[number]) =>
    s.mode === 'manual' && (k === 'clear' ? !s.manual.on.length : s.manual.on.includes(k));
  const search = () => void s.loadCity(city.trim());

  return (
    <div id="panel" className={s.panelOpen ? '' : 'hidden'} aria-hidden={!s.panelOpen}>
      <div className="row">
        <input
          type="text"
          aria-label="City"
          placeholder="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
        />
        <button className="primary" onClick={search}>
          Search
        </button>
        <button title="My location" aria-label="My location" onClick={() => void s.loadMyLocation()}>
          📍
        </button>
      </div>

      <div className="label">Weather</div>
      <div className="chips">
        {WEATHER_KINDS.map((k) => (
          <button
            key={k}
            className={isOn(k) ? 'on' : ''}
            aria-pressed={isOn(k)}
            onClick={() => s.toggleKind(k)}
          >
            {KINDS[k].icon} {KINDS[k].word}
          </button>
        ))}
      </div>

      <div className="label">Season</div>
      <select
        value={s.season}
        onChange={(e) => s.setSeason(e.target.value as SeasonSetting)}
        aria-label="Season"
      >
        <option value="auto">Auto (by date)</option>
        <option value="spring">🌱 Spring</option>
        <option value="summer">🌻 Summer</option>
        <option value="autumn">🍂 Autumn</option>
        <option value="winter">❄️ Winter</option>
      </select>

      <div className="label">
        Time of day: <b>{fmtHour(weather.hour)}</b>
      </div>
      <input
        type="range"
        aria-label="Time of day"
        min={0}
        max={23.75}
        step={0.25}
        value={weather.hour}
        onChange={(e) => s.setHour(+e.target.value)}
      />
      <div className="label">
        Temperature: <b>{Math.round(weather.temp)}°C</b>
      </div>
      <input
        type="range"
        aria-label="Temperature"
        min={-40}
        max={40}
        step={1}
        value={Math.round(weather.temp)}
        onChange={(e) => s.setTemp(+e.target.value)}
      />

      <div className="row" style={{ marginTop: 14 }}>
        <button onClick={s.goLive}>📡 Live weather</button>
        <button onClick={() => s.setShowing(!s.showing)}>{s.showing ? '■ Stop' : '▶ Show'}</button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={() => s.setPixel(!s.pixel)}>{s.pixel ? '🟪 Pixels: on' : '⬜ Pixels: off'}</button>
        <button onClick={() => s.setHanzi(!s.hanzi)}>{s.hanzi ? '漢 Hanzi: on' : 'Aa Hanzi: off'}</button>
      </div>
      <div className="label">
        Pixel size: <b>{s.pixelSize}</b>
      </div>
      <input
        type="range"
        aria-label="Pixel size"
        min={1}
        max={12}
        step={1}
        value={s.pixelSize}
        onChange={(e) => s.setPixelSize(+e.target.value)}
      />
      <p className="status" role="status">
        {STATUS_TEXT[s.status]}
      </p>
    </div>
  );
}
