/**
 * Lightweight Tactile & Micro-Acoustic Haptics Engine
 * - Mobile web / Android WebView: navigator.vibrate()
 * - Subtle optional Web Audio API 2ms mechanical tick (Digital Crown feel)
 */

export type HapticKind = 'tick' | 'heavy' | 'success';

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export function isHapticSoundEnabled(): boolean {
  return soundEnabled;
}

export function setHapticSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!soundEnabled) return null;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playMicroClick(kind: HapticKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'tick') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2150, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.012);
      gain.gain.setValueAtTime(0.018, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.016);
    } else if (kind === 'heavy') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1420, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.022);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);
    } else {
      // Crisp double-harmonic confirmation chime
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.setValueAtTime(1760, now + 0.048);
      gain.gain.setValueAtTime(0.026, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    }
  } catch {
    // Gracefully ignore audio restrictions
  }
}

export function triggerHaptic(kind: HapticKind = 'tick'): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (kind === 'tick') navigator.vibrate(6);
      else if (kind === 'heavy') navigator.vibrate(14);
      else navigator.vibrate([10, 26, 16]);
    } catch {
      // Ignore unsupported vibration
    }
  }

  playMicroClick(kind);
}
