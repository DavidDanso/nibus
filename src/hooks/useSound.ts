/**
 * Subtle Web Audio API feedback synthesizer (off by default in Settings).
 * Generates soft tones with zero external audio files.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playToneSequence(
  notes: Array<{ freq: number; delaySec: number; durationSec: number; gain: number }>
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const base = ctx.currentTime;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, base + n.delaySec);

    gainNode.gain.setValueAtTime(0.0001, base + n.delaySec);
    gainNode.gain.exponentialRampToValueAtTime(n.gain, base + n.delaySec + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(
      0.0001,
      base + n.delaySec + n.durationSec
    );

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    osc.start(base + n.delaySec);
    osc.stop(base + n.delaySec + n.durationSec + 0.02);
  }
}

export function playSubtleSound(
  enabled: boolean,
  kind: 'save' | 'green' | 'milestone'
): void {
  if (!enabled) return;
  try {
    if (kind === 'save') {
      playToneSequence([{ freq: 520, delaySec: 0, durationSec: 0.08, gain: 0.03 }]);
    } else if (kind === 'green') {
      playToneSequence([
        { freq: 523.25, delaySec: 0, durationSec: 0.1, gain: 0.035 },
        { freq: 659.25, delaySec: 0.08, durationSec: 0.14, gain: 0.035 },
      ]);
    } else {
      playToneSequence([
        { freq: 523.25, delaySec: 0, durationSec: 0.11, gain: 0.04 },
        { freq: 659.25, delaySec: 0.09, durationSec: 0.11, gain: 0.04 },
        { freq: 783.99, delaySec: 0.18, durationSec: 0.18, gain: 0.045 },
      ]);
    }
  } catch {
    // Ignore Web Audio restrictions cleanly
  }
}
