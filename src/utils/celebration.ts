import type { MilestoneMomentId, MotionLevel } from '../domain/types';
import { normalizeConfettiOrigin } from '../motion/motion-logic';
import { MOTION_LIMITS } from '../motion/tokens';

export const CONFETTI_MILESTONE_IDS = [
  'first_green',
  'seven_greens',
  'first_profit_week',
  'goal_completion',
] as const satisfies readonly MilestoneMomentId[];

export function isConfettiEligibleMilestone(id: string): id is MilestoneMomentId {
  return (CONFETTI_MILESTONE_IDS as readonly string[]).includes(id);
}

export const MILESTONE_LABELS: Record<
  MilestoneMomentId,
  { title: string; subtitle: string }
> = {
  first_green: {
    title: 'Milestone reached: First Emerald Day',
    subtitle: 'Your first 75+ career day is on the Journey bar.',
  },
  seven_greens: {
    title: 'Milestone reached: 7 Emerald Days',
    subtitle: 'Seven green days logged — real consistency is taking shape.',
  },
  first_profit_week: {
    title: 'Milestone reached: First Profit Week',
    subtitle: 'Your first completed week finished in positive net across 4+ closed days.',
  },
  goal_completion: {
    title: 'Milestone reached: Career Goal Complete',
    subtitle: 'Your Journey bar is full. Full history is preserved permanently.',
  },
};

export interface MilestoneConfettiOptions {
  motionLevel?: MotionLevel;
  originElement?: HTMLElement | null;
  particleCount?: number;
  spread?: number;
  dualEnds?: boolean;
}

/**
 * Fires a restrained, placed confetti burst ONLY for the 4 milestone moments,
 * ONLY at motion level 'full', and dynamically loads canvas-confetti in its own lazy chunk.
 * Uses emerald, teal, soft gold and white palette with low gravity and <= 80 particles total.
 */
export async function triggerMilestoneConfetti(
  options: MilestoneConfettiOptions = {}
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const level = options.motionLevel ?? (document.documentElement.dataset.motion as MotionLevel | undefined) ?? 'full';
  if (level !== 'full') return false;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return false;

  const { default: confetti } = await import('canvas-confetti');
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const colors = [...MOTION_LIMITS.celebrationPalette];

  if (options.dualEnds && options.originElement) {
    const rect = options.originElement.getBoundingClientRect();
    const leftOrigin = normalizeConfettiOrigin(
      { left: rect.left, top: rect.top, width: 8, height: rect.height },
      viewport
    );
    const rightOrigin = normalizeConfettiOrigin(
      { left: rect.right - 8, top: rect.top, width: 8, height: rect.height },
      viewport
    );
    const halfCount = Math.min(36, Math.floor((options.particleCount ?? 70) / 2));
    void confetti({
      particleCount: halfCount,
      angle: 62,
      spread: 48,
      startVelocity: 26,
      gravity: 0.65,
      scalar: 0.85,
      origin: leftOrigin,
      colors,
      disableForReducedMotion: true,
    });
    void confetti({
      particleCount: halfCount,
      angle: 118,
      spread: 48,
      startVelocity: 26,
      gravity: 0.65,
      scalar: 0.85,
      origin: rightOrigin,
      colors,
      disableForReducedMotion: true,
    });
    return true;
  }

  const rect = options.originElement?.getBoundingClientRect() ?? null;
  const origin = normalizeConfettiOrigin(rect, viewport);
  const count = Math.min(MOTION_LIMITS.maxConfettiParticles, options.particleCount ?? 46);

  void confetti({
    particleCount: count,
    spread: options.spread ?? 56,
    startVelocity: 24,
    gravity: 0.65,
    scalar: 0.85,
    origin,
    colors,
    disableForReducedMotion: true,
  });
  return true;
}
