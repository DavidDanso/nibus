import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui/Card';
import { formatMoney } from '../../domain/currencies';
import { SCORING_CONFIG } from '../../domain/scoring';
import type {
  CareerDailyChartPoint,
  CareerMonthlyChartPoint,
  MoneyDailyChartPoint,
  MoneyMonthlyChartPoint,
} from '../../domain/history';
import type { CategoryAggregate } from '../../domain/money';
import type { CurrencyCode, GoalDay } from '../../domain/types';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-subtle)',
  borderRadius: '8px',
  fontSize: '12px',
  color: 'var(--text-primary)',
};

export function MoneyDayCategoryChart({
  categories,
  currency,
}: {
  categories: readonly CategoryAggregate[];
  currency: CurrencyCode;
}) {
  const reduced = usePrefersReducedMotion();
  if (categories.length === 0) return null;

  const top = categories[0];

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Category breakdown</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {categories.length} {categories.length === 1 ? 'category' : 'categories'} logged; top was{' '}
          {top.name} at {formatMoney(top.amount, currency)} ({top.sharePercent}%).
        </p>
      </div>
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...categories]} layout="vertical" margin={{ left: 16, right: 16, top: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
            <XAxis
              type="number"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={96}
              tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
            />
            <Tooltip
              formatter={(v) => formatMoney(Number(v ?? 0), currency)}
              contentStyle={TOOLTIP_STYLE}
            />
            <Bar dataKey="amount" radius={[0, 4, 4, 0]} isAnimationActive={!reduced}>
              {categories.map((entry) => (
                <Cell key={entry.categoryId} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function MoneyNetBarChart({
  data,
  currency,
  title,
  summaryText,
}: {
  data: readonly (MoneyDailyChartPoint | MoneyMonthlyChartPoint)[];
  currency: CurrencyCode;
  title: string;
  summaryText: string;
}) {
  const reduced = usePrefersReducedMotion();

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {summaryText}
        </p>
      </div>
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...data]} margin={{ left: 8, right: 8, top: 8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              width={56}
            />
            <ReferenceLine y={0} stroke="var(--border-strong)" />
            <Tooltip
              formatter={(v) => {
                const n = Number(v ?? 0);
                return [`${n > 0 ? '+' : ''}${formatMoney(n, currency)}`, 'Net'];
              }}
              contentStyle={TOOLTIP_STYLE}
            />
            <Bar dataKey="net" radius={[4, 4, 0, 0]} isAnimationActive={!reduced}>
              {data.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.net >= 0 ? 'var(--emerald-solid)' : 'var(--crimson-solid)'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function CareerDayPillarsChart({ day }: { day: GoalDay }) {
  const reduced = usePrefersReducedMotion();
  if (day.result === 'rest') return null;

  const data = [
    { name: 'Execution', score: day.breakdown.execution, max: SCORING_CONFIG.pillarMax.execution },
    { name: 'Skill Depth', score: day.breakdown.skillDepth, max: SCORING_CONFIG.pillarMax.skillDepth },
    { name: 'Pipeline', score: day.breakdown.pipeline, max: SCORING_CONFIG.pillarMax.pipeline },
    { name: 'Specificity', score: day.breakdown.specificity, max: SCORING_CONFIG.pillarMax.specificity },
  ];

  const barColor =
    day.result === 'green' ? 'var(--emerald-solid)' : 'var(--crimson-solid)';

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Four pillars vs maximums</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          Total score {day.score}/100: Execution {day.breakdown.execution}/40, Skill Depth{' '}
          {day.breakdown.skillDepth}/25, Pipeline {day.breakdown.pipeline}/20, Specificity{' '}
          {day.breakdown.specificity}/15.
        </p>
      </div>
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: 4, right: 12, top: 8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
            />
            <YAxis
              domain={[0, 40]}
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              width={36}
            />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar
              dataKey="max"
              name="Max possible"
              fill="var(--bg-subtle)"
              radius={[4, 4, 0, 0]}
              isAnimationActive={!reduced}
            />
            <Bar
              dataKey="score"
              name="Earned"
              fill={barColor}
              radius={[4, 4, 0, 0]}
              isAnimationActive={!reduced}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function CareerDailyScoreLineChart({
  data,
  summaryText,
}: {
  data: readonly CareerDailyChartPoint[];
  summaryText: string;
}) {
  const reduced = usePrefersReducedMotion();

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Daily career score</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {summaryText}
        </p>
      </div>
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={[...data]} margin={{ left: 4, right: 16, top: 10, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              width={36}
            />
            <ReferenceLine
              y={SCORING_CONFIG.greenThreshold}
              stroke="var(--emerald-solid)"
              strokeDasharray="4 4"
              label={{
                value: '75 green',
                position: 'insideTopRight',
                fill: 'var(--emerald-text)',
                fontSize: 11,
              }}
            />
            <Tooltip
              formatter={(v) => (v === null || v === undefined ? ['—', 'Score'] : [`${v} / 100`, 'Score'])}
              contentStyle={TOOLTIP_STYLE}
            />
            <Line
              type="monotone"
              dataKey="score"
              stroke="var(--accent-solid)"
              strokeWidth={2}
              connectNulls
              dot={{ r: 3.5, fill: 'var(--accent-solid)' }}
              activeDot={{ r: 5 }}
              isAnimationActive={!reduced}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function CareerMonthlyAvgChart({
  data,
  summaryText,
}: {
  data: readonly CareerMonthlyChartPoint[];
  summaryText: string;
}) {
  const reduced = usePrefersReducedMotion();

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Monthly average score</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {summaryText}
        </p>
      </div>
      <div className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...data]} margin={{ left: 4, right: 12, top: 10, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              width={36}
            />
            <ReferenceLine
              y={SCORING_CONFIG.greenThreshold}
              stroke="var(--emerald-solid)"
              strokeDasharray="4 4"
            />
            <Tooltip
              formatter={(v) =>
                v === null || v === undefined ? ['—', 'Avg score'] : [`${v} / 100`, 'Avg score']
              }
              contentStyle={TOOLTIP_STYLE}
            />
            <Bar dataKey="avgScore" radius={[4, 4, 0, 0]} isAnimationActive={!reduced}>
              {data.map((entry) => (
                <Cell
                  key={entry.monthKey}
                  fill={
                    entry.avgScore === null
                      ? 'var(--bg-subtle)'
                      : entry.avgScore >= SCORING_CONFIG.greenThreshold
                        ? 'var(--emerald-solid)'
                        : 'var(--crimson-solid)'
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
