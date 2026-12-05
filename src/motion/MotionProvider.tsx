import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { MotionConfig } from 'framer-motion';
import type { MotionLevel } from '../domain/types';
import { resolveEffectiveMotionLevel } from './motion-logic';
import { prewarmGsapOnIdle } from './gsap-loader';

export interface MotionContextValue {
  /** User's saved preference ('full' | 'subtle' | 'off') */
  userLevel: MotionLevel;
  /** Effective resolved motion level after applying OS prefers-reduced-motion rules */
  level: MotionLevel;
  /** Whether the operating system currently requests reduced motion */
  osPrefersReduced: boolean;
  /** Whether the browser tab is currently hidden (pauses ambient loops) */
  isTabHidden: boolean;
  /** Whether the primary pointer is coarse (touch) — disables tilt/spotlight */
  isCoarsePointer: boolean;
  /** True only when level === 'full' and tab is visible */
  ambientActive: boolean;
}

const MotionContext = createContext<MotionContextValue>({
  userLevel: 'full',
  level: 'full',
  osPrefersReduced: false,
  isTabHidden: false,
  isCoarsePointer: false,
  ambientActive: true,
});

function getOsReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getCoarsePointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

interface MotionProviderProps {
  userMotionLevel?: MotionLevel;
  children: ReactNode;
}

export function MotionProvider({ userMotionLevel, children }: MotionProviderProps) {
  const [osPrefersReduced, setOsPrefersReduced] = useState<boolean>(getOsReducedMotion);
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(getCoarsePointer);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseMq = window.matchMedia('(pointer: coarse)');

    const onReducedChange = (e: MediaQueryListEvent) => setOsPrefersReduced(e.matches);
    const onCoarseChange = (e: MediaQueryListEvent) => setIsCoarsePointer(e.matches);
    const onVisibilityChange = () => setIsTabHidden(document.hidden);

    reducedMq.addEventListener('change', onReducedChange);
    coarseMq.addEventListener('change', onCoarseChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      reducedMq.removeEventListener('change', onReducedChange);
      coarseMq.removeEventListener('change', onCoarseChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const userLevel: MotionLevel = userMotionLevel ?? 'full';
  const level = resolveEffectiveMotionLevel(userMotionLevel, osPrefersReduced);
  const ambientActive = level === 'full' && !isTabHidden;

  // Reflect resolved motion level and tab visibility on <html> for CSS hooks
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = level;
    if (isTabHidden) {
      root.dataset.tabHidden = 'true';
    } else {
      delete root.dataset.tabHidden;
    }
  }, [level, isTabHidden]);

  // Prewarm GSAP lazily on idle only when motion is enabled
  useEffect(() => {
    if (level !== 'off') {
      prewarmGsapOnIdle();
    }
  }, [level]);

  const value = useMemo<MotionContextValue>(
    () => ({
      userLevel,
      level,
      osPrefersReduced,
      isTabHidden,
      isCoarsePointer,
      ambientActive,
    }),
    [userLevel, level, osPrefersReduced, isTabHidden, isCoarsePointer, ambientActive]
  );

  return (
    <MotionContext.Provider value={value}>
      <MotionConfig reducedMotion={level === 'off' ? 'always' : 'never'}>
        {children}
      </MotionConfig>
    </MotionContext.Provider>
  );
}

export function useMotionLevel(): MotionContextValue {
  return useContext(MotionContext);
}
