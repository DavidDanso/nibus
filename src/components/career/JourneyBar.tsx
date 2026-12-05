import { motion } from 'framer-motion';
import { Card } from '../ui/Card';
import { formatDateWithYear } from '../../domain/dates';
import type { JourneyProgress } from '../../domain/career';

interface JourneyBarProps {
  progress: JourneyProgress;
  highlightNewestGreen?: boolean;
}

export function JourneyBar({
  progress,
  highlightNewestGreen = false,
}: JourneyBarProps) {
  const segments = Array.from({ length: progress.greensNeeded }, (_, i) => i);
  const compactSegments = progress.greensNeeded > 45;

  return (
    <Card className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold">Journey Bar</h2>
          <span
            className="font-mono-num text-sm font-semibold"
            style={{ color: 'var(--emerald-text)' }}
          >
            {progress.greensCount} / {progress.greensNeeded} greens
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>
            Days left:{' '}
            <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
              {progress.daysLeft}
            </strong>
          </span>
          <span>
            Reds so far:{' '}
            <strong
              className="font-mono-num"
              style={{
                color:
                  progress.redsCount > 0 ? 'var(--crimson-text)' : 'var(--text-primary)',
              }}
            >
              {progress.redsCount}
            </strong>
          </span>
          {progress.restCount > 0 && (
            <span>
              Rest days:{' '}
              <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                {progress.restCount}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Segmented horizontal emerald progress bar */}
      <div
        role="progressbar"
        aria-label="Career goal emerald progress"
        aria-valuenow={progress.greensCount}
        aria-valuemin={0}
        aria-valuemax={progress.greensNeeded}
        className={`flex w-full items-center ${compactSegments ? 'gap-[2px]' : 'gap-1'}`}
      >
        {segments.map((idx) => {
          const filled = idx < progress.greensCount;
          const isNewest = highlightNewestGreen && idx === progress.greensCount - 1;
          return (
            <div
              key={idx}
              className="relative h-5 flex-1 overflow-hidden rounded-[4px]"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              {filled && (
                <motion.div
                  initial={isNewest ? { scaleX: 0 } : false}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    transformOrigin: 'left center',
                    backgroundColor: 'var(--emerald-solid)',
                  }}
                  className="h-full w-full"
                />
              )}
              {isNewest && (
                <motion.div
                  initial={{ x: '-100%', opacity: 0.65 }}
                  animate={{ x: '200%', opacity: 0 }}
                  transition={{ duration: 0.75, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)',
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Day-by-day permanent history row beneath the bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span>Day-by-day record (red days stay visible here and never remove greens)</span>
          <span className="font-mono-num">{progress.completionPercent}%</span>
        </div>

        {progress.timeline.length > 0 ? (
          <div className="flex flex-wrap gap-1" aria-label="Daily career log outcomes">
            {progress.timeline.map((marker) => {
              const color =
                marker.status === 'green'
                  ? 'var(--emerald-solid)'
                  : marker.status === 'red'
                    ? 'var(--crimson-solid)'
                    : marker.status === 'rest'
                      ? 'var(--amber-solid)'
                      : 'var(--border-strong)';
              const label =
                marker.status === 'green'
                  ? `${formatDateWithYear(marker.date)}: Green (${marker.score})`
                  : marker.status === 'red'
                    ? `${formatDateWithYear(marker.date)}: Red (${marker.score})`
                    : marker.status === 'rest'
                      ? `${formatDateWithYear(marker.date)}: Rest token`
                      : `${formatDateWithYear(marker.date)}: Not logged`;
              return (
                <span
                  key={marker.date}
                  title={label}
                  className="inline-block h-2.5 w-2.5 rounded-[3px]"
                  style={{
                    backgroundColor: marker.status === 'rest' ? 'transparent' : color,
                    border:
                      marker.status === 'rest'
                        ? `1.5px solid ${color}`
                        : '1px solid transparent',
                  }}
                />
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <p
            className="font-medium"
            style={{
              color: progress.isAtRisk
                ? 'var(--amber-text)'
                : progress.isCompleted
                  ? 'var(--emerald-text)'
                  : 'var(--text-secondary)',
            }}
          >
            {progress.projectionText}
          </p>

          <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: 'var(--emerald-solid)' }} />
              Green
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: 'var(--crimson-solid)' }} />
              Red
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] border" style={{ borderColor: 'var(--amber-solid)' }} />
              Rest
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: 'var(--border-strong)' }} />
              Unlogged
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
