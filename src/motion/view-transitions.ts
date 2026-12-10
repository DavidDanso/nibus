import { flushSync } from 'react-dom';
import type { NavigateFunction, NavigateOptions, To } from 'react-router-dom';
import type { MotionLevel } from '../domain/types';

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type DocumentWithVT = Document & {
  startViewTransition?: (cb: () => void) => ViewTransitionLike;
};

export function supportsViewTransitions(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof (document as DocumentWithVT).startViewTransition === 'function'
  );
}

/**
 * Navigates between routes with the View Transitions API (cross-fade + 8px slide of main content).
 * Routes focus to #main-content after transition settles for keyboard/AT continuity.
 * Falls back cleanly when unsupported or when motion level is 'off'.
 */
export function navigateWithViewTransition(
  navigate: NavigateFunction,
  to: To,
  motionLevel: MotionLevel,
  options?: NavigateOptions
): void {
  const doc = document as DocumentWithVT;

  const focusMain = () => {
    const main = document.getElementById('main-content');
    if (main && document.activeElement !== main) {
      // Keep focus accessible without scrolling abruptly
      main.focus({ preventScroll: true });
    }
  };

  if (motionLevel === 'off' || !doc.startViewTransition) {
    navigate(to, options);
    return;
  }

  const root = document.documentElement;
  root.dataset.vt = 'route';
  try {
    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        navigate(to, options);
      });
    });
    void transition.ready.catch(() => {});
    void transition.finished
      .catch(() => {})
      .finally(() => {
        if (root.dataset.vt === 'route') {
          delete root.dataset.vt;
        }
        focusMain();
      });
  } catch {
    delete root.dataset.vt;
    navigate(to, options);
  }
}

/**
 * Triggers a circular clip-path View Transition expanding from the clicked theme toggle button.
 * Falls back immediately when unsupported or when motion level is 'off'.
 */
export function switchThemeWithReveal(
  applyTheme: () => void,
  motionLevel: MotionLevel,
  origin?: { x: number; y: number } | HTMLElement | null
): void {
  const doc = document as DocumentWithVT;

  if (motionLevel === 'off' || !doc.startViewTransition) {
    applyTheme();
    return;
  }

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;

  if (origin instanceof HTMLElement) {
    const rect = origin.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  } else if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
    x = origin.x;
    y = origin.y;
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.style.setProperty('--vt-x', `${Math.round(x)}px`);
  root.style.setProperty('--vt-y', `${Math.round(y)}px`);
  root.style.setProperty('--vt-r', `${Math.ceil(endRadius)}px`);
  root.dataset.vt = 'theme';

  try {
    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        applyTheme();
      });
    });
    void transition.ready.catch(() => {});
    void transition.finished
      .catch(() => {})
      .finally(() => {
        if (root.dataset.vt === 'theme') {
          delete root.dataset.vt;
        }
        root.style.removeProperty('--vt-x');
        root.style.removeProperty('--vt-y');
        root.style.removeProperty('--vt-r');
      });
  } catch {
    delete root.dataset.vt;
    applyTheme();
  }
}
