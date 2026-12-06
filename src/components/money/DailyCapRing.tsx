import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AnimatedMoney, AnimatedNumber } from '../ui/AnimatedNumber';
import type { DailyCapStatus } from '../../domain/money';
import type { CurrencyCode } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../../motion/tokens';

interface DailyCapRingProps {
  status: DailyCapStatus;
  currency: CurrencyCode;
  size?: number;
  label?: string;
}

/**
 * Maps daily cap ratio onto Harbor & Sky semantic tokens:
 * brand (<75%) -> amber (75%-100%) -> rose (>100%).
 * Never flashes; emits a single gentle pulse once when crossing 90%.
 */
function interpolateCapStroke(ratio: number): string {
  const r = Math.max(0, ratio);
  if (r < 0.75) return 'var(--accent-solid)';
  if (r <= 1) return 'var(--amber-solid)';
  return 'var(--crimson-solid)';
}

export function DailyCapRing({
  status,
  currency,
  size = 64,
  label = 'Daily budget',
}: DailyCapRingProps) {
  const { level } = useMotionLevel();
  const [pulseCount, setPulseCount] = useState(0);
  const crossed90Ref = useRef(status.ratio >= 0.9);

  useEffect(() => {
    const isAt90 = status.ratio >= 0.9;
    if (isAt90 && !crossed90Ref.current && level !== 'off') {
      setPulseCount((c) => c + 1);
    }
    crossed90Ref.current = isAt90;
  }, [status.ratio, level]);

  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedRatio = Math.min(Math.max(status.ratio, 0), 1);
  const offset = circumference * (1 - clampedRatio);

  const strokeColor = interpolateCapStroke(status.ratio);
  const textColor =
    status.state === 'red'
      ? 'var(--crimson-text)'
      : status.state === 'amber'
        ? 'var(--amber-text)'
        : 'var(--text-primary)';

  return (
    <div className="flex items-center gap-3">
      <motion.div
        key={`cap-pulse-${pulseCount}`}
        initial={false}
        animate={pulseCount > 0 && level !== 'off' ? { scale: [1, 1.07, 1] } : undefined}
        transition={{ duration: MOTION_DURATIONS.medium, ease: MOTION_EASINGS.out }}
        className="relative shrink-0"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`${label} ${status.percent}% used`}
          className="-rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--track-inactive)"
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
            style={{
              transition:
                level === 'off'
                  ? 'none'
                  : 'stroke-dashoffset 380ms cubic-bezier(0.22, 1, 0.36, 1), stroke 420ms ease',
            }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-mono-num text-xs font-semibold" style={{ color: textColor }}>
            <AnimatedNumber value={status.percent} suffix="%" />
          </span>
        </div>
      </motion.div>

      <div className="text-xs space-y-0.5">
        <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
          {label}
        </div>
        <div className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
          <AnimatedMoney amount={status.spent} currency={currency} /> /{' '}
          <AnimatedMoney amount={status.cap} currency={currency} />
        </div>
        <div className="font-mono-num" style={{ color: textColor }}>
          {status.remaining >= 0 ? (
            <>
              <AnimatedMoney amount={status.remaining} currency={currency} /> left
            </>
          ) : (
            <>
              <AnimatedMoney amount={Math.abs(status.remaining)} currency={currency} /> over cap
            </>
          )}
        </div>
      </div>
    </div>
  );
}
