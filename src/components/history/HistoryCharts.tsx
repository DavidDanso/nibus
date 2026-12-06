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
import { resolveCategoryColor } from '../../domain/contrast';
import { formatMoney } from '../../domain/currencies';
import { SCORING_CONFIG } from '../../domain/scoring';
import { useResolvedTheme } from '../../hooks/useTheme';
import type {
  CareerDailyChartPoint,
  CareerMonthlyChartPoint,
  MoneyDailyChartPoint,
  MoneyMonthlyChartPoint,
} from '../../domain/history';
import type { CategoryAggregate } from '../../domain/money';
import type { CurrencyCode, GoalDay } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS } from '../../motion/tokens';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--bg-elevated)',
  borderColor: 'var(--border-strong)',
  borderRadius: '10px',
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
  const { level } = useMotionLevel();
  const resolvedTheme = useResolvedTheme();
  const animate = level !== 'off';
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
              width={104}
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              axisLine={{ stroke: 'var(--border-subtle)' }}
            />
            <Tooltip
              formatter={(v) => formatMoney(Number(v ?? 0), currency)}
              contentStyle={TOOLTIP_STYLE}
            />
            <Bar
              dataKey="amount"
              radius={[0, 4, 4, 0]}
              isAnimationActive={animate}
              animationDuration={MOTION_DURATIONS.chartMs}
              animationEasing="ease-out"
            >
              {categories.map((entry, idx) => (
                <Cell
                  key={entry.categoryId}
                  fill={resolveCategoryColor(entry.categoryId, resolvedTheme, entry.color, idx)}
                />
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
  const { level } = useMotionLevel();
  const animate = level !== 'off';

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
            <Bar
              dataKey="net"
              radius={[4, 4, 0, 0]}
              isAnimationActive={animate}
              animationDuration={MOTION_DURATIONS.chartMs}
              animationEasing="ease-out"
            >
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
  const { level } = useMotionLevel();
  const animate = level !== 'off';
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
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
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
              fill="var(--track-inactive)"
              radius={[4, 4, 0, 0]}
              isAnimationActive={animate}
              animationBegin={0}
              animationDuration={MOTION_DURATIONS.chartMs}
              animationEasing="ease-out"
            />
            <Bar
              dataKey="score"
              name="Earned"
              fill={barColor}
              radius={[4, 4, 0, 0]}
              isAnimationActive={animate}
              animationBegin={animate ? 90 : 0}
              animationDuration={MOTION_DURATIONS.chartMs}
              animationEasing="ease-out"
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
  const { level } = useMotionLevel();
  const animate = level !== 'off';

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Daily career score</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {summaryText}
        </p>
      </div>
      <div className={`h-[240px] w-full ${animate ? 'chart-ref-line-draw' : ''}`}>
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
              stroke="var(--accent-text)"
              strokeDasharray="4 4"
              label={{
                value: '75 green',
                position: 'insideTopRight',
                fill: 'var(--accent-text)',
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
              isAnimationActive={animate}
              animationDuration={MOTION_DURATIONS.chartMs}
              animationEasing="ease-out"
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
  const { level } = useMotionLevel();
  const animate = level !== 'off';

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Monthly average score</h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {summaryText}
        </p>
      </div>
      <div className={`h-[240px] w-full ${animate ? 'chart-ref-line-draw' : ''}`}>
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
              stroke="var(--accent-text)"
              strokeDasharray="4 4"
            />
            <Tooltip
              formatter={(v) =>
                v === null || v === undefined ? ['—', 'Avg score'] : [`${v} / 100`, 'Avg score']
              }
              contentStyle={TOOLTIP_STYLE}
            />
            <Bar
              dataKey="avgScore"
              radius={[4, 4, 0, 0]}
              isAnimationActive={animate}
              animationDuration={MOTION_DURATIONS.chartMs}
              animationEasing="ease-out"
            >
              {data.map((entry) => (
                <Cell
                  key={entry.monthKey}
                  fill={
                    entry.avgScore === null
                      ? 'var(--track-inactive)'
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
