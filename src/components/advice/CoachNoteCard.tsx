import { ArrowRight, Compass } from 'lucide-react';
import type { AdviceNote } from '../../domain/types';

interface CoachNoteCardProps {
  note: AdviceNote;
  label?: string;
}

export function CoachNoteCard({ note, label = 'Coach note' }: CoachNoteCardProps) {
  const accentColor =
    note.tone === 'positive'
      ? 'var(--emerald-text)'
      : note.tone === 'caution'
        ? 'var(--amber-text)'
        : 'var(--accent-text)';

  const softBg =
    note.tone === 'positive'
      ? 'var(--emerald-soft)'
      : note.tone === 'caution'
        ? 'var(--amber-soft)'
        : 'var(--accent-soft)';

  const leftBorder =
    note.tone === 'positive'
      ? 'var(--emerald-solid)'
      : note.tone === 'caution'
        ? 'var(--amber-solid)'
        : 'var(--accent-solid)';

  return (
    <section
      aria-label={label}
      aria-live="polite"
      className="rounded-xl border p-4 sm:p-5 space-y-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        borderLeftWidth: '3px',
        borderLeftColor: leftBorder,
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-6 w-6 items-center justify-center rounded-md"
            style={{ backgroundColor: softBg, color: accentColor }}
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span
            className="text-xs font-semibold uppercase tracking-wide"
            style={{ color: accentColor }}
          >
            {label}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold tracking-tight">{note.headline}</h3>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {note.message}
        </p>
      </div>

      <div
        className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 mt-0.5"
          style={{ color: accentColor }}
          aria-hidden="true"
        />
        <div>
          <span className="font-semibold">Next step: </span>
          <span style={{ color: 'var(--text-secondary)' }}>{note.nextAction}</span>
        </div>
      </div>
    </section>
  );
}
