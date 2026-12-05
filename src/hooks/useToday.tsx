import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getLocalToday } from '../domain/dates';
import {
  hasLocalDateRolledOver,
  msUntilNextLocalMidnight,
} from '../domain/midnight';

const TodayContext = createContext<string>(getLocalToday());

/**
 * Single shared source of truth for the device's current local date (YYYY-MM-DD).
 * Automatically updates across local midnight and whenever the tab becomes visible or focused.
 */
export function TodayProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState<string>(() => getLocalToday());

  useEffect(() => {
    const checkRollover = () => {
      const now = new Date();
      setToday((prev) => (hasLocalDateRolledOver(prev, now) ? getLocalToday(now) : prev));
    };

    const scheduleMidnight = () => {
      const delay = msUntilNextLocalMidnight(new Date());
      return window.setTimeout(() => {
        checkRollover();
      }, delay);
    };

    const midnightTimer = scheduleMidnight();
    const heartbeat = window.setInterval(checkRollover, 60_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkRollover();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', checkRollover);

    return () => {
      window.clearTimeout(midnightTimer);
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', checkRollover);
    };
  }, [today]);

  return <TodayContext.Provider value={today}>{children}</TodayContext.Provider>;
}

export function useToday(): string {
  return useContext(TodayContext);
}
