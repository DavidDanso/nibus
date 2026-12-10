import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Circle, Minus, Moon, ShieldCheck, X } from 'lucide-react';
import { formatMoney } from '../../domain/currencies';
import { addDays, formatDateWithYear } from '../../domain/dates';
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

interface HeatmapCommonProps {
  feature: HistoryFeature;
  moneyDayMap: Map<string, MoneyDay>;
  goalDayMap: Map<string, GoalDay>;
  selectedDate: string | null;
  today: string;
  now?: Date;
  cutoffTime?: string;
  onSelectDate: (date: string) => void;
  slideDirection?: -1 | 0 | 1;
}

function getMoneyCellVisual(status: MoneyHeatmapStatus) {
  switch (status) {
    case 'profit':
      return {
        label: 'Profit',
        bg: 'var(--emerald-soft)',
        border: 'var(--emerald-solid)',
        color: 'var(--emerald-text)',
        icon: Check,
      };
    case 'loss':
      return {
        label: 'Loss',
        bg: 'var(--crimson-soft)',
        border: 'var(--crimson-solid)',
        color: 'var(--crimson-text)',
        icon: Minus,
      };
    case 'no-spend':
      return {
        label: 'No-spend',
        bg: 'color-mix(in srgb, var(--heatmap-sky) 16%, var(--bg-surface))',
        border: 'var(--heatmap-sky)',
        color: 'var(--heatmap-sky)',
        icon: ShieldCheck,
      };
    case 'open':
      return {
        label: 'Open',
        bg: 'var(--track-inactive)',
        border: 'var(--border-strong)',
        color: 'var(--text-secondary)',
        icon: Circle,
        dashed: true,
      };
    case 'none':
    default:
      return {
        label: 'No data',
        bg: 'var(--bg-canvas)',
        border: 'var(--border-subtle)',
        color: 'var(--text-muted)',
        icon: null,
      };
  }
}

function getCareerCellVisual(status: CareerHeatmapStatus) {
  switch (status) {
    case 'emerald':
      return {
        label: 'Emerald',
        bg: 'var(--emerald-soft)',
        border: 'var(--emerald-solid)',
        color: 'var(--emerald-text)',
        icon: Check,
      };
    case 'crimson':
      return {
        label: 'Crimson',
        bg: 'var(--crimson-soft)',
        border: 'var(--crimson-solid)',
        color: 'var(--crimson-text)',
        icon: X,
      };
    case 'rest':
      return {
        label: 'Rest token',
        bg: 'color-mix(in srgb, var(--heatmap-periwinkle) 16%, var(--bg-surface))',
        border: 'var(--heatmap-periwinkle)',
        color: 'var(--heatmap-periwinkle)',
        icon: Moon,
      };
    case 'open':
      return {
        label: 'Open',
        bg: 'var(--bg-surface)',
        border: 'var(--accent-solid)',
        color: 'var(--accent-text)',
        icon: Circle,
        dashed: true,
      };
    case 'unlogged':
    default:
      return {
        label: 'Not logged',
        bg: 'var(--track-inactive)',
        border: 'var(--border-strong)',
        color: 'var(--text-muted)',
        icon: Minus,
      };
  }
}

function getTooltipMetric(
  feature: HistoryFeature,
  moneyDay?: MoneyDay,
  goalDay?: GoalDay,
  careerStatus?: CareerHeatmapStatus
): string {
  if (feature === 'money') {
    if (!moneyDay) return 'No entries';
    if (moneyDay.isNoSpend) return 'Zero spend';
    const totals = computeDayTotals(moneyDay);
    if (!moneyDay.closed && totals.entryCount === 0) return 'Open';
    return `${totals.net > 0 ? '+' : ''}${formatMoney(totals.net, moneyDay.currency)}`;
  }
  if (!goalDay) return careerStatus === 'open' ? 'Open today' : 'Not logged';
  if (goalDay.result === 'rest') return 'Streak intact';
  return `${goalDay.score} / 100`;
}

export function HeatmapLegend({ feature }: { feature: HistoryFeature }) {
  const items =
    feature === 'money'
      ? [
          { label: 'Profit', visual: getMoneyCellVisual('profit') },
          { label: 'Loss', visual: getMoneyCellVisual('loss') },
          { label: 'No-spend', visual: getMoneyCellVisual('no-spend') },
          { label: 'Open', visual: getMoneyCellVisual('open') },
          { label: 'No data', visual: getMoneyCellVisual('none') },
        ]
      : [
          { label: 'Emerald (75+)', visual: getCareerCellVisual('emerald') },
          { label: 'Crimson (<75)', visual: getCareerCellVisual('crimson') },
          { label: 'Rest token', visual: getCareerCellVisual('rest') },
          { label: 'Not logged', visual: getCareerCellVisual('unlogged') },
          { label: 'Open', visual: getCareerCellVisual('open') },
        ];

  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs"
      aria-label="Heatmap status legend"
    >
      {items.map((item) => {
        const Icon = item.visual.icon;
        return (
          <span
            key={item.label}
            className="inline-flex items-center gap-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-[5px] border"
              style={{
                backgroundColor: item.visual.bg,
                borderColor: item.visual.border,
                borderStyle: 'dashed' in item.visual && item.visual.dashed ? 'dashed' : 'solid',
                color: item.visual.color,
              }}
              aria-hidden="true"
            >
              {Icon ? <Icon className="h-3 w-3" /> : <span className="h-1 w-1 rounded-full bg-current opacity-60" />}
            </span>
            <span>{item.label}</span>
          </span>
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
  now?: Date;
  cutoffTime?: string;
  tabIndex: number;
  ringGroupId: string;
  registerRef: (date: string, el: HTMLButtonElement | null) => void;
  onSelect: (date: string) => void;
  onMoveFocus: (targetDate: string) => void;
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
  now,
  cutoffTime,
  tabIndex,
  ringGroupId,
  registerRef,
  onSelect,
  onMoveFocus,
}: DayCellButtonProps) {
  const { level } = useMotionLevel();
  const [hovered, setHovered] = useState(false);

  const careerStatus = mapCareerHeatmapStatus(goalDay, { date, now, cutoffTime });
  const visual =
    feature === 'money'
      ? getMoneyCellVisual(mapMoneyHeatmapStatus(moneyDay))
      : getCareerCellVisual(careerStatus);
  const ariaLabel =
    feature === 'money'
      ? buildMoneyCellAriaLabel(date, moneyDay)
      : buildCareerCellAriaLabel(date, goalDay, { now, cutoffTime });
  const metric = getTooltipMetric(feature, moneyDay, goalDay, careerStatus);
  const Icon = visual.icon;
  const dayNum = Number(date.slice(8));
  const isDemo =
    import.meta.env.DEV &&
    (feature === 'money' ? moneyDay?.demo === true : goalDay?.demo === true);

  const animateUi = level !== 'off';
  // Total wave-in completes within ~350 ms
  const waveDelay =
    animateUi && !compact
      ? (index / Math.max(1, totalCells)) * (MOTION_DURATIONS.heatmapWaveTotal - 0.14)
      : 0;

  return (
    <motion.button
      ref={(el) => registerRef(date, el)}
      type="button"
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      aria-pressed={selected}
      onClick={() => onSelect(date)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      initial={animateUi && !compact ? { opacity: 0, scale: 0.92 } : false}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={animateUi ? { scale: 1.08, zIndex: 20 } : undefined}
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
      className={`compact-target relative flex flex-col items-center justify-center rounded-[var(--radius-tile)] border transition-colors ${
        compact ? 'h-7 w-full text-[10px]' : 'min-h-[52px] sm:min-h-[58px] p-1.5 text-xs'
      }`}
      style={{
        backgroundColor: visual.bg,
        borderColor: isToday ? 'var(--text-primary)' : visual.border,
        borderWidth: '1px',
        borderStyle: 'dashed' in visual && visual.dashed && !selected ? 'dashed' : 'solid',
        color: visual.color,
        zIndex: hovered ? 25 : selected ? 10 : undefined,
      }}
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

      <span
        className={`font-mono-num leading-none ${compact ? 'text-[10px]' : 'text-[11px] font-medium'}`}
        style={{ color: selected ? 'var(--text-primary)' : undefined }}
      >
        {dayNum}
      </span>

      {!compact && (
        <span className="mt-1 flex items-center justify-center" aria-hidden="true">
          {Icon ? (
            <Icon className="h-3.5 w-3.5" />
          ) : (
            <span className="h-1 w-1 rounded-full bg-current opacity-40" />
          )}
        </span>
      )}

      {compact && Icon && (
        <Icon className="h-2.5 w-2.5 mt-0.5 opacity-85" aria-hidden="true" />
      )}

      {isDemo && !compact && (
        <span
          className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: 'var(--amber-solid)' }}
          title="Demo data"
          aria-hidden="true"
        />
      )}

      {/* Crisp hover tooltip card (date, status, key number) */}
      {hovered && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left text-[11px]"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <span className="block font-medium">{formatDateWithYear(date)}</span>
          <span className="mt-0.5 flex items-center gap-1.5 font-mono-num" style={{ color: visual.color }}>
            <span>{visual.label}</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span style={{ color: 'var(--text-primary)' }}>{metric}</span>
          </span>
        </span>
      )}
    </motion.button>
  );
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

  return (
    <div className="space-y-3">
      <div
        tabIndex={0}
        role="region"
        aria-label={`${feature === 'money' ? 'Money' : 'Career'} week calendar heatmap`}
        className="overflow-x-auto overscroll-x-contain p-1 -m-1"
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
              now={now}
              cutoffTime={cutoffTime}
              tabIndex={d === focusableDate ? 0 : -1}
              ringGroupId="heatmap-selected-week"
              registerRef={registerRef}
              onSelect={onSelectDate}
              onMoveFocus={focusDate}
            />
          ))}
        </div>
      </div>
      <HeatmapLegend feature={feature} />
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

  return (
    <div className="space-y-3">
      <div
        tabIndex={0}
        role="region"
        aria-label={`${feature === 'money' ? 'Money' : 'Career'} month calendar heatmap`}
        className="overflow-x-auto overscroll-x-contain p-1 -m-1"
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
                  now={now}
                  cutoffTime={cutoffTime}
                  tabIndex={cell === focusableDate ? 0 : -1}
                  ringGroupId="heatmap-selected-month"
                  registerRef={registerRef}
                  onSelect={onSelectDate}
                  onMoveFocus={focusDate}
                />
              )
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <HeatmapLegend feature={feature} />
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

  const allDates = grid.months.flatMap((m) => m.dates);
  const focusableDate =
    selectedDate && allDates.includes(selectedDate)
      ? selectedDate
      : allDates.includes(today)
        ? today
        : allDates[0];

  const animateUi = level !== 'off';

  return (
    <div className="space-y-4">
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
                    now={now}
                    cutoffTime={cutoffTime}
                    tabIndex={cell === focusableDate ? 0 : -1}
                    ringGroupId="heatmap-selected-year"
                    registerRef={registerRef}
                    onSelect={onSelectDate}
                    onMoveFocus={focusDate}
                  />
                )
              )}
            </div>
          </motion.div>
        ))}
      </div>
      <HeatmapLegend feature={feature} />
    </div>
  );
}
