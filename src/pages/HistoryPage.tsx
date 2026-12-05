import { CalendarClock } from 'lucide-react';
import { Card } from '../components/ui/Card';

export function HistoryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Calendar heatmaps, period summaries, advice archive, and day-level inspection.
        </p>
      </div>

      <Card className="flex flex-col items-center justify-center py-12 text-center">
        <CalendarClock
          className="h-8 w-8 mb-3"
          style={{ color: 'var(--text-muted)' }}
          aria-hidden="true"
        />
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          History heatmaps, charts, and day details will be activated in Milestone 5.
        </p>
      </Card>
    </div>
  );
}
