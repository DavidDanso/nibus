import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Card } from '../ui/Card';
import { StatusChip } from '../ui/StatusChip';
import { answerReRateCheck } from '../../db/career-actions';
import type { ReRateAnswer, ReRateRecord } from '../../domain/types';

interface ReRateDueCardProps {
  today: string;
  dueReRates: readonly ReRateRecord[];
  onToast: (message: string) => void;
}

export function ReRateDueCard({
  today,
  dueReRates,
  onToast,
}: ReRateDueCardProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (dueReRates.length === 0) return null;

  const current = dueReRates[0];
  const dayPhrase =
    current.intervalDays === 3
      ? 'Three days ago'
      : `${current.intervalDays} days ago`;

  const handleAnswer = async (answer: ReRateAnswer) => {
    setBusyId(current.id);
    try {
      await answerReRateCheck({ reRateId: current.id, answer, today });
      if (answer === 'yes') {
        onToast(`"${current.topic}" stayed banked.`);
      } else if (answer === 'mostly') {
        onToast(`"${current.topic}" marked Shaky — revisit it soon.`);
      } else {
        onToast(`Removed "${current.topic}" from Banked and added an Open question.`);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card
      data-testid="dashboard-rerate-card"
      className="space-y-3"
      style={{
        borderColor: 'color-mix(in srgb, var(--accent-solid) 35%, var(--border-subtle))',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
          <h2 className="text-sm font-semibold">Recall check due</h2>
          <StatusChip variant="brand">{current.skillTag}</StatusChip>
        </div>
        <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
          {dueReRates.length} due
        </span>
      </div>

      <p className="text-sm leading-relaxed">
        {dayPhrase} you rated <strong>{current.topic}</strong> a {current.originalRating}. Can you still explain it?
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busyId === current.id}
          data-testid="dashboard-rerate-yes"
          onClick={() => void handleAnswer('yes')}
          className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          style={{
            backgroundColor: 'var(--emerald-soft)',
            borderColor: 'var(--emerald-solid)',
            color: 'var(--emerald-text)',
          }}
        >
          Yes (without notes)
        </button>
        <button
          type="button"
          disabled={busyId === current.id}
          data-testid="dashboard-rerate-mostly"
          onClick={() => void handleAnswer('mostly')}
          className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          style={{
            backgroundColor: 'var(--amber-soft)',
            borderColor: 'var(--amber-solid)',
            color: 'var(--amber-text)',
          }}
        >
          Mostly (need a nudge)
        </button>
        <button
          type="button"
          disabled={busyId === current.id}
          data-testid="dashboard-rerate-no"
          onClick={() => void handleAnswer('no')}
          className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          style={{
            backgroundColor: 'var(--crimson-soft)',
            borderColor: 'var(--crimson-solid)',
            color: 'var(--crimson-text)',
          }}
        >
          No
        </button>
      </div>
    </Card>
  );
}
