import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../../motion/tokens';

interface SuccessMorphButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  succeeded: boolean;
  successLabel?: string;
  variant?: 'primary' | 'secondary';
  children: ReactNode;
}

/**
 * Tactile button with press-scale feedback, gentle primary sheen,
 * and a smooth success morph where the label transitions into a drawn checkmark.
 */
export function SuccessMorphButton({
  succeeded,
  successLabel = 'Saved',
  variant = 'primary',
  className = '',
  children,
  style,
  ...rest
}: SuccessMorphButtonProps) {
  const { level } = useMotionLevel();
  const animateMotion = level !== 'off';

  const variantClass =
    variant === 'primary'
      ? `${succeeded ? '' : 'btn-ink'} btn-primary-sheen btn-tactile`
      : 'btn-tactile border';

  return (
    <button
      {...rest}
      className={`relative inline-flex items-center justify-center gap-1.5 overflow-hidden rounded-[var(--radius-control)] font-medium ${variantClass} ${className}`}
      style={{
        ...(variant === 'primary'
          ? succeeded
            ? {
                backgroundColor: 'var(--emerald-soft)',
                color: 'var(--emerald-text)',
                border: '1px solid var(--emerald-solid)',
              }
            : {}
          : {
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }),
        ...style,
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {succeeded ? (
          <motion.span
            key="success"
            initial={animateMotion ? { opacity: 0, scale: 0.9 } : false}
            animate={{ opacity: 1, scale: 1 }}
            exit={animateMotion ? { opacity: 0, scale: 0.9 } : undefined}
            transition={{ duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.out }}
            className="inline-flex items-center gap-1.5"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <motion.path
                d="M3.2 8.4L6.5 11.6L12.8 4.8"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={animateMotion ? { pathLength: 0 } : false}
                animate={{ pathLength: 1 }}
                transition={{ duration: MOTION_DURATIONS.normal, ease: MOTION_EASINGS.out }}
              />
            </svg>
            <span>{successLabel}</span>
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={animateMotion ? { opacity: 0, y: 2 } : false}
            animate={{ opacity: 1, y: 0 }}
            exit={animateMotion ? { opacity: 0, y: -2 } : undefined}
            transition={{ duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.out }}
            className="inline-flex items-center gap-1.5"
          >
            {children}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
