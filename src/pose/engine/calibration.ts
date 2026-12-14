// @generated from workout-cool/src/shared/lib/pose/calibration.ts sha256=efc3f6c4f09947ff74a38c16ae2d951f72c8d26fdccbcd1681738b1b28c4daaf
/**
 * User-level calibration maths (pure, zero-dependency, synced to Rimline).
 *
 * A 30-second calibration (3-5 clean reps) is more useful than global tuning because camera
 * angle, body proportions and range of motion dominate the fixed thresholds. The formulas
 * come from plan r02 §1 / Gemini review r01 (P0-1): median + proportional margin, and the
 * user's amplitude S must drive the ValleyCounter parameters, not just the HUD reference.
 */

import type { ExerciseConfig } from "./thresholds";

export interface CalibrationInput {
  minima: number[];
  maxima: number[];
  cycleMs: number[];
  detectionRate: number;
}

export interface CalibrationResult {
  angleDown: number;
  angleUp: number;
  minProminenceDeg: number;
  maxProminenceDeg: number;
  minRepMs: number;
  prominenceFrac: number;
  margin: number;
  span: number;
  samples: number;
}

export class CalibrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalibrationError";
  }
}

const MIN_SPAN_DEG = 25;
const MIN_SAMPLES = 3;
const MIN_DETECTION_RATE = 0.9;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function percentile(values: number[], pct: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) {
    return 0;
  }
  const k = ((sorted.length - 1) * pct) / 100;
  const low = Math.floor(k);
  const high = Math.min(low + 1, sorted.length - 1);
  return low === high ? sorted[low] : sorted[low] + (sorted[high] - sorted[low]) * (k - low);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function calibrateFromSamples(input: CalibrationInput): CalibrationResult {
  const { minima, maxima, cycleMs, detectionRate } = input;
  const samples = Math.min(minima.length, maxima.length, cycleMs.length);
  if (samples < MIN_SAMPLES) {
    throw new CalibrationError(`need at least ${MIN_SAMPLES} reps, got ${samples}`);
  }
  if (!(detectionRate >= MIN_DETECTION_RATE)) {
    throw new CalibrationError(`detection rate ${detectionRate.toFixed(2)} below ${MIN_DETECTION_RATE}`);
  }

  const mLow = median(minima);
  const mHigh = median(maxima);
  const span = mHigh - mLow;
  if (!(span >= MIN_SPAN_DEG)) {
    throw new CalibrationError(`movement span ${span.toFixed(1)}° below ${MIN_SPAN_DEG}°`);
  }

  const hysteresis = 8;
  const margin = clamp(0.12 * span, 5, 12);
  // The margin must relax INWARD from the user's own extremes (never outside them).
  let angleDown = clamp(mLow + margin, 5, 170);
  let angleUp = clamp(mHigh - margin, 10, 175);
  if (angleUp - angleDown <= 2 * hysteresis) {
    const mid = (angleDown + angleUp) / 2;
    angleDown = Math.max(5, mid - hysteresis - 2);
    angleUp = Math.min(175, mid + hysteresis + 2);
  }

  const minProminenceDeg = clamp(0.35 * span, 10, 45);
  const maxProminenceDeg = clamp(0.65 * span, 20, 75);
  // Cycle low percentile (not the median) so a pause in one rep does not shrink the merge window.
  const minRepMs = clamp(Math.round(percentile(cycleMs, 10) * 0.75), 450, 1500);

  return {
    angleDown: Math.round(angleDown * 10) / 10,
    angleUp: Math.round(angleUp * 10) / 10,
    minProminenceDeg: Math.round(minProminenceDeg * 10) / 10,
    maxProminenceDeg: Math.round(maxProminenceDeg * 10) / 10,
    minRepMs,
    prominenceFrac: 0.45,
    margin: Math.round(margin * 10) / 10,
    span: Math.round(span * 10) / 10,
    samples,
  };
}

/** Overlay a user calibration on top of the global exercise config. */
export function applyCalibration(base: ExerciseConfig, calibration: CalibrationResult): ExerciseConfig {
  return {
    ...base,
    angleDown: calibration.angleDown,
    angleUp: calibration.angleUp,
    counting: {
      ...base.counting,
      prominence_frac: calibration.prominenceFrac,
      min_rep_ms: calibration.minRepMs,
      min_prominence_deg: calibration.minProminenceDeg,
      max_prominence_deg: calibration.maxProminenceDeg,
    },
  };
}

export interface CalibrationStoreEntry extends CalibrationResult {
  exercise: string;
  createdAt: string;
  device?: string;
  facing?: string;
}

export interface CalibrationStore {
  schema_version: 1;
  by_exercise: Record<string, CalibrationStoreEntry>;
}

export const CALIBRATION_STORAGE_KEY = "pose_calibration_v1";

/** Parse a persisted calibration store; corrupt or unknown versions fall back to empty. */
export function parseCalibrationStore(raw: string | null): CalibrationStore {
  if (!raw) {
    return { schema_version: 1, by_exercise: {} };
  }
  try {
    const payload = JSON.parse(raw) as Partial<CalibrationStore>;
    if (payload.schema_version !== 1 || !payload.by_exercise || typeof payload.by_exercise !== "object") {
      return { schema_version: 1, by_exercise: {} };
    }
    const byExercise: Record<string, CalibrationStoreEntry> = {};
    for (const [key, value] of Object.entries(payload.by_exercise)) {
      const entry = value as CalibrationStoreEntry;
      if (
        entry &&
        Number.isFinite(entry.angleDown) &&
        Number.isFinite(entry.angleUp) &&
        Number.isFinite(entry.minRepMs) &&
        entry.angleDown > 0 &&
        entry.angleUp > entry.angleDown
      ) {
        byExercise[key] = entry;
      }
    }
    return { schema_version: 1, by_exercise: byExercise };
  } catch {
    return { schema_version: 1, by_exercise: {} };
  }
}
