import { motion } from 'framer-motion';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../../motion/tokens';

export type EmptyStateKind = 'calendar' | 'target' | 'wallet' | 'vault';

interface EmptyStateIllustrationProps {
  kind: EmptyStateKind;
  className?: string;
}

/**
 * Custom geometric line-art SVGs (no characters or mascots) with a ~700 ms stroke draw-in.
 * Renders statically at motion level 'off'.
 */
export function EmptyStateIllustration({
  kind,
  className = '',
}: EmptyStateIllustrationProps) {
  const { level } = useMotionLevel();
  const draw = level !== 'off';

  const strokeProps = (delay = 0) => ({
    initial: draw ? { pathLength: 0, opacity: 0.3 } : false,
    animate: { pathLength: 1, opacity: 1 },
    transition: draw
      ? {
          duration: MOTION_DURATIONS.emptyStateDraw,
          delay,
          ease: MOTION_EASINGS.out,
        }
      : { duration: 0 },
  });

  if (kind === 'vault') {
    return (
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <motion.circle
          cx="28"
          cy="28"
          r="23"
          stroke="var(--border-strong)"
          strokeWidth="1.4"
          strokeDasharray="3.5 3.5"
          {...strokeProps(0)}
        />
        <motion.path
          d="M21 25V20.5C21 16.634 24.134 13.5 28 13.5C31.866 13.5 35 16.634 35 20.5V25"
          stroke="var(--text-secondary)"
          strokeWidth="1.8"
          strokeLinecap="round"
          {...strokeProps(0.1)}
        />
        <motion.rect
          x="16.5"
          y="24.5"
          width="23"
          height="17.5"
          rx="4.5"
          stroke="var(--accent-text)"
          strokeWidth="1.8"
          fill="var(--bg-surface)"
          {...strokeProps(0.18)}
        />
        <motion.circle
          cx="28"
          cy="32"
          r="2.2"
          fill="var(--accent-solid)"
          initial={draw ? { scale: 0, opacity: 0 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={draw ? { delay: 0.42, duration: 0.2 } : { duration: 0 }}
        />
        <motion.path
          d="M28 34.2V37.2"
          stroke="var(--accent-solid)"
          strokeWidth="1.8"
          strokeLinecap="round"
          {...strokeProps(0.45)}
        />
      </svg>
    );
  }

  if (kind === 'wallet') {
    return (
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <motion.rect
          x="7"
          y="14"
          width="42"
          height="28"
          rx="6"
          stroke="var(--accent-text)"
          strokeWidth="1.75"
          {...strokeProps(0)}
        />
        <motion.path
          d="M11 14V11.5C11 9.84315 12.3431 8.5 14 8.5H39C40.6569 8.5 42 9.84315 42 11.5V14"
          stroke="var(--text-muted)"
          strokeWidth="1.5"
          strokeLinecap="round"
          {...strokeProps(0.12)}
        />
        <motion.rect
          x="33"
          y="23"
          width="16"
          height="10"
          rx="3"
          stroke="var(--accent-text)"
          strokeWidth="1.75"
          fill="var(--bg-surface)"
          {...strokeProps(0.2)}
        />
        <motion.circle
          cx="39"
          cy="28"
          r="2"
          fill="var(--emerald-solid)"
          initial={draw ? { scale: 0, opacity: 0 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={draw ? { delay: 0.5, duration: 0.2 } : { duration: 0 }}
        />
      </svg>
    );
  }

  if (kind === 'target') {
    return (
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <motion.circle
          cx="28"
          cy="28"
          r="20"
          stroke="var(--border-strong)"
          strokeWidth="1.6"
          {...strokeProps(0)}
        />
        <motion.circle
          cx="28"
          cy="28"
          r="13"
          stroke="var(--accent-text)"
          strokeWidth="1.6"
          {...strokeProps(0.12)}
        />
        <motion.circle
          cx="28"
          cy="28"
          r="6"
          stroke="var(--emerald-solid)"
          strokeWidth="1.8"
          {...strokeProps(0.22)}
        />
        <motion.path
          d="M28 28L41 15M41 15H35M41 15V21"
          stroke="var(--emerald-text)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...strokeProps(0.32)}
        />
      </svg>
    );
  }

  // calendar
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 56 56"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <motion.rect
        x="8"
        y="12"
        width="40"
        height="34"
        rx="6"
        stroke="var(--accent-text)"
        strokeWidth="1.75"
        {...strokeProps(0)}
      />
      <motion.path
        d="M8 22H48"
        stroke="var(--border-strong)"
        strokeWidth="1.5"
        {...strokeProps(0.12)}
      />
      <motion.path
        d="M18 8V15M38 8V15"
        stroke="var(--accent-text)"
        strokeWidth="1.75"
        strokeLinecap="round"
        {...strokeProps(0.18)}
      />
      <motion.path
        d="M17 30H22M26 30H31M35 30H40M17 37H22M26 37H31"
        stroke="var(--text-muted)"
        strokeWidth="1.75"
        strokeLinecap="round"
        {...strokeProps(0.26)}
      />
    </svg>
  );
}
