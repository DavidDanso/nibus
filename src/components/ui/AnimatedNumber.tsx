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
  /**
   * Dims the fractional cents portion using the muted-text token (or Harbor hero cents color)
   * rather than opacity. Use ONLY for large figures >= 24px.
   */
  dimCents?: 'muted' | 'hero';
  className?: string;
}

function splitMoneyFraction(plainText: string): { head: string; fraction: string } | null {
  const match = plainText.match(/^(.*?)(\.\d+)([^\d]*)$/);
  if (!match) return null;
  return {
    head: match[1],
    fraction: `${match[2]}${match[3]}`,
  };
}

/**
 * Displays a currency amount with digit-by-digit NumberFlow rolling.
 * Normalizes through integer minor units before formatting with Intl currency rules.
 * Supports dimmed cents via NumberFlow CSS parts (`::part(fraction)`) with a clean static fallback.
 * Falls back to plain text when effective motion level is 'off'.
 */
export function AnimatedMoney({
  amount,
  currency,
  showPlusSign = false,
  dimCents,
  className = '',
}: AnimatedMoneyProps) {
  const { level } = useMotionLevel();
  const spec = getMoneyDisplaySpec(amount, currency, { showPlusSign });

  const centsColor =
    dimCents === 'hero'
      ? 'var(--hero-harbor-cents)'
      : dimCents === 'muted'
        ? 'var(--text-muted)'
        : undefined;

  if (level === 'off') {
    const split = dimCents ? splitMoneyFraction(spec.plainText) : null;
    if (split && centsColor) {
      return (
        <span className={`font-mono-num ${className}`}>
          {split.head}
          <span style={{ color: centsColor }}>{split.fraction}</span>
        </span>
      );
    }
    return <span className={`font-mono-num ${className}`}>{spec.plainText}</span>;
  }

  const dimClass =
    dimCents === 'hero'
      ? 'nimbus-dimmed-cents-hero'
      : dimCents === 'muted'
        ? 'nimbus-dimmed-cents'
        : '';

  return (
    <span className={`inline-flex items-baseline ${dimClass}`}>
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
    </span>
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
