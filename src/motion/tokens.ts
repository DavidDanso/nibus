/**
 * Single source of truth for all Nimbus motion durations, easing curves, spring presets, and caps.
 * Never hardcode animation timings or spring physics inside UI components.
 */

export const MOTION_DURATIONS = {
  instant: 0,
  micro: 0.15,
  fast: 0.2,
  normal: 0.28,
  medium: 0.4,
  slow: 0.55,
  viewTransitionRoute: 0.24,
  viewTransitionTheme: 0.42,
  toneCrossfade: 1.2,
  closeDaySequence: 0.9,
  scoreRevealSequence: 2.2,
  goalCompleteSequence: 2.0,
  heatmapWaveTotal: 0.35,
  emptyStateDraw: 0.7,
  chartMs: 700,
  auroraLoopSeconds: [64, 78, 88] as const,
  /** Career green/red verdict moment timings (total after gauge <= 1.4s, whole reveal <= 3.4s) */
  verdict: {
    gaugeSweep: 1.05,
    redTensionHold: 0.2,
    greenBloom: 0.45,
    ringPulse: 0.52,
    ringStagger: 0.14,
    stampIn: 0.36,
    sparkleDuration: 0.62,
    xpFlightDuration: 0.55,
    outstandingSweepDuration: 0.62,
    vignetteFadeIn: 0.25,
    vignetteFadeOut: 0.42,
    comebackIn: 0.34,
    subtleStampDuration: 0.5,
    pillarDuration: 0.24,
    pillarStagger: 0.09,
    missedPointsDuration: 0.28,
  },
  /** Understanding Log Step Cards & Dial timings */
  understandingLog: {
    dialNeedle: 0.48,
    dialNeedleSubtle: 0.18,
    stepSlide: 0.22,
    tileStagger: 0.035,
  },
} as const;

export const MOTION_EASINGS = {
  /** Primary ease-out for entrances and settling */
  out: [0.22, 1, 0.36, 1] as const,
  /** Smooth symmetric curve for crossfades and slides */
  inOut: [0.4, 0, 0.2, 1] as const,
  /** Crisp UI exit */
  exit: [0.4, 0, 1, 1] as const,
  /** GSAP equivalents */
  gsapOut: 'power3.out',
  gsapHeavyOut: 'power4.out',
  gsapSmooth: 'power2.inOut',
  gsapPop: 'back.out(1.45)',
} as const;

export const MOTION_SPRINGS = {
  snappy: { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.8 },
  gentle: { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.9 },
  pop: { type: 'spring' as const, stiffness: 420, damping: 18, mass: 0.85 },
  indicator: { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.7 },
} as const;

export const MOTION_LIMITS = {
  maxCardTiltDeg: 3,
  maxConfettiParticles: 80,
  maxSparkleParticles: 12,
  verdictEmeraldSparkles: 24,
  verdictOutstandingSparkles: 36,
  verdictStampScaleFrom: 1.25,
  verdictRedDropPx: 6,
  verdictRedVignetteOpacity: 0.12,
  staggerStep: 0.045,
  celebrationPalette: [
    '#2E86F0', // harbor blue
    '#7DB2FF', // sky cobalt
    '#35C9E8', // spark aqua
    '#F2B544', // warm amber
    '#FFFFFF', // crisp white
    '#6EEBB8', // emerald
  ] as const,
} as const;
