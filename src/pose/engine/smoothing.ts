// @generated from workout-cool/src/shared/lib/pose/smoothing.ts sha256=2bf02b23a82101fab4a26c03e1f5dc2862b31358999b32df00a4f7d6215cc7c7
/**
 * Fixed-delay streaming Savitzky-Golay filter (window 9, quadratic, delay 4).
 * Mirrors `pose_lab/smoothing.py`: identical taps, identical NaN policy, no dependencies.
 */

export const WINDOW = 9;
export const DELAY = 4;
export const MAX_INTERP_GAP = 2;

const RAW_TAPS = [-21, 14, 39, 54, 59, 54, 39, 14, -21] as const;
export const SAVGOL_COEFFICIENTS: readonly number[] = RAW_TAPS.map((tap) => tap / 231);

export class StreamingSavGol {
  private buffer: number[] = [];
  private readonly window = WINDOW;
  private readonly maxInterpGap = MAX_INTERP_GAP;

  get delay(): number {
    return DELAY;
  }

  reset(): void {
    this.buffer = [];
  }

  push(value: number): number {
    this.buffer.push(value);
    if (this.buffer.length > this.window) {
      this.buffer.shift();
    }
    if (this.buffer.length < this.window) {
      return Number.NaN;
    }

    const windowValues = this.buffer.slice();
    const nanMask = windowValues.map((v) => !Number.isFinite(v));
    const nanCount = nanMask.filter(Boolean).length;
    if (nanCount === 0) {
      return convolve(windowValues);
    }
    if (nanCount > this.maxInterpGap) {
      return Number.NaN;
    }
    if (nanMask[0] || nanMask[nanMask.length - 1]) {
      return Number.NaN;
    }
    return convolve(interpolate(windowValues, nanMask));
  }
}

function convolve(values: number[]): number {
  let total = 0;
  for (let i = 0; i < SAVGOL_COEFFICIENTS.length; i += 1) {
    total += SAVGOL_COEFFICIENTS[i] * values[i];
  }
  return total;
}

function interpolate(values: number[], nanMask: boolean[]): number[] {
  const clean = values.slice();
  const validIndices: number[] = [];
  for (let i = 0; i < nanMask.length; i += 1) {
    if (!nanMask[i]) {
      validIndices.push(i);
    }
  }
  for (let i = 0; i < nanMask.length; i += 1) {
    if (!nanMask[i]) {
      continue;
    }
    let left = -1;
    let right = -1;
    for (const index of validIndices) {
      if (index < i) {
        left = index;
      }
      if (index > i && right === -1) {
        right = index;
      }
    }
    const span = right - left;
    const t = (i - left) / span;
    clean[i] = values[left] + (values[right] - values[left]) * t;
  }
  return clean;
}

export function smoothSeriesStreaming(values: number[]): number[] {
  const smoother = new StreamingSavGol();
  return values.map((value) => smoother.push(value));
}
