import { Suspense, lazy } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Skeleton } from '../ui/Skeleton';
import { StatusChip } from '../ui/StatusChip';
import type { GoalDay, OpenQuestion, QuizSession } from '../../domain/types';

const ScoreRevealGsap = lazy(() => import('./ScoreRevealGsap'));

interface ScoreRevealMeterProps {
  day: GoalDay;
  animate?: boolean;
  previousDayScore?: number | null;
  xpAwarded?: number;
  openQuestions?: OpenQuestion[];
  quizSession?: QuizSession | null;
  onPinFocusTopic?: (topic: string, skillTag?: string) => void;
  onDisputeQuestion?: (questionId: string) => Promise<void> | void;
}

export function ScoreRevealMeter({
  day,
  animate = false,
  previousDayScore = null,
  xpAwarded = 0,
  openQuestions = [],
  quizSession = null,
  onPinFocusTopic,
  onDisputeQuestion,
}: ScoreRevealMeterProps) {
  if (day.result === 'rest') {
    return (
      <Card data-testid="rest-day-card" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--heatmap-periwinkle)' }}
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold">Rest Day</h2>
          </div>
          <StatusChip variant="brand">Rest token used</StatusChip>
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
        xpAwarded={xpAwarded}
        openQuestions={openQuestions}
        quizSession={quizSession}
        onPinFocusTopic={onPinFocusTopic}
        onDisputeQuestion={onDisputeQuestion}
      />
    </Suspense>
  );
}
