import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, ChevronUp, Lock } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { CategoryIcon } from './CategoryIcon';
import { APP_CONFIG } from '../../config/app-config';
import { db } from '../../db/database';
import { addExpenseToDay, addIncomeToDay } from '../../db/money-actions';
import { resolveCategoryColor } from '../../domain/contrast';
import { CURRENCY_MAP } from '../../domain/currencies';
import { useResolvedTheme } from '../../hooks/useTheme';
import {
  addDays,
  formatDateWithYear,
  isLateEntryDate,
  isWithinEditWindow,
} from '../../domain/dates';
import { useToday } from '../../hooks/useToday';
import { useMotionLevel } from '../../motion/MotionProvider';
import { runSaveFlipAnimation } from '../../motion/flip-save';
import type { CurrencyCode, ExpenseType } from '../../domain/types';

export type QuickAddMode = 'expense' | 'income';

interface QuickAddModalProps {
  open: boolean;
  mode: QuickAddMode;
  targetDate?: string;
  onClose: () => void;
  onSaved?: (message: string, mode: QuickAddMode) => void;
}

export function QuickAddModal({
  open,
  mode,
  targetDate,
  onClose,
  onSaved,
}: QuickAddModalProps) {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const categories = useLiveQuery(() =>
    db.categories.filter((c) => !c.isSystem).toArray()
  );

  const today = useToday();
  const resolvedTheme = useResolvedTheme();
  const { level: motionLevel } = useMotionLevel();
  const minDate = addDays(today, -APP_CONFIG.lateEntryWindows.moneyDays);
  const currency: CurrencyCode = settings?.currency ?? 'GHS';
  const currencySymbol = CURRENCY_MAP[currency].symbol;

  const [date, setDate] = useState(targetDate ?? today);
  const selectedMoneyDay = useLiveQuery(() => db.moneyDays.get(date), [date]);
  const isSelectedDateClosed = Boolean(selectedMoneyDay?.closed);
  const [amountInput, setAmountInput] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [expenseType, setExpenseType] = useState<ExpenseType>('need');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const amountRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setDate(targetDate ?? today);
    setAmountInput('');
    setCategoryId('food');
    setExpenseType('need');
    setNote('');
    setNoteOpen(false);
    setSource('');
    setError(null);
    // Focus amount immediately once native dialog opens
    const timer = window.setTimeout(() => {
      amountRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open, mode, targetDate, today]);

  const handleSelectCategory = (id: string) => {
    setCategoryId(id);
    const cat = categories?.find((c) => c.id === id);
    if (cat) {
      setExpenseType(cat.defaultType);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = Number(amountInput);
    if (!amountInput.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter an amount greater than 0.');
      amountRef.current?.focus();
      return;
    }

    if (isSelectedDateClosed) {
      setError('This day is closed and locked. Pick an open date to add entries.');
      return;
    }

    if (date !== today) {
      setError('Past days are locked. You can only log entries for today.');
      return;
    }

    if (!isWithinEditWindow(date, today, APP_CONFIG.lateEntryWindows.moneyDays)) {
      setError('Past days are locked. You can only log entries for today.');
      return;
    }

    const amountRect = amountRef.current?.getBoundingClientRect() ?? null;
    const sourceRect = amountRect
      ? {
          left: amountRect.left,
          top: amountRect.top,
          width: amountRect.width,
          height: amountRect.height,
        }
      : null;

    setSaving(true);
    try {
      if (mode === 'expense') {
        await addExpenseToDay({
          date,
          amount: parsed,
          categoryId,
          type: expenseType,
          note,
          currency,
        });
        const catName = categories?.find((c) => c.id === categoryId)?.name ?? 'Expense';
        onSaved?.(`Logged ${currencySymbol}${parsed.toFixed(2)} in ${catName}.`, 'expense');
      } else {
        await addIncomeToDay({
          date,
          amount: parsed,
          source,
          currency,
        });
        onSaved?.(
          `Logged ${currencySymbol}${parsed.toFixed(2)} income${source.trim() ? ` (${source.trim()})` : ''}.`,
          'income'
        );
      }
      onClose();
      requestAnimationFrame(() => {
        void runSaveFlipAnimation({
          sourceRect,
          formattedAmount: `${currencySymbol}${parsed.toFixed(2)}`,
          mode,
          motionLevel,
        });
      });
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not save entry. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const isLate = isLateEntryDate(date, today);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'expense' ? 'Log expense' : 'Log income'}
      subtitle={
        mode === 'expense'
          ? 'Type amount, pick a category, and press Enter.'
          : 'Type amount, add an optional source, and press Enter.'
      }
      maxWidthClass="max-w-[500px]"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-4 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="quick-add-money-form"
            disabled={saving || isSelectedDateClosed || date !== today}
            className="btn-ink btn-primary-sheen btn-tactile min-h-[44px] px-4 py-2 text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving…' : mode === 'expense' ? 'Save expense' : 'Save income'}
          </button>
        </div>
      }
    >
      <form id="quick-add-money-form" ref={formRef} onSubmit={handleSubmit} className="space-y-4">
        {/* Amount (immediate focus, first in tab order) */}
        <div>
          <label htmlFor="quick-amount" className="block text-xs font-medium mb-1">
            Amount ({currency})
          </label>
          <div className="relative">
            <span
              className="font-mono-num pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {currencySymbol}
            </span>
            <input
              ref={amountRef}
              id="quick-amount"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              required
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="font-mono-num w-full rounded-lg border py-2.5 pr-3 pl-10 text-lg font-semibold"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        {mode === 'expense' ? (
          <>
            {/* Category chips (roving radiogroup: Arrow keys select, Enter submits) */}
            <div>
              <div className="flex items-baseline justify-between mb-2">
                <span id="quick-category-label" className="text-xs font-medium">
                  Category
                </span>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Arrows to pick · Enter to save
                </span>
              </div>
              <div
                className="flex flex-wrap gap-1.5"
                role="radiogroup"
                aria-labelledby="quick-category-label"
              >
                {categories?.map((cat, idx) => {
                  const selected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      ref={(el) => {
                        chipRefs.current[idx] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => handleSelectCategory(cat.id)}
                      onKeyDown={(e) => {
                        if (!categories || categories.length === 0) return;
                        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                          e.preventDefault();
                          const nextIdx = (idx + 1) % categories.length;
                          handleSelectCategory(categories[nextIdx].id);
                          chipRefs.current[nextIdx]?.focus();
                        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                          e.preventDefault();
                          const prevIdx =
                            (idx - 1 + categories.length) % categories.length;
                          handleSelectCategory(categories[prevIdx].id);
                          chipRefs.current[prevIdx]?.focus();
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          formRef.current?.requestSubmit();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                        borderColor: selected ? 'var(--accent-solid)' : 'var(--border-subtle)',
                        color: selected ? 'var(--accent-text)' : 'var(--text-primary)',
                      }}
                    >
                      <CategoryIcon
                        icon={cat.icon}
                        color={resolveCategoryColor(cat.id, resolvedTheme, cat.color, idx)}
                      />
                      <span>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Type tag (Need / Want / Savings) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" role="group" aria-label="Expense type">
                {(['need', 'want', 'savings'] as ExpenseType[]).map((t) => {
                  const selected = expenseType === t;
                  const label = t === 'need' ? 'Need' : t === 'want' ? 'Want' : 'Savings';
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setExpenseType(t)}
                      className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                      style={{
                        backgroundColor: selected
                          ? t === 'savings'
                            ? 'var(--emerald-soft)'
                            : 'var(--accent-soft)'
                          : 'var(--bg-subtle)',
                        borderColor: selected
                          ? t === 'savings'
                            ? 'var(--emerald-solid)'
                            : 'var(--accent-solid)'
                          : 'var(--border-subtle)',
                        color: selected
                          ? t === 'savings'
                            ? 'var(--emerald-text)'
                            : 'var(--accent-text)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setNoteOpen((v) => !v)}
                aria-expanded={noteOpen}
                className="inline-flex items-center gap-1 text-xs font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                {noteOpen ? (
                  <>
                    Hide note <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Add note <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>

            {noteOpen && (
              <div>
                <label htmlFor="quick-note" className="block text-xs font-medium mb-1">
                  Note (optional)
                </label>
                <input
                  id="quick-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Short detail (e.g. lunch, trotro, MTN bundle)"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-strong)',
                  }}
                />
              </div>
            )}
          </>
        ) : (
          <div>
            <label htmlFor="quick-source" className="block text-xs font-medium mb-1">
              Source (optional)
            </label>
            <input
              id="quick-source"
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. Freelance, Side gig, Family, Stipend"
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            />
          </div>
        )}

        {/* Entry date (strictly today only — past days are locked) */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <label htmlFor="quick-date" className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Entry date {date !== today && <span style={{ color: 'var(--crimson-text)' }}>(locked past day)</span>}
          </label>
          <input
            id="quick-date"
            type="date"
            min={minDate}
            max={today}
            value={date}
            readOnly
            onChange={(e) => {
              if (e.target.value === today) setDate(e.target.value);
            }}
            className="font-mono-num rounded-lg border px-2.5 py-1.5 text-xs opacity-80"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        {date !== today && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {formatDateWithYear(date)} is a past day and is permanently locked. Only today can be logged.
            </span>
          </div>
        )}

        {isSelectedDateClosed && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {formatDateWithYear(date)} is closed and locked. Choose an open date to log entries.
            </span>
          </div>
        )}

        {isLate && !isSelectedDateClosed && (
          <p className="text-xs" style={{ color: 'var(--amber-text)' }}>
            Logging for {formatDateWithYear(date)} — this will be marked as a late entry.
          </p>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
