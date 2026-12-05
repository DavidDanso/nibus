import { Suspense, lazy } from 'react';
import { Card } from '../ui/Card';
import { Skeleton } from '../ui/Skeleton';
import type { GoalDay } from '../../domain/types';

const ScoreRevealGsap = lazy(() => import('./ScoreRevealGsap'));

interface ScoreRevealMeterProps {
  day: GoalDay;
  animate?: boolean;
  previousDayScore?: number | null;
}

export function ScoreRevealMeter({
  day,
  animate = false,
  previousDayScore = null,
}: ScoreRevealMeterProps) {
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

  return (
    <Suspense
      fallback={
        <Card className="min-h-[500px] space-y-5">
          <Skeleton className="h-[156px] w-full" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-20 w-full" />
        </Card>
      }
    >
      <ScoreRevealGsap
        day={day}
        animate={animate}
        previousDayScore={previousDayScore}
      />
    </Suspense>
  );
}
