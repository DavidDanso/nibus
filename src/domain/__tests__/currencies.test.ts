import { describe, expect, it } from 'vitest';
import { formatMoney, getCurrencyLockStatus } from '../currencies';

describe('domain/currencies — strict currency lock rules (mocked dates)', () => {
  const firstSetAt = '2026-01-01';

  it('locks for 60 days immediately after initial onboarding', () => {
    const status = getCurrencyLockStatus(firstSetAt, null, '2026-01-01');
    expect(status.isLocked).toBe(true);
    expect(status.daysRemaining).toBe(60);
    expect(status.unlockDate).toBe('2026-03-02');
    expect(status.reason).toBe('initial');
  });

  it('remains locked on day 59 with 1 day remaining', () => {
    const status = getCurrencyLockStatus(firstSetAt, null, '2026-03-01');
    expect(status.isLocked).toBe(true);
    expect(status.daysRemaining).toBe(1);
    expect(status.reason).toBe('initial');
  });

  it('unlocks on exactly day 60 after initial setup', () => {
    const status = getCurrencyLockStatus(firstSetAt, null, '2026-03-02');
    expect(status.isLocked).toBe(false);
    expect(status.daysRemaining).toBe(0);
    expect(status.reason).toBeNull();
  });

  it('stays unlocked after day 60', () => {
    const status = getCurrencyLockStatus(firstSetAt, null, '2026-04-15');
    expect(status.isLocked).toBe(false);
    expect(status.daysRemaining).toBe(0);
  });

  it('locks for 30 days after a subsequent currency change', () => {
    const changedAt = '2026-03-02';
    const day0 = getCurrencyLockStatus(firstSetAt, changedAt, '2026-03-02');
    expect(day0.isLocked).toBe(true);
    expect(day0.daysRemaining).toBe(30);
    expect(day0.unlockDate).toBe('2026-04-01');
    expect(day0.reason).toBe('subsequent');

    const day29 = getCurrencyLockStatus(firstSetAt, changedAt, '2026-03-31');
    expect(day29.isLocked).toBe(true);
    expect(day29.daysRemaining).toBe(1);

    const day30 = getCurrencyLockStatus(firstSetAt, changedAt, '2026-04-01');
    expect(day30.isLocked).toBe(false);
    expect(day30.daysRemaining).toBe(0);
    expect(day30.reason).toBeNull();
  });

  it('formats currency values cleanly with proper symbols and sign', () => {
    expect(formatMoney(1250.5, 'GHS')).toBe('GH₵1,250.50');
    expect(formatMoney(-42.1, 'USD')).toBe('−$42.10');
    expect(formatMoney(0, 'EUR')).toBe('€0.00');
  });
});
