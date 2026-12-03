import { KINDS } from '@/lib/weather/kinds';
import { dayName, pad } from '@/lib/weather/format';
import { forecastHour, type Forecast } from '@/lib/weather/forecast';

interface Props {
  forecast: Forecast;
  offset: number;
  onSelectDay: (i: number) => void;
  onOffset: (o: number) => void;
}

/** 7-day strip plus an hourly timeline to travel through the forecast. */
export function ForecastBar({ forecast: fc, offset, onSelectDay, onOffset }: Props) {
  const hr = forecastHour(fc, offset);
  const di = fc.days.findIndex((d) => d.date === hr.date);
  // the timeline covers only the selected day: 00:00–23:00
  const dayHours = fc.hours.filter((h) => h.date === hr.date);
  const first = dayHours[0]?.h ?? 0;
  const last = dayHours[dayHours.length - 1]?.h ?? 23;
  const setHour = (h: number) => {
    const idx = fc.hours.findIndex((x) => x.date === hr.date && x.h === h);
    if (idx >= 0) onOffset(idx - fc.nowIdx);
  };
  const nowHour = fc.hours[fc.nowIdx];
  const nowPct = di === 0 && nowHour ? ((nowHour.h - first) / Math.max(1, last - first)) * 100 : null;
  return (
    <div id="fc" className="show">
      <div id="days" role="tablist" aria-label="Forecast days">
        {fc.days.map((d, i) => (
          <div
            key={d.date}
            role="tab"
            tabIndex={0}
            aria-selected={d.date === hr.date}
            className={d.date === hr.date ? 'on' : ''}
            onClick={() => onSelectDay(i)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelectDay(i)}
          >
            <small>{dayName(d.date, i)}</small>
            <i aria-hidden>{KINDS[d.kind].icon}</i>
            {Math.round(d.tmax)}° <em>{Math.round(d.tmin)}°</em>
          </div>
        ))}
      </div>
      <div className="tl">
        <div className="tl-track">
          <input
            type="range"
            aria-label={`Hour of ${dayName(hr.date, di)}`}
            min={first}
            max={last}
            step={1}
            value={hr.h}
            onChange={(e) => setHour(+e.target.value)}
          />
          {nowPct != null && (
            <span
              className="tl-now"
              style={{ left: `calc(${nowPct}% + ${8 - nowPct * 0.16}px)` }}
              aria-hidden
            />
          )}
          <div className="tl-ticks" aria-hidden>
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>23</span>
          </div>
        </div>
        <button
          id="tlL"
          title="Back to now"
          onClick={() => onOffset(0)}
          style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit' }}
        >
          {offset === 0 ? '● Now' : `${dayName(hr.date, di)} ${pad(hr.h)}:00`}
        </button>
      </div>
    </div>
  );
}
