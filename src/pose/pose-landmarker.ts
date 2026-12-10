/**
 * MediaPipe PoseLandmarker wrapper for the Rimline app.
 *
 * - loads WASM + model from the local `public/mediapipe` bundle (no CDN, works offline)
 * - tries the GPU delegate first and silently falls back to CPU when the WebView rejects it
 * - one instance per tracking session; the caller owns `close()`
 */
import type { PoseLandmarker, PoseLandmarkerResult } from "@mediapipe/tasks-vision";

export type Delegate = "GPU" | "CPU";

export interface PoseEngine {
  landmarker: PoseLandmarker;
  delegate: Delegate;
}

const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const MODEL_PATH = `${import.meta.env.BASE_URL}mediapipe/models/pose_landmarker_full.task`;

async function create(wasmFileset: unknown, delegate: Delegate): Promise<PoseLandmarker> {
  const vision = await import("@mediapipe/tasks-vision");
  const { PoseLandmarker } = vision;
  return PoseLandmarker.createFromOptions(wasmFileset as never, {
    baseOptions: {
      modelAssetPath: MODEL_PATH,
      delegate,
    },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

export async function createPoseEngine(): Promise<PoseEngine> {
  const vision = await import("@mediapipe/tasks-vision");
  const wasmFileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);

  try {
    const landmarker = await create(wasmFileset, "GPU");
    return { landmarker, delegate: "GPU" };
  } catch (error) {
    console.warn("[pose] GPU delegate unavailable, falling back to CPU", error);
    const landmarker = await create(wasmFileset, "CPU");
    return { landmarker, delegate: "CPU" };
  }
}

/** Strictly increasing timestamps are required by the VIDEO running mode. */
export class MonotonicClock {
  private last = -1;

  next(mediaMs: number): number {
    const candidate = Math.round(mediaMs);
    this.last = candidate > this.last ? candidate : this.last + 1;
    return this.last;
  }
}

export type { PoseLandmarkerResult };
