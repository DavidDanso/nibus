import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { useGSAP } from '@gsap/react';
import type { DependencyList, RefObject } from 'react';
import type { MotionLevel } from '../domain/types';

gsap.registerPlugin(Flip, DrawSVGPlugin, useGSAP);

export { gsap, Flip, DrawSVGPlugin, useGSAP };

/**
 * Runs a GSAP animation callback inside @gsap/react's useGSAP + gsap.matchMedia()
 * so timelines, tweens, and inline styles revert automatically on unmount, dependency change,
 * or OS prefers-reduced-motion transitions.
 *
 * IMPORTANT: Only import this module from lazy-loaded components/chunks so GSAP stays out
 * of the initial route bundle.
 */
export function useMatchedGsap(
  scope: RefObject<HTMLElement | null>,
  motionLevel: MotionLevel,
  run: (ctx: { gsap: typeof gsap; mm: gsap.MatchMedia; level: MotionLevel }) => void,
  deps: DependencyList
): void {
  useGSAP(
    () => {
      if (motionLevel === 'off') return;
      const mm = gsap.matchMedia();
      mm.add(
        {
          allowMotion: '(prefers-reduced-motion: no-preference)',
          reduceMotion: '(prefers-reduced-motion: reduce)',
        },
        (context) => {
          const cond = context.conditions;
          // If OS requests reduced motion, only allow when user explicitly opted into 'subtle'
          if (cond?.reduceMotion && motionLevel !== 'subtle') {
            return;
          }
          run({ gsap, mm, level: motionLevel });
        }
      );
      return () => mm.revert();
    },
    { scope, dependencies: [motionLevel, ...deps], revertOnUpdate: true }
  );
}
