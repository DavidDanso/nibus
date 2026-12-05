import { motion } from 'framer-motion';
import { ArrowRight, Compass } from 'lucide-react';
import type { AdviceNote } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../../motion/tokens';

interface CoachNoteCardProps {
  note: AdviceNote;
  label?: string;
}

export function CoachNoteCard({ note, label = 'Coach note' }: CoachNoteCardProps) {
  const { level } = useMotionLevel();
  const animate = level !== 'off';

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
      key={`${note.ruleId}-${note.variantIndex}-${note.headline}`}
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
        <motion.h3
          initial={animate ? { opacity: 0, y: 4 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.out }}
          className="text-sm font-semibold tracking-tight"
        >
          {note.headline}
        </motion.h3>
        <motion.p
          initial={animate ? { opacity: 0, y: 5 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: MOTION_DURATIONS.normal,
            delay: animate ? 0.06 : 0,
            ease: MOTION_EASINGS.out,
          }}
          className="text-sm leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          {note.message}
        </motion.p>
      </div>

      <motion.div
        initial={animate ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: MOTION_DURATIONS.normal,
          delay: animate ? 0.13 : 0,
          ease: MOTION_EASINGS.out,
        }}
        className="relative flex items-start gap-2.5 overflow-hidden rounded-lg border py-2 pl-3.5 pr-3 text-xs"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <motion.span
          aria-hidden="true"
          initial={animate ? { scaleY: 0 } : false}
          animate={{ scaleY: 1 }}
          transition={{
            duration: MOTION_DURATIONS.medium,
            delay: animate ? 0.18 : 0,
            ease: MOTION_EASINGS.out,
          }}
          style={{
            transformOrigin: 'top center',
            backgroundColor: leftBorder,
          }}
          className="absolute inset-y-1.5 left-1.5 w-[2.5px] rounded-full"
        />
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 mt-0.5"
          style={{ color: accentColor }}
          aria-hidden="true"
        />
        <div>
          <span className="font-semibold">Next step: </span>
          <span style={{ color: 'var(--text-secondary)' }}>{note.nextAction}</span>
        </div>
      </motion.div>
    </section>
  );
}
