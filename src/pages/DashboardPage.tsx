import { useLiveQuery } from 'dexie-react-hooks';
import { Flame, Plus, Target, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '../components/ui/Card';
import { db } from '../db/database';
import { formatMoney } from '../domain/currencies';
import {
  diffDays,
  formatDateWithYear,
  formatDisplayDate,
  getGreeting,
  getLastNDays,
  getLocalToday,
} from '../domain/dates';

interface DashboardPageProps {
  onNewExpense: () => void;
  onNewIncome: () => void;
}

export function DashboardPage({ onNewExpense, onNewIncome }: DashboardPageProps) {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const activeGoal = useLiveQuery(() =>
    db.goals.where('status').equals('active').first()
  );

  const today = getLocalToday();
  const last7 = getLastNDays(today, 7);

  if (!settings) return null;

  const daysLeft = activeGoal ? Math.max(0, diffDays(today, activeGoal.deadline)) : 0;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {getGreeting()}
          </h1>
          <p className="font-mono-num mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            {formatDisplayDate(today)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onNewExpense}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent-solid)',
              color: 'var(--accent-solid-fg)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Expense
            <kbd className="font-mono-num ml-1 rounded bg-white/15 px-1.5 py-0.5 text-[11px]">
              E
            </kbd>
          </button>
          <button
            type="button"
            onClick={onNewIncome}
            className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Income
            <kbd
              className="font-mono-num ml-1 rounded border px-1.5 py-0.5 text-[11px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              I
            </kbd>
          </button>
        </div>
      </div>

      {/* Streaks strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card className="flex items-center justify-between py-3.5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Money streak
              </div>
              <div className="font-mono-num text-base font-semibold">0 closed days</div>
            </div>
          </div>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Close today to start
          </span>
        </Card>

        <Card className="flex items-center justify-between py-3.5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ backgroundColor: 'var(--emerald-soft)', color: 'var(--emerald-text)' }}
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Career streak
              </div>
              <div className="font-mono-num text-base font-semibold">0 logged days</div>
            </div>
          </div>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Log today to start
          </span>
        </Card>
      </div>

      {/* Primary Today Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <Wallet className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
              <h2 className="text-base font-semibold">Money Today</h2>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Open
            </span>
          </div>

          <div>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No entries logged yet today. Open days are never treated as zero.
            </p>
            <div className="mt-3 flex flex-wrap gap-4 text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>
                Currency:{' '}
                <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {settings.currency}
                </strong>
              </span>
              <span>
                Daily cap:{' '}
                <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {settings.dailyCap
                    ? formatMoney(settings.dailyCap, settings.currency)
                    : 'Not set'}
                </strong>
              </span>
            </div>
          </div>

          {/* 7-day strip */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Last 7 days</span>
              <Link to="/money" className="font-medium" style={{ color: 'var(--accent-text)' }}>
                Open Money →
              </Link>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {last7.map((d) => (
                <div
                  key={d}
                  className="flex flex-col items-center rounded-md border py-1.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: d === today ? 'var(--accent-solid)' : 'var(--border-subtle)',
                  }}
                >
                  <span className="font-mono-num text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {d.slice(8)}
                  </span>
                  <span
                    className="mt-1 h-2 w-2 rounded-full"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <Target className="h-4 w-4" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
              <h2 className="text-base font-semibold">Career Today</h2>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Not logged
            </span>
          </div>

          {activeGoal ? (
            <div>
              <div className="text-sm font-medium">{activeGoal.jobTitle}</div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>
                  Progress:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    0 / {activeGoal.greensNeeded} greens
                  </strong>
                </span>
                <span>
                  Deadline:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    {formatDateWithYear(activeGoal.deadline)} ({daysLeft}d left)
                  </strong>
                </span>
                <span>
                  Target:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    {activeGoal.dailyTargetHours}h/day
                  </strong>
                </span>
              </div>
            </div>
          ) : (
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No active career goal set.
            </p>
          )}

          {/* 7-day strip */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Last 7 days</span>
              <Link to="/career" className="font-medium" style={{ color: 'var(--accent-text)' }}>
                Open Career →
              </Link>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {last7.map((d) => (
                <div
                  key={d}
                  className="flex flex-col items-center rounded-md border py-1.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: d === today ? 'var(--accent-solid)' : 'var(--border-subtle)',
                  }}
                >
                  <span className="font-mono-num text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {d.slice(8)}
                  </span>
                  <span
                    className="mt-1 h-2 w-2 rounded-full"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
