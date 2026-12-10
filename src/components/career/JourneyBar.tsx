import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Minus, Moon, X } from 'lucide-react';
import { Card } from '../ui/Card';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { formatShortDate, getIsoWeekKey } from '../../domain/dates';
import type { JourneyDayMarker, JourneyProgress } from '../../domain/career';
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
  const pillRef = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState<number>(0);
  const [pillWidth, setPillWidth] = useState<number>(56);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = () => {
      setTrackWidth(el.clientWidth);
      if (pillRef.current) {
        setPillWidth(pillRef.current.offsetWidth || 56);
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (pillRef.current) ro.observe(pillRef.current);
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
  const activeBarIndex =
    progress.greensCount > 0
      ? Math.min(progress.greensNeeded - 1, progress.greensCount - 1)
      : 0;

  // Exact horizontal center of the active bar (or leading edge on continuous fallback)
  const anchorPx =
    trackWidth > 0
      ? useContinuousFallback
        ? Math.max(4, Math.min(trackWidth - 4, (pct / 100) * trackWidth))
        : activeBarIndex * (computedSegmentWidth + gapPx) + computedSegmentWidth / 2
      : null;

  const fallbackAnchorPct = useContinuousFallback
    ? pct
    : progress.greensNeeded > 0
      ? ((activeBarIndex + 0.5) / progress.greensNeeded) * 100
      : 0;

  // Clamp only the pill body inside [pillWidth/2, trackWidth - pillWidth/2] so edges never clip,
  // while the pointer caret + beacon dot stay locked dead-center on the active filled bar.
  const clampedPillCenterPx =
    anchorPx !== null
      ? Math.max(
          pillWidth / 2,
          Math.min(Math.max(pillWidth / 2, trackWidth - pillWidth / 2), anchorPx)
        )
      : null;

  const hasProgress = progress.greensCount > 0;
  const isComplete = progress.greensNeeded > 0 && progress.greensCount >= progress.greensNeeded;

  const weekGroups = useMemo(() => {
    const groups: Array<{ weekKey: string; markers: JourneyDayMarker[] }> = [];
    for (const marker of progress.timeline) {
      const wk = getIsoWeekKey(marker.date);
      const last = groups[groups.length - 1];
      if (last && last.weekKey === wk) {
        last.markers.push(marker);
      } else {
        groups.push({ weekKey: wk, markers: [marker] });
      }
    }
    return groups;
  }, [progress.timeline]);

  const groupByWeek = progress.timeline.length > 14;

  const renderMarker = (marker: JourneyDayMarker) => {
    const shortDate = formatShortDate(marker.date);
    const ariaLabel =
      marker.status === 'green'
        ? `${shortDate}, emerald day${marker.score !== null ? `, score ${marker.score}` : ''}`
        : marker.status === 'red'
          ? `${shortDate}, crimson day${marker.score !== null ? `, score ${marker.score}` : ''}`
          : marker.status === 'rest'
            ? `${shortDate}, rest day`
            : marker.status === 'open'
              ? `${shortDate}, open`
              : `${shortDate}, not logged`;

    const style =
      marker.status === 'green'
        ? {
            backgroundColor: 'var(--emerald-soft)',
            borderColor: 'var(--emerald-solid)',
            color: 'var(--emerald-text)',
          }
        : marker.status === 'red'
          ? {
              backgroundColor: 'var(--crimson-soft)',
              borderColor: 'var(--crimson-solid)',
              color: 'var(--crimson-text)',
            }
          : marker.status === 'rest'
            ? {
                backgroundColor:
                  'color-mix(in srgb, var(--heatmap-periwinkle) 16%, var(--bg-surface))',
                borderColor: 'var(--heatmap-periwinkle)',
                color: 'var(--heatmap-periwinkle)',
              }
            : marker.status === 'open'
              ? {
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--accent-solid)',
                  borderStyle: 'dashed' as const,
                  color: 'var(--accent-text)',
                }
              : {
                  backgroundColor: 'var(--track-inactive)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-muted)',
                };

    return (
      <motion.span
        key={`${marker.date}-${marker.status}`}
        role="img"
        aria-label={ariaLabel}
        title={ariaLabel}
        data-testid={`journey-day-${marker.date}`}
        data-status={marker.status}
        initial={
          animateMotion && marker.status !== 'unlogged' && marker.status !== 'open'
            ? { opacity: 0, scale: 0.75 }
            : false
        }
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.out }}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border"
        style={style}
      >
        {marker.status === 'green' && <Check className="h-3 w-3" aria-hidden="true" />}
        {marker.status === 'red' && <X className="h-3 w-3" aria-hidden="true" />}
        {marker.status === 'rest' && <Moon className="h-2.5 w-2.5" aria-hidden="true" />}
        {marker.status === 'unlogged' && <Minus className="h-3 w-3" aria-hidden="true" />}
        {marker.status === 'open' && (
          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
        )}
      </motion.span>
    );
  };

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

      {/* Segmented horizontal liquid-gradient emerald progress bar + aligned "You are here" beacon */}
      <div className="relative pt-11 pb-5" data-confetti-origin="journey">
        {/* Gliding "You are here" beacon pill + pointer locked dead-center over the active filled bar */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-11"
          data-testid="journey-progress-marker"
        >
          {/* Floating Pill (clamped safely within card edges so it never clips) */}
          <motion.div
            ref={pillRef}
            animate={
              clampedPillCenterPx !== null
                ? { left: clampedPillCenterPx }
                : { left: `${fallbackAnchorPct}%` }
            }
            transition={animateMotion ? MOTION_SPRINGS.gentle : { duration: 0 }}
            className="absolute top-0 -translate-x-1/2"
            style={{
              left:
                clampedPillCenterPx !== null
                  ? `${clampedPillCenterPx}px`
                  : `${fallbackAnchorPct}%`,
            }}
          >
            <div className={hasProgress && level === 'full' ? 'journey-beacon-float' : ''}>
              <span
                data-testid="journey-percent-badge"
                className="font-mono-num inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none tracking-tight"
                style={{
                  backgroundColor: hasProgress
                    ? 'color-mix(in srgb, var(--emerald-soft) 78%, var(--bg-elevated))'
                    : 'var(--bg-elevated)',
                  borderColor: hasProgress ? 'var(--emerald-solid)' : 'var(--border-strong)',
                  color: hasProgress ? 'var(--emerald-text)' : 'var(--text-muted)',
                  boxShadow: hasProgress
                    ? '0 4px 14px color-mix(in srgb, var(--emerald-solid) 26%, transparent), 0 1px 2px rgba(0,0,0,0.08)'
                    : 'var(--shadow-xs)',
                }}
              >
                {hasProgress ? (
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 12 12"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M6 0.75L7.35 4.65L11.25 6L7.35 7.35L6 11.25L4.65 7.35L0.75 6L4.65 4.65L6 0.75Z"
                      fill={isComplete ? 'var(--amber-solid)' : 'var(--emerald-solid)'}
                    />
                  </svg>
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                )}
                <span>{pct}%</span>
              </span>
            </div>
          </motion.div>

          {/* Exact-Center Stem + Glowing Beacon Dot aligned directly over the active bar */}
          <motion.div
            animate={
              anchorPx !== null
                ? { left: anchorPx }
                : { left: `${fallbackAnchorPct}%` }
            }
            transition={animateMotion ? MOTION_SPRINGS.gentle : { duration: 0 }}
            className="absolute bottom-0.5 -translate-x-1/2 flex flex-col items-center"
            style={{
              left: anchorPx !== null ? `${anchorPx}px` : `${fallbackAnchorPct}%`,
            }}
          >
            {/* Vertical connector stem */}
            <span
              aria-hidden="true"
              className="block w-[1.5px] h-2.5 rounded-full"
              style={{
                backgroundColor: hasProgress
                  ? 'var(--emerald-solid)'
                  : 'var(--border-strong)',
                opacity: hasProgress ? 0.85 : 0.65,
              }}
            />
            {/* Glowing beacon anchor dot right above the active filled bar */}
            <span className="relative flex h-2 w-2 items-center justify-center">
              {hasProgress && level === 'full' && (
                <span
                  aria-hidden="true"
                  className="journey-beacon-ping absolute inset-0 rounded-full"
                  style={{ backgroundColor: 'var(--emerald-solid)' }}
                />
              )}
              <span
                aria-hidden="true"
                className="relative h-2 w-2 rounded-full border"
                style={{
                  backgroundColor: hasProgress
                    ? 'var(--emerald-solid)'
                    : 'var(--bg-elevated)',
                  borderColor: hasProgress
                    ? 'var(--bg-elevated)'
                    : 'var(--border-strong)',
                }}
              />
            </span>
          </motion.div>
        </div>

        {/* Faint emerald trail behind marker */}
        {hasProgress && level === 'full' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[45px] left-0 h-5 rounded-md opacity-25 blur-[6px]"
            style={{
              width: anchorPx !== null ? `${Math.max(12, anchorPx + 6)}px` : `${pct}%`,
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
          className="relative z-10 w-full"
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
                const isActiveFilled = hasProgress && idx === activeBarIndex;
                const isNewest = highlightNewestGreen && idx === progress.greensCount - 1;
                return (
                  <div
                    key={idx}
                    className="relative h-5 flex-1 rounded-[2px]"
                    style={{
                      backgroundColor: 'var(--track-inactive)',
                      boxShadow: isActiveFilled
                        ? '0 0 10px color-mix(in srgb, var(--emerald-solid) 50%, transparent)'
                        : undefined,
                    }}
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
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span data-testid="journey-summary-counts" className="font-mono-num">
            {progress.greensCount} green, {progress.redsCount} red, {progress.restCount} rest,{' '}
            {progress.unloggedCount} unlogged
          </span>
          <span className="font-mono-num">
            <AnimatedNumber value={progress.completionPercent} suffix="%" />
          </span>
        </div>

        {progress.timeline.length > 0 ? (
          groupByWeek ? (
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-2 max-w-full"
              aria-label="Daily career log outcomes grouped by week"
              data-testid="journey-day-row"
            >
              {weekGroups.map((group) => (
                <div
                  key={group.weekKey}
                  className="inline-flex flex-wrap items-center gap-1 max-w-full"
                  aria-label={`Week ${group.weekKey}`}
                >
                  {group.markers.map(renderMarker)}
                </div>
              ))}
            </div>
          ) : (
            <div
              className="flex flex-wrap items-center gap-1 max-w-full"
              aria-label="Daily career log outcomes"
              data-testid="journey-day-row"
            >
              {progress.timeline.map(renderMarker)}
            </div>
          )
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

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border"
                style={{
                  backgroundColor: 'var(--emerald-soft)',
                  borderColor: 'var(--emerald-solid)',
                  color: 'var(--emerald-text)',
                }}
                aria-hidden="true"
              >
                <Check className="h-2.5 w-2.5" />
              </span>
              Green
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border"
                style={{
                  backgroundColor: 'var(--crimson-soft)',
                  borderColor: 'var(--crimson-solid)',
                  color: 'var(--crimson-text)',
                }}
                aria-hidden="true"
              >
                <X className="h-2.5 w-2.5" />
              </span>
              Red
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border"
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--heatmap-periwinkle) 16%, var(--bg-surface))',
                  borderColor: 'var(--heatmap-periwinkle)',
                  color: 'var(--heatmap-periwinkle)',
                }}
                aria-hidden="true"
              >
                <Moon className="h-2.5 w-2.5" />
              </span>
              Rest
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border"
                style={{
                  backgroundColor: 'var(--track-inactive)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-muted)',
                }}
                aria-hidden="true"
              >
                <Minus className="h-2.5 w-2.5" />
              </span>
              Unlogged
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border border-dashed"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--accent-solid)',
                  color: 'var(--accent-text)',
                }}
                aria-hidden="true"
              >
                <span className="h-1 w-1 rounded-full bg-current" />
              </span>
              Open
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
