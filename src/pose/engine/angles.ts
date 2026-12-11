// @generated from workout-cool/src/shared/lib/pose/angles.ts sha256=fd691319ba3913a1a891a5b7b65b630fc324efb01531fb0d206620f24df756e4
/**
 * Joint-angle maths in the single agreed coordinate space (`image_2d_aspect`).
 * Mirrors `pose_lab/angles.py` — same formulas, same NaN rules, no third-party deps.
 */

export type Triplet = readonly [number, number, number];
export type FusionMode = "visible_weighted_mean" | "dominant_side";

const MIN_VECTOR_NORM = 1e-8;

export function visibilityOf(visibility: ArrayLike<number>, triplet: Triplet): number {
  const [a, b, c] = triplet;
  return Math.min(visibility[a], visibility[b], visibility[c]);
}

export function angleFromTriplet(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  visibility: ArrayLike<number>,
  triplet: Triplet,
  width: number,
  height: number,
  minVisibility = 0.5,
): number {
  const [a, b, c] = triplet;
  const vis = visibilityOf(visibility, triplet);
  if (!Number.isFinite(vis) || vis < minVisibility) {
    return Number.NaN;
  }

  const ax = xs[a] * width;
  const ay = ys[a] * height;
  const bx = xs[b] * width;
  const by = ys[b] * height;
  const cx = xs[c] * width;
  const cy = ys[c] * height;
  if (![ax, ay, bx, by, cx, cy].every(Number.isFinite)) {
    return Number.NaN;
  }

  const bax = ax - bx;
  const bay = ay - by;
  const bcx = cx - bx;
  const bcy = cy - by;
  const normBa = Math.hypot(bax, bay);
  const normBc = Math.hypot(bcx, bcy);
  if (normBa < MIN_VECTOR_NORM || normBc < MIN_VECTOR_NORM) {
    return Number.NaN;
  }

  const cosine = Math.min(1, Math.max(-1, (bax * bcx + bay * bcy) / (normBa * normBc)));
  return (Math.acos(cosine) * 180) / Math.PI;
}

export function fuseJointAngles(
  angles: number[],
  weights: number[],
  visibilities: number[],
  minVisibility: number,
  fusion: FusionMode = "visible_weighted_mean",
): number {
  const valid: Array<{ angle: number; weight: number; vis: number }> = [];
  for (let i = 0; i < angles.length; i += 1) {
    const angle = angles[i];
    const vis = visibilities[i];
    const weight = weights[i];
    if (Number.isFinite(angle) && Number.isFinite(vis) && vis >= minVisibility && weight > 0) {
      valid.push({ angle, weight, vis });
    }
  }
  if (valid.length === 0) {
    return Number.NaN;
  }
  if (fusion === "dominant_side") {
    return valid.reduce((best, item) => (item.vis > best.vis ? item : best)).angle;
  }
  let weightSum = 0;
  for (const item of valid) {
    weightSum += item.weight;
  }
  if (weightSum <= 0) {
    return Number.NaN;
  }
  let total = 0;
  for (const item of valid) {
    total += item.angle * item.weight;
  }
  return total / weightSum;
}
