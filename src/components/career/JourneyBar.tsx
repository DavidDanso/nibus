import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Card } from '../ui/Card';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { formatDateWithYear } from '../../domain/dates';
import type { JourneyProgress } from '../../domain/career';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from '../../motion/tokens';

interface JourneyBarProps {
  progress: JourneyProgress;
  highlightNewestGreen?: boolean;
}

const MILESTONE_NOTCHES = [25, 50, 75, 100] as const;

// Deterministic 10-particle geometric sparkle offsets (<= 12 particles cap, Framer Motion only)
const SPARKLE_VECTORS = [
  { x: -18, y: -18 },
  { x: -8, y: -24 },
  { x: 6, y: -26 },
  { x: 18, y: -19 },
  { x: 24, y: -6 },
  { x: -24, y: -6 },
  { x: -14, y: 14 },
  { x: 0, y: 18 },
  { x: 15, y: 14 },
  { x: 0, y: -16 },
] as const;

export function JourneyBar({
  progress,
  highlightNewestGreen = false,
}: JourneyBarProps) {
  const { level } = useMotionLevel();
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState<number>(0);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = () => setTrackWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const segments = Array.from({ length: progress.greensNeeded }, (_, i) => i);
  const gapPx = progress.greensNeeded > 60 ? 2 : 3;
  const computedSegmentWidth =
    trackWidth > 0 && progress.greensNeeded > 0
      ? (trackWidth - gapPx * Math.max(0, progress.greensNeeded - 1)) / progress.greensNeeded
      : 6;
  const useContinuousFallback = trackWidth > 0 && computedSegmentWidth < 3;

  const pct = Math.min(100, Math.max(0, progress.completionPercent));
  const animateMotion = level !== 'off';

  return (
    <Card className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold">Journey Bar</h2>
          <span
            className="font-mono-num text-sm font-semibold"
            style={{ color: 'var(--emerald-text)' }}
          >
            <AnimatedNumber value={progress.greensCount} /> / {progress.greensNeeded} greens
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>
            Days left:{' '}
            <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
              <AnimatedNumber value={progress.daysLeft} />
            </strong>
          </span>
          <span>
            Reds so far:{' '}
            <strong
              className="font-mono-num"
              style={{
                color:
                  progress.redsCount > 0 ? 'var(--crimson-text)' : 'var(--text-primary)',
              }}
            >
              <AnimatedNumber value={progress.redsCount} />
            </strong>
          </span>
          {progress.restCount > 0 && (
            <span>
              Rest days:{' '}
              <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                <AnimatedNumber value={progress.restCount} />
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Segmented horizontal liquid-gradient emerald progress bar + "You are here" marker */}
      <div className="relative pt-5 pb-5" data-confetti-origin="journey">
        {/* Gliding "You are here" marker with faint emerald trail */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-5">
          <motion.div
            animate={{ left: `${pct}%` }}
            transition={animateMotion ? MOTION_SPRINGS.gentle : { duration: 0 }}
            className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${pct}%` }}
          >
            <span
              className="font-mono-num whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: pct > 0 ? 'var(--emerald-solid)' : 'var(--border-strong)',
                color: pct > 0 ? 'var(--emerald-text)' : 'var(--text-muted)',
                boxShadow: 'var(--shadow-xs)',
              }}
            >
              {pct}%
            </span>
          </motion.div>
        </div>

        {/* Faint emerald trail behind marker */}
        {pct > 0 && level === 'full' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[21px] left-0 h-5 rounded-md opacity-20 blur-[6px]"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, transparent, var(--emerald-solid))',
            }}
          />
        )}

        <div
          ref={trackRef}
          role="progressbar"
          aria-label="Career goal emerald progress"
          aria-valuenow={progress.greensCount}
          aria-valuemin={0}
          aria-valuemax={progress.greensNeeded}
          className="relative w-full"
        >
          {useContinuousFallback ? (
            <div
              className="relative h-5 w-full overflow-hidden rounded-[var(--radius-chip)]"
              style={{ backgroundColor: 'var(--track-inactive)' }}
            >
              <motion.div
                initial={highlightNewestGreen && animateMotion ? { scaleX: 0 } : false}
                animate={{ scaleX: pct / 100 }}
                transition={{
                  duration: MOTION_DURATIONS.medium,
                  ease: MOTION_EASINGS.out,
                }}
                style={{
                  transformOrigin: 'left center',
                  backgroundColor: 'var(--emerald-solid)',
                }}
                className={`h-full w-full rounded-[var(--radius-chip)] ${level === 'full' ? 'bar-sheen-sweep' : ''}`}
              />
            </div>
          ) : (
            <div
              className="relative flex w-full items-center"
              style={{ gap: `${gapPx}px` }}
            >
              {segments.map((idx) => {
                const filled = idx < progress.greensCount;
                const isNewest = highlightNewestGreen && idx === progress.greensCount - 1;
                return (
                  <div
                    key={idx}
                    className="relative h-5 flex-1 rounded-[2px]"
                    style={{ backgroundColor: 'var(--track-inactive)' }}
                  >
                    <div className="h-full w-full overflow-hidden rounded-[2px]">
                      {filled && (
                        <motion.div
                          initial={isNewest && animateMotion ? { scaleY: 0 } : false}
                          animate={{ scaleY: 1 }}
                          transition={{
                            duration: MOTION_DURATIONS.medium,
                            ease: MOTION_EASINGS.out,
                          }}
                          style={{
                            transformOrigin: 'bottom center',
                            backgroundColor: 'var(--emerald-solid)',
                          }}
                          className={`h-full w-full ${level === 'full' ? 'bar-sheen-sweep' : ''}`}
                        />
                      )}
                    </div>

                    {/* Tiny Framer Motion sparkle burst on newly earned green (<= 10 particles, full level only) */}
                    {isNewest && level === 'full' && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 top-1/2 z-20"
                      >
                        {SPARKLE_VECTORS.map((vec, pIdx) => (
                          <motion.span
                            key={pIdx}
                            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
                            animate={{ x: vec.x, y: vec.y, scale: 0, opacity: 0 }}
                            transition={{
                              duration: 0.55,
                              delay: pIdx * 0.015,
                              ease: MOTION_EASINGS.out,
                            }}
                            className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[1px]"
                            style={{
                              backgroundColor:
                                pIdx % 3 === 0 ? 'var(--amber-solid)' : 'var(--emerald-solid)',
                            }}
                          />
                        ))}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 25%, 50%, 75%, 100% Milestone Notches */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4">
          {MILESTONE_NOTCHES.map((mark) => {
            const passed = pct >= mark;
            return (
              <div
                key={mark}
                className="absolute top-0 flex flex-col items-center"
                style={{
                  left: `${mark}%`,
                  transform: mark === 100 ? 'translateX(-100%)' : 'translateX(-50%)',
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full transition-colors"
                  style={{
                    backgroundColor: passed ? 'var(--emerald-solid)' : 'var(--border-strong)',
                    boxShadow:
                      passed && level === 'full'
                        ? '0 0 8px color-mix(in srgb, var(--emerald-solid) 50%, transparent)'
                        : 'none',
                  }}
                />
                <span
                  className="font-mono-num text-[10px] font-medium mt-0.5"
                  style={{ color: passed ? 'var(--emerald-text)' : 'var(--text-muted)' }}
                >
                  {mark}%
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Day-by-day permanent history row beneath the bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span>Day-by-day record (red days stay visible here and never remove greens)</span>
          <span className="font-mono-num">
            <AnimatedNumber value={progress.completionPercent} suffix="%" />
          </span>
        </div>

        {progress.timeline.length > 0 ? (
          <div className="flex flex-wrap gap-1" aria-label="Daily career log outcomes">
            {progress.timeline.map((marker) => {
              const color =
                marker.status === 'green'
                  ? 'var(--emerald-solid)'
                  : marker.status === 'red'
                    ? 'var(--crimson-solid)'
                    : marker.status === 'rest'
                      ? 'var(--heatmap-periwinkle)'
                      : 'var(--border-strong)';
              const label =
                marker.status === 'green'
                  ? `${formatDateWithYear(marker.date)}: Green (${marker.score})`
                  : marker.status === 'red'
                    ? `${formatDateWithYear(marker.date)}: Red (${marker.score})`
                    : marker.status === 'rest'
                      ? `${formatDateWithYear(marker.date)}: Rest token`
                      : `${formatDateWithYear(marker.date)}: Not logged`;
              return (
                <motion.span
                  key={`${marker.date}-${marker.status}`}
                  title={label}
                  initial={
                    animateMotion && marker.status !== 'unlogged'
                      ? { opacity: 0, scale: 0.75 }
                      : false
                  }
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.out }}
                  className="inline-block h-2.5 w-2.5 rounded-[3px]"
                  style={{
                    backgroundColor: marker.status === 'rest' ? 'transparent' : color,
                    border:
                      marker.status === 'rest'
                        ? `1.5px solid ${color}`
                        : '1px solid transparent',
                  }}
                />
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <p
            className="font-medium"
            style={{
              color: progress.isAtRisk
                ? 'var(--amber-text)'
                : progress.isCompleted
                  ? 'var(--emerald-text)'
                  : 'var(--text-secondary)',
            }}
          >
            {progress.projectionText}
          </p>

          <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: 'var(--emerald-solid)' }} />
              Green
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: 'var(--crimson-solid)' }} />
              Red
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] border" style={{ borderColor: 'var(--heatmap-periwinkle)' }} />
              Rest
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: 'var(--border-strong)' }} />
              Unlogged
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
