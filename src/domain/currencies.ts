import { APP_CONFIG } from '../config/app-config';
import { addDays, diffDays } from './dates';
import type { CurrencyCode } from './types';

export interface CurrencyMeta {
  code: CurrencyCode;
  name: string;
  symbol: string;
  smallExpenseThreshold: number;
}

export interface CurrencyLockStatus {
  isLocked: boolean;
  daysRemaining: number;
  unlockDate: string;
  lockWindowDays: number;
  reason: 'initial' | 'subsequent' | null;
}

export const SUPPORTED_CURRENCIES: CurrencyMeta[] = [
  {
    code: 'GHS',
    name: 'Ghanaian Cedi',
    symbol: 'GH₵',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.GHS,
  },
  {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.USD,
  },
  {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.EUR,
  },
  {
    code: 'GBP',
    name: 'British Pound',
    symbol: '£',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.GBP,
  },
  {
    code: 'NGN',
    name: 'Nigerian Naira',
    symbol: '₦',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.NGN,
  },
  {
    code: 'KES',
    name: 'Kenyan Shilling',
    symbol: 'KSh',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.KES,
  },
  {
    code: 'ZAR',
    name: 'South African Rand',
    symbol: 'R',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.ZAR,
  },
  {
    code: 'CAD',
    name: 'Canadian Dollar',
    symbol: 'CA$',
    smallExpenseThreshold: APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency.CAD,
  },
];

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyMeta> = Object.fromEntries(
  SUPPORTED_CURRENCIES.map((c) => [c.code, c])
) as Record<CurrencyCode, CurrencyMeta>;

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCY_MAP[currency];
  const sign = amount < 0 ? '−' : '';
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}${meta.symbol}${formatted}`;
}

/**
 * Strict currency lock rules:
 * - First change is allowed only 60 days after `currencyFirstSetAt`.
 * - After any change, the next change is allowed only 30 days after `currencyLastChangedAt`.
 */
export function getCurrencyLockStatus(
  currencyFirstSetAt: string,
  currencyLastChangedAt: string | null,
  today: string
): CurrencyLockStatus {
  const isInitial = currencyLastChangedAt === null;
  const anchorDate = isInitial ? currencyFirstSetAt : currencyLastChangedAt;
  const lockWindowDays = isInitial
    ? APP_CONFIG.currencyLockDays.initial
    : APP_CONFIG.currencyLockDays.subsequent;

  const elapsed = diffDays(anchorDate, today);
  const unlockDate = addDays(anchorDate, lockWindowDays);
  const daysRemaining = Math.max(0, lockWindowDays - elapsed);
  const isLocked = daysRemaining > 0;

  return {
    isLocked,
    daysRemaining,
    unlockDate,
    lockWindowDays,
    reason: isLocked ? (isInitial ? 'initial' : 'subsequent') : null,
  };
}
