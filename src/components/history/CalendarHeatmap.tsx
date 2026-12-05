import { useRef } from 'react';
import { Check, Circle, Minus, Moon, ShieldCheck } from 'lucide-react';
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
import { addDays } from '../../domain/dates';
import type { GoalDay, MoneyDay } from '../../domain/types';

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface HeatmapCommonProps {
  feature: HistoryFeature;
  moneyDayMap: Map<string, MoneyDay>;
  goalDayMap: Map<string, GoalDay>;
  selectedDate: string | null;
  today: string;
  onSelectDate: (date: string) => void;
}

function getMoneyCellVisual(status: MoneyHeatmapStatus) {
  switch (status) {
    case 'profit':
      return {
        bg: 'var(--emerald-soft)',
        border: 'var(--emerald-solid)',
        color: 'var(--emerald-text)',
        icon: Check,
      };
    case 'loss':
      return {
        bg: 'var(--crimson-soft)',
        border: 'var(--crimson-solid)',
        color: 'var(--crimson-text)',
        icon: Minus,
      };
    case 'no-spend':
      return {
        bg: 'var(--accent-soft)',
        border: 'var(--accent-solid)',
        color: 'var(--accent-text)',
        icon: ShieldCheck,
      };
    case 'open':
      return {
        bg: 'var(--bg-subtle)',
        border: 'var(--border-strong)',
        color: 'var(--text-secondary)',
        icon: Circle,
        dashed: true,
      };
    case 'none':
    default:
      return {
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
        bg: 'var(--emerald-soft)',
        border: 'var(--emerald-solid)',
        color: 'var(--emerald-text)',
        icon: Check,
      };
    case 'crimson':
      return {
        bg: 'var(--crimson-soft)',
        border: 'var(--crimson-solid)',
        color: 'var(--crimson-text)',
        icon: Minus,
      };
    case 'rest':
      return {
        bg: 'var(--amber-soft)',
        border: 'var(--amber-solid)',
        color: 'var(--amber-text)',
        icon: Moon,
      };
    case 'unlogged':
    default:
      return {
        bg: 'var(--bg-canvas)',
        border: 'var(--border-subtle)',
        color: 'var(--text-muted)',
        icon: null,
      };
  }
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
  compact?: boolean;
  feature: HistoryFeature;
  moneyDay?: MoneyDay;
  goalDay?: GoalDay;
  selected: boolean;
  isToday: boolean;
  tabIndex: number;
  registerRef: (date: string, el: HTMLButtonElement | null) => void;
  onSelect: (date: string) => void;
  onMoveFocus: (targetDate: string) => void;
}

function DayCellButton({
  date,
  compact = false,
  feature,
  moneyDay,
  goalDay,
  selected,
  isToday,
  tabIndex,
  registerRef,
  onSelect,
  onMoveFocus,
}: DayCellButtonProps) {
  const visual =
    feature === 'money'
      ? getMoneyCellVisual(mapMoneyHeatmapStatus(moneyDay))
      : getCareerCellVisual(mapCareerHeatmapStatus(goalDay));
  const ariaLabel =
    feature === 'money'
      ? buildMoneyCellAriaLabel(date, moneyDay)
      : buildCareerCellAriaLabel(date, goalDay);
  const Icon = visual.icon;
  const dayNum = Number(date.slice(8));
  const isDemo =
    import.meta.env.DEV &&
    (feature === 'money' ? moneyDay?.demo === true : goalDay?.demo === true);

  return (
    <button
      ref={(el) => registerRef(date, el)}
      type="button"
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      aria-pressed={selected}
      onClick={() => onSelect(date)}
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
      className={`relative flex flex-col items-center justify-center rounded-lg border transition-colors ${
        compact ? 'h-7 w-full text-[10px]' : 'min-h-[52px] sm:min-h-[58px] p-1.5 text-xs'
      }`}
      style={{
        backgroundColor: visual.bg,
        borderColor: selected
          ? 'var(--focus-ring)'
          : isToday
            ? 'var(--text-primary)'
            : visual.border,
        borderWidth: selected ? '2px' : '1px',
        borderStyle: 'dashed' in visual && visual.dashed && !selected ? 'dashed' : 'solid',
        color: visual.color,
      }}
    >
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
    </button>
  );
}

export function WeekHeatmapStrip({
  dates,
  feature,
  moneyDayMap,
  goalDayMap,
  selectedDate,
  today,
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
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {WEEKDAY_LABELS.map((wd) => (
          <div
            key={wd}
            className="text-center text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {wd}
          </div>
        ))}
        {dates.map((d) => (
          <DayCellButton
            key={d}
            date={d}
            feature={feature}
            moneyDay={moneyDayMap.get(d)}
            goalDay={goalDayMap.get(d)}
            selected={selectedDate === d}
            isToday={d === today}
            tabIndex={d === focusableDate ? 0 : -1}
            registerRef={registerRef}
            onSelect={onSelectDate}
            onMoveFocus={focusDate}
          />
        ))}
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
  onSelectDate,
}: HeatmapCommonProps & { grid: MonthCalendarGrid }) {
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

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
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
              feature={feature}
              moneyDay={moneyDayMap.get(cell)}
              goalDay={goalDayMap.get(cell)}
              selected={selectedDate === cell}
              isToday={cell === today}
              tabIndex={cell === focusableDate ? 0 : -1}
              registerRef={registerRef}
              onSelect={onSelectDate}
              onMoveFocus={focusDate}
            />
          )
        )}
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
  onSelectDate,
}: HeatmapCommonProps & { grid: YearCalendarGrid }) {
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

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {grid.months.map((month) => (
          <div
            key={month.monthKey}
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
                    compact
                    feature={feature}
                    moneyDay={moneyDayMap.get(cell)}
                    goalDay={goalDayMap.get(cell)}
                    selected={selectedDate === cell}
                    isToday={cell === today}
                    tabIndex={cell === focusableDate ? 0 : -1}
                    registerRef={registerRef}
                    onSelect={onSelectDate}
                    onMoveFocus={focusDate}
                  />
                )
              )}
            </div>
          </div>
        ))}
      </div>
      <HeatmapLegend feature={feature} />
    </div>
  );
}
