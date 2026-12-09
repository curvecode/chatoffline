import { signalBarsFromRssi } from '../lib/meshRouting';
import type { ConnectionState } from '../types';

interface SignalBarsProps {
  rssi: number;
  connectionState: ConnectionState;
  className?: string;
}

export function SignalBars({ rssi, connectionState, className = '' }: SignalBarsProps) {
  const reachable = connectionState !== 'out-of-range';
  const bars = signalBarsFromRssi(rssi, reachable);

  const activeColor =
    connectionState === 'direct'
      ? 'fill-emerald-600 dark:fill-emerald-400'
      : connectionState === 'mesh'
        ? 'fill-sky-600 dark:fill-sky-400'
        : 'fill-slate-300 dark:fill-slate-700';

  const inactiveColor = 'fill-slate-200 dark:fill-slate-700/70';

  return (
    <svg
      width="16"
      height="13"
      viewBox="0 0 16 13"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="0.5" y="9" width="2.5" height="3.5" rx="0.75" className={bars >= 1 ? activeColor : inactiveColor} />
      <rect x="4.5" y="6.5" width="2.5" height="6" rx="0.75" className={bars >= 2 ? activeColor : inactiveColor} />
      <rect x="8.5" y="3.5" width="2.5" height="9" rx="0.75" className={bars >= 3 ? activeColor : inactiveColor} />
      <rect x="12.5" y="0.5" width="2.5" height="12" rx="0.75" className={bars >= 4 ? activeColor : inactiveColor} />
    </svg>
  );
}
