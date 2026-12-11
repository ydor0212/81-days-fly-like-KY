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

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "fixtures");

interface Counting {
  prominence_frac: number;
  min_rep_ms: number;
  envelope_ms: number;
  warmup_ms: number;
  min_prominence_deg: number;
  max_prominence_deg: number;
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

const files = readdirSync(FIXTURES).filter((name) => name.endsWith(".json"));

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
