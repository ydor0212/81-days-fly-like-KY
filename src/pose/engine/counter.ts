// @generated from workout-cool/src/shared/lib/pose/counter.ts sha256=097aebaf7bb1abc233764b25f454e20d21b7500a2eefaa01afe8312b7ca917b6
/**
 * Causal valley counter with an adaptive prominence threshold.
 * Mirrors `pose_lab/counter.py` line by line — same envelope, same state transitions.
 */

export const SEEK_VALLEY = "SEEK_VALLEY" as const;
export const SEEK_PEAK = "SEEK_PEAK" as const;
export type CounterStage = typeof SEEK_VALLEY | typeof SEEK_PEAK;

export interface CounterState {
  stage: CounterStage;
  reps: number;
  lastRepMs: number | null;
}

export interface ValleyCounterOptions {
  prominenceFrac?: number;
  minRepMs?: number;
  envelopeMs?: number;
  warmupMs?: number;
  maxMissingFrames?: number;
  minProminenceDeg?: number;
  maxProminenceDeg?: number;
  valleyMaxDeg?: number;
}

export class ValleyCounter {
  readonly prominenceFrac: number;
  readonly minRepMs: number;
  readonly envelopeMs: number;
  readonly warmupMs: number;
  readonly maxMissingFrames: number;
  readonly minProminenceDeg: number;
  readonly maxProminenceDeg: number;
  readonly valleyMaxDeg: number;

  state: CounterState = { stage: SEEK_VALLEY, reps: 0, lastRepMs: null };

  private envelope: Array<[number, number]> = [];
  private candidate: number | null = null;
  private candidateMs = 0;
  private missing = 0;
  private startedMs: number | null = null;

  constructor(options: ValleyCounterOptions = {}) {
    this.prominenceFrac = options.prominenceFrac ?? 0.45;
    this.minRepMs = options.minRepMs ?? 1200;
    this.envelopeMs = options.envelopeMs ?? 8000;
    this.warmupMs = options.warmupMs ?? 1000;
    this.maxMissingFrames = options.maxMissingFrames ?? 15;
    this.minProminenceDeg = options.minProminenceDeg ?? 6;
    this.maxProminenceDeg = options.maxProminenceDeg ?? 60;
    this.valleyMaxDeg = options.valleyMaxDeg ?? 180;
    if (!(this.prominenceFrac > 0 && this.prominenceFrac < 1)) {
      throw new Error("prominence_frac must be in (0, 1)");
    }
    if (this.minRepMs <= 0 || this.envelopeMs <= 0 || this.warmupMs < 0) {
      throw new Error("time parameters must be positive");
    }
    if (!(this.valleyMaxDeg > 0 && this.valleyMaxDeg <= 180)) {
      throw new Error("valley_max_deg must be in (0, 180]");
    }
  }

  prominence(): number {
    if (this.envelope.length < 2) {
      return this.minProminenceDeg;
    }
    let min = Infinity;
    let max = -Infinity;
    for (const [, value] of this.envelope) {
      if (value < min) {
        min = value;
      }
      if (value > max) {
        max = value;
      }
    }
    const span = max - min;
    return Math.min(Math.max(this.prominenceFrac * span, this.minProminenceDeg), this.maxProminenceDeg);
  }

  reset(keepReps = true): void {
    this.state.stage = SEEK_VALLEY;
    this.candidate = null;
    this.candidateMs = 0;
    this.missing = 0;
    this.startedMs = null;
    if (!keepReps) {
      this.state.reps = 0;
      this.state.lastRepMs = null;
    }
  }

  update(angle: number, tMs: number): CounterState {
    const value = Number(angle);
    if (!Number.isFinite(value)) {
      this.missing += 1;
      if (this.missing > this.maxMissingFrames) {
        this.reset(true);
      }
      return this.state;
    }

    this.missing = 0;
    if (this.startedMs === null) {
      this.startedMs = tMs;
    }
    if (tMs - this.startedMs < this.warmupMs) {
      this.pushEnvelope(value, tMs);
      return this.state;
    }

    this.pushEnvelope(value, tMs);
    const prominence = this.prominence();

    if (this.state.stage === SEEK_VALLEY) {
      if (this.candidate === null || value < this.candidate) {
        this.candidate = value;
        this.candidateMs = tMs;
      } else if (value >= this.candidate + prominence) {
        // Absolute valley gate (Gemini review r01): reject shallow standing wobbles but stay
        // in SEEK_VALLEY and restart the candidate so a mid-descent pause is not swallowed.
        if (this.candidate > this.valleyMaxDeg) {
          this.candidate = value;
          this.candidateMs = tMs;
        } else {
          this.confirmValley(tMs);
        }
      }
    } else if (this.candidate === null || value > this.candidate) {
      this.candidate = value;
      this.candidateMs = tMs;
    } else if (value <= this.candidate - prominence) {
      this.state.stage = SEEK_VALLEY;
      this.candidate = value;
      this.candidateMs = tMs;
    }
    return this.state;
  }

  private confirmValley(tMs: number): void {
    const last = this.state.lastRepMs;
    if (last === null || tMs - last >= this.minRepMs) {
      this.state.reps += 1;
      this.state.lastRepMs = tMs;
    }
    this.state.stage = SEEK_PEAK;
    this.candidate = null;
    this.candidateMs = tMs;
  }

  private pushEnvelope(value: number, tMs: number): void {
    this.envelope.push([tMs, value]);
    while (this.envelope.length > 0 && tMs - this.envelope[0][0] > this.envelopeMs) {
      this.envelope.shift();
    }
  }
}
