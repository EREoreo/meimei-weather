import { KINDS, ZH } from '@/lib/weather/kinds';
import { aqiColor, fmtHour, SEASON_LABEL, weatherIcon } from '@/lib/weather/format';
import { describe, isAirAlert, type WeatherState } from '@/lib/weather/model';

interface Props {
  weather: WeatherState;
  hanzi: boolean;
  demo: boolean;
}

/** Big hanzi / word headline with temperature, conditions and air quality. */
export function Headline({ weather: s, hanzi, demo }: Props) {
  const k = KINDS[s.kind];
  const tags = describe(s);
  const r = Math.round;
  const alert = isAirAlert(s);
  return (
    <div id="hud" aria-live="polite">
      <div className="big">
        <div id="word" lang={hanzi ? 'zh' : 'en'}>
          {hanzi ? ZH[s.kind][0] : k.word}
        </div>
        <div id="temp">{r(s.temp)}°C</div>
      </div>
      <div id="sub">
        <span aria-hidden>{weatherIcon(s)}</span>
        <span>
          {s.desc}
          {tags.length ? ` + ${tags.join(' + ')}` : ''} · {r(s.min)}°/{r(s.max)}° · wind {r(s.wind)} km/h ·
          humidity {r(s.hum)}%
        </span>
      </div>
      <div id="extra">
        <span>Feels like {r(s.app)}°</span>
        <span>UV {r(s.uv ?? 0)}</span>
        <span>Precip {r(s.pp ?? 0)}%</span>
        {s.aqi != null && (
          <span className="aq" style={{ background: aqiColor(s.aqi) }}>
            AQI {r(s.aqi)}
          </span>
        )}
        <span>☀ {fmtHour(s.sr)}</span>
        <span>☾ {fmtHour(s.ss)}</span>
        <span>{SEASON_LABEL[s.season]}</span>
      </div>
      <div id="cityName">
        {s.city}
        {demo ? ' · demo' : ''}
      </div>
      <div id="alert" className={alert ? 'show' : ''} role={alert ? 'alert' : undefined}>
        ⚠ Air quality alert · stagnant air (NMU) · AQI {r(s.aqi ?? 0)} · PM2.5 {r(s.pm25 ?? 0)}
      </div>
    </div>
  );
}
