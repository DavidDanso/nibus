import { useCallback, useEffect, useRef, useState } from 'react';
import { Award } from 'lucide-react';
import { AnimatedNumber } from '../ui/AnimatedNumber';
import { formatDateWithYear } from '../../domain/dates';
import type { Goal } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { useMatchedGsap } from '../../motion/gsap-setup';
import { MOTION_EASINGS } from '../../motion/tokens';
import { triggerMilestoneConfetti } from '../../utils/celebration';

export interface GoalCompleteShowcaseProps {
  goal: Goal;
  greensCount: number;
  redsCount: number;
  totalDaysLogged: number;
  avgScore: number;
  totalHours: number;
  shouldFireConfetti?: boolean;
  onStay: () => void;
  onSetNextGoal: () => void;
}

/**
 * Lazy-loaded Goal Completion timeline (~2.0s GSAP sequence):
 * Journey bar charges -> glow ring expands -> dual-end confetti cannons ->
 * headline reveals with staggered line mask -> summary stats count up with NumberFlow ->
 * "Set next goal" appears. Skippable via Skip button, Esc, or Enter.
 */
export function GoalCompleteShowcase({
  goal,
  greensCount,
  redsCount,
  totalDaysLogged,
  avgScore,
  totalHours,
  shouldFireConfetti = false,
  onStay,
  onSetNextGoal,
}: GoalCompleteShowcaseProps) {
  const { level } = useMotionLevel();
  const scopeRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const firedConfettiRef = useRef(false);

  const shouldPlay = level !== 'off';
  const [animating, setAnimating] = useState(shouldPlay);
  const [showStats, setShowStats] = useState(!shouldPlay);

  const handleSkip = useCallback(() => {
    if (timelineRef.current) {
      timelineRef.current.progress(1);
    }
    setShowStats(true);
    setAnimating(false);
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
      if (!shouldPlay) return;

      const tl = gsap.timeline({
        defaults: { ease: MOTION_EASINGS.gsapOut },
        onComplete: () => {
          setShowStats(true);
          setAnimating(false);
        },
      });
      timelineRef.current = tl;

      // 1. Mini Journey bar charges cleanly across
      tl.fromTo(
        '.goal-charge-fill',
        { scaleX: 0 },
        { scaleX: 1, duration: 0.65, ease: 'power2.inOut', transformOrigin: 'left center' },
        0
      );

      // 2. Glow ring expands around award emblem + dual-end confetti at full level
      tl.fromTo(
        '.goal-glow-ring',
        { scale: 0.7, opacity: 0.85 },
        { scale: 2.1, opacity: 0, duration: 0.65, ease: 'power2.out' },
        0.55
      );
      tl.call(
        () => {
          if (shouldFireConfetti && !firedConfettiRef.current) {
            firedConfettiRef.current = true;
            void triggerMilestoneConfetti({
              motionLevel: level,
              originElement: barRef.current,
              dualEnds: true,
              particleCount: 72,
            });
          }
        },
        [],
        0.58
      );

      // 3. Headline reveals via staggered line mask
      tl.fromTo(
        '.goal-mask-line',
        { yPercent: 105, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: 0.42, stagger: 0.1 },
        0.78
      );

      // 4. Reveal summary stats (NumberFlow counts up smoothly from 0 -> final)
      tl.call(() => setShowStats(true), [], 1.05);
      tl.fromTo(
        '.goal-stat-tile',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.3, stagger: 0.06 },
        1.05
      );

      // 5. Actions fade in last
      tl.fromTo(
        '.goal-complete-actions',
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.28 },
        1.65
      );
    },
    [goal.id, shouldPlay, shouldFireConfetti]
  );

  const stats = [
    { label: 'Days logged', value: totalDaysLogged },
    { label: 'Emerald days', value: greensCount },
    { label: 'Crimson days', value: redsCount },
    { label: 'Avg score', value: avgScore },
    { label: 'Total hours', value: totalHours, format: { maximumFractionDigits: 1 } },
  ];

  return (
    <div ref={scopeRef} className="relative space-y-5">
      {animating && (
        <button
          type="button"
          data-testid="skip-goal-complete"
          onClick={handleSkip}
          className="compact-target absolute right-2 top-2 z-10 rounded-md border px-2.5 py-1 text-xs font-medium"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          Skip
        </button>
      )}

      <div
        className="rounded-xl border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          backgroundImage: 'var(--gradient-emerald-subtle)',
          borderColor: 'var(--emerald-solid)',
        }}
      >
        {/* Emblem + Expanding Glow Ring */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: 'var(--emerald-soft)' }}>
            <span
              aria-hidden="true"
              className="goal-glow-ring pointer-events-none absolute inset-0 rounded-full border-2"
              style={{ borderColor: 'var(--emerald-solid)', opacity: 0 }}
            />
            <Award className="h-5 w-5" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="overflow-hidden">
              <div className="goal-mask-line text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--emerald-text)' }}>
                Journey Complete
              </div>
            </div>
            <div className="overflow-hidden">
              <div className="goal-mask-line text-lg font-semibold truncate">
                {goal.jobTitle}
              </div>
            </div>
          </div>
        </div>

        {/* Full-charge Mini Journey Bar (Confetti Origin) */}
        <div
          ref={barRef}
          className="h-3.5 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          <div
            className={`goal-charge-fill h-full w-full rounded-full ${level === 'full' ? 'bar-sheen-sweep' : ''}`}
            style={{
              background: 'linear-gradient(90deg, #047857 0%, #0F766E 50%, #10B981 100%)',
            }}
          />
        </div>

        {/* Summary Stats with NumberFlow */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {stats.map((s) => (
            <div
              key={s.label}
              className="goal-stat-tile rounded-lg border px-2.5 py-2 text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                {s.label}
              </div>
              <div className="font-mono-num text-base font-semibold mt-0.5">
                <AnimatedNumber value={showStats ? s.value : 0} format={s.format} />
              </div>
            </div>
          ))}
        </div>

        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Started {formatDateWithYear(goal.startDate)} · Deadline {formatDateWithYear(goal.deadline)}
        </div>
      </div>

      <div className="goal-complete-actions flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onStay}
          className="btn-tactile rounded-lg border px-3.5 py-2 text-sm font-medium"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          Stay on this goal
        </button>
        <button
          type="button"
          onClick={onSetNextGoal}
          className="btn-primary-sheen btn-tactile rounded-lg px-4 py-2 text-sm font-medium"
          style={{
            backgroundColor: 'var(--accent-solid)',
            color: 'var(--accent-solid-fg)',
          }}
        >
          Set next goal
        </button>
      </div>
    </div>
  );
}

export default GoalCompleteShowcase;
