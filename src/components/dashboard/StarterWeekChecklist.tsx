import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Circle } from 'lucide-react';
import { Card } from '../ui/Card';
import type { StarterWeekStatus } from '../../domain/progression';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../../motion/tokens';

interface StarterWeekChecklistProps {
  status: StarterWeekStatus;
}

const SPARKLES = [
  { x: -24, y: -14 },
  { x: -12, y: -20 },
  { x: 4, y: -22 },
  { x: 18, y: -16 },
  { x: 26, y: -4 },
  { x: -26, y: 4 },
  { x: -10, y: 14 },
  { x: 14, y: 12 },
] as const;

export function StarterWeekChecklist({ status }: StarterWeekChecklistProps) {
  const { level } = useMotionLevel();
  const prevVisibleRef = useRef(status.visible);
  const [celebratingCollapse, setCelebratingCollapse] = useState(false);

  const animate = level !== 'off';
  const allComplete = status.completedCount === status.totalCount;

  // When transitioning from visible -> 7/7 completed, briefly show full bar + small sparkle before collapsing
  useEffect(() => {
    if (prevVisibleRef.current && !status.visible && allComplete && level !== 'off') {
      setCelebratingCollapse(true);
      const timer = globalThis.setTimeout(() => {
        setCelebratingCollapse(false);
      }, 900);
      return () => globalThis.clearTimeout(timer);
    }
    prevVisibleRef.current = status.visible;
    return undefined;
  }, [status.visible, allComplete, level]);

  const showCard = status.visible || celebratingCollapse;
  const pct = Math.round((status.completedCount / status.totalCount) * 100);

  return (
    <AnimatePresence initial={false}>
      {showCard && (
        <motion.div
          key="starter-checklist"
          initial={false}
          animate={{ opacity: 1, scale: 1 }}
          exit={
            animate
              ? { opacity: 0, scale: 0.98, y: -6 }
              : undefined
          }
          transition={{ duration: MOTION_DURATIONS.normal, ease: MOTION_EASINGS.out }}
        >
          <Card className="relative space-y-3 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Starter week checklist</h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {celebratingCollapse
                    ? 'All 7 steps complete — you are set up.'
                    : `Disappears automatically once all ${status.totalCount} steps are complete.`}
                </p>
              </div>
              <div className="relative">
                <span
                  className="font-mono-num text-xs font-semibold"
                  style={{ color: celebratingCollapse ? 'var(--emerald-text)' : 'var(--accent-text)' }}
                >
                  {status.completedCount} / {status.totalCount}
                </span>
                {celebratingCollapse && level === 'full' && (
                  <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
                    {SPARKLES.map((s, idx) => (
                      <motion.span
                        key={idx}
                        initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
                        animate={{ x: s.x, y: s.y, scale: 0, opacity: 0 }}
                        transition={{ duration: 0.55, delay: idx * 0.02, ease: MOTION_EASINGS.out }}
                        className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[1px]"
                        style={{ backgroundColor: idx % 2 === 0 ? 'var(--emerald-solid)' : 'var(--amber-solid)' }}
                      />
                    ))}
                  </span>
                )}
              </div>
            </div>

            <div
              className="h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--track-inactive)' }}
            >
              <motion.div
                animate={{ scaleX: pct / 100 }}
                transition={
                  animate
                    ? { duration: MOTION_DURATIONS.medium, ease: MOTION_EASINGS.out }
                    : { duration: 0 }
                }
                className="h-full w-full rounded-full"
                style={{
                  transformOrigin: 'left center',
                  backgroundColor: celebratingCollapse ? 'var(--emerald-solid)' : 'var(--spark)',
                }}
              />
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
              {status.items.map((item) => (
                <li
                  key={item.key}
                  className="flex items-center gap-2 rounded-[var(--radius-control)] border px-2.5 py-2 text-xs transition-colors"
                  style={{
                    backgroundColor: item.done ? 'var(--emerald-soft)' : 'var(--bg-canvas)',
                    borderColor: item.done ? 'var(--emerald-solid)' : 'var(--border-subtle)',
                    color: item.done ? 'var(--emerald-text)' : 'var(--text-secondary)',
                  }}
                >
                  {item.done ? (
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.4" />
                      <motion.path
                        d="M5 8.2L7.1 10.3L11.2 5.9"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={animate ? { pathLength: 0 } : false}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: MOTION_DURATIONS.normal, ease: MOTION_EASINGS.out }}
                      />
                    </svg>
                  ) : (
                    <Circle className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
                  )}
                  <span className={item.done ? 'line-through opacity-90' : ''}>{item.label}</span>
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
