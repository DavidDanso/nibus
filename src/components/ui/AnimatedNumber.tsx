import NumberFlow, { type Format } from '@number-flow/react';
import type { CurrencyCode } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { getMoneyDisplaySpec } from '../../motion/motion-logic';
import { MOTION_DURATIONS } from '../../motion/tokens';

const TRANSFORM_TIMING: EffectTiming = {
  duration: Math.round(MOTION_DURATIONS.medium * 1000),
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
};

const SPIN_TIMING: EffectTiming = {
  duration: Math.round(MOTION_DURATIONS.medium * 1000),
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
};

const OPACITY_TIMING: EffectTiming = {
  duration: Math.round(MOTION_DURATIONS.fast * 1000),
  easing: 'ease-out',
};

const DIRECTIONAL_TREND = (oldValue: number, value: number) => Math.sign(value - oldValue);

interface AnimatedMoneyProps {
  amount: number;
  currency: CurrencyCode;
  showPlusSign?: boolean;
  className?: string;
}

/**
 * Displays a currency amount with digit-by-digit NumberFlow rolling.
 * Normalizes through integer minor units before formatting with Intl currency rules.
 * Falls back to plain text when effective motion level is 'off'.
 */
export function AnimatedMoney({
  amount,
  currency,
  showPlusSign = false,
  className = '',
}: AnimatedMoneyProps) {
  const { level } = useMotionLevel();
  const spec = getMoneyDisplaySpec(amount, currency, { showPlusSign });

  if (level === 'off') {
    return <span className={`font-mono-num ${className}`}>{spec.plainText}</span>;
  }

  return (
    <NumberFlow
      value={spec.value}
      locales={spec.locales}
      format={spec.format as Format}
      trend={DIRECTIONAL_TREND}
      respectMotionPreference={false}
      transformTiming={TRANSFORM_TIMING}
      spinTiming={SPIN_TIMING}
      opacityTiming={OPACITY_TIMING}
      className={`font-mono-num ${className}`}
    />
  );
}

interface AnimatedNumberProps {
  value: number;
  format?: Format;
  prefix?: string;
  suffix?: string;
  className?: string;
}

/**
 * Displays any numeric value (score, count, percentage, hours) with NumberFlow rolling.
 * Falls back to plain formatted text when effective motion level is 'off'.
 */
export function AnimatedNumber({
  value,
  format,
  prefix,
  suffix,
  className = '',
}: AnimatedNumberProps) {
  const { level } = useMotionLevel();
  const safeValue = Number.isFinite(value) ? (Object.is(value, -0) ? 0 : value) : 0;

  if (level === 'off') {
    const formatted = new Intl.NumberFormat('en-US', format).format(safeValue);
    return (
      <span className={`font-mono-num ${className}`}>
        {prefix ?? ''}
        {formatted}
        {suffix ?? ''}
      </span>
    );
  }

  return (
    <NumberFlow
      value={safeValue}
      locales="en-US"
      format={format}
      prefix={prefix}
      suffix={suffix}
      trend={DIRECTIONAL_TREND}
      respectMotionPreference={false}
      transformTiming={TRANSFORM_TIMING}
      spinTiming={SPIN_TIMING}
      opacityTiming={OPACITY_TIMING}
      className={`font-mono-num ${className}`}
    />
  );
}
