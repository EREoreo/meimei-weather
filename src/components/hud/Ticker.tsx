import { isAirAlert, type WeatherState } from '@/lib/weather/model';

/** News-style banner at the bottom, as in a TV weather forecast. */
export function Ticker({ weather: s, hanzi }: { weather: WeatherState; hanzi: boolean }) {
  const r = Math.round;
  const nmu = isAirAlert(s)
    ? `⚠ Unfavorable weather conditions (NMU) in ${s.city}: pollutants are trapped near the ground. Limit time outdoors, keep windows closed · AQI ${r(s.aqi ?? 0)} · `
    : '';
  const text =
    nmu +
    (hanzi ? '欢迎收看今天的天气预报 · ' : '') +
    `Welcome to the weather forecast · ${s.city} · now ${s.desc.toLowerCase()}, ${r(s.temp)}°C · wind ${r(s.wind)} km/h · have a nice day!`;
  return (
    <div id="banner">
      <div className="tag">{hanzi ? <span className="zhtag">今日天气</span> : "TODAY'S WEATHER"}</div>
      <div className="tick">
        <span key={text}>{text}</span>
      </div>
    </div>
  );
}
