import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Circle, Lock, Minus, Moon, ShieldCheck, X } from 'lucide-react';
import { formatMoney } from '../../domain/currencies';
import { addDays, formatDateWithYear, parseLocalDate } from '../../domain/dates';
import {
  buildCareerCellAriaLabel,
  buildMoneyCellAriaLabel,
  mapCareerHeatmapStatus,
  mapMoneyHeatmapStatus,
  type CareerHeatmapStatus,
  type HistoryFeature,
  type MonthCalendarGrid,
  type MoneyHeatmapStatus,
  type YearCalendarGrid,
} from '../../domain/history';
import { computeDayTotals } from '../../domain/money';
import type { GoalDay, MoneyDay } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from '../../motion/tokens';

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHORT_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

type AnyHeatmapStatus = MoneyHeatmapStatus | CareerHeatmapStatus;

interface HeatmapCommonProps {
  feature: HistoryFeature;
  moneyDayMap: Map<string, MoneyDay>;
  goalDayMap: Map<string, GoalDay>;
  selectedDate: string | null;
  today: string;
  now?: Date;
  cutoffTime?: string;
  firstUsedDate?: string | null;
  onSelectDate: (date: string) => void;
  slideDirection?: -1 | 0 | 1;
}

interface ActiveDayPreview {
  date: string;
  rect: DOMRect;
  source: 'hover' | 'focus' | 'touch';
}

interface CellVisual {
  statusKey: AnyHeatmapStatus;
  label: string;
  bg: string;
  border: string;
  color: string;
  accent: string;
  icon: typeof Check | null;
  dashed?: boolean;
}

function getMoneyCellVisual(status: MoneyHeatmapStatus): CellVisual {
  switch (status) {
    case 'profit':
      return {
        statusKey: 'profit',
        label: 'Profit',
        bg: 'var(--emerald-soft)',
        border: 'var(--emerald-solid)',
        color: 'var(--emerald-text)',
        accent: 'var(--emerald-solid)',
        icon: Check,
      };
    case 'loss':
      return {
        statusKey: 'loss',
        label: 'Loss',
        bg: 'var(--crimson-soft)',
        border: 'var(--crimson-solid)',
        color: 'var(--crimson-text)',
        accent: 'var(--crimson-solid)',
        icon: Minus,
      };
    case 'no-spend':
      return {
        statusKey: 'no-spend',
        label: 'No-spend',
        bg: 'color-mix(in srgb, var(--heatmap-sky) 16%, var(--bg-surface))',
        border: 'var(--heatmap-sky)',
        color: 'var(--heatmap-sky)',
        accent: 'var(--heatmap-sky)',
        icon: ShieldCheck,
      };
    case 'open':
      return {
        statusKey: 'open',
        label: 'Open',
        bg: 'var(--track-inactive)',
        border: 'var(--border-strong)',
        color: 'var(--text-secondary)',
        accent: 'var(--accent-solid)',
        icon: Circle,
        dashed: true,
      };
    case 'none':
    default:
      return {
        statusKey: 'none',
        label: 'No data',
        bg: 'var(--bg-canvas)',
        border: 'var(--border-subtle)',
        color: 'var(--text-muted)',
        accent: 'var(--border-strong)',
        icon: null,
      };
  }
}

function getCareerCellVisual(status: CareerHeatmapStatus): CellVisual {
  switch (status) {
    case 'emerald':
      return {
        statusKey: 'emerald',
        label: 'Emerald',
        bg: 'var(--emerald-soft)',
        border: 'var(--emerald-solid)',
        color: 'var(--emerald-text)',
        accent: 'var(--emerald-solid)',
        icon: Check,
      };
    case 'crimson':
      return {
        statusKey: 'crimson',
        label: 'Crimson',
        bg: 'var(--crimson-soft)',
        border: 'var(--crimson-solid)',
        color: 'var(--crimson-text)',
        accent: 'var(--crimson-solid)',
        icon: X,
      };
    case 'rest':
      return {
        statusKey: 'rest',
        label: 'Rest token',
        bg: 'color-mix(in srgb, var(--heatmap-periwinkle) 16%, var(--bg-surface))',
        border: 'var(--heatmap-periwinkle)',
        color: 'var(--heatmap-periwinkle)',
        accent: 'var(--heatmap-periwinkle)',
        icon: Moon,
      };
    case 'open':
      return {
        statusKey: 'open',
        label: 'Open',
        bg: 'var(--bg-surface)',
        border: 'var(--accent-solid)',
        color: 'var(--accent-text)',
        accent: 'var(--accent-solid)',
        icon: Circle,
        dashed: true,
      };
    case 'unlogged':
    default:
      return {
        statusKey: 'unlogged',
        label: 'Not logged',
        bg: 'var(--track-inactive)',
        border: 'var(--border-strong)',
        color: 'var(--text-muted)',
        accent: 'var(--border-strong)',
        icon: Minus,
      };
  }
}

interface TooltipDetails {
  dateLabel: string;
  tag: 'today' | 'upcoming' | 'locked' | null;
  statusLabel: string;
  metric: string;
  detail: string | null;
  accent: string;
  statusColor: string;
}

function buildTooltipDetails(params: {
  date: string;
  today: string;
  feature: HistoryFeature;
  moneyDay?: MoneyDay;
  goalDay?: GoalDay;
  now?: Date;
  cutoffTime?: string;
  firstUsedDate?: string | null;
}): TooltipDetails {
  const { date, today, feature, moneyDay, goalDay, now, cutoffTime, firstUsedDate } = params;
  const weekday = SHORT_WEEKDAY_FORMATTER.format(parseLocalDate(date));
  const dateLabel = `${weekday}, ${formatDateWithYear(date)}`;
  const isToday = date === today;
  const isFuture = date > today;
  const isPast = date < today;

  if (feature === 'money') {
    const status = mapMoneyHeatmapStatus(moneyDay);
    const visual = getMoneyCellVisual(status);

    if (!moneyDay) {
      if (isFuture) {
        return {
          dateLabel,
          tag: null,
          statusLabel: 'Upcoming',
          metric: 'Not started',
          detail: null,
          accent: 'var(--border-strong)',
          statusColor: 'var(--text-muted)',
        };
      }
      if (isToday) {
        return {
          dateLabel,
          tag: 'today',
          statusLabel: 'Open',
          metric: 'Live today',
          detail: 'No entries logged yet',
          accent: 'var(--emerald-solid)',
          statusColor: 'var(--emerald-text)',
        };
      }
      return {
        dateLabel,
        tag: 'locked',
        statusLabel: 'No entries',
        metric: 'Past · locked',
        detail: 'Sealed unlogged day',
        accent: visual.accent,
        statusColor: visual.color,
      };
    }

    const totals = computeDayTotals(moneyDay);
    if (moneyDay.isNoSpend) {
      return {
        dateLabel,
        tag: isToday ? 'today' : null,
        statusLabel: 'No-spend',
        metric: 'Zero spend',
        detail: 'Closed · Clean win',
        accent: visual.accent,
        statusColor: visual.color,
      };
    }

    if (!moneyDay.closed && totals.entryCount === 0) {
      return {
        dateLabel,
        tag: isToday ? 'today' : isPast ? 'locked' : null,
        statusLabel: isPast ? 'No entries' : 'Open',
        metric: isPast ? 'Past · locked' : 'Live today',
        detail: isPast ? 'Sealed unlogged day' : 'Ready to log',
        accent: visual.accent,
        statusColor: visual.color,
      };
    }

    const netStr = `${totals.net > 0 ? '+' : ''}${formatMoney(totals.net, moneyDay.currency)}`;
    const entryWord = totals.entryCount === 1 ? 'entry' : 'entries';
    return {
      dateLabel,
      tag: isToday ? 'today' : null,
      statusLabel: visual.label,
      metric: netStr,
      detail: `${totals.entryCount} ${entryWord} · ${moneyDay.closed ? 'Closed' : 'Open'}`,
      accent: visual.accent,
      statusColor: visual.color,
    };
  }

  // Career tooltip
  const careerStatus = mapCareerHeatmapStatus(goalDay, {
    date,
    now,
    cutoffTime,
    firstUsedDate,
  });
  const visual = getCareerCellVisual(careerStatus);

  if (!goalDay) {
    if (isFuture) {
      return {
        dateLabel,
        tag: null,
        statusLabel: 'Not logged',
        metric: 'Upcoming',
        detail: null,
        accent: 'var(--border-strong)',
        statusColor: 'var(--text-muted)',
      };
    }
    if (careerStatus === 'open') {
      return {
        dateLabel,
        tag: 'today',
        statusLabel: 'Open today',
        metric: 'Ready to log',
        detail: cutoffTime ? `Cutoff at ${cutoffTime}` : null,
        accent: 'var(--accent-solid)',
        statusColor: 'var(--accent-text)',
      };
    }
    if (isToday) {
      return {
        dateLabel,
        tag: 'today',
        statusLabel: 'Not logged',
        metric: 'Cutoff passed',
        detail: 'Recover before midnight',
        accent: 'var(--amber-solid)',
        statusColor: 'var(--amber-text)',
      };
    }
    if (careerStatus === 'crimson') {
      return {
        dateLabel,
        tag: 'locked',
        statusLabel: 'Missed · Red',
        metric: 'Past · locked',
        detail: 'Unlogged day marked red',
        accent: visual.accent,
        statusColor: visual.color,
      };
    }
    return {
      dateLabel,
      tag: 'locked',
      statusLabel: 'Not logged',
      metric: 'Before start',
      detail: 'Before first use',
      accent: visual.accent,
      statusColor: visual.color,
    };
  }

  if (goalDay.result === 'rest') {
    return {
      dateLabel,
      tag: isToday ? 'today' : null,
      statusLabel: 'Rest token',
      metric: 'Streak intact',
      detail: 'Protected recovery day',
      accent: visual.accent,
      statusColor: visual.color,
    };
  }

  const totalMinutes =
    (goalDay.scoringVersion ?? 1) === 2 && goalDay.entries
      ? goalDay.entries.reduce((sum, e) => sum + e.minutes, 0)
      : goalDay.activities.reduce((sum, a) => sum + a.minutes, 0);
  const hoursStr = totalMinutes > 0 ? `${(totalMinutes / 60).toFixed(1)}h` : null;
  const topicCount =
    (goalDay.scoringVersion ?? 1) === 2 && goalDay.entries
      ? goalDay.entries.length
      : goalDay.activities.length;
  const topicWord = topicCount === 1 ? 'topic' : 'topics';
  const detailParts: string[] = [];
  if (hoursStr) detailParts.push(hoursStr);
  if (topicCount > 0) detailParts.push(`${topicCount} ${topicWord}`);
  if (goalDay.gate?.held) detailParts.push('Held by gate');

  return {
    dateLabel,
    tag: isToday ? 'today' : null,
    statusLabel: visual.label,
    metric: `${goalDay.score} / 100`,
    detail: detailParts.length > 0 ? detailParts.join(' · ') : null,
    accent: visual.accent,
    statusColor: visual.color,
  };
}

/**
 * Floating viewport-safe tooltip card rendered via portal to `document.body`.
 * - Never clipped by calendar `overflow-x-auto` or card bounds.
 * - Never rendered behind neighboring cells.
 * - Auto-flips below top-row cells and clamps horizontally inside the viewport while
 *   keeping the directional arrow caret aligned dead-center with the active cell.
 * - On touch hold-and-drag (`source === 'touch'`), renders as a crisp safe-area top peek pill
 *   completely clear of the user's thumb.
 */
function CalendarTooltipPortal({
  preview,
  feature,
  today,
  moneyDayMap,
  goalDayMap,
  now,
  cutoffTime,
  firstUsedDate,
}: {
  preview: ActiveDayPreview | null;
  feature: HistoryFeature;
  today: string;
  moneyDayMap: Map<string, MoneyDay>;
  goalDayMap: Map<string, GoalDay>;
  now?: Date;
  cutoffTime?: string;
  firstUsedDate?: string | null;
}) {
  const { level } = useMotionLevel();
  const tipRef = useRef<HTMLDivElement | null>(null);
  const hasShownRef = useRef(false);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    caretX: number;
    flipped: boolean;
    shouldGlide: boolean;
  } | null>(null);

  const details = useMemo(() => {
    if (!preview) return null;
    return buildTooltipDetails({
      date: preview.date,
      today,
      feature,
      moneyDay: moneyDayMap.get(preview.date),
      goalDay: goalDayMap.get(preview.date),
      now,
      cutoffTime,
      firstUsedDate,
    });
  }, [preview, today, feature, moneyDayMap, goalDayMap, now, cutoffTime, firstUsedDate]);

  useLayoutEffect(() => {
    if (!preview || preview.source === 'touch') {
      hasShownRef.current = false;
      setCoords(null);
      return;
    }
    const el = tipRef.current;
    const tipWidth = el ? el.offsetWidth : 210;
    const tipHeight = el ? el.offsetHeight : 76;
    const margin = 12;
    const gap = 10;

    const cellCenterX = preview.rect.left + preview.rect.width / 2;
    const rawLeft = cellCenterX - tipWidth / 2;
    const left = Math.max(margin, Math.min(window.innerWidth - tipWidth - margin, rawLeft));
    const caretX = Math.max(16, Math.min(tipWidth - 16, cellCenterX - left));

    const preferredTop = preview.rect.top - tipHeight - gap;
    const flipped = preferredTop < margin;
    const top = flipped
      ? Math.min(window.innerHeight - tipHeight - margin, preview.rect.bottom + gap)
      : preferredTop;

    const shouldGlide = hasShownRef.current;
    hasShownRef.current = true;
    setCoords({ left, top, caretX, flipped, shouldGlide });
  }, [preview, details]);

  if (typeof document === 'undefined') return null;

  const isTouchPeek = preview?.source === 'touch';
  const animateFull = level === 'full';
  const animateAny = level !== 'off';
  const glidePosition = animateFull && Boolean(coords?.shouldGlide);

  return createPortal(
    <AnimatePresence>
      {preview && details && (
        isTouchPeek ? (
          <motion.div
            key="calendar-touch-peek"
            role="status"
            aria-live="polite"
            data-testid="calendar-touch-peek"
            initial={animateAny ? { opacity: 0, y: -12, scale: 0.96 } : false}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={animateAny ? { opacity: 0, y: -10, scale: 0.96 } : { opacity: 0 }}
            transition={
              animateFull
                ? { type: 'spring', stiffness: 460, damping: 32, mass: 0.65 }
                : { duration: animateAny ? 0.14 : 0 }
            }
            className="pointer-events-none fixed inset-x-3 z-[60] mx-auto max-w-sm overflow-hidden rounded-[var(--radius-card)] border"
            style={{
              top: 'max(12px, env(safe-area-inset-top))',
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="h-[3px] w-full" style={{ backgroundColor: details.accent }} />
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <span className="truncate">{details.dateLabel}</span>
                  {details.tag === 'today' && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{ backgroundColor: 'var(--chip-brand-bg)', color: 'var(--chip-brand-text)' }}
                    >
                      Today
                    </span>
                  )}
                  {details.tag === 'locked' && (
                    <Lock className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  )}
                </div>
                {details.detail && (
                  <div className="mt-0.5 text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {details.detail}
                  </div>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: details.statusColor }}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: details.accent }} />
                  {details.statusLabel}
                </div>
                <div className="font-mono-num text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  {details.metric}
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="calendar-floating-tooltip"
            ref={tipRef}
            role="tooltip"
            data-testid="calendar-day-tooltip"
            data-placement={coords?.flipped ? 'bottom' : 'top'}
            initial={
              animateAny
                ? {
                    opacity: 0,
                    scale: 0.94,
                    x: coords?.left ?? preview.rect.left,
                    y: (coords?.top ?? preview.rect.top) + (coords?.flipped ? -4 : 4),
                  }
                : {
                    opacity: 1,
                    scale: 1,
                    x: coords?.left ?? preview.rect.left,
                    y: coords?.top ?? preview.rect.top,
                  }
            }
            animate={{
              opacity: coords ? 1 : 0,
              scale: 1,
              x: coords?.left ?? preview.rect.left,
              y: coords?.top ?? preview.rect.top,
            }}
            exit={animateAny ? { opacity: 0, scale: 0.95 } : { opacity: 0 }}
            transition={
              animateAny
                ? {
                    x: glidePosition
                      ? { type: 'spring', stiffness: 520, damping: 36, mass: 0.5 }
                      : { duration: 0 },
                    y: glidePosition
                      ? { type: 'spring', stiffness: 520, damping: 36, mass: 0.5 }
                      : { duration: 0 },
                    opacity: { duration: 0.13, ease: MOTION_EASINGS.out },
                    scale: { duration: 0.14, ease: MOTION_EASINGS.out },
                  }
                : { duration: 0 }
            }
            className="pointer-events-none fixed left-0 top-0 z-[60] w-max max-w-[260px] rounded-[var(--radius-control)] border"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* Status-tinted top accent line */}
            <div
              className="h-[2.5px] w-full rounded-t-[calc(var(--radius-control)-1px)]"
              style={{ backgroundColor: details.accent }}
            />

            <div className="px-3 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2.5">
                <span className="text-[11px] font-semibold tracking-tight">
                  {details.dateLabel}
                </span>
                {details.tag === 'today' && (
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold leading-none"
                    style={{
                      backgroundColor: 'var(--chip-brand-bg)',
                      color: 'var(--chip-brand-text)',
                    }}
                  >
                    Today
                  </span>
                )}
                {details.tag === 'upcoming' && (
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[9.5px] font-medium leading-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Upcoming
                  </span>
                )}
                {details.tag === 'locked' && (
                  <Lock
                    className="h-3 w-3 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span
                  className="inline-flex items-center gap-1.5 font-medium"
                  style={{ color: details.statusColor }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: details.accent }}
                  />
                  {details.statusLabel}
                </span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {details.metric}
                </span>
              </div>

              {details.detail && (
                <div
                  className="flex items-center justify-between gap-2 border-t pt-1 text-[10px]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>{details.detail}</span>
                  <span>{preview.source === 'focus' ? 'Enter to open' : 'Click'}</span>
                </div>
              )}
            </div>

            {/* Dynamic directional caret pointing cleanly at hovered cell center */}
            {coords && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-2.5 w-2.5 rotate-45"
                style={{
                  left: `${coords.caretX - 5}px`,
                  ...(coords.flipped
                    ? {
                        top: '-5px',
                        backgroundColor: details.accent,
                        borderLeft: '1px solid var(--border-strong)',
                        borderTop: '1px solid var(--border-strong)',
                      }
                    : {
                        bottom: '-5px',
                        backgroundColor: 'var(--bg-elevated)',
                        borderRight: '1px solid var(--border-strong)',
                        borderBottom: '1px solid var(--border-strong)',
                      }),
                }}
              />
            )}
          </motion.div>
        )
      )}
    </AnimatePresence>,
    document.body
  );
}

/**
 * Shared hook managing desktop hover/focus preview, touch hold-and-drag scrub peek,
 * and automatic dismissal on scroll/resize.
 */
function useCalendarInteraction(onSelectDate: (date: string) => void) {
  const [activePreview, setActivePreview] = useState<ActiveDayPreview | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const touchPeekingRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const dismissPreview = useCallback(() => {
    clearLongPressTimer();
    touchPeekingRef.current = false;
    setActivePreview(null);
  }, [clearLongPressTimer]);

  // Dismiss floating tooltip on scroll or viewport resize so it never drifts away from its cell
  useEffect(() => {
    if (!activePreview || activePreview.source === 'touch') return;
    const onScrollOrResize = () => setActivePreview(null);
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [activePreview]);

  useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

  const handleHoverEnter = useCallback((date: string, el: HTMLElement) => {
    if (touchPeekingRef.current) return;
    setActivePreview({
      date,
      rect: el.getBoundingClientRect(),
      source: 'hover',
    });
  }, []);

  const handleHoverLeave = useCallback((date: string) => {
    setActivePreview((prev) =>
      prev && prev.date === date && prev.source === 'hover' ? null : prev
    );
  }, []);

  const handleFocusCell = useCallback((date: string, el: HTMLElement) => {
    if (touchPeekingRef.current) return;
    setActivePreview({
      date,
      rect: el.getBoundingClientRect(),
      source: 'focus',
    });
  }, []);

  const handleBlurCell = useCallback((date: string) => {
    setActivePreview((prev) =>
      prev && prev.date === date && prev.source === 'focus' ? null : prev
    );
  }, []);

  const handleTouchStartCell = useCallback(
    (date: string, el: HTMLElement, e: ReactTouchEvent<HTMLButtonElement>) => {
      const touch = e.touches[0];
      if (!touch) return;
      touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
      suppressNextClickRef.current = false;
      clearLongPressTimer();
      longPressTimerRef.current = window.setTimeout(() => {
        touchPeekingRef.current = true;
        suppressNextClickRef.current = true;
        setActivePreview({
          date,
          rect: el.getBoundingClientRect(),
          source: 'touch',
        });
      }, 220);
    },
    [clearLongPressTimer]
  );

  const handleTouchMoveGrid = useCallback(
    (e: ReactTouchEvent<HTMLDivElement>) => {
      const touch = e.touches[0];
      if (!touch) return;

      // If user starts scrolling before hold threshold triggers, cancel hold-to-peek
      if (!touchPeekingRef.current && touchStartPosRef.current) {
        const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
        const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
        if (dx > 10 || dy > 10) {
          clearLongPressTimer();
        }
        return;
      }

      if (touchPeekingRef.current) {
        const target = document.elementFromPoint(touch.clientX, touch.clientY);
        const cellBtn = target?.closest<HTMLButtonElement>('[data-calendar-date]');
        if (cellBtn) {
          const nextDate = cellBtn.dataset.calendarDate;
          if (nextDate) {
            setActivePreview((prev) =>
              prev?.date === nextDate && prev.source === 'touch'
                ? prev
                : {
                    date: nextDate,
                    rect: cellBtn.getBoundingClientRect(),
                    source: 'touch',
                  }
            );
          }
        }
      }
    },
    [clearLongPressTimer]
  );

  const handleTouchEndGrid = useCallback(() => {
    clearLongPressTimer();
    touchStartPosRef.current = null;
    if (touchPeekingRef.current) {
      touchPeekingRef.current = false;
      setActivePreview(null);
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 320);
    }
  }, [clearLongPressTimer]);

  const handleClickCell = useCallback(
    (date: string) => {
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        return;
      }
      setActivePreview(null);
      onSelectDate(date);
    },
    [onSelectDate]
  );

  return {
    activePreview,
    dismissPreview,
    handleHoverEnter,
    handleHoverLeave,
    handleFocusCell,
    handleBlurCell,
    handleTouchStartCell,
    handleTouchMoveGrid,
    handleTouchEndGrid,
    handleClickCell,
  };
}

export function HeatmapLegend({
  feature,
  counts,
  activeStatus = null,
  pinnedStatus = null,
  onHoverStatus,
  onToggleStatus,
}: {
  feature: HistoryFeature;
  counts?: Partial<Record<AnyHeatmapStatus, number>>;
  activeStatus?: AnyHeatmapStatus | null;
  pinnedStatus?: AnyHeatmapStatus | null;
  onHoverStatus?: (status: AnyHeatmapStatus | null) => void;
  onToggleStatus?: (status: AnyHeatmapStatus) => void;
}) {
  const items =
    feature === 'money'
      ? [
          { key: 'profit' as const, label: 'Profit', visual: getMoneyCellVisual('profit') },
          { key: 'loss' as const, label: 'Loss', visual: getMoneyCellVisual('loss') },
          { key: 'no-spend' as const, label: 'No-spend', visual: getMoneyCellVisual('no-spend') },
          { key: 'open' as const, label: 'Open', visual: getMoneyCellVisual('open') },
          { key: 'none' as const, label: 'No data', visual: getMoneyCellVisual('none') },
        ]
      : [
          { key: 'emerald' as const, label: 'Emerald (75+)', visual: getCareerCellVisual('emerald') },
          { key: 'crimson' as const, label: 'Crimson (<75)', visual: getCareerCellVisual('crimson') },
          { key: 'rest' as const, label: 'Rest token', visual: getCareerCellVisual('rest') },
          { key: 'unlogged' as const, label: 'Not logged', visual: getCareerCellVisual('unlogged') },
          { key: 'open' as const, label: 'Open', visual: getCareerCellVisual('open') },
        ];

  const interactive = Boolean(onHoverStatus || onToggleStatus);

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs"
      aria-label="Heatmap status legend"
    >
      {items.map((item) => {
        const Icon = item.visual.icon;
        const count = counts?.[item.key];
        const isActive = activeStatus === item.key;
        const isPinned = pinnedStatus === item.key;

        if (!interactive) {
          return (
            <span
              key={item.label}
              className="inline-flex items-center gap-1.5 px-1.5 py-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span
                className="inline-flex h-5 w-5 items-center justify-center rounded-[5px] border"
                style={{
                  backgroundColor: item.visual.bg,
                  borderColor: item.visual.border,
                  borderStyle: item.visual.dashed ? 'dashed' : 'solid',
                  color: item.visual.color,
                }}
                aria-hidden="true"
              >
                {Icon ? (
                  <Icon className="h-3 w-3" />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-current opacity-60" />
                )}
              </span>
              <span>{item.label}</span>
            </span>
          );
        }

        return (
          <button
            key={item.label}
            type="button"
            aria-pressed={isPinned}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') onHoverStatus?.(item.key);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch') onHoverStatus?.(null);
            }}
            onClick={() => onToggleStatus?.(item.key)}
            className="compact-target inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs transition-colors"
            style={{
              backgroundColor: isActive ? 'var(--bg-subtle)' : 'transparent',
              borderColor: isPinned
                ? item.visual.accent
                : isActive
                  ? 'var(--border-strong)'
                  : 'transparent',
              color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <span
              className="inline-flex h-4 w-4 items-center justify-center rounded-[4px] border"
              style={{
                backgroundColor: item.visual.bg,
                borderColor: item.visual.border,
                borderStyle: item.visual.dashed ? 'dashed' : 'solid',
                color: item.visual.color,
              }}
              aria-hidden="true"
            >
              {Icon ? (
                <Icon className="h-2.5 w-2.5" />
              ) : (
                <span className="h-1 w-1 rounded-full bg-current opacity-60" />
              )}
            </span>
            <span>{item.label}</span>
            {typeof count === 'number' && count > 0 && (
              <span
                className="font-mono-num text-[10px] font-semibold opacity-75"
                style={{ color: isActive ? item.visual.color : 'var(--text-muted)' }}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface DayCellButtonProps {
  date: string;
  index: number;
  totalCells: number;
  compact?: boolean;
  feature: HistoryFeature;
  moneyDay?: MoneyDay;
  goalDay?: GoalDay;
  selected: boolean;
  isToday: boolean;
  isPeeking: boolean;
  legendHighlight: AnyHeatmapStatus | null;
  now?: Date;
  cutoffTime?: string;
  firstUsedDate?: string | null;
  tabIndex: number;
  ringGroupId: string;
  registerRef: (date: string, el: HTMLButtonElement | null) => void;
  onSelect: (date: string) => void;
  onMoveFocus: (targetDate: string) => void;
  onHoverEnter: (date: string, el: HTMLElement) => void;
  onHoverLeave: (date: string) => void;
  onFocusCell: (date: string, el: HTMLElement) => void;
  onBlurCell: (date: string) => void;
  onTouchStartCell: (
    date: string,
    el: HTMLElement,
    e: ReactTouchEvent<HTMLButtonElement>
  ) => void;
}

function DayCellButton({
  date,
  index,
  totalCells,
  compact = false,
  feature,
  moneyDay,
  goalDay,
  selected,
  isToday,
  isPeeking,
  legendHighlight,
  now,
  cutoffTime,
  firstUsedDate,
  tabIndex,
  ringGroupId,
  registerRef,
  onSelect,
  onMoveFocus,
  onHoverEnter,
  onHoverLeave,
  onFocusCell,
  onBlurCell,
  onTouchStartCell,
}: DayCellButtonProps) {
  const { level } = useMotionLevel();

  const moneyStatus = mapMoneyHeatmapStatus(moneyDay);
  const careerStatus = mapCareerHeatmapStatus(goalDay, {
    date,
    now,
    cutoffTime,
    firstUsedDate,
  });
  const visual =
    feature === 'money'
      ? getMoneyCellVisual(moneyStatus)
      : getCareerCellVisual(careerStatus);
  const ariaLabel =
    feature === 'money'
      ? buildMoneyCellAriaLabel(date, moneyDay)
      : buildCareerCellAriaLabel(date, goalDay, { now, cutoffTime, firstUsedDate });
  const Icon = visual.icon;
  const dayNum = Number(date.slice(8));
  const isDemo =
    import.meta.env.DEV &&
    (feature === 'money' ? moneyDay?.demo === true : goalDay?.demo === true);

  const animateUi = level !== 'off';
  const waveDelay =
    animateUi && !compact
      ? (index / Math.max(1, totalCells)) * (MOTION_DURATIONS.heatmapWaveTotal - 0.14)
      : 0;

  const isLegendMatch = legendHighlight !== null && legendHighlight === visual.statusKey;
  const isLegendDim = legendHighlight !== null && legendHighlight !== visual.statusKey;

  // Crisp subtle desktop micro-readout for logged days (never crowds mobile < 640px)
  const microBadge = useMemo(() => {
    if (compact) return null;
    if (feature === 'career' && goalDay && goalDay.result !== 'rest') {
      return String(goalDay.score);
    }
    if (feature === 'money' && moneyDay && (moneyDay.closed || moneyDay.expenses.length + moneyDay.incomes.length > 0)) {
      if (moneyDay.isNoSpend) return '0';
      const totals = computeDayTotals(moneyDay);
      if (totals.net > 0) return '+';
      if (totals.net < 0) return '−';
    }
    return null;
  }, [compact, feature, goalDay, moneyDay]);

  const cellStyle: CSSProperties & { '--cell-glow'?: string } = {
    backgroundColor: visual.bg,
    borderColor: isToday ? 'var(--text-primary)' : visual.border,
    borderWidth: '1px',
    borderStyle: visual.dashed && !selected ? 'dashed' : 'solid',
    color: visual.color,
    '--cell-glow': visual.accent,
  };

  return (
    <motion.button
      ref={(el) => registerRef(date, el)}
      type="button"
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      aria-pressed={selected}
      data-calendar-date={date}
      data-peeking={isPeeking ? 'true' : undefined}
      data-legend-match={isLegendMatch ? 'true' : undefined}
      data-legend-dim={isLegendDim ? 'true' : undefined}
      onClick={() => onSelect(date)}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') {
          onHoverEnter(date, e.currentTarget);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') {
          onHoverLeave(date);
        }
      }}
      onFocus={(e) => onFocusCell(date, e.currentTarget)}
      onBlur={() => onBlurCell(date)}
      onTouchStart={(e) => onTouchStartCell(date, e.currentTarget, e)}
      initial={animateUi && !compact ? { opacity: 0, scale: 0.94 } : false}
      animate={{ opacity: 1, scale: 1 }}
      whileTap={animateUi ? { scale: 0.94 } : undefined}
      transition={{
        duration: animateUi ? 0.16 : 0,
        delay: waveDelay,
        ease: MOTION_EASINGS.out,
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onMoveFocus(addDays(date, 1));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onMoveFocus(addDays(date, -1));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onMoveFocus(addDays(date, 7));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          onMoveFocus(addDays(date, -7));
        }
      }}
      className={`nimbus-cal-cell compact-target relative flex flex-col items-center justify-center rounded-[var(--radius-tile)] border ${
        compact ? 'h-7 w-full text-[10px]' : 'min-h-[52px] sm:min-h-[60px] p-1.5 text-xs'
      }`}
      style={cellStyle}
    >
      {/* Animated selected-cell ring */}
      {selected &&
        (animateUi ? (
          <motion.span
            layoutId={ringGroupId}
            aria-hidden="true"
            transition={MOTION_SPRINGS.indicator}
            className="pointer-events-none absolute -inset-[2px] rounded-[9px] border-2"
            style={{ borderColor: 'var(--focus-ring)' }}
          />
        ) : (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[2px] rounded-[9px] border-2"
            style={{ borderColor: 'var(--focus-ring)' }}
          />
        ))}

      {/* Subtle Today beacon dot pinned cleanly in the top-right corner */}
      {isToday && !compact && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 right-1 sm:top-1.5 sm:right-1.5 flex"
        >
          <span className="nimbus-live-dot nimbus-live-dot--brand !h-[5px] !w-[5px] sm:!h-[7px] sm:!w-[7px]" />
        </span>
      )}

      <span
        className={`font-mono-num leading-none ${compact ? 'text-[10px]' : 'text-[11px] font-medium'}`}
        style={{ color: selected || isToday ? 'var(--text-primary)' : undefined }}
      >
        {dayNum}
      </span>

      {!compact && (
        <span className="mt-1 flex items-center justify-center gap-1" aria-hidden="true">
          {Icon ? (
            <Icon className="nimbus-cal-icon h-3.5 w-3.5" />
          ) : (
            <span className="h-1 w-1 rounded-full bg-current opacity-40" />
          )}
          {microBadge && (
            <span className="hidden sm:inline font-mono-num text-[10px] font-semibold leading-none opacity-90">
              {microBadge}
            </span>
          )}
        </span>
      )}

      {compact && Icon && (
        <Icon className="nimbus-cal-icon h-2.5 w-2.5 mt-0.5 opacity-85" aria-hidden="true" />
      )}

      {isDemo && !compact && !isToday && (
        <span
          className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: 'var(--amber-solid)' }}
          title="Demo data"
          aria-hidden="true"
        />
      )}
    </motion.button>
  );
}

function useLegendSpotlight(
  dates: readonly string[],
  feature: HistoryFeature,
  moneyDayMap: Map<string, MoneyDay>,
  goalDayMap: Map<string, GoalDay>,
  now?: Date,
  cutoffTime?: string,
  firstUsedDate?: string | null
) {
  const [hoveredStatus, setHoveredStatus] = useState<AnyHeatmapStatus | null>(null);
  const [pinnedStatus, setPinnedStatus] = useState<AnyHeatmapStatus | null>(null);

  // Reset pinned highlight if feature switches
  useEffect(() => {
    setHoveredStatus(null);
    setPinnedStatus(null);
  }, [feature]);

  const counts = useMemo(() => {
    const map: Partial<Record<AnyHeatmapStatus, number>> = {};
    for (const d of dates) {
      const status: AnyHeatmapStatus =
        feature === 'money'
          ? mapMoneyHeatmapStatus(moneyDayMap.get(d))
          : mapCareerHeatmapStatus(goalDayMap.get(d), {
              date: d,
              now,
              cutoffTime,
              firstUsedDate,
            });
      map[status] = (map[status] ?? 0) + 1;
    }
    return map;
  }, [dates, feature, moneyDayMap, goalDayMap, now, cutoffTime, firstUsedDate]);

  const activeStatus = hoveredStatus ?? pinnedStatus;
  const toggleStatus = useCallback((status: AnyHeatmapStatus) => {
    setPinnedStatus((prev) => (prev === status ? null : status));
  }, []);

  return { counts, activeStatus, pinnedStatus, setHoveredStatus, toggleStatus };
}

export function WeekHeatmapStrip({
  dates,
  feature,
  moneyDayMap,
  goalDayMap,
  selectedDate,
  today,
  now,
  cutoffTime,
  firstUsedDate,
  onSelectDate,
}: HeatmapCommonProps & { dates: readonly string[] }) {
  const cellRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const registerRef = (d: string, el: HTMLButtonElement | null) => {
    cellRefs.current.set(d, el);
  };
  const focusDate = (target: string) => {
    cellRefs.current.get(target)?.focus();
  };
  const focusableDate =
    selectedDate && dates.includes(selectedDate)
      ? selectedDate
      : dates.includes(today)
        ? today
        : dates[0];

  const interaction = useCalendarInteraction(onSelectDate);
  const legend = useLegendSpotlight(
    dates,
    feature,
    moneyDayMap,
    goalDayMap,
    now,
    cutoffTime,
    firstUsedDate
  );

  return (
    <div className="space-y-3">
      <div
        tabIndex={0}
        role="region"
        aria-label={`${feature === 'money' ? 'Money' : 'Career'} week calendar heatmap`}
        className="overflow-x-auto overscroll-x-contain p-1.5 -m-1.5"
        onTouchMove={interaction.handleTouchMoveGrid}
        onTouchEnd={interaction.handleTouchEndGrid}
        onTouchCancel={interaction.handleTouchEndGrid}
      >
        <div
          key={`${feature}-week-${dates[0]}`}
          className="grid grid-cols-7 gap-1 sm:gap-2 min-w-[296px]"
        >
          {WEEKDAY_LABELS.map((wd) => (
            <div
              key={wd}
              className="text-center text-[11px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {wd}
            </div>
          ))}
          {dates.map((d, idx) => (
            <DayCellButton
              key={d}
              date={d}
              index={idx}
              totalCells={dates.length}
              feature={feature}
              moneyDay={moneyDayMap.get(d)}
              goalDay={goalDayMap.get(d)}
              selected={selectedDate === d}
              isToday={d === today}
              isPeeking={
                interaction.activePreview?.source === 'touch' &&
                interaction.activePreview.date === d
              }
              legendHighlight={legend.activeStatus}
              now={now}
              cutoffTime={cutoffTime}
              firstUsedDate={firstUsedDate}
              tabIndex={d === focusableDate ? 0 : -1}
              ringGroupId="heatmap-selected-week"
              registerRef={registerRef}
              onSelect={interaction.handleClickCell}
              onMoveFocus={focusDate}
              onHoverEnter={interaction.handleHoverEnter}
              onHoverLeave={interaction.handleHoverLeave}
              onFocusCell={interaction.handleFocusCell}
              onBlurCell={interaction.handleBlurCell}
              onTouchStartCell={interaction.handleTouchStartCell}
            />
          ))}
        </div>
      </div>
      <HeatmapLegend
        feature={feature}
        counts={legend.counts}
        activeStatus={legend.activeStatus}
        pinnedStatus={legend.pinnedStatus}
        onHoverStatus={legend.setHoveredStatus}
        onToggleStatus={legend.toggleStatus}
      />
      <CalendarTooltipPortal
        preview={interaction.activePreview}
        feature={feature}
        today={today}
        moneyDayMap={moneyDayMap}
        goalDayMap={goalDayMap}
        now={now}
        cutoffTime={cutoffTime}
        firstUsedDate={firstUsedDate}
      />
    </div>
  );
}

export function MonthCalendarHeatmap({
  grid,
  feature,
  moneyDayMap,
  goalDayMap,
  selectedDate,
  today,
  now,
  cutoffTime,
  firstUsedDate,
  onSelectDate,
  slideDirection = 0,
}: HeatmapCommonProps & { grid: MonthCalendarGrid }) {
  const { level } = useMotionLevel();
  const cellRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const registerRef = (d: string, el: HTMLButtonElement | null) => {
    cellRefs.current.set(d, el);
  };
  const focusDate = (target: string) => {
    cellRefs.current.get(target)?.focus();
  };
  const focusableDate =
    selectedDate && grid.dates.includes(selectedDate)
      ? selectedDate
      : grid.dates.includes(today)
        ? today
        : grid.dates[0];

  const animateSlide = level !== 'off' && slideDirection !== 0;
  const interaction = useCalendarInteraction(onSelectDate);
  const legend = useLegendSpotlight(
    grid.dates,
    feature,
    moneyDayMap,
    goalDayMap,
    now,
    cutoffTime,
    firstUsedDate
  );

  return (
    <div className="space-y-3">
      <div
        tabIndex={0}
        role="region"
        aria-label={`${feature === 'money' ? 'Money' : 'Career'} month calendar heatmap`}
        className="overflow-x-auto overscroll-x-contain p-1.5 -m-1.5"
        onTouchMove={interaction.handleTouchMoveGrid}
        onTouchEnd={interaction.handleTouchEndGrid}
        onTouchCancel={interaction.handleTouchEndGrid}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${feature}-${grid.monthKey}`}
            initial={
              animateSlide
                ? { opacity: 0, x: slideDirection * 18 }
                : false
            }
            animate={{ opacity: 1, x: 0 }}
            exit={
              animateSlide
                ? { opacity: 0, x: -slideDirection * 18 }
                : undefined
            }
            transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.out }}
            className="grid grid-cols-7 gap-1 sm:gap-2 min-w-[296px]"
          >
            {WEEKDAY_LABELS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[11px] font-medium pb-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                {wd}
              </div>
            ))}
            {grid.cells.map((cell, idx) =>
              cell === null ? (
                <div key={`blank-${idx}`} aria-hidden="true" />
              ) : (
                <DayCellButton
                  key={cell}
                  date={cell}
                  index={idx}
                  totalCells={grid.cells.length}
                  feature={feature}
                  moneyDay={moneyDayMap.get(cell)}
                  goalDay={goalDayMap.get(cell)}
                  selected={selectedDate === cell}
                  isToday={cell === today}
                  isPeeking={
                    interaction.activePreview?.source === 'touch' &&
                    interaction.activePreview.date === cell
                  }
                  legendHighlight={legend.activeStatus}
                  now={now}
                  cutoffTime={cutoffTime}
                  firstUsedDate={firstUsedDate}
                  tabIndex={cell === focusableDate ? 0 : -1}
                  ringGroupId="heatmap-selected-month"
                  registerRef={registerRef}
                  onSelect={interaction.handleClickCell}
                  onMoveFocus={focusDate}
                  onHoverEnter={interaction.handleHoverEnter}
                  onHoverLeave={interaction.handleHoverLeave}
                  onFocusCell={interaction.handleFocusCell}
                  onBlurCell={interaction.handleBlurCell}
                  onTouchStartCell={interaction.handleTouchStartCell}
                />
              )
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <HeatmapLegend
        feature={feature}
        counts={legend.counts}
        activeStatus={legend.activeStatus}
        pinnedStatus={legend.pinnedStatus}
        onHoverStatus={legend.setHoveredStatus}
        onToggleStatus={legend.toggleStatus}
      />
      <CalendarTooltipPortal
        preview={interaction.activePreview}
        feature={feature}
        today={today}
        moneyDayMap={moneyDayMap}
        goalDayMap={goalDayMap}
        now={now}
        cutoffTime={cutoffTime}
        firstUsedDate={firstUsedDate}
      />
    </div>
  );
}

export function YearCalendarHeatmap({
  grid,
  feature,
  moneyDayMap,
  goalDayMap,
  selectedDate,
  today,
  now,
  cutoffTime,
  firstUsedDate,
  onSelectDate,
}: HeatmapCommonProps & { grid: YearCalendarGrid }) {
  const { level } = useMotionLevel();
  const cellRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const registerRef = (d: string, el: HTMLButtonElement | null) => {
    cellRefs.current.set(d, el);
  };
  const focusDate = (target: string) => {
    cellRefs.current.get(target)?.focus();
  };

  const allDates = useMemo(() => grid.months.flatMap((m) => m.dates), [grid.months]);
  const focusableDate =
    selectedDate && allDates.includes(selectedDate)
      ? selectedDate
      : allDates.includes(today)
        ? today
        : allDates[0];

  const animateUi = level !== 'off';
  const interaction = useCalendarInteraction(onSelectDate);
  const legend = useLegendSpotlight(
    allDates,
    feature,
    moneyDayMap,
    goalDayMap,
    now,
    cutoffTime,
    firstUsedDate
  );

  return (
    <div
      className="space-y-4"
      onTouchMove={interaction.handleTouchMoveGrid}
      onTouchEnd={interaction.handleTouchEndGrid}
      onTouchCancel={interaction.handleTouchEndGrid}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {grid.months.map((month, mIdx) => (
          <motion.div
            key={`${feature}-${month.monthKey}`}
            initial={animateUi ? { opacity: 0, y: 6 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: MOTION_DURATIONS.fast,
              delay: animateUi ? mIdx * 0.025 : 0,
              ease: MOTION_EASINGS.out,
            }}
            className="rounded-lg border p-3 space-y-2"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="text-xs font-semibold">{month.shortLabel}</div>
            <div className="grid grid-cols-7 gap-1">
              {month.cells.map((cell, idx) =>
                cell === null ? (
                  <div key={`${month.monthKey}-b-${idx}`} aria-hidden="true" />
                ) : (
                  <DayCellButton
                    key={cell}
                    date={cell}
                    index={idx}
                    totalCells={month.cells.length}
                    compact
                    feature={feature}
                    moneyDay={moneyDayMap.get(cell)}
                    goalDay={goalDayMap.get(cell)}
                    selected={selectedDate === cell}
                    isToday={cell === today}
                    isPeeking={
                      interaction.activePreview?.source === 'touch' &&
                      interaction.activePreview.date === cell
                    }
                    legendHighlight={legend.activeStatus}
                    now={now}
                    cutoffTime={cutoffTime}
                    firstUsedDate={firstUsedDate}
                    tabIndex={cell === focusableDate ? 0 : -1}
                    ringGroupId="heatmap-selected-year"
                    registerRef={registerRef}
                    onSelect={interaction.handleClickCell}
                    onMoveFocus={focusDate}
                    onHoverEnter={interaction.handleHoverEnter}
                    onHoverLeave={interaction.handleHoverLeave}
                    onFocusCell={interaction.handleFocusCell}
                    onBlurCell={interaction.handleBlurCell}
                    onTouchStartCell={interaction.handleTouchStartCell}
                  />
                )
              )}
            </div>
          </motion.div>
        ))}
      </div>
      <HeatmapLegend
        feature={feature}
        counts={legend.counts}
        activeStatus={legend.activeStatus}
        pinnedStatus={legend.pinnedStatus}
        onHoverStatus={legend.setHoveredStatus}
        onToggleStatus={legend.toggleStatus}
      />
      <CalendarTooltipPortal
        preview={interaction.activePreview}
        feature={feature}
        today={today}
        moneyDayMap={moneyDayMap}
        goalDayMap={goalDayMap}
        now={now}
        cutoffTime={cutoffTime}
        firstUsedDate={firstUsedDate}
      />
    </div>
  );
}
