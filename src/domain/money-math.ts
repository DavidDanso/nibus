import { APP_CONFIG } from '../config/app-config';

const FACTOR = APP_CONFIG.moneyMinorUnitFactor;

/**
 * Converts a decimal currency amount into exact integer minor units (e.g. cents / pesewas).
 * Avoids floating-point drift on 0.1 + 0.2 style inputs.
 */
export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  // Pre-round to 6 decimal places to neutralize IEEE-754 representation artifacts like 1.005 * 100
  const scaled = Math.round(amount * 1_000_000) / (1_000_000 / FACTOR);
  const rounded = Math.round(scaled);
  return rounded === 0 ? 0 : rounded;
}

export function fromMinorUnits(minorUnits: number): number {
  const value = minorUnits / FACTOR;
  return value === 0 ? 0 : value;
}

export function roundMoney(amount: number): number {
  return fromMinorUnits(toMinorUnits(amount));
}

export function addMoney(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) + toMinorUnits(b));
}

export function subMoney(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

export function sumMoney(amounts: readonly number[]): number {
  let totalMinor = 0;
  for (const amount of amounts) {
    totalMinor += toMinorUnits(amount);
  }
  return fromMinorUnits(totalMinor);
}
