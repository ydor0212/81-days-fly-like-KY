// @generated from workout-cool/src/shared/lib/pose/thresholds.ts sha256=2c1f7603fbafa8a0d2ecf304770730283b562fc35f472f371d880d9f79fcf79a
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

const FORM_RULE_KEYS = new Set([
  "id",
  "view",
  "metric",
  "joints",
  "segment",
  "segment_alt",
  "reference_axis",
  "aggregate",
  "direction",
  "default_limit",
  "min_tolerance",
  "max_tolerance",
  "priority",
  "cue_zh",
  "cue_en",
  "personal_baseline",
]);

/** Zero-dependency validation of the optional 1.2.0 `form` block (Gemini review r03 P0-2). */
function validateForm(value: unknown, where: string): Record<string, unknown> {
  const form = asRecord(value, where);
  rejectUnknown(form, new Set(["primary_view", "rules"]), where);
  if (form.primary_view !== "side" && form.primary_view !== "front") {
    throw new ThresholdConfigError(`${where}: primary_view must be "side" or "front"`);
  }
  if (!Array.isArray(form.rules) || form.rules.length === 0) {
    throw new ThresholdConfigError(`${where}: rules must be a non-empty array`);
  }
  const seen = new Set<string>();
  for (const rawRule of form.rules) {
    const rule = asRecord(rawRule, `${where}.rules[]`);
    rejectUnknown(rule, FORM_RULE_KEYS, `${where}.rules[]`);
    const id = String(rule.id ?? "");
    if (!id || seen.has(id)) {
      throw new ThresholdConfigError(`${where}: rule id missing or duplicated "${id}"`);
    }
    seen.add(id);
    if (rule.view !== "side" && rule.view !== "front" && rule.view !== "any") {
      throw new ThresholdConfigError(`${where}.${id}: invalid view`);
    }
    if (rule.metric !== "triplet_angle" && rule.metric !== "segment_vertical_angle" && rule.metric !== "segment_horizontal_angle" && rule.metric !== "eccentric_ms") {
      throw new ThresholdConfigError(`${where}.${id}: invalid metric`);
    }
    if (rule.aggregate !== "cycle_min" && rule.aggregate !== "cycle_max" && rule.aggregate !== "cycle_value") {
      throw new ThresholdConfigError(`${where}.${id}: invalid aggregate`);
    }
    if (rule.direction !== "max_at_most" && rule.direction !== "min_at_least") {
      throw new ThresholdConfigError(`${where}.${id}: invalid direction`);
    }
    if (typeof rule.default_limit !== "number" || !(rule.default_limit >= 0)) {
      throw new ThresholdConfigError(`${where}.${id}: default_limit must be >= 0`);
    }
    if (typeof rule.priority !== "number" || !Number.isInteger(rule.priority) || rule.priority < 1) {
      throw new ThresholdConfigError(`${where}.${id}: priority must be a positive integer`);
    }
    if (typeof rule.cue_zh !== "string") {
      throw new ThresholdConfigError(`${where}.${id}: cue_zh must be a string`);
    }
    if (rule.reference_axis !== undefined && rule.reference_axis !== "up" && rule.reference_axis !== "down" && rule.reference_axis !== "horizontal") {
      throw new ThresholdConfigError(`${where}.${id}: invalid reference_axis`);
    }
    if (rule.personal_baseline !== undefined && typeof rule.personal_baseline !== "boolean") {
      throw new ThresholdConfigError(`${where}.${id}: personal_baseline must be a boolean`);
    }
    const minTol = rule.min_tolerance === undefined ? 0 : asNumber(rule.min_tolerance, `${where}.${id}.min_tolerance`);
    const maxTol = rule.max_tolerance === undefined ? 0 : asNumber(rule.max_tolerance, `${where}.${id}.max_tolerance`);
    if (minTol < 0 || maxTol < 0 || (maxTol > 0 && minTol > maxTol)) {
      throw new ThresholdConfigError(`${where}.${id}: invalid tolerance range`);
    }
  }
  return form;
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
    if (counting.valley_max_deg !== undefined) {
      const valleyMax = asNumber(counting.valley_max_deg, `exercises.${name}.counting.valley_max_deg`);
      if (!(valleyMax > 0 && valleyMax <= 180)) {
        throw new ThresholdConfigError(`exercises.${name}: valley_max_deg must be in (0,180]`);
      }
    }
    const form = raw.form === undefined ? undefined : validateForm(raw.form, `exercises.${name}.form`);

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
      form: form as unknown as Record<string, unknown> | undefined,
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
