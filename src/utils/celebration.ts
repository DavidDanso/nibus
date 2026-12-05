import confetti from 'canvas-confetti';
import type { MilestoneMomentId } from '../domain/types';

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

/**
 * Fires a brief, restrained confetti burst ONLY for the 4 milestone moments.
 * Skips confetti entirely when prefers-reduced-motion is enabled.
 */
export function triggerMilestoneConfetti(): boolean {
  if (typeof window === 'undefined') return false;
  const prefersReduced = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  if (prefersReduced) return false;

  void confetti({
    particleCount: 38,
    spread: 52,
    startVelocity: 26,
    scalar: 0.85,
    origin: { y: 0.68 },
    colors: ['#047857', '#0F766E', '#34D399', '#CBD5E1'],
    disableForReducedMotion: true,
  });
  return true;
}
