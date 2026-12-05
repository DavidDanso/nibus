import { useLiveQuery } from 'dexie-react-hooks';
import { Wallet } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { db } from '../db/database';

export function MoneyPage() {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const categories = useLiveQuery(() =>
    db.categories.filter((c) => !c.isSystem).toArray()
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Money</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Fast daily expense &amp; income logging, evening Wallet Check, and period insights.
        </p>
      </div>

      <Card className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Wallet className="h-5 w-5" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
          <h2 className="text-base font-semibold">Ready for Milestone 2</h2>
        </div>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Your currency (<strong className="font-mono-num">{settings?.currency ?? '—'}</strong>) and{' '}
          <strong className="font-mono-num">{categories?.length ?? 0}</strong> default categories are seeded in IndexedDB.
          Quick-add, Close-the-Day with Wallet Check, Daily Cap ring, and Money insights will be built in Milestone 2.
        </p>
        {categories && categories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <span
                key={cat.id}
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: cat.color }}
                  aria-hidden="true"
                />
                {cat.name}
              </span>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
