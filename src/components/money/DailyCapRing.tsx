import { formatMoney } from '../../domain/currencies';
import type { DailyCapStatus } from '../../domain/money';
import type { CurrencyCode } from '../../domain/types';

interface DailyCapRingProps {
  status: DailyCapStatus;
  currency: CurrencyCode;
  size?: number;
}

export function DailyCapRing({ status, currency, size = 64 }: DailyCapRingProps) {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedRatio = Math.min(Math.max(status.ratio, 0), 1);
  const offset = circumference * (1 - clampedRatio);

  const strokeColor =
    status.state === 'red'
      ? 'var(--crimson-solid)'
      : status.state === 'amber'
        ? 'var(--amber-solid)'
        : 'var(--accent-solid)';

  const textColor =
    status.state === 'red'
      ? 'var(--crimson-text)'
      : status.state === 'amber'
        ? 'var(--amber-text)'
        : 'var(--text-primary)';

  return (
    <div className="flex items-center gap-3">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`Daily spending cap ${status.percent}% used`}
          className="-rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 280ms ease, stroke 200ms ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-mono-num text-xs font-semibold" style={{ color: textColor }}>
            {status.percent}%
          </span>
        </div>
      </div>

      <div className="text-xs space-y-0.5">
        <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
          Daily cap
        </div>
        <div className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
          {formatMoney(status.spent, currency)} / {formatMoney(status.cap, currency)}
        </div>
        <div className="font-mono-num" style={{ color: textColor }}>
          {status.remaining >= 0
            ? `${formatMoney(status.remaining, currency)} left`
            : `${formatMoney(Math.abs(status.remaining), currency)} over cap`}
        </div>
      </div>
    </div>
  );
}
