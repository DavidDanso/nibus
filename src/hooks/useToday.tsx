import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getLocalToday } from '../domain/dates';
import { resolveCareerCutoffTime } from '../domain/day-status';
import { msUntilNextCareerBoundary } from '../domain/midnight';

export interface ClockContextValue {
  /** Current local date formatted as YYYY-MM-DD. */
  today: string;
  /** Last reconciled local wall-clock timestamp (re-computed on cutoff, midnight, visibilitychange, and focus). */
  now: Date;
  /** Resolved daily career cutoff time ("HH:mm", default "21:00"). */
  cutoffTime: string;
}

const initialNow = new Date();
const ClockContext = createContext<ClockContextValue>({
  today: getLocalToday(initialNow),
  now: initialNow,
  cutoffTime: resolveCareerCutoffTime(undefined),
});

interface TodayProviderProps {
  children: ReactNode;
  cutoffTime?: string | null;
}

/**
 * Single shared source of truth for local date and Career cutoff clock state.
 * - Reconciles immediately on open, visibilitychange, and window focus (sleep/wake/throttling safe).
 * - While open, arms ONE DST-safe setTimeout for the next boundary (today's cutoff, then local midnight).
 * - Zero 1-second polling.
 */
export function TodayProvider({ children, cutoffTime }: TodayProviderProps) {
  const resolvedCutoff = resolveCareerCutoffTime(cutoffTime);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const syncNow = () => {
      setNow(new Date());
    };

    const { delayMs } = msUntilNextCareerBoundary(new Date(), resolvedCutoff);
    const boundaryTimer = window.setTimeout(syncNow, delayMs);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', syncNow);

    return () => {
      window.clearTimeout(boundaryTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', syncNow);
    };
  }, [now, resolvedCutoff]);

  const value = useMemo<ClockContextValue>(
    () => ({
      today: getLocalToday(now),
      now,
      cutoffTime: resolvedCutoff,
    }),
    [now, resolvedCutoff]
  );

  return (
    <ClockContext.Provider value={value}>{children}</ClockContext.Provider>
  );
}

export function useToday(): string {
  return useContext(ClockContext).today;
}

export function useClock(): ClockContextValue {
  return useContext(ClockContext);
}
