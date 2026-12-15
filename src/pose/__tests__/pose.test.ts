/**
 * Rimline pose parity test — runs with `node --import tsx --test`.
 *
 * The fixtures are produced by workout-pose-lab/scripts/07_make_rep_eval_fixtures.py and copied
 * here by `pose:sync-engine`, so this asserts the synced engine still reproduces the Python
 * reference: raw angles < 1e-9, smoothed < 1e-6, and per-frame stage/reps identical.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { angleFromTriplet, fuseJointAngles } from "../engine/angles";
import { SEEK_PEAK, SEEK_VALLEY, ValleyCounter } from "../engine/counter";
import { StreamingSavGol } from "../engine/smoothing";
import { FormEvaluator, calibrateFormLimits, type FormSpec } from "../engine/form";
import { formatPoseCopy, getPoseCopy, localizedRuleCue, localizeCalibrationError } from "../ui-copy";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "fixtures");

interface Counting {
  prominence_frac: number;
  min_rep_ms: number;
  envelope_ms: number;
  warmup_ms: number;
  min_prominence_deg: number;
  max_prominence_deg: number;
  valley_max_deg?: number;
}

interface Expected {
  raw: Array<number | null>;
  smoothed: Array<number | null>;
  stages: string[];
  reps_trace: number[];
  reps: number;
}

interface VideoFixture {
  kind: "video";
  fps: number;
  width: number;
  height: number;
  config: {
    joints: Array<{ triplet: [number, number, number]; weight: number }>;
    min_visibility: number;
    fusion: "visible_weighted_mean" | "dominant_side";
    counting: Counting;
  };
  frames: { xs: Array<Array<number | null>>; ys: Array<Array<number | null>>; vis: Array<Array<number | null>> };
  expected: Expected;
}

interface SyntheticFixture {
  kind: "synthetic";
  fps: number;
  counting: Counting;
  raw: Array<number | null>;
  expected: Expected;
}

const num = (value: number | null): number => (value === null ? Number.NaN : value);

function runPipeline(raw: number[], fps: number, counting: Counting) {
  const smoother = new StreamingSavGol();
  const counter = new ValleyCounter({
    prominenceFrac: counting.prominence_frac,
    minRepMs: counting.min_rep_ms,
    envelopeMs: counting.envelope_ms,
    warmupMs: counting.warmup_ms,
    minProminenceDeg: counting.min_prominence_deg,
    maxProminenceDeg: counting.max_prominence_deg,
    valleyMaxDeg: counting.valley_max_deg ?? 180,
  });
  const smoothed: number[] = [];
  const stages: string[] = [];
  const repsTrace: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const value = smoother.push(raw[i]);
    smoothed.push(value);
    const state = counter.update(value, Math.round((i * 1000) / fps));
    stages.push(state.stage === SEEK_VALLEY ? SEEK_VALLEY : SEEK_PEAK);
    repsTrace.push(state.reps);
  }
  return { smoothed, stages, repsTrace, reps: counter.state.reps };
}

function videoRaw(fixture: VideoFixture): number[] {
  const { joints, min_visibility: minVisibility, fusion } = fixture.config;
  const raw: number[] = [];
  for (let frame = 0; frame < fixture.frames.xs.length; frame += 1) {
    const xs = fixture.frames.xs[frame].map(num);
    const ys = fixture.frames.ys[frame].map(num);
    const vis = fixture.frames.vis[frame].map(num);
    const angles = joints.map((joint) =>
      angleFromTriplet(xs, ys, vis, joint.triplet, fixture.width, fixture.height, minVisibility),
    );
    const visibilities = joints.map((joint) => Math.min(vis[joint.triplet[0]], vis[joint.triplet[1]], vis[joint.triplet[2]]));
    raw.push(fuseJointAngles(angles, joints.map((joint) => joint.weight), visibilities, minVisibility, fusion));
  }
  return raw;
}

function assertClose(actual: number[], expected: Array<number | null>, tolerance: number, label: string) {
  assert.equal(actual.length, expected.length, `${label}: length`);
  for (let i = 0; i < expected.length; i += 1) {
    if (expected[i] === null) {
      assert.ok(Number.isNaN(actual[i]), `${label}[${i}] should be NaN`);
    } else {
      assert.ok(Math.abs(actual[i] - (expected[i] as number)) < tolerance, `${label}[${i}] expected ${expected[i]} got ${actual[i]}`);
    }
  }
}

const allFiles = readdirSync(FIXTURES).filter((name) => name.endsWith(".json"));
const files = allFiles.filter((name) => !name.startsWith("form_"));

test("pose fixtures are present", () => {
  assert.ok(files.length >= 6, `expected at least 6 fixtures, found ${files.length}`);
});

for (const file of files) {
  const payload = JSON.parse(readFileSync(join(FIXTURES, file), "utf-8")) as VideoFixture | SyntheticFixture;
  test(`${file}: parity with the Python reference`, () => {
    if (payload.kind === "video") {
      const raw = videoRaw(payload);
      assertClose(raw, payload.expected.raw, 1e-9, "raw");
      const result = runPipeline(raw, payload.fps, payload.config.counting);
      assertClose(result.smoothed, payload.expected.smoothed, 1e-6, "smoothed");
      assert.deepEqual(result.stages, payload.expected.stages);
      assert.deepEqual(result.repsTrace, payload.expected.reps_trace);
      assert.equal(result.reps, payload.expected.reps);
    } else {
      const raw = payload.raw.map(num);
      const result = runPipeline(raw, payload.fps, payload.counting);
      assertClose(result.smoothed, payload.expected.smoothed, 1e-6, "smoothed");
      assert.deepEqual(result.stages, payload.expected.stages);
      assert.deepEqual(result.repsTrace, payload.expected.reps_trace);
      assert.equal(result.reps, payload.expected.reps);
    }
  });
}

test("pose UI copy: zh/en keys stay in lockstep and role cues follow the active language", () => {
  const zh = getPoseCopy(true);
  const en = getPoseCopy(false);
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  for (const value of [...Object.values(zh), ...Object.values(en)]) {
    assert.ok(String(value).trim().length > 0);
  }
  assert.equal(zh.lang, "zh");
  assert.equal(en.lang, "en");
  assert.equal(zh.speechLang, "zh-CN");
  assert.equal(en.speechLang, "en-US");
  assert.equal(formatPoseCopy(en.sourcePersonal, { samples: 4 }), "Personal calibration · 4 samples");
  const rule = { cue_zh: "收紧核心", cue_en: "Brace your core" };
  assert.equal(localizedRuleCue(rule, true, en.genericCue), "收紧核心");
  assert.equal(localizedRuleCue(rule, false, en.genericCue), "Brace your core");
  assert.equal(localizedRuleCue({ cue_zh: "打厚码" }, false, en.genericCue), "打厚码");
  assert.equal(localizedRuleCue(undefined, false, en.genericCue), "Watch your form");
  assert.match(localizeCalibrationError(new Error("need at least 3 reps, got 2"), zh), /至少需要 3 次/);
  assert.match(localizeCalibrationError(new Error("movement span 20.0° below 25°"), zh), /动作幅度 20\.0°/);
  assert.equal(localizeCalibrationError(new Error("detection rate 0.80 below 0.9"), en), "detection rate 0.80 below 0.9");
});

interface FormFrame {
  xs: Array<number | null>;
  ys: Array<number | null>;
  vis: Array<number | null>;
  tMs: number;
  smoothed: number;
}

interface FormFixture {
  kind: "form";
  width: number;
  height: number;
  form: FormSpec;
  limit_overrides?: Record<string, number>;
  frames: FormFrame[];
  expected: Array<{
    ruleId: string;
    value: number | null;
    limit: number | null;
    violated: boolean | null;
    skipped: boolean;
  }>;
}

interface FormLimitsFixture {
  kind: "form_limits";
  form: FormSpec;
  samples: Record<string, number[]>;
  expected: Record<string, { median: number; mad: number; tol: number; limit: number; samples: number }>;
}

const formFiles = allFiles.filter((name) => name.startsWith("form_"));

test("form fixtures are present", () => {
  assert.ok(formFiles.length >= 4, `expected at least 4 form fixtures, found ${formFiles.length}`);
});

for (const file of formFiles) {
  const payload = JSON.parse(readFileSync(join(FIXTURES, file), "utf-8")) as FormFixture | FormLimitsFixture;
  test(`${file}: form parity with the Python reference`, () => {
    if (payload.kind === "form_limits") {
      const limits = calibrateFormLimits(payload.form, payload.samples);
      assert.deepEqual(Object.keys(limits).sort(), Object.keys(payload.expected).sort());
      for (const key of Object.keys(payload.expected)) {
        assert.ok(Math.abs(limits[key].limit - payload.expected[key].limit) < 1e-6, `${key}: limit`);
        assert.ok(Math.abs(limits[key].tol - payload.expected[key].tol) < 1e-6, `${key}: tol`);
      }
      return;
    }
    const evaluator = new FormEvaluator(payload.form, payload.width, payload.height, 0.5, payload.limit_overrides ?? {});
    for (const frame of payload.frames) {
      evaluator.push(frame.xs.map(num), frame.ys.map(num), frame.vis.map(num), frame.tMs, frame.smoothed);
    }
    const results = evaluator.finishCycle();
    assert.deepEqual(results.map((r) => r.ruleId), payload.expected.map((r) => r.ruleId));
    for (let i = 0; i < results.length; i += 1) {
      const got = results[i];
      const want: FormFixture["expected"][number] = payload.expected[i];
      assert.equal(got.skipped, want.skipped);
      assert.equal(got.violated, want.violated);
      if (want.value === null) {
        assert.equal(got.value, null);
      } else {
        assert.ok(Math.abs((got.value as number) - want.value) < 0.06, `${want.ruleId}: value`);
      }
      if (want.limit === null) {
        assert.equal(got.limit, null);
      } else {
        assert.ok(Math.abs((got.limit as number) - want.limit) < 1e-6, `${want.ruleId}: limit`);
      }
    }
  });
}
