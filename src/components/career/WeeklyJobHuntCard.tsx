import { useState } from 'react';
import { Briefcase, Plus } from 'lucide-react';
import { Card } from '../ui/Card';
import { StatusChip } from '../ui/StatusChip';
import { logPipelineAction } from '../../db/career-actions';
import { PIPELINE_ACTION_META, type WeeklyPipelineProgress } from '../../domain/learning';
import type { PipelineActionType } from '../../domain/types';

interface WeeklyJobHuntCardProps {
  today: string;
  progress: WeeklyPipelineProgress;
  onToast: (message: string) => void;
}

export function WeeklyJobHuntCard({
  today,
  progress,
  onToast,
}: WeeklyJobHuntCardProps) {
  const [quickOpen, setQuickOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<PipelineActionType>('applications');
  const [saving, setSaving] = useState(false);

  const handleQuickLog = async (type: PipelineActionType) => {
    setSaving(true);
    try {
      await logPipelineAction({ date: today, type, count: 1 });
      const label = PIPELINE_ACTION_META.find((m) => m.type === type)?.shortLabel ?? type;
      onToast(`Logged +1 ${label} for ${progress.weekKey}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card data-testid="weekly-job-hunt-card" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Briefcase className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
            <h2 className="text-base font-semibold tracking-tight">
              Weekly job-hunt target
            </h2>
            <StatusChip variant={progress.isWeekDone ? 'emerald' : 'neutral'}>
              <span className="font-mono-num">
                {progress.totalCount} / {progress.totalTarget}
              </span>
            </StatusChip>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {progress.weekKey} · {progress.daysLeftInWeek === 0 ? 'Last day of week' : `${progress.daysLeftInWeek}d left`} · Separate from your daily understanding grade.
          </p>
        </div>

        <button
          type="button"
          data-testid="toggle-quick-job-hunt"
          aria-expanded={quickOpen}
          onClick={() => setQuickOpen((o) => !o)}
          className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Log a job-hunt action
        </button>
      </div>

      {/* Quick +1 Job-Hunt Control (works without logging a study day) */}
      {quickOpen && (
        <div
          data-testid="quick-job-hunt-panel"
          className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border p-3"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <label htmlFor="quick-job-hunt-select" className="sr-only">
            Job-hunt action type
          </label>
          <select
            id="quick-job-hunt-select"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as PipelineActionType)}
            className="min-h-[40px] flex-1 min-w-[180px] rounded-[var(--radius-control)] border px-3 py-1.5 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            {PIPELINE_ACTION_META.map((m) => (
              <option key={m.type} value={m.type}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={saving}
            data-testid="quick-job-hunt-submit"
            onClick={() => void handleQuickLog(selectedType)}
            className="btn-ink btn-tactile min-h-[40px] px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Logging…' : '+1 Log'}
          </button>
        </div>
      )}

      {/* Overall progress bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--text-secondary)' }}>Overall week progress</span>
          <span className="font-mono-num font-semibold">{progress.overallPercent}%</span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--track-inactive)' }}
        >
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${progress.overallPercent}%`,
              backgroundColor: progress.isWeekDone ? 'var(--emerald-solid)' : 'var(--accent-solid)',
            }}
          />
        </div>
      </div>

      {/* Per-action breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {progress.items.map((item) => (
          <div
            key={item.type}
            data-testid={`weekly-target-${item.type}`}
            className="rounded-[var(--radius-control)] border p-3 space-y-1.5"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium truncate">{item.shortLabel}</span>
              <span
                className="font-mono-num font-semibold shrink-0"
                style={{
                  color: item.count >= item.target && item.target > 0 ? 'var(--emerald-text)' : 'var(--text-primary)',
                }}
              >
                {item.count} / {item.target}
              </span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--track-inactive)' }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${item.percent}%`,
                  backgroundColor:
                    item.count >= item.target && item.target > 0
                      ? 'var(--emerald-solid)'
                      : 'var(--spark)',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
