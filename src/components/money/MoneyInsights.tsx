import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Award,
  Flame,
  PiggyBank,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Sector, Tooltip } from 'recharts';
import { Card } from '../ui/Card';
import { AnimatedMoney } from '../ui/AnimatedNumber';
import { StatusChip } from '../ui/StatusChip';
import { resolveCategoryColor } from '../../domain/contrast';
import { formatMoney } from '../../domain/currencies';
import { formatDateWithYear } from '../../domain/dates';
import type { MoneyPeriodSummary } from '../../domain/money';
import { useResolvedTheme } from '../../hooks/useTheme';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS } from '../../motion/tokens';

interface MoneyInsightsProps {
  summary: MoneyPeriodSummary;
  noSpendStreak: number;
  periodLabel: string;
  periodBudgetSlot?: ReactNode;
  periodAdviceSlot?: ReactNode;
}

export function MoneyInsights({
  summary,
  noSpendStreak,
  periodLabel,
  periodBudgetSlot,
  periodAdviceSlot,
}: MoneyInsightsProps) {
  const { level } = useMotionLevel();
  const resolvedTheme = useResolvedTheme();
  const [hoveredSlice, setHoveredSlice] = useState<{
    currency: string;
    index: number;
  } | null>(null);
  const animateCharts = level !== 'off';

  if (summary.byCurrency.length === 0) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-8 flex flex-col items-center justify-center py-14 text-center space-y-2.5">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <PiggyBank
              className="h-5 w-5"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
          </div>
          <div className="text-sm font-medium">No records for {periodLabel}</div>
          <p className="text-xs max-w-sm" style={{ color: 'var(--text-muted)' }}>
            Log expenses or income on any day in this period to see cashflow trends, category splits, and spending leaks.
          </p>
        </Card>
        {(periodBudgetSlot || periodAdviceSlot) && (
          <div className="lg:col-span-4 space-y-5">
            {periodBudgetSlot}
            {periodAdviceSlot}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {summary.byCurrency.length > 1 && (
        <StatusChip variant="amber" className="py-1">
          Multiple currencies recorded in {periodLabel} — shown separately without FX conversion.
        </StatusChip>
      )}

      {summary.byCurrency.map((agg, groupIdx) => (
        <div key={agg.currency} className="space-y-5">
          {summary.byCurrency.length > 1 && (
            <h2
              className="font-mono-num text-xs font-semibold tracking-wider uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              {agg.currency} overview
            </h2>
          )}

          {/* Main 12-col Asymmetric Editorial Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Primary Column (8 cols): Cashflow Hero + Spending Breakdown */}
            <div className="lg:col-span-8 space-y-5 min-w-0">
              {/* Hero Cashflow Card */}
              <Card className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Net result · {periodLabel}
                    </div>
                    <div
                      className="font-mono-num text-3xl sm:text-4xl font-bold tracking-tight leading-none"
                      style={{
                        color:
                          agg.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)',
                      }}
                    >
                      <AnimatedMoney amount={agg.net} currency={agg.currency} showPlusSign dimCents="muted" />
                    </div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Income minus Need &amp; Want spending. Savings stays separate from loss.
                    </p>
                  </div>

                  {/* Compact Period Closure Signals */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Closed
                      <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                        {summary.daysClosed}d
                      </strong>
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      No-spend
                      <strong className="font-mono-num" style={{ color: 'var(--emerald-text)' }}>
                        {summary.noSpendDays}d
                      </strong>
                    </span>
                    {noSpendStreak > 0 && (
                      <span
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1"
                        style={{
                          backgroundColor: 'var(--emerald-soft)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--emerald-text)',
                        }}
                      >
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        <strong className="font-mono-num">{noSpendStreak}d</strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* Hairline 3-Column Cashflow Row */}
                <div
                  className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t pt-4"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="space-y-0.5">
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Income
                    </div>
                    <div className="font-mono-num text-lg font-semibold">
                      <AnimatedMoney amount={agg.income} currency={agg.currency} />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Spending (Need + Want)
                    </div>
                    <div className="font-mono-num text-lg font-semibold">
                      <AnimatedMoney amount={agg.spent} currency={agg.currency} />
                    </div>
                    {agg.spent > 0 && (
                      <div className="space-y-1">
                        <div
                          className="flex h-1.5 w-full overflow-hidden rounded-full"
                          style={{ backgroundColor: 'var(--track-inactive)' }}
                        >
                          <div
                            style={{
                              width: `${agg.needSharePercent}%`,
                              backgroundColor: 'var(--accent-solid)',
                            }}
                          />
                          <div
                            style={{
                              width: `${agg.wantSharePercent}%`,
                              backgroundColor: 'var(--amber-solid)',
                            }}
                          />
                        </div>
                        <div
                          className="flex items-center justify-between text-[11px] font-mono-num"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>Need {agg.needSharePercent}%</span>
                          <span>Want {agg.wantSharePercent}%</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Saved
                    </div>
                    <div
                      className="font-mono-num text-lg font-semibold"
                      style={{ color: 'var(--emerald-text)' }}
                    >
                      <AnimatedMoney amount={agg.savings} currency={agg.currency} />
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Protected from loss
                    </div>
                  </div>
                </div>
              </Card>

              {/* Category Breakdown Card */}
              <Card className="space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">Where money went</h3>
                  {agg.spent > 0 && (
                    <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                      {agg.categoryBreakdown.length}{' '}
                      {agg.categoryBreakdown.length === 1 ? 'category' : 'categories'}
                    </span>
                  )}
                </div>

                {agg.categoryBreakdown.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                    <div className="sm:col-span-5 relative h-[200px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={agg.categoryBreakdown}
                            dataKey="amount"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={58}
                            outerRadius={82}
                            paddingAngle={2}
                            isAnimationActive={animateCharts}
                            animationDuration={MOTION_DURATIONS.chartMs}
                            animationEasing="ease-out"
                            onMouseEnter={(_, idx) =>
                              setHoveredSlice({ currency: agg.currency, index: idx })
                            }
                            onMouseLeave={() => setHoveredSlice(null)}
                            shape={(props: {
                              cx?: number;
                              cy?: number;
                              innerRadius?: number;
                              outerRadius?: number;
                              startAngle?: number;
                              endAngle?: number;
                              fill?: string;
                              index?: number;
                            }) => {
                              const isActive =
                                animateCharts &&
                                hoveredSlice?.currency === agg.currency &&
                                hoveredSlice.index === props.index;
                              return (
                                <Sector
                                  cx={props.cx}
                                  cy={props.cy}
                                  innerRadius={props.innerRadius}
                                  outerRadius={(props.outerRadius ?? 82) + (isActive ? 5 : 0)}
                                  startAngle={props.startAngle}
                                  endAngle={props.endAngle}
                                  fill={props.fill}
                                />
                              );
                            }}
                          >
                            {agg.categoryBreakdown.map((entry, idx) => (
                              <Cell
                                key={entry.categoryId}
                                fill={resolveCategoryColor(entry.categoryId, resolvedTheme, entry.color, idx)}
                                stroke="none"
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val) => formatMoney(Number(val ?? 0), agg.currency)}
                            contentStyle={{
                              backgroundColor: 'var(--bg-elevated)',
                              borderColor: 'var(--border-strong)',
                              borderRadius: '10px',
                              fontSize: '12px',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>

                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                        {(() => {
                          const activeItem =
                            hoveredSlice?.currency === agg.currency
                              ? agg.categoryBreakdown[hoveredSlice.index]
                              : null;
                          return (
                            <>
                              <span
                                className="max-w-[96px] truncate text-[10px] font-medium"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {activeItem ? activeItem.name : 'Total spent'}
                              </span>
                              <span className="font-mono-num text-xs font-semibold mt-0.5">
                                <AnimatedMoney
                                  amount={activeItem ? activeItem.amount : agg.spent}
                                  currency={agg.currency}
                                />
                              </span>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    <ul className="sm:col-span-7 space-y-3 text-xs">
                      {agg.categoryBreakdown.slice(0, 6).map((item, idx) => {
                        const swatchColor = resolveCategoryColor(
                          item.categoryId,
                          resolvedTheme,
                          item.color,
                          idx
                        );
                        return (
                        <li key={item.categoryId} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: swatchColor }}
                                aria-hidden="true"
                              />
                              <span className="font-medium truncate">{item.name}</span>
                              <span
                                className="text-[11px] shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                ({item.count})
                              </span>
                            </span>
                            <span className="font-mono-num shrink-0 font-medium">
                              {formatMoney(item.amount, agg.currency)}{' '}
                              <span style={{ color: 'var(--text-muted)' }}>
                                · {item.sharePercent}%
                              </span>
                            </span>
                          </div>
                          <div
                            className="h-1.5 w-full overflow-hidden rounded-full"
                            style={{ backgroundColor: 'var(--track-inactive)' }}
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(item.sharePercent, 2)}%`,
                                backgroundColor: swatchColor,
                              }}
                            />
                          </div>
                        </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
                    No category expenses recorded in this period yet.
                  </p>
                )}
              </Card>
            </div>

            {/* Secondary Rail (4 cols): Period Budget + Highlights + Leak Watch + Period Coach */}
            <div className="lg:col-span-4 space-y-5 min-w-0">
              {groupIdx === 0 && periodBudgetSlot}

              {/* Period Highlights */}
              <Card className="space-y-3.5">
                <h3 className="text-sm font-semibold">Period highlights</h3>

                <div
                  className="divide-y text-xs"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5">
                    <span
                      className="inline-flex items-center gap-1.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <TrendingUp
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--emerald-text)' }}
                        aria-hidden="true"
                      />
                      Best day
                    </span>
                    {agg.bestDay ? (
                      <div className="text-right font-mono-num">
                        <div className="font-semibold" style={{ color: 'var(--emerald-text)' }}>
                          {agg.bestDay.net >= 0 ? '+' : ''}
                          {formatMoney(agg.bestDay.net, agg.currency)}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {formatDateWithYear(agg.bestDay.date)}
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <span
                      className="inline-flex items-center gap-1.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <TrendingDown
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--crimson-text)' }}
                        aria-hidden="true"
                      />
                      Worst day
                    </span>
                    {agg.worstDay ? (
                      <div className="text-right font-mono-num">
                        <div
                          className="font-semibold"
                          style={{
                            color:
                              agg.worstDay.net >= 0
                                ? 'var(--emerald-text)'
                                : 'var(--crimson-text)',
                          }}
                        >
                          {agg.worstDay.net >= 0 ? '+' : ''}
                          {formatMoney(agg.worstDay.net, agg.currency)}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {formatDateWithYear(agg.worstDay.date)}
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5">
                    <span
                      className="inline-flex items-center gap-1.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Award
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--accent-text)' }}
                        aria-hidden="true"
                      />
                      Top category
                    </span>
                    {agg.topCategory ? (
                      <div className="text-right">
                        <div className="font-medium">{agg.topCategory.name}</div>
                        <div
                          className="font-mono-num text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {formatMoney(agg.topCategory.amount, agg.currency)} ({agg.topCategory.sharePercent}%)
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </div>
                </div>
              </Card>

              {/* Money Leaks Watch */}
              <Card className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className="h-4 w-4"
                      style={{
                        color:
                          agg.moneyLeaks.length > 0
                            ? 'var(--amber-text)'
                            : 'var(--text-muted)',
                      }}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold">Leak watch</h3>
                  </div>
                  <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {agg.moneyLeaks.length} found
                  </span>
                </div>

                {agg.moneyLeaks.length > 0 ? (
                  <ul className="space-y-2">
                    {agg.moneyLeaks.map((leak) => (
                      <li
                        key={`${leak.weekKey}-${leak.categoryId}`}
                        className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                        style={{
                          backgroundColor: 'var(--amber-soft)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{leak.name}</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {leak.count} small entries · {leak.weekKey}
                          </div>
                        </div>
                        <span
                          className="font-mono-num font-semibold shrink-0"
                          style={{ color: 'var(--amber-text)' }}
                        >
                          {formatMoney(leak.totalAmount, agg.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    No repeated small-expense leaks (3+ small entries in one category per week) detected in {periodLabel}.
                  </p>
                )}
              </Card>

              {/* Period Coach Note tucked cleanly in the right rail */}
              {groupIdx === 0 && periodAdviceSlot}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
