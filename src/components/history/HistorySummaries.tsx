import { CalendarClock, TrendingDown, TrendingUp } from 'lucide-react';
import { Card } from '../ui/Card';
import { AnimatedMoney } from '../ui/AnimatedNumber';
import { StatusChip } from '../ui/StatusChip';
import { resolveCategoryColor } from '../../domain/contrast';
import { formatMoney } from '../../domain/currencies';
import { formatDateWithYear } from '../../domain/dates';
import type { CareerPeriodSummary } from '../../domain/history';
import type { MoneyPeriodSummary } from '../../domain/money';
import { useResolvedTheme } from '../../hooks/useTheme';

export function MoneyHistorySummaryCard({
  summary,
}: {
  summary: MoneyPeriodSummary;
}) {
  const resolvedTheme = useResolvedTheme();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 text-xs" style={{ color: 'var(--text-muted)' }}>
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
        {summary.byCurrency.length > 1 && (
          <StatusChip variant="amber">Mixed currencies shown separately</StatusChip>
        )}
      </div>

      {summary.byCurrency.map((agg) => (
        <Card key={agg.currency} className="space-y-4">
          {summary.byCurrency.length > 1 && (
            <div className="font-mono-num text-xs font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
              {agg.currency} summary
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Income</div>
              <div className="font-mono-num text-lg font-semibold mt-0.5">
                <AnimatedMoney amount={agg.income} currency={agg.currency} />
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Spent (Need + Want)</div>
              <div className="font-mono-num text-lg font-semibold mt-0.5">
                <AnimatedMoney amount={agg.spent} currency={agg.currency} />
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Net</div>
              <div
                className="font-mono-num text-lg font-semibold mt-0.5"
                style={{ color: agg.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)' }}
              >
                <AnimatedMoney amount={agg.net} currency={agg.currency} showPlusSign />
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Savings</div>
              <div className="font-mono-num text-lg font-semibold mt-0.5" style={{ color: 'var(--emerald-text)' }}>
                <AnimatedMoney amount={agg.savings} currency={agg.currency} />
              </div>
            </div>
          </div>

          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t pt-4 text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="space-y-1.5">
              <div className="font-medium">Need vs Want</div>
              {agg.spent > 0 ? (
                <>
                  <div className="flex h-2 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--track-inactive)' }}>
                    <div style={{ width: `${agg.needSharePercent}%`, backgroundColor: 'var(--accent-solid)' }} />
                    <div style={{ width: `${agg.wantSharePercent}%`, backgroundColor: 'var(--amber-solid)' }} />
                  </div>
                  <div className="flex justify-between font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                    <span>Need {agg.needSharePercent}%</span>
                    <span>Want {agg.wantSharePercent}%</span>
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--text-muted)' }}>No spending recorded</div>
              )}
            </div>

            <div className="space-y-1">
              <div className="font-medium">Best &amp; worst day</div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <TrendingUp className="h-3.5 w-3.5" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
                  Best
                </span>
                <span className="font-mono-num" style={{ color: 'var(--emerald-text)' }}>
                  {agg.bestDay
                    ? `${formatDateWithYear(agg.bestDay.date)} (${agg.bestDay.net >= 0 ? '+' : ''}${formatMoney(agg.bestDay.net, agg.currency)})`
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <TrendingDown className="h-3.5 w-3.5" style={{ color: 'var(--crimson-text)' }} aria-hidden="true" />
                  Worst
                </span>
                <span
                  className="font-mono-num"
                  style={{ color: agg.worstDay && agg.worstDay.net < 0 ? 'var(--crimson-text)' : 'var(--text-secondary)' }}
                >
                  {agg.worstDay
                    ? `${formatDateWithYear(agg.worstDay.date)} (${agg.worstDay.net >= 0 ? '+' : ''}${formatMoney(agg.worstDay.net, agg.currency)})`
                    : '—'}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="font-medium">Top category</div>
              {agg.topCategory ? (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: resolveCategoryColor(
                          agg.topCategory.categoryId,
                          resolvedTheme,
                          agg.topCategory.color
                        ),
                      }}
                      aria-hidden="true"
                    />
                    <span className="font-medium">{agg.topCategory.name}</span>
                  </span>
                  <span className="font-mono-num">
                    {formatMoney(agg.topCategory.amount, agg.currency)} ({agg.topCategory.sharePercent}%)
                  </span>
                </div>
              ) : (
                <div style={{ color: 'var(--text-muted)' }}>—</div>
              )}
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function CareerHistorySummaryCard({
  summary,
}: {
  summary: CareerPeriodSummary;
}) {
  return (
    <Card className="space-y-5">
      {summary.goalsIncluded.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span style={{ color: 'var(--text-muted)' }}>Goals in period:</span>
          {summary.goalsIncluded.map((title) => (
            <span
              key={title}
              className="rounded-md border px-2 py-0.5 font-medium"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {title}
            </span>
          ))}
        </div>
      )}

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Greens</div>
          <div className="font-mono-num text-lg font-semibold mt-0.5" style={{ color: 'var(--emerald-text)' }}>
            {summary.greens}
          </div>
        </div>
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Reds</div>
          <div className="font-mono-num text-lg font-semibold mt-0.5" style={{ color: 'var(--crimson-text)' }}>
            {summary.reds}
          </div>
        </div>
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Rest days</div>
          <div className="font-mono-num text-lg font-semibold mt-0.5" style={{ color: 'var(--heatmap-periwinkle)' }}>
            {summary.restDays}
          </div>
        </div>
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Not logged</div>
          <div className="font-mono-num text-lg font-semibold mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {summary.notLoggedDays}
          </div>
        </div>
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Avg score</div>
          <div className="font-mono-num text-lg font-semibold mt-0.5">
            {summary.averageScore !== null ? `${summary.averageScore}` : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Focused hours</div>
          <div className="font-mono-num text-lg font-semibold mt-0.5">
            {summary.totalHours}h
          </div>
        </div>
      </div>

      {/* Best day, Weakest pillar, Mode split */}
      <div
        className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t pt-4 text-xs"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="space-y-1">
          <div className="font-medium">Best day</div>
          {summary.bestDay ? (
            <div>
              <span className="font-mono-num font-semibold" style={{ color: 'var(--emerald-text)' }}>
                {summary.bestDay.score}/100
              </span>{' '}
              <span style={{ color: 'var(--text-secondary)' }}>
                on {formatDateWithYear(summary.bestDay.date)}
              </span>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {summary.bestDay.jobTitle}
              </div>
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>—</div>
          )}
        </div>

        <div className="space-y-1">
          <div className="font-medium">Weakest pillar</div>
          {summary.weakestPillar ? (
            <div>
              <div className="font-semibold">{summary.weakestPillar.name}</div>
              <div className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                Avg {summary.weakestPillar.avgValue}/{summary.weakestPillar.max} ({summary.weakestPillar.avgPercent}%)
              </div>
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>—</div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="font-medium">Activity split by mode</div>
          <div className="space-y-1">
            {summary.modeSplit.map((m) => (
              <div key={m.mode} className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-secondary)' }}>{m.label}</span>
                <span className="font-mono-num">
                  {m.hours}h ({m.sharePercent}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Activity split by skill tag */}
      {summary.skillSplit.length > 0 && (
        <div className="border-t pt-4 space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-medium">Activity split by skill tag</div>
          <div className="flex flex-wrap gap-2">
            {summary.skillSplit.map((s) => (
              <span
                key={s.skillTag}
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span className="font-medium">{s.skillTag}</span>
                <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  {s.hours}h · {s.sharePercent}%
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Goal Adjustments */}
      {summary.goalAdjustments.length > 0 && (
        <div className="border-t pt-4 space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <CalendarClock className="h-3.5 w-3.5" style={{ color: 'var(--amber-text)' }} aria-hidden="true" />
            <span>Goal adjustments</span>
          </div>
          <ul className="space-y-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {summary.goalAdjustments.map((adj, idx) => (
              <li key={`${adj.goalId}-${adj.date}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong style={{ color: 'var(--text-primary)' }}>{adj.jobTitle}:</strong>{' '}
                  {adj.type === 'deadline_extended'
                    ? `Deadline extended from ${formatDateWithYear(String(adj.previousValue))} to ${formatDateWithYear(String(adj.newValue))}`
                    : `Daily target raised from ${adj.previousValue}h to ${adj.newValue}h`}
                </span>
                <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  {formatDateWithYear(adj.date)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
