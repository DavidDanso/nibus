import type { MotionLevel } from '../domain/types';
import { loadGsap } from './gsap-loader';
import { MOTION_DURATIONS, MOTION_EASINGS } from './tokens';

export interface SaveFlipOptions {
  sourceRect: { left: number; top: number; width: number; height: number } | null;
  formattedAmount: string;
  mode: 'expense' | 'income';
  motionLevel: MotionLevel;
}

function triggerCardRipple(targetEl: HTMLElement): void {
  const card = targetEl.closest('section') ?? targetEl.parentElement;
  if (!card) return;
  const ripple = document.createElement('span');
  ripple.setAttribute('aria-hidden', 'true');
  ripple.style.cssText =
    'position:absolute;inset:0;border-radius:inherit;pointer-events:none;' +
    'border:1.5px solid var(--accent-solid);opacity:0.45;transform:scale(0.99);' +
    'transition:transform 420ms cubic-bezier(0.22,1,0.36,1),opacity 420ms ease-out;';
  card.appendChild(ripple);
  requestAnimationFrame(() => {
    ripple.style.transform = 'scale(1.015)';
    ripple.style.opacity = '0';
  });
  globalThis.setTimeout(() => ripple.remove(), 460);
}

/**
 * Runs GSAP Flip save feedback after an expense or income is persisted to IndexedDB:
 * - At 'off': instant, no visual flight.
 * - At 'subtle': subtle card ripple on the Money Today total card.
 * - At 'full': amount pill travels via GSAP Flip from the modal input rect into [data-flip-money-total],
 *   with a clean geometric coin SVG drop for income and a subtle card ripple on arrival.
 */
export async function runSaveFlipAnimation({
  sourceRect,
  formattedAmount,
  mode,
  motionLevel,
}: SaveFlipOptions): Promise<void> {
  if (typeof window === 'undefined' || motionLevel === 'off') return;

  const target = document.querySelector<HTMLElement>('[data-flip-money-total="true"]');
  if (!target) return;

  if (motionLevel === 'subtle' || !sourceRect) {
    triggerCardRipple(target);
    return;
  }

  try {
    const { gsap, Flip } = await loadGsap();
    const targetRect = target.getBoundingClientRect();
    if (targetRect.width <= 0 || targetRect.height <= 0) {
      triggerCardRipple(target);
      return;
    }

    const overlay = document.createElement('div');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:60;';

    const pill = document.createElement('div');
    pill.style.cssText =
      `position:fixed;left:${Math.round(sourceRect.left)}px;top:${Math.round(sourceRect.top)}px;` +
      'display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:9999px;' +
      'font-family:var(--font-mono);font-size:13px;font-weight:600;white-space:nowrap;' +
      'background:var(--bg-elevated);border:1px solid var(--border-strong);box-shadow:var(--shadow-md);' +
      `color:${mode === 'income' ? 'var(--emerald-text)' : 'var(--text-primary)'};`;

    if (mode === 'income') {
      // Minimal geometric coin SVG (no cartoon art)
      const coin = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      coin.setAttribute('width', '14');
      coin.setAttribute('height', '14');
      coin.setAttribute('viewBox', '0 0 16 16');
      coin.setAttribute('fill', 'none');
      coin.innerHTML =
        '<circle cx="8" cy="8" r="6.5" stroke="var(--emerald-solid)" stroke-width="1.5" fill="var(--emerald-soft)"/>' +
        '<circle cx="8" cy="8" r="3" stroke="var(--amber-solid)" stroke-width="1.2"/>';
      pill.appendChild(coin);
    }

    const text = document.createElement('span');
    text.textContent = `${mode === 'income' ? '+' : '−'}${formattedAmount}`;
    pill.appendChild(text);

    overlay.appendChild(pill);
    document.body.appendChild(overlay);

    const state = Flip.getState(pill);

    pill.style.left = `${Math.round(targetRect.left + 8)}px`;
    pill.style.top = `${Math.round(targetRect.top + 4)}px`;

    Flip.from(state, {
      duration: MOTION_DURATIONS.medium,
      ease: MOTION_EASINGS.gsapOut,
      scale: true,
      onComplete: () => {
        triggerCardRipple(target);
        if (mode === 'income') {
          gsap.to(pill, {
            y: 6,
            opacity: 0,
            scale: 0.88,
            duration: 0.22,
            ease: 'power2.in',
            onComplete: () => overlay.remove(),
          });
        } else {
          gsap.to(pill, {
            opacity: 0,
            scale: 0.92,
            duration: 0.16,
            ease: 'power2.out',
            onComplete: () => overlay.remove(),
          });
        }
      },
    });
  } catch {
    triggerCardRipple(target);
  }
}
