import { useState, type FormEvent, type ReactNode } from 'react';
import { Clock, Lock, Pencil, ShieldCheck } from 'lucide-react';
import { Card } from '../ui/Card';
import { DailyCapRing } from './DailyCapRing';
import { setOrUpdateBudget } from '../../db/budget-actions';
import { CURRENCY_MAP, formatMoney } from '../../domain/currencies';
import { formatDateWithYear } from '../../domain/dates';
import {
  computeBudgetProgress,
  getBudgetLockStatus,
} from '../../domain/budgets';
import type { BudgetPeriod, BudgetRecord, CurrencyCode } from '../../domain/types';

interface BudgetCardProps {
  period: BudgetPeriod;
  periodKey: string;
  spent: number;
  currency: CurrencyCode;
  today: string;
  record?: BudgetRecord;
  previousRecord?: BudgetRecord;
  isDayClosed?: boolean;
  onSaved?: (record: BudgetRecord, wasEdit: boolean) => void;
  extraFooter?: ReactNode;
}

const PERIOD_TITLES: Record<BudgetPeriod, { heading: string; ringLabel: string; noun: string; promptNoun: string }> = {
  day: {
    heading: "Today's budget",
    ringLabel: 'Daily budget',
    noun: 'day',
    promptNoun: 'today',
  },
  week: {
    heading: 'Weekly budget',
    ringLabel: 'Weekly budget',
    noun: 'week',
    promptNoun: 'this week',
  },
  month: {
    heading: 'Monthly budget',
    ringLabel: 'Monthly budget',
    noun: 'month',
    promptNoun: 'this month',
  },
};

export function BudgetCard({
  period,
  periodKey,
  spent,
  currency,
  today,
  record,
  previousRecord,
  isDayClosed = false,
  onSaved,
  extraFooter,
}: BudgetCardProps) {
  const [amountInput, setAmountInput] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const meta = PERIOD_TITLES[period];
  const heading =
    period === 'day' && periodKey !== today
      ? `Budget · ${formatDateWithYear(periodKey)}`
      : meta.heading;

  const lockStatus = getBudgetLockStatus({
    period,
    periodKey,
    record,
    today,
    isDayClosed,
  });

  const effectiveCurrency = record?.currency ?? currency;
  const currencySymbol = CURRENCY_MAP[effectiveCurrency].symbol;
  const progress =
    record && record.currency === currency
      ? computeBudgetProgress(spent, record.amount)
      : null;

  const handleOpenEdit = () => {
    if (!record || !lockStatus.canEdit) return;
    setAmountInput(String(record.amount));
    setError(null);
    setEditing(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = Number(amountInput);
    if (!amountInput.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a budget amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const wasEdit = Boolean(record);
      const saved = await setOrUpdateBudget({
        period,
        periodKey,
        amount: parsed,
        currency: effectiveCurrency,
        today,
      });
      setAmountInput('');
      setEditing(false);
      onSaved?.(saved, wasEdit);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not save budget.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4" data-testid={`budget-card-${period}`}>
      {/* Header + Status Pill */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{heading}</h2>
        {progress ? (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor:
                progress.state === 'red'
                  ? 'var(--crimson-soft)'
                  : progress.state === 'amber'
                    ? 'var(--amber-soft)'
                    : 'var(--emerald-soft)',
              color:
                progress.state === 'red'
                  ? 'var(--crimson-text)'
                  : progress.state === 'amber'
                    ? 'var(--amber-text)'
                    : 'var(--emerald-text)',
            }}
          >
            {progress.state === 'red'
              ? 'Over budget'
              : progress.state === 'amber'
                ? 'Near limit'
                : 'On track'}
          </span>
        ) : (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {lockStatus.statusLabel}
          </span>
        )}
      </div>

      {/* Body: Unset prompt vs Set Progress + Edit/Lock */}
      {!record ? (
        lockStatus.canSet ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              How much are you budgeting for <strong>{meta.promptNoun}</strong>?
            </p>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <span
                  className="font-mono-num pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {currencySymbol}
                </span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  required
                  data-testid={`budget-input-${period}`}
                  aria-label={`${heading} amount`}
                  placeholder="0.00"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="font-mono-num w-full rounded-lg border py-2 pr-2.5 pl-9 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                data-testid={`budget-submit-${period}`}
                className="btn-tactile shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--accent-solid)',
                  color: 'var(--accent-solid-fg)',
                }}
              >
                {saving ? 'Setting…' : 'Set'}
              </button>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
                {error}
              </p>
            )}

            <div
              className="flex items-start gap-1.5 text-[11px] leading-snug"
              style={{ color: 'var(--text-muted)' }}
            >
              {period === 'day' ? (
                <>
                  <Lock className="h-3 w-3 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Locks immediately once set. Resets fresh each new day.</span>
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Editable for 2 days after setting; permanently locks on day 3.
                  </span>
                </>
              )}
            </div>

            {previousRecord && (
              <div
                className="rounded-lg border px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <span>Previous {meta.noun} (reference only)</span>
                <strong className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                  {formatMoney(previousRecord.amount, previousRecord.currency)}
                </strong>
              </div>
            )}
          </form>
        ) : (
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            No {meta.noun} budget was set for {periodKey === today ? 'today' : formatDateWithYear(periodKey.length === 10 ? periodKey : today)}.
            {lockStatus.reason ? ` ${lockStatus.reason}` : ''}
          </p>
        )
      ) : (
        <div className="space-y-3.5">
          {progress ? (
            <>
              <DailyCapRing
                status={progress}
                currency={effectiveCurrency}
                size={68}
                label={meta.ringLabel}
              />
              <div className="space-y-1.5">
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${Math.min(progress.percent, 100)}%`,
                      backgroundColor:
                        progress.state === 'red'
                          ? 'var(--crimson-solid)'
                          : progress.state === 'amber'
                            ? 'var(--amber-solid)'
                            : 'var(--accent-solid)',
                    }}
                  />
                </div>
                <div
                  className="flex justify-between text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>Need + Want only</span>
                  <span className="font-mono-num">
                    Budget {formatMoney(record.amount, record.currency)}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-0.5">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Budget set ({record.currency})
              </div>
              <div className="font-mono-num text-lg font-semibold">
                {formatMoney(record.amount, record.currency)}
              </div>
            </div>
          )}

          {/* Inline Edit Form (only for week/month within 2-day grace window) */}
          {editing && lockStatus.canEdit ? (
            <form
              onSubmit={handleSubmit}
              className="space-y-2.5 rounded-lg border p-3"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <label
                htmlFor={`edit-budget-${period}`}
                className="block text-[11px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Update {meta.noun} budget ({effectiveCurrency})
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <span
                    className="font-mono-num pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {currencySymbol}
                  </span>
                  <input
                    id={`edit-budget-${period}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    required
                    data-testid={`budget-edit-input-${period}`}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="font-mono-num w-full rounded-lg border py-1.5 pr-2.5 pl-9 text-sm font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                    }}
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  data-testid={`budget-edit-save-${period}`}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--accent-solid)',
                    color: 'var(--accent-solid-fg)',
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setError(null);
                  }}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  Cancel
                </button>
              </div>
              {error && (
                <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
                  {error}
                </p>
              )}
            </form>
          ) : (
            <div
              className="flex items-center justify-between gap-2 border-t pt-3 text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {lockStatus.isLocked ? (
                <span
                  data-testid={`budget-locked-${period}`}
                  className="inline-flex items-center gap-1.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {period === 'day'
                      ? 'Locked for this day · resets tomorrow'
                      : `Locked (set ${formatDateWithYear(record.setOnDate)})`}
                  </span>
                </span>
              ) : (
                <>
                  <span
                    className="inline-flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--accent-text)' }}
                      aria-hidden="true"
                    />
                    <span>
                      {lockStatus.statusLabel}
                      {lockStatus.locksOnDate
                        ? ` · locks ${formatDateWithYear(lockStatus.locksOnDate)}`
                        : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    data-testid={`budget-edit-${period}`}
                    onClick={handleOpenEdit}
                    className="inline-flex items-center gap-1 font-medium shrink-0 transition-opacity hover:opacity-80"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Edit
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {extraFooter && (
        <div
          className="border-t pt-3 space-y-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {extraFooter}
        </div>
      )}
    </Card>
  );
}
