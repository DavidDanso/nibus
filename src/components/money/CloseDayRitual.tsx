import { useCallback, useEffect, useRef, useState } from 'react';
import { CoachNoteCard } from '../advice/CoachNoteCard';
import { AnimatedMoney } from '../ui/AnimatedNumber';
import { computeDayTotals } from '../../domain/money';
import type { MoneyDay } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { useMatchedGsap } from '../../motion/gsap-setup';
import { MOTION_EASINGS } from '../../motion/tokens';

interface CloseDayRitualProps {
  day: MoneyDay;
  onDone: () => void;
}

/**
 * Lazy-loaded Close the Day sealing ritual (~900 ms GSAP + DrawSVG timeline).
 * Data is ALREADY saved to IndexedDB before this component mounts.
 * Skippable via Skip button, Esc, or Enter.
 */
export function CloseDayRitual({ day, onDone }: CloseDayRitualProps) {
  const { level } = useMotionLevel();
  const scopeRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const [animating, setAnimating] = useState(level !== 'off');
  const [skipped, setSkipped] = useState(level === 'off');

  const totals = computeDayTotals(day);
  const isPositiveOrZero = totals.net >= 0;
  const ringStroke = isPositiveOrZero ? 'var(--emerald-solid)' : 'rgba(190, 18, 60, 0.55)';
  const netColor = isPositiveOrZero ? 'var(--emerald-text)' : 'var(--crimson-text)';

  const handleSkip = useCallback(() => {
    if (timelineRef.current) {
      timelineRef.current.progress(1);
    }
    setAnimating(false);
    setSkipped(true);
  }, []);

  useEffect(() => {
    if (!animating) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!scopeRef.current?.closest('dialog[open]')) return;
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [animating, handleSkip]);

  useMatchedGsap(
    scopeRef,
    level,
    ({ gsap }) => {
      if (skipped) return;

      const tl = gsap.timeline({
        defaults: { ease: MOTION_EASINGS.gsapOut },
        onComplete: () => {
          setAnimating(false);
        },
      });
      timelineRef.current = tl;

      // 1. Entries settle softly into the day total (0.00 -> 0.25s)
      tl.fromTo(
        '.ritual-entry-chip',
        { opacity: 0, y: -6 },
        { opacity: 1, y: 0, duration: 0.24, stagger: 0.05 },
        0
      );

      // 2. Ring draws cleanly around the net total (0.14 -> 0.58s)
      tl.fromTo(
        '.ritual-seal-ring',
        { drawSVG: '0%' },
        { drawSVG: '100%', duration: 0.44, ease: 'power2.inOut' },
        0.14
      );

      // 3. Checkmark draws beside "Day sealed" (0.48 -> 0.72s)
      tl.fromTo(
        '.ritual-seal-check',
        { drawSVG: '0%' },
        { drawSVG: '100%', duration: 0.26, ease: 'power2.out' },
        0.48
      );
      tl.fromTo(
        '.ritual-sealed-badge',
        { opacity: 0, y: 4 },
        { opacity: 1, y: 0, duration: 0.22 },
        0.46
      );

      // 4. Coach Note fades up in a calm settle (0.62 -> 0.90s)
      tl.fromTo(
        '.ritual-coach-wrap',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.28 },
        0.62
      );
    },
    [day.date, skipped]
  );

  return (
    <div ref={scopeRef} className="space-y-4">
      <div
        className="relative flex flex-col items-center rounded-xl border px-5 py-5 text-center"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {animating && (
          <button
            type="button"
            data-testid="skip-close-ritual"
            onClick={handleSkip}
            className="compact-target absolute right-3 top-3 rounded-md border px-2.5 py-1 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            Skip
          </button>
        )}

        {/* Settling entry chips */}
        <div className="mb-3 flex flex-wrap items-center justify-center gap-3 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span className="ritual-entry-chip">
            In:{' '}
            <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
              <AnimatedMoney amount={totals.income} currency={day.currency} />
            </strong>
          </span>
          <span className="ritual-entry-chip">
            Out:{' '}
            <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
              <AnimatedMoney amount={totals.spent} currency={day.currency} />
            </strong>
          </span>
          {totals.savings > 0 && (
            <span className="ritual-entry-chip">
              Saved:{' '}
              <strong className="font-mono-num" style={{ color: 'var(--emerald-text)' }}>
                <AnimatedMoney amount={totals.savings} currency={day.currency} />
              </strong>
            </span>
          )}
        </div>

        {/* Drawn seal ring around net result */}
        <div className="relative flex h-28 w-28 items-center justify-center">
          <svg
            width="112"
            height="112"
            viewBox="0 0 112 112"
            fill="none"
            aria-hidden="true"
            className="absolute inset-0 -rotate-90"
          >
            <circle
              cx="56"
              cy="56"
              r="49"
              stroke="var(--border-subtle)"
              strokeWidth="4"
            />
            <circle
              className="ritual-seal-ring"
              cx="56"
              cy="56"
              r="49"
              stroke={ringStroke}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          </svg>
          <div className="relative z-10 px-2">
            <div className="text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              {day.isNoSpend ? 'No-spend' : 'Net'}
            </div>
            <div className="text-sm font-semibold mt-0.5" style={{ color: netColor }}>
              <AnimatedMoney amount={totals.net} currency={day.currency} showPlusSign />
            </div>
          </div>
        </div>

        {/* Drawn checkmark + "Day sealed" */}
        <div
          className="ritual-sealed-badge mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
          style={{
            backgroundColor: isPositiveOrZero ? 'var(--emerald-soft)' : 'var(--bg-subtle)',
            borderColor: isPositiveOrZero ? 'var(--emerald-solid)' : 'var(--border-strong)',
            color: isPositiveOrZero ? 'var(--emerald-text)' : 'var(--text-primary)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              className="ritual-seal-check"
              d="M3 8.5L6.5 11.8L13 4.6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Day sealed</span>
        </div>
      </div>

      {day.advice && (
        <div className="ritual-coach-wrap">
          <CoachNoteCard note={day.advice} label="Coach note" />
        </div>
      )}

      <div className="flex justify-end pt-1">
        <button
          type="button"
          onClick={onDone}
          className="btn-primary-sheen btn-tactile rounded-lg px-4 py-2 text-sm font-medium"
          style={{
            backgroundColor: 'var(--accent-solid)',
            color: 'var(--accent-solid-fg)',
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}

export default CloseDayRitual;
