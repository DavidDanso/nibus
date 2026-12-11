import { useMotionLevel } from '../../motion/MotionProvider';
import type { AmbientTone } from '../../motion/motion-logic';
import { MOTION_DURATIONS } from '../../motion/tokens';

interface AmbientAuroraProps {
  tone: AmbientTone;
  resolvedTheme: 'light' | 'dark';
}

/**
 * Harbor & Sky ambient aurora colors (full motion only, behind solid surfaces):
 * - neutral: #2E86F0 and #1A9CC2
 * - emerald: #3DD39A (dark) / #0B8F63 (light)
 * - amber: #F2B544
 * - never rose or crimson
 * Opacity ~0.10 in light, ~0.14 in dark.
 */
const TONE_RGB: Record<'light' | 'dark', Record<AmbientTone, [string, string, string]>> = {
  light: {
    neutral: ['46, 134, 240', '26, 156, 194', '46, 134, 240'],
    emerald: ['11, 143, 99', '26, 156, 194', '11, 143, 99'],
    amber: ['242, 181, 68', '46, 134, 240', '242, 181, 68'],
  },
  dark: {
    neutral: ['46, 134, 240', '26, 156, 194', '46, 134, 240'],
    emerald: ['61, 211, 154', '26, 156, 194', '61, 211, 154'],
    amber: ['242, 181, 68', '46, 134, 240', '242, 181, 68'],
  },
};

const TONES: readonly AmbientTone[] = ['neutral', 'emerald', 'amber'];

/**
 * Subtle ambient aurora backdrop: 3 large blurred radial gradients drifting slowly
 * (64s–88s transform-only loops) behind solid card surfaces.
 * - Active ONLY at motion level 'full'.
 * - Crossfades smoothly between tones over 1.2s (compositor-only opacity).
 * - Never renders crimson/rose (no shaming).
 * - Pauses automatically when the browser tab is hidden.
 */
export function AmbientAurora({ tone, resolvedTheme }: AmbientAuroraProps) {
  const { level, isTabHidden } = useMotionLevel();

  if (level !== 'full') return null;

  const [d1, d2, d3] = MOTION_DURATIONS.auroraLoopSeconds;
  const alpha = resolvedTheme === 'dark' ? 0.14 : 0.1;
  const alphaSoft = resolvedTheme === 'dark' ? 0.11 : 0.08;

  return (
    <div
      aria-hidden="true"
      data-aurora-tone={tone}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
      style={{ contain: 'strict' }}
    >
      {TONES.map((layerTone) => {
        const active = layerTone === tone;
        const layerPlayState = active && !isTabHidden ? 'running' : 'paused';
        const [c1, c2, c3] = TONE_RGB[resolvedTheme][layerTone];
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
                background: `radial-gradient(circle, rgba(${c1}, ${alpha}) 0%, rgba(${c1}, ${(alpha * 0.45).toFixed(3)}) 38%, rgba(${c1}, 0) 72%)`,
                animationDuration: `${d1}s`,
                animationPlayState: layerPlayState,
              }}
            />
            <div
              className="aurora-orb aurora-orb-2"
              style={{
                background: `radial-gradient(circle, rgba(${c2}, ${alphaSoft}) 0%, rgba(${c2}, ${(alphaSoft * 0.45).toFixed(3)}) 38%, rgba(${c2}, 0) 72%)`,
                animationDuration: `${d2}s`,
                animationPlayState: layerPlayState,
              }}
            />
            <div
              className="aurora-orb aurora-orb-3"
              style={{
                background: `radial-gradient(circle, rgba(${c3}, ${alphaSoft}) 0%, rgba(${c3}, ${(alphaSoft * 0.45).toFixed(3)}) 38%, rgba(${c3}, 0) 72%)`,
                animationDuration: `${d3}s`,
                animationPlayState: layerPlayState,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
