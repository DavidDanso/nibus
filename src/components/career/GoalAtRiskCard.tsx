import { useState, type FormEvent } from 'react';
import { AlertTriangle, CalendarPlus, TrendingUp } from 'lucide-react';
import { Card } from '../ui/Card';
import { extendGoalDeadline, raiseGoalDailyTarget } from '../../db/career-actions';
import { addDays, formatDateWithYear } from '../../domain/dates';
import { useToday } from '../../hooks/useToday';
import type { JourneyProgress } from '../../domain/career';
import type { Goal } from '../../domain/types';

interface GoalAtRiskCardProps {
  goal: Goal;
  progress: JourneyProgress;
  onUpdated?: (message: string) => void;
}

export function GoalAtRiskCard({ goal, progress, onUpdated }: GoalAtRiskCardProps) {
  const today = useToday();
  const suggestedDaysNeeded = Math.max(
    14,
    Math.ceil(progress.greensRemaining * 1.25)
  );
  const suggestedDeadline = addDays(
    goal.deadline > today ? goal.deadline : today,
    suggestedDaysNeeded
  );

  const [mode, setMode] = useState<'none' | 'target' | 'deadline'>('none');
  const [newHours, setNewHours] = useState(
    Math.min(12, goal.dailyTargetHours + 1)
  );
  const [newDeadline, setNewDeadline] = useState(suggestedDeadline);
  const [saving, setSaving] = useState(false);

  const handleSaveTarget = async (e: FormEvent) => {
    e.preventDefault();
    if (newHours <= 0 || newHours > 16) return;
    setSaving(true);
    try {
      await raiseGoalDailyTarget(goal, newHours);
      setMode('none');
      onUpdated?.(`Daily target updated to ${newHours}h/day and logged in History.`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDeadline = async (e: FormEvent) => {
    e.preventDefault();
    if (!newDeadline || newDeadline <= goal.deadline) return;
    setSaving(true);
    try {
      await extendGoalDeadline(goal, newDeadline);
      setMode('none');
      onUpdated?.(
        `Deadline extended to ${formatDateWithYear(newDeadline)} and logged in History.`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
          style={{
            backgroundColor: 'var(--amber-soft)',
            color: 'var(--amber-text)',
          }}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="space-y-1 flex-1">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--amber-text)' }}>
            Goal at risk — adjust cleanly to stay realistic
          </h2>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            You need{' '}
            <strong className="font-mono-num">{progress.greensRemaining}</strong> more green
            days with{' '}
            <strong className="font-mono-num">{progress.remainingLoggableDays}</strong>{' '}
            {progress.remainingLoggableDays === 1 ? 'day' : 'days'} remaining before{' '}
            <strong className="font-mono-num">{formatDateWithYear(goal.deadline)}</strong>.
            Choose either adjustment below — changes are logged cleanly in History.
          </p>
        </div>
      </div>

      {mode === 'none' && (
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setMode('deadline')}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--accent-solid)',
              color: 'var(--accent-solid-fg)',
            }}
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Extend deadline
          </button>
          <button
            type="button"
            onClick={() => setMode('target')}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            Raise daily target
          </button>
        </div>
      )}

      {mode === 'deadline' && (
        <form onSubmit={handleSaveDeadline} className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="extend-deadline" className="block text-xs font-medium mb-1">
              New deadline (currently {formatDateWithYear(goal.deadline)})
            </label>
            <input
              id="extend-deadline"
              type="date"
              min={addDays(goal.deadline > today ? goal.deadline : today, 1)}
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              required
              className="font-mono-num rounded-lg border px-3 py-1.5 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--accent-solid)',
              color: 'var(--accent-solid-fg)',
            }}
          >
            {saving ? 'Saving…' : 'Save new deadline'}
          </button>
          <button
            type="button"
            onClick={() => setMode('none')}
            className="rounded-lg border px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            Cancel
          </button>
        </form>
      )}

      {mode === 'target' && (
        <form onSubmit={handleSaveTarget} className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="raise-hours" className="block text-xs font-medium mb-1">
              New daily target hours (currently {goal.dailyTargetHours}h)
            </label>
            <input
              id="raise-hours"
              type="number"
              min="1"
              max="14"
              step="0.5"
              value={newHours}
              onChange={(e) => setNewHours(Number(e.target.value))}
              required
              className="font-mono-num w-32 rounded-lg border px-3 py-1.5 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg px-3.5 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--accent-solid)',
              color: 'var(--accent-solid-fg)',
            }}
          >
            {saving ? 'Saving…' : 'Save daily target'}
          </button>
          <button
            type="button"
            onClick={() => setMode('none')}
            className="rounded-lg border px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            Cancel
          </button>
        </form>
      )}
    </Card>
  );
}
