/**
 * Audio feedback for the tracker.
 *
 * Web Audio is the primary channel: Android WebViews (MIUI/ColorOS/HarmonyOS) frequently ship
 * without a TTS engine, so speechSynthesis must never be the only feedback. The AudioContext
 * is created inside the user's "start" gesture to satisfy the autoplay policy.
 */

export interface AudioFeedback {
  beep(frequency?: number, durationMs?: number): void;
  milestone(): void;
  /** `lang` selects the TTS voice locale; the tracker passes the active UI language. */
  speak(text: string, lang?: string): void;
  close(): void;
}

export function createAudioFeedback(): AudioFeedback {
  let context: AudioContext | null = null;

  const ensure = (): AudioContext | null => {
    if (typeof window === "undefined") {
      return null;
    }
    if (!context) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        return null;
      }
      context = new Ctor();
    }
    if (context.state === "suspended") {
      void context.resume();
    }
    return context;
  };

  const tone = (frequency: number, durationMs: number) => {
    const ctx = ensure();
    if (!ctx) {
      return;
    }
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + durationMs / 1000);
  };

  return {
    beep(frequency = 880, durationMs = 90) {
      tone(frequency, durationMs);
    },
    milestone() {
      tone(660, 120);
      window.setTimeout(() => tone(990, 160), 130);
    },
    speak(text: string, lang = "zh-CN") {
      try {
        if (typeof window === "undefined" || !window.speechSynthesis) {
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = 1.1;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      } catch {
        // TTS is an optional enhancement: silently ignore unsupported engines.
      }
    },
    close() {
      try {
        window.speechSynthesis?.cancel();
        void context?.close();
      } catch {
        // ignore
      }
      context = null;
    },
  };
}
