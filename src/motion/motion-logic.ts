import { fromMinorUnits, toMinorUnits } from '../domain/money-math';
import type { CurrencyCode, MotionLevel } from '../domain/types';

export type AmbientTone = 'emerald' | 'neutral' | 'amber';

export interface AmbientToneInput {
  todayCareerResult?: 'green' | 'red' | 'rest' | 'pendingQuiz' | null;
  todayMoneyNet?: number | null;
  todayMoneyHasEntries?: boolean;
  capRatio?: number | null;
}

export type StreakFlameTierName = 'none' | 'small' | 'medium' | 'large' | 'blaze';

export interface StreakFlameTier {
  tier: StreakFlameTierName;
  scale: number;
  hasGlow: boolean;
  hasInnerHighlight: boolean;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ViewportLike {
  width: number;
  height: number;
}

export interface MoneyDisplaySpec {
  value: number;
  minorUnits: number;
  locales: string;
  format: Intl.NumberFormatOptions;
  plainText: string;
}

/**
 * Resolves the effective motion level from the user's setting and the OS prefers-reduced-motion media query.
 * - When OS prefers reduced motion: defaults to 'off', and the user may raise it to at most 'subtle'.
 * - Otherwise: uses the user's chosen setting, defaulting to 'full'.
 */
export function resolveEffectiveMotionLevel(
  userSetting: MotionLevel | undefined,
  osPrefersReduced: boolean
): MotionLevel {
  if (osPrefersReduced) {
    return userSetting === 'subtle' ? 'subtle' : 'off';
  }
  return userSetting ?? 'full';
}

/**
 * Chooses the subtle ambient aurora background tone.
 * - Amber when near (>= 85%) or over the daily spending cap.
 * - Emerald when today is a green career day or a profitable money day.
 * - Neutral by default, and NEVER crimson (no shaming on red or loss days).
 */
export function ambientTone(state: AmbientToneInput): AmbientTone {
  if (state.capRatio !== null && state.capRatio !== undefined && state.capRatio >= 0.85) {
    return 'amber';
  }
  if (state.todayCareerResult === 'green') {
    return 'emerald';
  }
  if (
    state.todayMoneyHasEntries !== false &&
    state.todayMoneyNet !== null &&
    state.todayMoneyNet !== undefined &&
    state.todayMoneyNet > 0
  ) {
    return 'emerald';
  }
  return 'neutral';
}

/**
 * Maps a numeric streak count into visual flame tiers.
 * 0 = none, 1-2 = small, 3-6 = medium, 7-13 = large with glow, 14+ = largest with inner highlight.
 */
export function getStreakFlameTier(streak: number): StreakFlameTier {
  const safe = Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0;
  if (safe === 0) {
    return { tier: 'none', scale: 0.85, hasGlow: false, hasInnerHighlight: false };
  }
  if (safe <= 2) {
    return { tier: 'small', scale: 0.9, hasGlow: false, hasInnerHighlight: false };
  }
  if (safe <= 6) {
    return { tier: 'medium', scale: 1.0, hasGlow: false, hasInnerHighlight: false };
  }
  if (safe <= 13) {
    return { tier: 'large', scale: 1.12, hasGlow: true, hasInnerHighlight: false };
  }
  return { tier: 'blaze', scale: 1.22, hasGlow: true, hasInnerHighlight: true };
}

/**
 * Normalizes a DOM element's bounding rect center into canvas-confetti's [0..1] viewport origin,
 * clamped gently inside the viewport so particles never fire off-screen.
 */
export function normalizeConfettiOrigin(
  rect: RectLike | null | undefined,
  viewport: ViewportLike
): { x: number; y: number } {
  if (
    !rect ||
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return { x: 0.5, y: 0.65 };
  }
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const rawX = centerX / viewport.width;
  const rawY = centerY / viewport.height;
  return {
    x: Number(Math.min(0.92, Math.max(0.08, rawX)).toFixed(4)),
    y: Number(Math.min(0.92, Math.max(0.08, rawY)).toFixed(4)),
  };
}

/**
 * Converts a stored money amount through integer minor units to a clean display number,
 * neutralizing IEEE-754 artifacts like 0.1 + 0.2 and -0.
 */
export function moneyToDisplayNumber(amount: number): number {
  const minor = toMinorUnits(amount);
  return fromMinorUnits(minor);
}

/**
 * Produces the Intl.NumberFormat configuration and deterministic plain-text fallback
 * for displaying money amounts in NumberFlow or static text.
 * Uses integer minor-unit normalization first so 0.1 + 0.2 renders as exact .30.
 */
export function getMoneyDisplaySpec(
  amount: number,
  currency: CurrencyCode,
  options?: { showPlusSign?: boolean }
): MoneyDisplaySpec {
  const minorUnits = toMinorUnits(amount);
  const value = fromMinorUnits(minorUnits);
  const locales = 'en-US';
  const format: Intl.NumberFormatOptions = {
    style: 'currency',
    currency,
    currencyDisplay: currency === 'CAD' ? 'symbol' : 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...(options?.showPlusSign ? { signDisplay: 'exceptZero' } : {}),
  };
  const plainText = new Intl.NumberFormat(locales, format).format(value);

  return {
    value,
    minorUnits,
    locales,
    format,
    plainText,
  };
}
