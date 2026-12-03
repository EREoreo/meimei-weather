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
        <input
          type="range"
          aria-label="Forecast timeline"
          min={0}
          max={fc.hours.length - 1 - fc.nowIdx}
          step={1}
          value={offset}
          onChange={(e) => onOffset(+e.target.value)}
        />
        <button
          id="tlL"
          title="Back to now"
          onClick={() => onOffset(0)}
          style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit' }}
        >
          {offset === 0 ? '● Now' : `${dayName(hr.date, di)} ${pad(hr.h)}:00 · +${offset}h`}
        </button>
      </div>
    </div>
  );
}
