import { useId } from 'react';
import { motion } from 'framer-motion';
import { useMotionLevel } from '../../motion/MotionProvider';
import { getStreakFlameTier } from '../../motion/motion-logic';
import { MOTION_SPRINGS } from '../../motion/tokens';

interface StreakFlameProps {
  streak: number;
  variant: 'money' | 'career' | 'ember';
  isBroken?: boolean;
}

/**
 * Layered geometric SVG flame driven by pure streak tiers:
 * 0 = outline, 1-2 = small, 3-6 = medium, 7-13 = large with glow, 14+ = largest with inner highlight.
 * Gently flickers via CSS transform only at motion level 'full' (paused on hidden tabs).
 */
export function StreakFlame({ streak, variant, isBroken = false }: StreakFlameProps) {
  const { level } = useMotionLevel();
  const id = useId().replace(/:/g, '');
  const tier = getStreakFlameTier(streak);

  const isEmber = variant === 'ember';
  const outerStart = isEmber
    ? 'rgba(255, 255, 255, 0.96)'
    : variant === 'career'
      ? 'var(--emerald-solid)'
      : 'var(--accent-solid)';
  const outerEnd = isEmber
    ? '#FFFFFF'
    : variant === 'career'
      ? 'var(--emerald-text)'
      : 'var(--spark)';
  const innerFill = isEmber
    ? 'rgba(255, 255, 255, 0.65)'
    : tier.hasInnerHighlight
      ? 'var(--amber-solid)'
      : 'var(--bg-surface)';
  const bgSoft = isEmber
    ? 'rgba(255, 255, 255, 0.16)'
    : variant === 'career'
      ? 'var(--emerald-soft)'
      : 'var(--accent-soft)';
  const dim = isBroken || tier.tier === 'none';

  return (
    <motion.div
      key={`flame-${variant}-${streak}`}
      initial={level !== 'off' && streak > 0 && !isBroken ? { scale: 0.84 } : false}
      animate={{ scale: 1 }}
      transition={MOTION_SPRINGS.pop}
      data-flame-tier={tier.tier}
      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)]"
      style={{
        backgroundColor: dim ? (isEmber ? 'rgba(255, 255, 255, 0.14)' : 'var(--bg-subtle)') : bgSoft,
        opacity: dim && !isEmber ? 0.6 : 1,
      }}
    >
      {/* Ambient soft glow for tiers >= 7 days (static CSS box-shadow, no animation) */}
      {!dim && tier.hasGlow && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[var(--radius-control)]"
          style={{
            boxShadow: isEmber
              ? '0 0 16px rgba(255, 255, 255, 0.34)'
              : '0 0 14px color-mix(in srgb, var(--accent-solid) 26%, transparent)',
          }}
        />
      )}

      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={!dim && level === 'full' ? 'flame-flicker' : undefined}
        style={{
          transform: `scale(${tier.scale})`,
        }}
      >
        <defs>
          <linearGradient id={`${id}-outer`} x1="12" y1="21" x2="12" y2="3" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={outerStart} />
            <stop offset="100%" stopColor={outerEnd} />
          </linearGradient>
        </defs>

        {dim ? (
          <path
            d="M12.2 3.6C12.2 3.6 17 7.6 17 12.8C17 16.2 14.8 19 12 19C9.2 19 7 16.2 7 12.8C7 10.6 8.1 8.8 9.2 7.5C9.2 9.1 10.1 10.1 10.8 10.4C10.5 8.1 11.2 5.4 12.2 3.6Z"
            stroke={isEmber ? '#FFFFFF' : 'var(--text-muted)'}
            strokeOpacity={isEmber ? 0.8 : 1}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        ) : (
          <>
            {/* Outer flame */}
            <path
              d="M12.3 3C12.3 3 17.8 7.6 17.8 13.2C17.8 16.8 15.2 19.6 12 19.6C8.8 19.6 6.2 16.8 6.2 13.2C6.2 10.7 7.5 8.7 8.8 7.3C8.8 9.2 9.8 10.3 10.6 10.7C10.3 8.1 11.1 5 12.3 3Z"
              fill={`url(#${id}-outer)`}
            />
            {/* Mid flame */}
            <path
              d="M12.1 9.1C12.1 9.1 15 11.6 15 14.4C15 16.3 13.7 17.8 12 17.8C10.3 17.8 9 16.3 9 14.4C9 12.9 9.9 11.4 10.8 10.6C10.9 11.4 11.3 11.9 11.7 12.1C11.6 10.9 11.8 9.9 12.1 9.1Z"
              fill={innerFill}
              fillOpacity={isEmber ? 0.5 : 0.78}
            />
            {/* 14+ day inner highlight core */}
            {tier.hasInnerHighlight && (
              <ellipse cx="12" cy="15.4" rx="1.4" ry="2" fill="#FFFFFF" fillOpacity="0.95" />
            )}
          </>
        )}
      </svg>
    </motion.div>
  );
}
