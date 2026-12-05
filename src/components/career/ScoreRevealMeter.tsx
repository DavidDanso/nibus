import { motion } from 'framer-motion';
import { CheckCircle2, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import { SCORING_CONFIG } from '../../domain/scoring';
import type { GoalDay } from '../../domain/types';

interface ScoreRevealMeterProps {
  day: GoalDay;
  animate?: boolean;
}

export function ScoreRevealMeter({ day, animate = false }: ScoreRevealMeterProps) {
  if (day.result === 'rest') {
    return (
      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Rest Day</h2>
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--amber-soft)',
              color: 'var(--amber-text)',
            }}
          >
            Rest token used
          </span>
        </div>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Skipped intentionally — neither green nor red, and your career streak remains intact.
        </p>
      </Card>
    );
  }

  const isGreen = day.result === 'green';
  const threshold = SCORING_CONFIG.greenThreshold;
  const pillars = [
    {
      key: 'execution',
      label: 'Execution & Tangible Output',
      value: day.breakdown.execution,
      max: SCORING_CONFIG.pillarMax.execution,
      reason: day.breakdown.reasons.execution,
    },
    {
      key: 'skillDepth',
      label: 'Role-Aligned Skill Depth',
      value: day.breakdown.skillDepth,
      max: SCORING_CONFIG.pillarMax.skillDepth,
      reason: day.breakdown.reasons.skillDepth,
    },
    {
      key: 'pipeline',
      label: 'Hiring Pipeline Momentum',
      value: day.breakdown.pipeline,
      max: SCORING_CONFIG.pillarMax.pipeline,
      reason: day.breakdown.reasons.pipeline,
    },
    {
      key: 'specificity',
      label: 'Specificity & Clarity',
      value: day.breakdown.specificity,
      max: SCORING_CONFIG.pillarMax.specificity,
      reason: day.breakdown.reasons.specificity,
    },
  ];

  const accentColor = isGreen ? 'var(--emerald-solid)' : 'var(--crimson-solid)';
  const accentText = isGreen ? 'var(--emerald-text)' : 'var(--crimson-text)';
  const softBg = isGreen ? 'var(--emerald-soft)' : 'var(--crimson-soft)';

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label={`Career day verdict: ${isGreen ? 'Emerald' : 'Crimson'} day, score ${day.score} out of 100`}
      className="rounded-xl"
      style={
        isGreen
          ? {
              boxShadow: '0 0 0 1px var(--emerald-solid), 0 8px 24px rgba(4, 120, 87, 0.12)',
            }
          : undefined
      }
    >
    <Card
      className="space-y-5"
    >
      {/* Top verdict & sweeping score meter */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isGreen ? (
              <motion.span
                initial={animate ? { scale: 0.7, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.35, duration: 0.25 }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                style={{ backgroundColor: softBg, color: accentText }}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </motion.span>
            ) : null}
            <div>
              <h2 className="text-base font-semibold">
                {isGreen ? 'Emerald Day' : 'Crimson Day'}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {isGreen
                  ? `Scored ${threshold}+ — fills the next segment on your Journey bar.`
                  : `Below ${threshold} — calm reset tomorrow; existing greens stay untouched.`}
              </p>
            </div>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span
              className="font-mono-num text-3xl font-semibold tracking-tight"
              style={{ color: accentText }}
            >
              {day.score}
            </span>
            <span className="font-mono-num text-sm" style={{ color: 'var(--text-muted)' }}>
              / 100
            </span>
          </div>
        </div>

        {/* Horizontal sweep meter with clear 75% threshold marker */}
        <div className="pt-1 pb-4">
          <div
            className="relative h-3.5 w-full rounded-full overflow-visible"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div className="h-full w-full overflow-hidden rounded-full">
              <motion.div
                initial={animate ? { width: '0%' } : false}
                animate={{ width: `${Math.min(100, Math.max(0, day.score))}%` }}
                transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full"
                style={{ backgroundColor: accentColor }}
              />
            </div>

            {/* 75% threshold marker */}
            <div
              className="pointer-events-none absolute top-[-4px] bottom-[-4px] w-[2px]"
              style={{
                left: `${threshold}%`,
                backgroundColor: 'var(--text-primary)',
              }}
              aria-hidden="true"
            >
              <span
                className="font-mono-num absolute top-5 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                {threshold} green line
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Four pillars revealed sequentially */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
        {pillars.map((p, index) => {
          const pct = Math.min(100, Math.round((p.value / p.max) * 100));
          return (
            <motion.div
              key={p.key}
              initial={animate ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: animate ? 0.35 + index * 0.14 : 0,
                duration: 0.3,
              }}
              className="rounded-lg border p-3.5 space-y-2"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold">{p.label}</span>
                <span className="font-mono-num text-xs font-semibold">
                  {p.value} / {p.max}
                </span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <motion.div
                  initial={animate ? { width: '0%' } : false}
                  animate={{ width: `${pct}%` }}
                  transition={{
                    delay: animate ? 0.45 + index * 0.14 : 0,
                    duration: 0.4,
                    ease: 'easeOut',
                  }}
                  className="h-full rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {p.reason}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* What would have added points */}
      {day.breakdown.missedPoints.length > 0 && (
        <div
          className="rounded-lg border p-3.5 space-y-2"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Info className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
            <span>What would have added points</span>
          </div>
          <ul className="space-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {day.breakdown.missedPoints.slice(0, 4).map((tip) => (
              <li key={tip}>• {tip}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
    </div>
  );
}
