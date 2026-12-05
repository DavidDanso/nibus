import { useState } from 'react';
import { AlertTriangle, PiggyBank, TrendingDown, TrendingUp } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Sector, Tooltip } from 'recharts';
import { Card } from '../ui/Card';
import { AnimatedMoney } from '../ui/AnimatedNumber';
import { formatMoney } from '../../domain/currencies';
import { formatDateWithYear } from '../../domain/dates';
import type { MoneyPeriodSummary } from '../../domain/money';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS } from '../../motion/tokens';

interface MoneyInsightsProps {
  summary: MoneyPeriodSummary;
  noSpendStreak: number;
  periodLabel: string;
}

export function MoneyInsights({
  summary,
  noSpendStreak,
  periodLabel,
}: MoneyInsightsProps) {
  const { level } = useMotionLevel();
  const [hoveredSlice, setHoveredSlice] = useState<{
    currency: string;
    index: number;
  } | null>(null);
  const animateCharts = level !== 'off';
  if (summary.byCurrency.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-12 text-center">
        <PiggyBank className="h-8 w-8 mb-3" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          No money entries recorded for {periodLabel} yet.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Period-wide closure stats */}
      <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-muted)' }}>
        <span
          className="rounded-md border px-2.5 py-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          Days closed:{' '}
          <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
            {summary.daysClosed}
          </strong>
        </span>
        <span
          className="rounded-md border px-2.5 py-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          No-spend days:{' '}
          <strong className="font-mono-num" style={{ color: 'var(--emerald-text)' }}>
            {summary.noSpendDays}
          </strong>
        </span>
        <span
          className="rounded-md border px-2.5 py-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          Current no-spend streak:{' '}
          <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
            {noSpendStreak}d
          </strong>
        </span>
        {summary.byCurrency.length > 1 && (
          <span
            className="rounded-md border px-2.5 py-1"
            style={{
              backgroundColor: 'var(--amber-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--amber-text)',
            }}
          >
            Mixed currencies shown separately (no FX conversion)
          </span>
        )}
      </div>

      {summary.byCurrency.map((agg) => (
        <div key={agg.currency} className="space-y-4">
          {summary.byCurrency.length > 1 && (
            <h2 className="font-mono-num text-sm font-semibold tracking-wide uppercase" style={{ color: 'var(--text-muted)' }}>
              {agg.currency} totals
            </h2>
          )}

          {/* Core KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card interactive className="space-y-1">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Income</div>
              <div className="font-mono-num text-xl font-semibold">
                <AnimatedMoney amount={agg.income} currency={agg.currency} />
              </div>
            </Card>
            <Card interactive className="space-y-1">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Spent (Need + Want)</div>
              <div className="font-mono-num text-xl font-semibold">
                <AnimatedMoney amount={agg.spent} currency={agg.currency} />
              </div>
            </Card>
            <Card interactive className="space-y-1">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Net result</div>
              <div
                className="font-mono-num text-xl font-semibold"
                style={{
                  color: agg.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)',
                }}
              >
                <AnimatedMoney amount={agg.net} currency={agg.currency} showPlusSign />
              </div>
            </Card>
            <Card interactive className="space-y-1">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Savings</div>
              <div
                className="font-mono-num text-xl font-semibold"
                style={{ color: 'var(--emerald-text)' }}
              >
                <AnimatedMoney amount={agg.savings} currency={agg.currency} />
              </div>
            </Card>
          </div>

          {/* Secondary Highlights: Need vs Want, Best/Worst, Top Category */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="space-y-3">
              <div className="text-sm font-semibold">Need vs Want</div>
              {agg.spent > 0 ? (
                <>
                  <div className="flex h-2.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-subtle)' }}>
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
                  <div className="flex justify-between text-xs">
                    <span>
                      Need:{' '}
                      <strong className="font-mono-num">
                        {agg.needSharePercent}% ({formatMoney(agg.needSpent, agg.currency)})
                      </strong>
                    </span>
                    <span>
                      Want:{' '}
                      <strong className="font-mono-num">
                        {agg.wantSharePercent}% ({formatMoney(agg.wantSpent, agg.currency)})
                      </strong>
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No Need or Want spending in this period.
                </p>
              )}
            </Card>

            <Card className="space-y-2.5">
              <div className="text-sm font-semibold">Best &amp; worst closed day</div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                    <TrendingUp className="h-3.5 w-3.5" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
                    Best day
                  </span>
                  {agg.bestDay ? (
                    <span className="font-mono-num font-medium" style={{ color: 'var(--emerald-text)' }}>
                      {formatDateWithYear(agg.bestDay.date)} ({agg.bestDay.net >= 0 ? '+' : ''}
                      {formatMoney(agg.bestDay.net, agg.currency)})
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                    <TrendingDown className="h-3.5 w-3.5" style={{ color: 'var(--crimson-text)' }} aria-hidden="true" />
                    Worst day
                  </span>
                  {agg.worstDay ? (
                    <span
                      className="font-mono-num font-medium"
                      style={{
                        color:
                          agg.worstDay.net >= 0
                            ? 'var(--emerald-text)'
                            : 'var(--crimson-text)',
                      }}
                    >
                      {formatDateWithYear(agg.worstDay.date)} ({agg.worstDay.net >= 0 ? '+' : ''}
                      {formatMoney(agg.worstDay.net, agg.currency)})
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                  )}
                </div>
              </div>
            </Card>

            <Card className="space-y-2">
              <div className="text-sm font-semibold">Top category</div>
              {agg.topCategory ? (
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: agg.topCategory.color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium">{agg.topCategory.name}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-num text-sm font-semibold">
                      {formatMoney(agg.topCategory.amount, agg.currency)}
                    </div>
                    <div className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                      {agg.topCategory.sharePercent}% · {agg.topCategory.count} entries
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No category spending yet.
                </p>
              )}
            </Card>
          </div>

          {/* Category Donut + Money Leaks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="space-y-4">
              <div className="text-sm font-semibold">Spending by category</div>
              {agg.categoryBreakdown.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="relative h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={agg.categoryBreakdown}
                          dataKey="amount"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={80}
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
                                outerRadius={(props.outerRadius ?? 80) + (isActive ? 6 : 0)}
                                startAngle={props.startAngle}
                                endAngle={props.endAngle}
                                fill={props.fill}
                              />
                            );
                          }}
                        >
                          {agg.categoryBreakdown.map((entry) => (
                            <Cell key={entry.categoryId} fill={entry.color} stroke="none" />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) =>
                            formatMoney(Number(val ?? 0), agg.currency)
                          }
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>

                    {/* Donut center total / hovered slice amount with NumberFlow */}
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                      {(() => {
                        const activeItem =
                          hoveredSlice?.currency === agg.currency
                            ? agg.categoryBreakdown[hoveredSlice.index]
                            : null;
                        return (
                          <>
                            <span
                              className="max-w-[92px] truncate text-[10px] font-medium"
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

                  <ul className="space-y-2 text-xs">
                    {agg.categoryBreakdown.slice(0, 6).map((item) => (
                      <li key={item.categoryId} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="font-mono-num shrink-0 font-medium">
                          {formatMoney(item.amount, agg.currency)} ({item.sharePercent}%)
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Log expenses to see your category distribution.
                </p>
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" style={{ color: 'var(--amber-text)' }} aria-hidden="true" />
                <div className="text-sm font-semibold">Money leaks</div>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                3 or more small expenses in the same category within a single week.
              </p>
              {agg.moneyLeaks.length > 0 ? (
                <ul className="space-y-2">
                  {agg.moneyLeaks.map((leak) => (
                    <li
                      key={`${leak.weekKey}-${leak.categoryId}`}
                      className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                      style={{
                        backgroundColor: 'var(--amber-soft)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div>
                        <span className="font-semibold">{leak.name}</span>
                        <span className="ml-2" style={{ color: 'var(--text-secondary)' }}>
                          {leak.count} small expenses ({leak.weekKey})
                        </span>
                      </div>
                      <span className="font-mono-num font-semibold" style={{ color: 'var(--amber-text)' }}>
                        {formatMoney(leak.totalAmount, agg.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div
                  className="rounded-lg border px-3.5 py-4 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  No repeated small spending leaks detected in {periodLabel}.
                </div>
              )}
            </Card>
          </div>
        </div>
      ))}
    </div>
  );
}
