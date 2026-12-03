import { fmtHour } from '@/lib/weather/format';

interface Props {
  hour: number;
  demo: boolean;
  onMenu: () => void;
  onBadge: () => void;
}

export function TopBar({ hour, demo, onMenu, onBadge }: Props) {
  return (
    <div id="topbar">
      <button id="panelBtn" aria-label="Settings" onClick={onMenu}>
        ☰
      </button>
      <div id="clock">{fmtHour(hour)}</div>
      <button
        id="badge"
        className={demo ? 'show' : ''}
        onClick={onBadge}
        style={{ border: 0, color: '#fff' }}
      >
        DEMO
      </button>
    </div>
  );
}
