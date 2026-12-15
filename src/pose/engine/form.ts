// @generated from workout-cool/src/shared/lib/pose/form.ts sha256=faf7942cbcb596eefd7edb0314c3c143afbc085deed72eb874c14b6e7d56ddf2
/**
 * Deterministic geometry rules for movement quality (round 1, side-view squat).
 * Zero-dependency mirror of `workout-pose-lab/pose_lab/form.py` (Gemini review r01 locked):
 *
 *   - view estimate from shoulder-width / torso-length ratio (side < 0.40, front >= 0.48,
 *     hysteresis in between);
 *   - per-cycle O(1) accumulators; rules are `skipped` (never an error) when the required
 *     view does not match or fewer than 70% of the cycle's frames were valid;
 *   - segment metrics read `segment` / `segment_alt` and pick the higher min-visibility
 *     (near-side) segment instead of hard-coded midpoints;
 *   - absolute thigh-parallel rule uses `segment_horizontal_angle` (standing ~ +90 deg,
 *     parallel ~ 0, hip below knee < 0);
 *   - personal limits come from median + max(min_tolerance, 1.5*MAD); the relative tempo
 *     limit uses max(450, median(eccentric_ms) * 0.55).
 */
import { angleFromTriplet, fuseJointAngles, visibilityOf } from "./angles";

export interface FormRule {
  id: string;
  view: "side" | "front" | "any";
  metric: "triplet_angle" | "segment_vertical_angle" | "segment_horizontal_angle" | "eccentric_ms";
  joints?: Array<{ triplet: [number, number, number]; weight: number }>;
  segment?: [number, number];
  segment_alt?: [number, number];
  reference_axis?: "up" | "down" | "horizontal";
  aggregate: "cycle_min" | "cycle_max" | "cycle_value";
  direction: "max_at_most" | "min_at_least";
  default_limit: number;
  min_tolerance?: number;
  max_tolerance?: number;
  priority: number;
  /** Absolute fallback rules (e.g. squat_depth) are excluded from personal baseline overrides. */
  personal_baseline?: boolean;
  cue_zh: string;
  cue_en?: string;
}

export interface FormSpec {
  primary_view: "side" | "front";
  rules: FormRule[];
}

export interface FormRuleResult {
  ruleId: string;
  value: number | null;
  limit: number | null;
  violated: boolean | null;
  skipped: boolean;
  reason: string;
}

export interface FormLimit {
  median: number;
  mad: number;
  tol: number;
  limit: number;
  samples: number;
}

export const SIDE_RATIO_MAX = 0.4;
export const FRONT_RATIO_MIN = 0.48;
export const MIN_VALID_FRAME_RATIO = 0.7;
export const MIN_VIEW_VISIBILITY = 0.5;
export const MAD_SCALE = 1.5;
/** Shared localStorage key for personal form limits (Web and App use the same contract). */
export const FORM_LIMITS_STORAGE_KEY = "pose_form_limits_v1";

export function shoulderTorsoRatio(
  xs: number[],
  ys: number[],
  vis: number[],
  width: number,
  height: number,
): number | null {
  if (Math.min(vis[11], vis[12], vis[23], vis[24]) < MIN_VIEW_VISIBILITY) {
    return null;
  }
  const shoulderWidthPx = Math.abs(xs[11] - xs[12]) * width;
  const shX = 0.5 * (xs[11] + xs[12]) * width;
  const shY = 0.5 * (ys[11] + ys[12]) * height;
  const hipX = 0.5 * (xs[23] + xs[24]) * width;
  const hipY = 0.5 * (ys[23] + ys[24]) * height;
  const torso = Math.hypot(shX - hipX, shY - hipY);
  if (torso < 1) {
    return null;
  }
  return shoulderWidthPx / torso;
}

export function updateView(ratio: number | null, previous: string | null, primary: "side" | "front" = "side"): string {
  if (previous === null) {
    return primary;
  }
  if (ratio === null) {
    return previous;
  }
  if (ratio < SIDE_RATIO_MAX) {
    return "side";
  }
  if (ratio >= FRONT_RATIO_MIN) {
    return "front";
  }
  return previous;
}

interface RuleAcc {
  minimum: number;
  maximum: number;
  validFrames: number;
  totalFrames: number;
}

function emptyAcc(): RuleAcc {
  return { minimum: Infinity, maximum: -Infinity, validFrames: 0, totalFrames: 0 };
}

export class FormEvaluator {
  private readonly form: FormSpec;
  private readonly width: number;
  private readonly height: number;
  private readonly minVisibility: number;
  private readonly limits: Record<string, number>;
  private readonly acc = new Map<string, RuleAcc>();
  private view: string;
  private angleMin = Infinity;
  private angleMax = -Infinity;
  private tAngleMin: number | null = null;
  private tAngleMax: number | null = null;

  constructor(
    form: FormSpec,
    width: number,
    height: number,
    minVisibility = 0.5,
    limitOverrides: Record<string, number | FormLimit> = {},
  ) {
    this.form = form;
    this.width = width;
    this.height = height;
    this.minVisibility = minVisibility;
    this.view = form.primary_view;
    this.limits = {};
    for (const [key, value] of Object.entries(limitOverrides)) {
      this.limits[key] = typeof value === "number" ? value : value.limit;
    }
    for (const rule of form.rules) {
      this.acc.set(rule.id, emptyAcc());
    }
  }

  currentView(): string {
    return this.view;
  }

  push(xs: number[], ys: number[], vis: number[], tMs: number, smoothedAngle: number | null): void {
    const ratio = shoulderTorsoRatio(xs, ys, vis, this.width, this.height);
    this.view = updateView(ratio, this.view, this.form.primary_view);

    for (const rule of this.form.rules) {
      const acc = this.acc.get(rule.id) as RuleAcc;
      acc.totalFrames += 1;
      const value = this.frameValue(rule, xs, ys, vis);
      if (value === null || !Number.isFinite(value)) {
        continue;
      }
      acc.validFrames += 1;
      acc.minimum = Math.min(acc.minimum, value);
      acc.maximum = Math.max(acc.maximum, value);
    }

    if (smoothedAngle !== null && Number.isFinite(smoothedAngle)) {
      if (smoothedAngle < this.angleMin) {
        this.angleMin = smoothedAngle;
        this.tAngleMin = tMs;
      }
      if (smoothedAngle > this.angleMax) {
        this.angleMax = smoothedAngle;
        this.tAngleMax = tMs;
      }
    }
  }

  private pickSegment(rule: FormRule, vis: number[]): [number, number] | null {
    let best: [number, number, number] | null = null;
    for (const seg of [rule.segment, rule.segment_alt]) {
      if (!seg) {
        continue;
      }
      const [a, b] = seg;
      const value = Math.min(vis[a], vis[b]);
      if (!Number.isFinite(value) || value < this.minVisibility) {
        continue;
      }
      if (best === null || value > best[0]) {
        best = [value, a, b];
      }
    }
    return best === null ? null : [best[1], best[2]];
  }

  private frameValue(rule: FormRule, xs: number[], ys: number[], vis: number[]): number | null {
    if (rule.metric === "triplet_angle") {
      const joints = rule.joints ?? [];
      const angles = joints.map((joint) =>
        angleFromTriplet(xs, ys, vis, joint.triplet, this.width, this.height, this.minVisibility),
      );
      const weights = joints.map((joint) => joint.weight);
      const jointVis = joints.map((joint) => visibilityOf(vis, joint.triplet));
      const fused = fuseJointAngles(angles, weights, jointVis, this.minVisibility, "visible_weighted_mean");
      return Number.isFinite(fused) ? fused : null;
    }
    if (rule.metric === "segment_vertical_angle" || rule.metric === "segment_horizontal_angle") {
      const seg = this.pickSegment(rule, vis);
      if (seg === null) {
        return null;
      }
      const [a, b] = seg;
      const dx = Math.abs(xs[b] - xs[a]) * this.width;
      const dy = (ys[b] - ys[a]) * this.height;
      if (rule.metric === "segment_vertical_angle") {
        return (Math.atan2(dx, Math.max(Math.abs(dy), 1e-6)) * 180) / Math.PI;
      }
      return (Math.atan2(dy, Math.max(dx, 1e-6)) * 180) / Math.PI;
    }
    return null;
  }

  finishCycle(): FormRuleResult[] {
    const results: FormRuleResult[] = [];
    for (const rule of this.form.rules) {
      const acc = this.acc.get(rule.id) as RuleAcc;
      const requiredView = rule.view;
      const validRatio = acc.totalFrames > 0 ? acc.validFrames / acc.totalFrames : 0;

      if (requiredView !== "any" && requiredView !== this.view) {
        results.push({ ruleId: rule.id, value: null, limit: null, violated: null, skipped: true, reason: `view=${this.view}` });
        this.acc.set(rule.id, emptyAcc());
        continue;
      }

      if (rule.metric === "eccentric_ms") {
        if (this.tAngleMin === null || this.tAngleMax === null || this.tAngleMin <= this.tAngleMax) {
          results.push({
            ruleId: rule.id,
            value: null,
            limit: null,
            violated: null,
            skipped: true,
            reason: "no_peak_valley_timestamps",
          });
          this.acc.set(rule.id, emptyAcc());
          continue;
        }
        const value = this.tAngleMin - this.tAngleMax;
        const limit = this.limits[rule.id] ?? rule.default_limit;
        const violated = rule.direction === "min_at_least" ? value < limit : value > limit;
        results.push({ ruleId: rule.id, value: Math.round(value * 10) / 10, limit, violated, skipped: false, reason: "" });
        this.acc.set(rule.id, emptyAcc());
        continue;
      }

      if (validRatio < MIN_VALID_FRAME_RATIO || acc.validFrames === 0) {
        results.push({
          ruleId: rule.id,
          value: null,
          limit: null,
          violated: null,
          skipped: true,
          reason: `valid_ratio=${validRatio.toFixed(2)}`,
        });
        this.acc.set(rule.id, emptyAcc());
        continue;
      }

      const value = rule.aggregate === "cycle_min" ? acc.minimum : acc.maximum;
      const limit = this.limits[rule.id] ?? rule.default_limit;
      const violated = rule.direction === "max_at_most" ? value > limit : value < limit;
      results.push({
        ruleId: rule.id,
        value: Math.round(value * 10) / 10,
        limit,
        violated,
        skipped: false,
        reason: "",
      });
      this.acc.set(rule.id, emptyAcc());
    }
    this.angleMin = Infinity;
    this.angleMax = -Infinity;
    this.tAngleMin = null;
    this.tAngleMax = null;
    return results;
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function calibrateFormLimits(
  form: FormSpec,
  samples: Record<string, number[]>,
): Record<string, FormLimit> {
  const limits: Record<string, FormLimit> = {};
  for (const rule of form.rules) {
    if (rule.personal_baseline === false) {
      continue;
    }
    const values = (samples[rule.id] ?? []).filter((v) => Number.isFinite(v));
    if (values.length < 3) {
      continue;
    }
    const med = median(values);
    const mad = median(values.map((v) => Math.abs(v - med)));
    const minTol = rule.min_tolerance ?? 0;
    const maxTol = rule.max_tolerance ?? 0;
    let tol = Math.max(minTol, MAD_SCALE * mad);
    if (maxTol > 0) {
      tol = Math.min(tol, maxTol);
    }
    let limit: number;
    if (rule.direction === "min_at_least") {
      limit = rule.metric === "eccentric_ms" ? Math.max(450, Math.round(med * 0.55)) : med - tol;
    } else {
      limit = med + tol;
    }
    limits[rule.id] = {
      median: Math.round(med * 10) / 10,
      mad: Math.round(mad * 10) / 10,
      tol: Math.round(tol * 10) / 10,
      limit: Math.round(limit * 10) / 10,
      samples: values.length,
    };
  }
  return limits;
}
