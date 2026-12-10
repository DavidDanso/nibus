import { useEffect, useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { APP_CONFIG } from '../../config/app-config';
import { reviseSealedCareerDayV2 } from '../../db/career-actions';
import { validateSealedRevision } from '../../domain/scoring-v2';
import type { Goal, GoalDay, LearningEntry, UnderstandingRating } from '../../domain/types';

interface SealedRevisionModalProps {
  open: boolean;
  day: GoalDay;
  goal: Goal;
  onClose: () => void;
  onRevised: (updated: GoalDay) => void;
}

const RATINGS: readonly UnderstandingRating[] = [1, 2, 3, 4, 5];

export function SealedRevisionModal({
  open,
  day,
  goal,
  onClose,
  onRevised,
}: SealedRevisionModalProps) {
  const originalEntries = day.entries ?? [];
  const [draftEntries, setDraftEntries] = useState<LearningEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftEntries(
        (day.entries ?? []).map((e) => ({
          id: e.id,
          skillTag: e.skillTag,
          topic: e.topic,
          topicKey: e.topicKey,
          rating: e.rating,
          minutes: e.minutes,
          explanation: e.explanation,
          proofLink: e.proofLink,
          proofNote: e.proofNote,
          unclearText: e.unclearText,
          focusTopicId: e.focusTopicId,
          openQuestionId: e.openQuestionId,
        }))
      );
      setError(null);
    }
  }, [open, day]);

  const origMap = new Map(originalEntries.map((e) => [e.id, e]));

  const updateEntry = (id: string, patch: Partial<LearningEntry>) => {
    setError(null);
    setDraftEntries((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
    );
  };

  const removeEntry = (id: string) => {
    setError(null);
    setDraftEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const validation = validateSealedRevision(originalEntries, draftEntries);

  const handleSave = async () => {
    setError(null);
    if (draftEntries.length === 0) {
      setError('Keep at least one entry on a saved day.');
      return;
    }
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSaving(true);
    try {
      const result = await reviseSealedCareerDayV2({
        date: day.date,
        goal,
        nextEntries: draftEntries,
      });
      onRevised(result.goalDay);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update sealed day.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Sealed day adjustment"
      subtitle="Ratings and minutes can only be lowered, or entries removed. Raising a rating happens via a later re-rate."
      maxWidthClass="max-w-[600px]"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-[var(--radius-control)] border px-4 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !validation.ok || draftEntries.length === 0}
            onClick={handleSave}
            data-testid="save-sealed-revision"
            className="btn-ink btn-tactile min-h-[44px] px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Updating…' : 'Save lower revision'}
          </button>
        </div>
      }
    >
      <div className="space-y-4" data-testid="sealed-revision-modal">
        <div
          className="flex items-start gap-2 rounded-[var(--radius-control)] border px-3 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <span>
            This day is sealed. You can lower any rating, trim minutes, or delete an entry, but you cannot add new entries or raise ratings.
          </span>
        </div>

        <div className="space-y-3">
          {draftEntries.map((entry) => {
            const orig = origMap.get(entry.id);
            const maxRating = orig?.rating ?? entry.rating;
            const maxMinutes = orig?.minutes ?? entry.minutes;
            return (
              <div
                key={entry.id}
                data-testid={`sealed-entry-${entry.id}`}
                className="rounded-[var(--radius-control)] border p-3.5 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold break-words" style={{ overflowWrap: 'anywhere' }}>
                      {entry.topic}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {entry.skillTag} · Saved at {maxRating}/5, {maxMinutes}m
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={draftEntries.length <= 1}
                    onClick={() => removeEntry(entry.id)}
                    aria-label={`Remove ${entry.topic}`}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Rating downgrade controls */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Rating (cannot exceed {maxRating})
                  </span>
                  <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={`Rating for ${entry.topic}`}>
                    {RATINGS.map((r) => {
                      const disabled = r > maxRating;
                      const selected = entry.rating === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={disabled}
                          data-testid={`sealed-rating-${r}`}
                          onClick={() => {
                            if (disabled) return;
                            updateEntry(entry.id, {
                              rating: r,
                              unclearText:
                                r <= 2 && !entry.unclearText?.trim()
                                  ? APP_CONFIG.understandingLog.defaultUnclearChipText
                                  : entry.unclearText,
                            });
                          }}
                          className="min-h-[44px] rounded-[var(--radius-control)] border px-2 py-1 text-xs font-mono-num font-semibold disabled:opacity-35 disabled:cursor-not-allowed"
                          style={{
                            backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                            borderColor: selected ? 'var(--accent-solid)' : 'var(--border-subtle)',
                            color: selected ? 'var(--accent-text)' : 'var(--text-primary)',
                          }}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Minutes trim control */}
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={`sealed-min-${entry.id}`}
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Minutes (1–{maxMinutes})
                  </label>
                  <input
                    id={`sealed-min-${entry.id}`}
                    type="number"
                    min={1}
                    max={maxMinutes}
                    value={entry.minutes}
                    onChange={(e) => {
                      const raw = Math.floor(Number(e.target.value));
                      if (!Number.isFinite(raw)) return;
                      updateEntry(entry.id, { minutes: Math.min(maxMinutes, Math.max(1, raw)) });
                    }}
                    className="font-mono-num w-24 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-xs text-right"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-strong)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
