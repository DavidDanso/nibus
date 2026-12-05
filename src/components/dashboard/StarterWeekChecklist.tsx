import { CheckCircle2, Circle } from 'lucide-react';
import { Card } from '../ui/Card';
import type { StarterWeekStatus } from '../../domain/progression';

interface StarterWeekChecklistProps {
  status: StarterWeekStatus;
}

export function StarterWeekChecklist({ status }: StarterWeekChecklistProps) {
  if (!status.visible) return null;

  const pct = Math.round((status.completedCount / status.totalCount) * 100);

  return (
    <Card className="space-y-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Starter week checklist</h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Disappears automatically once all {status.totalCount} steps are complete.
          </p>
        </div>
        <span className="font-mono-num text-xs font-semibold" style={{ color: 'var(--accent-text)' }}>
          {status.completedCount} / {status.totalCount}
        </span>
      </div>

      <div
        className="h-1.5 w-full overflow-hidden rounded-full"
        style={{ backgroundColor: 'var(--bg-subtle)' }}
      >
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{ width: `${pct}%`, backgroundColor: 'var(--accent-solid)' }}
        />
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
        {status.items.map((item) => (
          <li
            key={item.key}
            className="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs"
            style={{
              backgroundColor: item.done ? 'var(--emerald-soft)' : 'var(--bg-canvas)',
              borderColor: item.done ? 'var(--emerald-solid)' : 'var(--border-subtle)',
              color: item.done ? 'var(--emerald-text)' : 'var(--text-secondary)',
            }}
          >
            {item.done ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
            )}
            <span className={item.done ? 'line-through opacity-90' : ''}>{item.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
