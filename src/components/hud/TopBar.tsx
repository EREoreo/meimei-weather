import { fmtHour } from '@/lib/weather/format';

/** Local time at the forecast location, plus a badge when showing demo data. */
export function TopBar({ hour, demo }: { hour: number; demo: boolean }) {
  return (
    <div id="topbar">
      <div id="clock">{fmtHour(hour)}</div>
      {demo && (
        <div id="badge" className="show">
          DEMO
        </div>
      )}
    </div>
  );
}
