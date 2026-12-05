import { useLiveQuery } from 'dexie-react-hooks';
import { Target } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { db } from '../db/database';
import { formatDateWithYear } from '../domain/dates';

export function CareerPage() {
  const activeGoal = useLiveQuery(() =>
    db.goals.where('status').equals('active').first()
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Career</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Objective 4-pillar daily scoring, Journey bar progress, and pace projection.
        </p>
      </div>

      <Card className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Target className="h-5 w-5" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
          <h2 className="text-base font-semibold">
            {activeGoal ? activeGoal.jobTitle : 'Ready for Milestone 3'}
          </h2>
        </div>
        {activeGoal && (
          <>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Target: <strong className="font-mono-num">{activeGoal.greensNeeded}</strong> green days by{' '}
              <strong className="font-mono-num">{formatDateWithYear(activeGoal.deadline)}</strong> (
              <strong className="font-mono-num">{activeGoal.dailyTargetHours}h</strong>/day). Daily logging, 4-pillar scoring, Score Reveal Meter, and Journey Bar will be built in Milestone 3.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeGoal.skillTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md border px-2.5 py-1 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
