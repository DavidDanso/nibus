import { useMotionLevel } from '../../motion/MotionProvider';
import type { AmbientTone } from '../../motion/motion-logic';
import { MOTION_DURATIONS } from '../../motion/tokens';

interface AmbientAuroraProps {
  tone: AmbientTone;
}

const TONE_PALETTES: Record<AmbientTone, [string, string, string]> = {
  neutral: [
    'radial-gradient(circle, rgba(15, 118, 110, 0.14) 0%, rgba(15, 118, 110, 0) 70%)',
    'radial-gradient(circle, rgba(59, 130, 246, 0.10) 0%, rgba(59, 130, 246, 0) 70%)',
    'radial-gradient(circle, rgba(148, 163, 184, 0.12) 0%, rgba(148, 163, 184, 0) 70%)',
  ],
  emerald: [
    'radial-gradient(circle, rgba(4, 120, 87, 0.18) 0%, rgba(4, 120, 87, 0) 70%)',
    'radial-gradient(circle, rgba(20, 184, 166, 0.14) 0%, rgba(20, 184, 166, 0) 70%)',
    'radial-gradient(circle, rgba(16, 185, 129, 0.11) 0%, rgba(16, 185, 129, 0) 70%)',
  ],
  amber: [
    'radial-gradient(circle, rgba(217, 119, 6, 0.16) 0%, rgba(217, 119, 6, 0) 70%)',
    'radial-gradient(circle, rgba(245, 158, 11, 0.12) 0%, rgba(245, 158, 11, 0) 70%)',
    'radial-gradient(circle, rgba(15, 118, 110, 0.09) 0%, rgba(15, 118, 110, 0) 70%)',
  ],
};

const TONES: readonly AmbientTone[] = ['neutral', 'emerald', 'amber'];

/**
 * Subtle ambient aurora backdrop: 3 large blurred radial gradients drifting slowly
 * (64s–88s transform-only loops) behind solid card surfaces.
 * - Active ONLY at motion level 'full'.
 * - Crossfades smoothly between tones over 1.2s (compositor-only opacity).
 * - Never renders crimson (no shaming).
 * - Pauses automatically when the browser tab is hidden.
 */
export function AmbientAurora({ tone }: AmbientAuroraProps) {
  const { level, isTabHidden } = useMotionLevel();

  if (level !== 'full') return null;

  const [d1, d2, d3] = MOTION_DURATIONS.auroraLoopSeconds;
  const playState = isTabHidden ? 'paused' : 'running';

  return (
    <div
      aria-hidden="true"
      data-aurora-tone={tone}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {TONES.map((layerTone) => {
        const active = layerTone === tone;
        const [g1, g2, g3] = TONE_PALETTES[layerTone];
        return (
          <div
            key={layerTone}
            className="absolute inset-0"
            style={{
              opacity: active ? 1 : 0,
              transition: `opacity ${MOTION_DURATIONS.toneCrossfade}s cubic-bezier(0.4, 0, 0.2, 1)`,
            }}
          >
            <div
              className="aurora-orb aurora-orb-1"
              style={{
                background: g1,
                animationDuration: `${d1}s`,
                animationPlayState: playState,
              }}
            />
            <div
              className="aurora-orb aurora-orb-2"
              style={{
                background: g2,
                animationDuration: `${d2}s`,
                animationPlayState: playState,
              }}
            />
            <div
              className="aurora-orb aurora-orb-3"
              style={{
                background: g3,
                animationDuration: `${d3}s`,
                animationPlayState: playState,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
