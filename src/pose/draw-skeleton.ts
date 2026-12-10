/**
 * Canvas skeleton renderer for the 33 BlazePose landmarks.
 * Rendering only — the incoming frame is never mirrored for inference, the mirror flag here
 * flips the drawing canvas in CSS instead (see PoseTrackerModal).
 */
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export const POSE_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8],
  [9, 10],
  [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

const MIN_VISIBILITY = 0.3;
const LINE_COLOR = "#22d3ee";
const JOINT_COLOR = "#f97316";

export function drawSkeleton(
  context: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[] | undefined,
  width: number,
  height: number,
): void {
  context.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < 33) {
    return;
  }

  context.lineWidth = Math.max(2, width / 320);
  context.strokeStyle = LINE_COLOR;
  for (const [from, to] of POSE_CONNECTIONS) {
    const a = landmarks[from];
    const b = landmarks[to];
    if (!a || !b) {
      continue;
    }
    if ((a.visibility ?? 1) < MIN_VISIBILITY || (b.visibility ?? 1) < MIN_VISIBILITY) {
      continue;
    }
    context.beginPath();
    context.moveTo(a.x * width, a.y * height);
    context.lineTo(b.x * width, b.y * height);
    context.stroke();
  }

  context.fillStyle = JOINT_COLOR;
  for (const landmark of landmarks) {
    if ((landmark.visibility ?? 1) < MIN_VISIBILITY) {
      continue;
    }
    context.beginPath();
    context.arc(landmark.x * width, landmark.y * height, Math.max(2, width / 260), 0, Math.PI * 2);
    context.fill();
  }
}
