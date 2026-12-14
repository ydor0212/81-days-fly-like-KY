// @generated from workout-cool/src/shared/lib/pose/thresholds.ts sha256=863a319f32f3306cda8dc1d5a583edb53535a96ae33f331f9e746e5d9d9b661c
/**
 * Threshold contract validation — ZERO third-party dependencies.
 *
 * Mirrors `pose_lab/thresholds.py`: the same invariants are enforced at runtime so a broken
 * `exercise-thresholds.json` can never silently produce NaN angles or endless counting.
 * Rimline copies this file verbatim through `sync-engine`, so it must not import zod (the
 * Rimline app does not ship it).
 */

export type FusionMode = "visible_weighted_mean" | "dominant_side";
export type AngleSpace = "image_2d_aspect" | "world_3d";

export interface JointSpec {
  name: string;
  triplet: [number, number, number];
  weight: number;
}

export interface SmoothingSpec {
  method: "streaming_savgol";
  window_frames: number;
  polyorder: number;
  delay_frames: number;
  max_interp_gap?: number;
}

export interface CountingSpec {
  mode: "valley";
  prominence_frac: number;
  min_rep_ms: number;
  envelope_ms: number;
  warmup_ms: number;
  min_prominence_deg: number;
  max_prominence_deg: number;
  valley_max_deg?: number;
}

export interface ExerciseConfig {
  name: string;
  displayNameZh: string;
  joints: JointSpec[];
  fusion: FusionMode;
  angleDown: number;
  angleUp: number;
  hysteresis: number;
  minVisibility: number;
  minPhaseFrames: number;
  maxMissingFrames: number;
  smoothing: SmoothingSpec;
  counting: CountingSpec;
  form?: Record<string, unknown>;
}

export class ThresholdConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThresholdConfigError";
  }
}

const DEFAULT_SMOOTHING: SmoothingSpec = {
  method: "streaming_savgol",
  window_frames: 9,
  polyorder: 2,
  delay_frames: 4,
  max_interp_gap: 2,
};

const DEFAULT_COUNTING: CountingSpec = {
  mode: "valley",
  prominence_frac: 0.45,
  min_rep_ms: 1200,
  envelope_ms: 8000,
  warmup_ms: 1000,
  min_prominence_deg: 6,
  max_prominence_deg: 60,
};

const DEFAULT_KEYS = new Set([
  "hysteresis",
  "min_visibility",
  "min_phase_frames",
  "max_missing_frames",
  "fusion",
  "smoothing",
  "counting",
]);

const TOP_KEYS = new Set([
  "schema_version",
  "model",
  "model_sha256",
  "angle_space",
  "generated_by",
  "generated_at",
  "sync_meta",
  "defaults",
  "exercises",
]);

const EXERCISE_KEYS = new Set([
  "form",
  "display_name_zh",
  "joints",
  "angle_down",
  "angle_up",
  "hysteresis",
  "min_visibility",
  "fusion",
  "min_phase_frames",
  "max_missing_frames",
  "smoothing",
  "counting",
  "calibration",
]);

const JOINT_KEYS = new Set(["name", "triplet", "weight"]);
const COUNTING_KEYS = new Set([
  "mode",
  "prominence_frac",
  "min_rep_ms",
  "envelope_ms",
  "warmup_ms",
  "min_prominence_deg",
  "max_prominence_deg",
  "valley_max_deg",
]);
const SYNC_META_KEYS = new Set(["source_path", "synced_at", "source_sha256"]);

function rejectUnknown(value: Record<string, unknown>, allowed: Set<string>, where: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new ThresholdConfigError(`${where}: unknown field "${key}"`);
    }
  }
}

function asRecord(value: unknown, where: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ThresholdConfigError(`${where}: expected an object`);
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ThresholdConfigError(`${where}: expected a finite number`);
  }
  return value;
}

export function parseThresholds(payload: unknown): Record<string, ExerciseConfig> {
  const root = asRecord(payload, "thresholds");
  rejectUnknown(root, TOP_KEYS, "thresholds");

  const schemaVersion = String(root.schema_version ?? "");
  const major = Number.parseInt(schemaVersion.split(".")[0] ?? "", 10);
  if (!Number.isInteger(major) || major !== 1) {
    throw new ThresholdConfigError(`thresholds: unsupported schema_version "${schemaVersion}"`);
  }
  if (typeof root.model !== "string" || root.model.length === 0) {
    throw new ThresholdConfigError("thresholds: `model` is required");
  }
  const angleSpace = String(root.angle_space ?? "image_2d_aspect");
  if (angleSpace !== "image_2d_aspect" && angleSpace !== "world_3d") {
    throw new ThresholdConfigError(`thresholds: unknown angle_space "${angleSpace}"`);
  }
  if (root.sync_meta !== undefined) {
    rejectUnknown(asRecord(root.sync_meta, "sync_meta"), SYNC_META_KEYS, "sync_meta");
  }

  const defaults = { ...DEFAULT_SMOOTHING };
  const defaultRecord = root.defaults === undefined ? {} : asRecord(root.defaults, "defaults");
  rejectUnknown(defaultRecord, DEFAULT_KEYS, "defaults");
  const hysteresis = defaultRecord.hysteresis === undefined ? 8 : asNumber(defaultRecord.hysteresis, "defaults.hysteresis");
  const minVisibility =
    defaultRecord.min_visibility === undefined ? 0.5 : asNumber(defaultRecord.min_visibility, "defaults.min_visibility");
  const minPhaseFrames =
    defaultRecord.min_phase_frames === undefined ? 4 : asNumber(defaultRecord.min_phase_frames, "defaults.min_phase_frames");
  const maxMissingFrames =
    defaultRecord.max_missing_frames === undefined ? 15 : asNumber(defaultRecord.max_missing_frames, "defaults.max_missing_frames");
  const defaultFusion = (defaultRecord.fusion as FusionMode | undefined) ?? "visible_weighted_mean";
  const defaultCounting: CountingSpec = {
    ...DEFAULT_COUNTING,
    ...((defaultRecord.counting as Partial<CountingSpec> | undefined) ?? {}),
  };
  const defaultSmoothing: SmoothingSpec = {
    ...defaults,
    ...((defaultRecord.smoothing as Partial<SmoothingSpec> | undefined) ?? {}),
  };

  const exercises = asRecord(root.exercises, "exercises");
  const names = Object.keys(exercises);
  if (names.length === 0) {
    throw new ThresholdConfigError("thresholds: `exercises` must not be empty");
  }

  const configs: Record<string, ExerciseConfig> = {};
  for (const name of names) {
    const raw = asRecord(exercises[name], `exercises.${name}`);
    rejectUnknown(raw, EXERCISE_KEYS, `exercises.${name}`);

    const jointsRaw = raw.joints;
    if (!Array.isArray(jointsRaw) || jointsRaw.length === 0) {
      throw new ThresholdConfigError(`exercises.${name}: \`joints\` is required and must be non-empty`);
    }
    const joints: JointSpec[] = jointsRaw.map((joint, index) => {
      const record = asRecord(joint, `exercises.${name}.joints[${index}]`);
      rejectUnknown(record, JOINT_KEYS, `exercises.${name}.joints[${index}]`);
      const triplet = record.triplet;
      if (!Array.isArray(triplet) || triplet.length !== 3) {
        throw new ThresholdConfigError(`exercises.${name}.joints[${index}]: triplet must have 3 entries`);
      }
      const parsed = triplet.map((value) => asNumber(value, `exercises.${name}.joints[${index}].triplet`));
      if (parsed.some((value) => !Number.isInteger(value) || value < 0 || value > 32)) {
        throw new ThresholdConfigError(`exercises.${name}.joints[${index}]: triplet indices must be integers in [0,32]`);
      }
      if (new Set(parsed).size !== 3) {
        throw new ThresholdConfigError(`exercises.${name}.joints[${index}]: triplet indices must be distinct`);
      }
      const weight = asNumber(record.weight, `exercises.${name}.joints[${index}].weight`);
      if (weight <= 0) {
        throw new ThresholdConfigError(`exercises.${name}.joints[${index}]: weight must be > 0`);
      }
      return { name: String(record.name ?? ""), triplet: parsed as [number, number, number], weight };
    });
    const weightSum = joints.reduce((sum, joint) => sum + joint.weight, 0);
    if (Math.abs(weightSum - 1) > 1e-6) {
      throw new ThresholdConfigError(`exercises.${name}: joint weights must sum to 1.0 (got ${weightSum.toFixed(4)})`);
    }

    const angleDown = asNumber(raw.angle_down, `exercises.${name}.angle_down`);
    const angleUp = asNumber(raw.angle_up, `exercises.${name}.angle_up`);
    const exerciseHysteresis = raw.hysteresis === undefined ? hysteresis : asNumber(raw.hysteresis, `exercises.${name}.hysteresis`);
    if (!(angleDown > 0 && angleDown < angleUp && angleUp < 180)) {
      throw new ThresholdConfigError(`exercises.${name}: need 0 < angle_down < angle_up < 180`);
    }
    if (angleUp - angleDown <= 2 * exerciseHysteresis) {
      throw new ThresholdConfigError(`exercises.${name}: angle_up - angle_down must exceed 2 * hysteresis`);
    }

    const fusion = (raw.fusion as FusionMode | undefined) ?? defaultFusion;
    if (fusion !== "visible_weighted_mean" && fusion !== "dominant_side") {
      throw new ThresholdConfigError(`exercises.${name}: unknown fusion "${String(fusion)}"`);
    }

    const minVisRaw = raw.min_visibility === undefined ? minVisibility : asNumber(raw.min_visibility, `exercises.${name}.min_visibility`);
    if (!(minVisRaw > 0 && minVisRaw <= 1)) {
      throw new ThresholdConfigError(`exercises.${name}: min_visibility must be in (0,1]`);
    }

    const counting: CountingSpec = {
      ...defaultCounting,
      ...((raw.counting as Partial<CountingSpec> | undefined) ?? {}),
    };
    rejectUnknown(counting as unknown as Record<string, unknown>, COUNTING_KEYS, `exercises.${name}.counting`);
    if (counting.mode !== "valley") {
      throw new ThresholdConfigError(`exercises.${name}: unsupported counting mode "${String(counting.mode)}"`);
    }
    if (!(counting.prominence_frac > 0 && counting.prominence_frac < 1)) {
      throw new ThresholdConfigError(`exercises.${name}: prominence_frac must be in (0,1)`);
    }

    configs[name] = {
      name,
      displayNameZh: String(raw.display_name_zh ?? ""),
      joints,
      fusion,
      angleDown,
      angleUp,
      hysteresis: exerciseHysteresis,
      minVisibility: minVisRaw,
      minPhaseFrames: raw.min_phase_frames === undefined ? minPhaseFrames : asNumber(raw.min_phase_frames, `exercises.${name}.min_phase_frames`),
      maxMissingFrames:
        raw.max_missing_frames === undefined ? maxMissingFrames : asNumber(raw.max_missing_frames, `exercises.${name}.max_missing_frames`),
      smoothing: defaultSmoothing,
      counting,
      form: (raw.form as Record<string, unknown> | undefined) ?? undefined,
    };
  }
  return configs;
}

/** Parse a JSON string; JSON syntax errors surface as ThresholdConfigError, never as a crash. */
export function parseThresholdsJson(text: string): Record<string, ExerciseConfig> {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    throw new ThresholdConfigError(`thresholds: invalid JSON (${(error as Error).message})`);
  }
  return parseThresholds(payload);
}
