import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  Flame,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { StatusChip } from '../ui/StatusChip';
import { formatShortDate, getIsoWeekKey } from '../../domain/dates';
import type { JourneyDayMarker, JourneyProgress } from '../../domain/career';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from '../../motion/tokens';

interface JourneyBarProps {
  progress: JourneyProgress;
  highlightNewestGreen?: boolean;
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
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

/**
 * Binary Pass/Fail visual status for the Career Journey Bar:
 * - green  -> Passed (75+)
 * - open   -> Live today before logging / cutoff
 * - red    -> Failed (< 75, "Did nothing" red, or missed/unlogged day)
 */
type BinaryMarkerStatus = 'green' | 'red' | 'open';

function toBinaryStatus(marker: JourneyDayMarker): BinaryMarkerStatus {
  if (marker.status === 'green') return 'green';
  if (marker.status === 'open') return 'open';
  return 'red';
}

export function JourneyBar({
  progress,
  highlightNewestGreen = false,
  selectedDate,
  onSelectDate,
}: JourneyBarProps) {
  const { level } = useMotionLevel();
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState<number>(0);
  const [pillWidth, setPillWidth] = useState<number>(56);
  const [hoveredMarker, setHoveredMarker] = useState<{
    date: string;
    label: string;
    binary: BinaryMarkerStatus;
  } | null>(null);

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

  const clampedPillCenterPx =
    anchorPx !== null
      ? Math.max(
          pillWidth / 2,
          Math.min(Math.max(pillWidth / 2, trackWidth - pillWidth / 2), anchorPx)
        )
      : null;

  const hasProgress = progress.greensCount > 0;
  const isComplete = progress.greensNeeded > 0 && progress.greensCount >= progress.greensNeeded;
  const { pace } = progress;

  // Filter out legacy rest markers from the binary pass/fail timeline if any existed
  const binaryTimeline = useMemo(
    () => progress.timeline.filter((m) => m.status !== 'rest'),
    [progress.timeline]
  );

  const weekGroups = useMemo(() => {
    const groups: Array<{ weekKey: string; markers: JourneyDayMarker[] }> = [];
    for (const marker of binaryTimeline) {
      const wk = getIsoWeekKey(marker.date);
      const last = groups[groups.length - 1];
      if (last && last.weekKey === wk) {
        last.markers.push(marker);
      } else {
        groups.push({ weekKey: wk, markers: [marker] });
      }
    }
    return groups;
  }, [binaryTimeline]);

  const groupByWeek = binaryTimeline.length > 14;

  const paceChipVariant: 'emerald' | 'amber' | 'rose' =
    pace.paceState === 'at_risk'
      ? 'rose'
      : pace.paceState === 'behind'
        ? 'amber'
        : 'emerald';

  const paceBorderAccent =
    pace.paceState === 'at_risk'
      ? 'var(--crimson-solid)'
      : pace.paceState === 'behind'
        ? 'var(--amber-solid)'
        : 'var(--emerald-solid)';

  const renderMarker = (marker: JourneyDayMarker) => {
    const binary = toBinaryStatus(marker);
    const shortDate = formatShortDate(marker.date);
    const isSelected = selectedDate === marker.date;

    const detailLabel =
      binary === 'green'
        ? `${shortDate} · Passed${marker.score !== null ? ` (${marker.score}/100)` : ''}`
        : binary === 'open'
          ? `${shortDate} · Open today`
          : marker.status === 'unlogged'
            ? `${shortDate} · Missed (Red)`
            : `${shortDate} · Red${marker.score !== null ? ` (${marker.score}/100)` : ''}`;

    const style =
      binary === 'green'
        ? {
            backgroundColor: 'var(--emerald-soft)',
            borderColor: 'var(--emerald-solid)',
            color: 'var(--emerald-text)',
          }
        : binary === 'red'
          ? {
              backgroundColor: 'var(--crimson-soft)',
              borderColor: 'var(--crimson-solid)',
              color: 'var(--crimson-text)',
            }
          : {
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--accent-solid)',
              borderStyle: 'dashed' as const,
              color: 'var(--accent-text)',
            };

    return (
      <motion.button
        key={`${marker.date}-${binary}`}
        type="button"
        aria-label={detailLabel}
        title={detailLabel}
        aria-pressed={isSelected}
        data-testid={`journey-day-${marker.date}`}
        data-status={binary}
        onClick={() => onSelectDate?.(marker.date)}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch') {
            setHoveredMarker({ date: marker.date, label: detailLabel, binary });
          }
        }}
        onPointerLeave={() => {
          setHoveredMarker((prev) => (prev?.date === marker.date ? null : prev));
        }}
        onFocus={() => setHoveredMarker({ date: marker.date, label: detailLabel, binary })}
        onBlur={() => setHoveredMarker((prev) => (prev?.date === marker.date ? null : prev))}
        initial={false}
        animate={{ opacity: 1, scale: 1 }}
        whileHover={level === 'full' ? { y: -2, scale: 1.18 } : undefined}
        whileTap={animateMotion ? { scale: 0.92 } : undefined}
        transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.out }}
        className="compact-target relative inline-flex h-5 w-5 min-h-0 min-w-0 shrink-0 items-center justify-center rounded-[5px] border p-0 cursor-pointer transition-shadow"
        style={{
          ...style,
          boxShadow: isSelected ? '0 0 0 2px var(--focus-ring)' : undefined,
        }}
      >
        {binary === 'green' && <Check className="h-3 w-3" aria-hidden="true" />}
        {binary === 'red' && <X className="h-3 w-3" aria-hidden="true" />}
        {binary === 'open' && (
          <span
            className={level === 'full' ? 'nimbus-live-dot nimbus-live-dot--brand !h-1.5 !w-1.5' : 'h-1.5 w-1.5 rounded-full bg-current'}
            aria-hidden="true"
          />
        )}
      </motion.button>
    );
  };

  return (
    <Card className="space-y-4">
      {/* Header Row: Title + Greens + Live Pace Chip + Days Left / Red Missed */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold">Journey Bar</h2>
          <span
            className="font-mono-num text-sm font-semibold"
            style={{ color: 'var(--emerald-text)' }}
          >
            <AnimatedNumber value={progress.greensCount} /> / {progress.greensNeeded} greens
          </span>
          <StatusChip variant={paceChipVariant} data-testid="journey-pace-chip">
            {pace.paceState === 'at_risk' ? (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            ) : pace.paceState === 'behind' ? (
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
            ) : pace.paceState === 'ahead' || pace.paceState === 'completed' ? (
              <Flame className="h-3 w-3" aria-hidden="true" />
            ) : (
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
            )}
            {pace.badgeLabel}
          </StatusChip>
        </div>

        <div className="flex flex-wrap items-center gap-3.5 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>
            Days left:{' '}
            <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
              <AnimatedNumber value={pace.daysLeftToDeadline} />
            </strong>
          </span>
          <span>
            Red / missed:{' '}
            <strong
              data-testid="journey-reds-total"
              className="font-mono-num"
              style={{
                color: pace.failedDays > 0 ? 'var(--crimson-text)' : 'var(--text-primary)',
              }}
            >
              <AnimatedNumber value={pace.failedDays} />
            </strong>
          </span>
        </div>
      </div>

      {/* Segmented horizontal liquid-gradient emerald progress bar + aligned "You are here" beacon */}
      <div className="relative pt-11 pb-5" data-confetti-origin="journey">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-11"
          data-testid="journey-progress-marker"
        >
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

      {/* Day-by-day Binary Pass / Fail Row (Green & Red only, plus live Open today) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <div className="flex flex-wrap items-center gap-2.5">
            <span data-testid="journey-summary-counts" className="font-mono-num font-medium">
              <span style={{ color: 'var(--emerald-text)' }}>{pace.passedDays} green</span>
              {' · '}
              <span style={{ color: pace.failedDays > 0 ? 'var(--crimson-text)' : 'var(--text-muted)' }}>
                {pace.failedDays} red
              </span>
            </span>
            <AnimatePresence mode="wait">
              {hoveredMarker && (
                <motion.span
                  key={hoveredMarker.date}
                  initial={animateMotion ? { opacity: 0, x: -4 } : false}
                  animate={{ opacity: 1, x: 0 }}
                  exit={animateMotion ? { opacity: 0 } : undefined}
                  transition={{ duration: 0.12 }}
                  className="font-mono-num rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor:
                      hoveredMarker.binary === 'green'
                        ? 'var(--emerald-solid)'
                        : hoveredMarker.binary === 'red'
                          ? 'var(--crimson-solid)'
                          : 'var(--accent-solid)',
                    color:
                      hoveredMarker.binary === 'green'
                        ? 'var(--emerald-text)'
                        : hoveredMarker.binary === 'red'
                          ? 'var(--crimson-text)'
                          : 'var(--accent-text)',
                  }}
                >
                  {hoveredMarker.label}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <span className="font-mono-num">
            Day {pace.currentDayNumber} of {pace.totalTimelineDays} ·{' '}
            <AnimatedNumber value={progress.completionPercent} suffix="%" />
          </span>
        </div>

        {binaryTimeline.length > 0 ? (
          groupByWeek ? (
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-2 max-w-full"
              aria-label="Daily career pass or fail outcomes grouped by week"
              data-testid="journey-day-row"
            >
              {weekGroups.map((group) => (
                <div
                  key={group.weekKey}
                  className="inline-flex flex-wrap items-center gap-1.5 max-w-full"
                  aria-label={`Week ${group.weekKey}`}
                >
                  {group.markers.map(renderMarker)}
                </div>
              ))}
            </div>
          ) : (
            <div
              className="flex flex-wrap items-center gap-1.5 max-w-full"
              aria-label="Daily career pass or fail outcomes"
              data-testid="journey-day-row"
            >
              {binaryTimeline.map(renderMarker)}
            </div>
          )
        ) : null}

        {/* Clear Pace & Deadline Standing Strip */}
        <div
          data-testid="journey-pace-summary"
          className="rounded-[var(--radius-control)] border border-l-[3px] px-3.5 py-2.5 space-y-2"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
            borderLeftColor: paceBorderAccent,
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <p
                data-testid="journey-pace-headline"
                className="text-xs font-semibold leading-snug"
                style={{ color: 'var(--text-primary)' }}
              >
                {pace.headline}
              </p>
              <p
                data-testid="journey-pace-detail"
                className="text-[11px] leading-snug"
                style={{
                  color:
                    pace.paceState === 'at_risk'
                      ? 'var(--crimson-text)'
                      : pace.paceState === 'behind'
                        ? 'var(--amber-text)'
                        : 'var(--text-secondary)',
                }}
              >
                {pace.detail}
              </p>
            </div>

            {/* Clean Binary Legend (Green / Red / Open only) */}
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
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

          {/* Compact Dual-Track Clock vs. Goal Pace Bar */}
          {pace.elapsedDays > 0 && !progress.isCompleted && (
            <div className="space-y-1 pt-0.5">
              <div
                className="relative h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--track-inactive)' }}
                aria-hidden="true"
              >
                {/* Calendar time elapsed ghost track */}
                <motion.div
                  initial={animateMotion ? { scaleX: 0 } : false}
                  animate={{ scaleX: Math.max(0.015, pace.timeElapsedPercent / 100) }}
                  transition={{ duration: MOTION_DURATIONS.medium, ease: MOTION_EASINGS.out }}
                  className="absolute inset-y-0 left-0 w-full rounded-full"
                  style={{
                    transformOrigin: 'left center',
                    backgroundColor:
                      pace.paceState === 'at_risk'
                        ? 'color-mix(in srgb, var(--crimson-solid) 45%, transparent)'
                        : pace.paceState === 'behind'
                          ? 'color-mix(in srgb, var(--amber-solid) 45%, transparent)'
                          : 'color-mix(in srgb, var(--text-muted) 35%, transparent)',
                  }}
                />
                {/* Actual green progress track */}
                <motion.div
                  initial={animateMotion ? { scaleX: 0 } : false}
                  animate={{ scaleX: pct / 100 }}
                  transition={{ duration: MOTION_DURATIONS.medium, ease: MOTION_EASINGS.out }}
                  className="absolute inset-y-0 left-0 w-full rounded-full"
                  style={{
                    transformOrigin: 'left center',
                    backgroundColor: 'var(--emerald-solid)',
                  }}
                />
              </div>
              <div
                className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>
                  Timeline elapsed: <strong style={{ color: 'var(--text-secondary)' }}>{pace.timeElapsedPercent}%</strong> · Goal earned:{' '}
                  <strong style={{ color: 'var(--emerald-text)' }}>{pct}%</strong>
                </span>
                {pace.passRatePercent !== null && (
                  <span>
                    Pass rate:{' '}
                    <strong
                      style={{
                        color:
                          pace.passRatePercent >= 75
                            ? 'var(--emerald-text)'
                            : pace.passRatePercent >= 50
                              ? 'var(--amber-text)'
                              : 'var(--crimson-text)',
                      }}
                    >
                      {pace.passRatePercent}%
                    </strong>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
