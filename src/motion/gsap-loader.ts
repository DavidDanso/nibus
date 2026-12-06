/**
 * Lazy loader for GSAP core plus Flip and DrawSVGPlugin only.
 * Loaded on first use (or idle after first paint) so GSAP lives in its own async chunk
 * and never increases the initial route bundle.
 */

export interface LoadedGsap {
  gsap: typeof import('gsap').gsap;
  Flip: typeof import('gsap/Flip').Flip;
  DrawSVGPlugin: typeof import('gsap/DrawSVGPlugin').DrawSVGPlugin;
}

let cachedPromise: Promise<LoadedGsap> | null = null;

export function loadGsap(): Promise<LoadedGsap> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      import('gsap'),
      import('gsap/Flip'),
      import('gsap/DrawSVGPlugin'),
    ])
      .then(([gsapMod, flipMod, drawMod]) => {
        const gsap = gsapMod.gsap;
        const Flip = flipMod.Flip;
        const DrawSVGPlugin = drawMod.DrawSVGPlugin;
        gsap.registerPlugin(Flip, DrawSVGPlugin);
        return { gsap, Flip, DrawSVGPlugin };
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  return cachedPromise;
}

/**
 * Optionally prewarms the GSAP chunk during browser idle time after first paint
 * when motion is enabled. Swallows navigation-abort errors cleanly.
 */
export function prewarmGsapOnIdle(): void {
  if (typeof window === 'undefined') return;
  const run = () => {
    void loadGsap().catch(() => {});
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout: 3000 });
  } else {
    globalThis.setTimeout(run, 1200);
  }
}
