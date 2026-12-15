/**
 * Optical Lab skeleton renderer 2.0 (R3-A) — shared by Rimline App and Workout-Cool Web.
 *
 * - never draws the face landmarks (1-10); only a low-key head ring at landmark 0
 * - near-side chain (ankle-knee-hip-shoulder) drawn as a glowing double stroke; far side muted
 * - semantic colors: thigh goes green when β ≤ limit with a knee-level laser; torso turns amber
 *   when θ exceeds its limit; joints use concentric optical crosshairs
 * - mirroring is handled in geometry (x -> 1 - x) so angle labels stay upright in front camera
 *
 * Rendering only: this file must stay free of engine logic and must remain byte-identical on
 * both ends (asserted by tests/parity or manual copy).
 */
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export type SkeletonPhase = "descending" | "parallel" | "rising" | "gated" | null;

export interface SkeletonOptions {
  mirrored?: boolean;
  betaDeg?: number | null;
  betaLimit?: number;
  thetaDeg?: number | null;
  thetaLimit?: number;
  phase?: SkeletonPhase;
  /** Disable shadowBlur on CPU fallback / low-end devices. */
  glow?: boolean;
  showAngles?: boolean;
}

const CYAN = "#38BDF8";
const GREEN = "#34D399";
const AMBER = "#FBBF24";
const PLATINUM = "#E0F2FE";
const MUTED = "rgba(148,163,184,0.24)";
const HEAD_RING = "rgba(255,255,255,0.42)";
const MIN_VISIBILITY = 0.3;

const LEFT_IDS = [11, 23, 25, 27, 29, 31];
const RIGHT_IDS = [12, 24, 26, 28, 30, 32];

const LEFT_NEAR: ReadonlyArray<readonly [number, number]> = [
  [11, 23],
  [23, 25],
  [25, 27],
];
const RIGHT_NEAR: ReadonlyArray<readonly [number, number]> = [
  [12, 24],
  [24, 26],
  [26, 28],
];

/** All non-face body connections (face points 1-10 are intentionally omitted). */
const BODY_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [11, 12],
  [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [23, 24],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
  [11, 23], [12, 24],
];

interface Point {
  x: number;
  y: number;
  v: number;
}

function project(landmarks: NormalizedLandmark[], index: number, width: number, height: number, mirrored: boolean): Point | null {
  const lm = landmarks[index];
  if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.y)) {
    return null;
  }
  return {
    x: (mirrored ? 1 - lm.x : lm.x) * width,
    y: lm.y * height,
    v: lm.visibility ?? 1,
  };
}

function nearSide(landmarks: NormalizedLandmark[]): "left" | "right" {
  const mean = (ids: number[]) => {
    let sum = 0;
    let n = 0;
    for (const id of ids) {
      const v = landmarks[id]?.visibility;
      if (Number.isFinite(v)) {
        sum += v as number;
        n += 1;
      }
    }
    return n ? sum / n : 0;
  };
  return mean(LEFT_IDS) >= mean(RIGHT_IDS) ? "left" : "right";
}

function strokeSegment(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  color: string,
  width: number,
  glow: boolean,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = width * 2.2;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  if (glow) {
    ctx.shadowBlur = 0;
  }
  // inner platinum core
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = Math.max(1, width * 0.32);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

function crosshair(ctx: CanvasRenderingContext2D, p: Point, color: string, radius: number, glow: boolean): void {
  ctx.save();
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = radius * 1.6;
  }
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(9,9,11,0.85)";
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, radius * 0.28);
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(1.5, radius * 0.24), 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number): void {
  ctx.save();
  ctx.font = `600 ${size}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(2, size * 0.22);
  ctx.strokeStyle = "rgba(0,0,0,0.72)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawSkeleton(
  context: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[] | undefined,
  width: number,
  height: number,
  options: SkeletonOptions = {},
): void {
  context.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < 33) {
    return;
  }
  const mirrored = options.mirrored === true;
  const glow = options.glow !== false;
  const showAngles = options.showAngles !== false;
  const betaLimit = options.betaLimit ?? 15;
  const thetaLimit = options.thetaLimit ?? 50;
  const baseWidth = Math.max(2, width / 300);
  const side = nearSide(landmarks);
  const nearPairs = side === "left" ? LEFT_NEAR : RIGHT_NEAR;
  const nearSet = new Set(nearPairs.map(([a, b]) => `${a}-${b}`));
  const pts = new Map<number, Point>();
  for (let i = 0; i < landmarks.length; i += 1) {
    const p = project(landmarks, i, width, height, mirrored);
    if (p) {
      pts.set(i, p);
    }
  }
  const get = (i: number): Point | null => {
    const p = pts.get(i);
    return p && p.v >= MIN_VISIBILITY ? p : null;
  };

  // 1) far-side + arms: muted single stroke
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const [from, to] of BODY_CONNECTIONS) {
    if (nearSet.has(`${from}-${to}`) || nearSet.has(`${to}-${from}`)) {
      continue;
    }
    const a = get(from);
    const b = get(to);
    if (!a || !b) {
      continue;
    }
    context.strokeStyle = MUTED;
    context.lineWidth = Math.max(1.5, baseWidth * 0.9);
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
  context.restore();

  // 2) semantic segments on the near side
  const hipId = side === "left" ? 23 : 24;
  const kneeId = side === "left" ? 25 : 26;
  const ankleId = side === "left" ? 27 : 28;
  const shoulderId = side === "left" ? 11 : 12;
  const hip = get(hipId);
  const knee = get(kneeId);
  const ankle = get(ankleId);
  const shoulder = get(shoulderId);
  const beta = options.betaDeg ?? null;
  const theta = options.thetaDeg ?? null;

  const thighParallel = beta !== null && Number.isFinite(beta) && beta <= betaLimit;
  const thighColor = thighParallel ? GREEN : options.phase === "descending" ? AMBER : CYAN;
  if (hip && knee) {
    strokeSegment(context, hip, knee, thighColor, baseWidth * 1.7, glow);
    if (thighParallel) {
      // knee-level horizontal laser
      context.save();
      context.setLineDash([7, 6]);
      context.strokeStyle = "rgba(52,211,153,0.75)";
      context.lineWidth = Math.max(1.2, baseWidth * 0.7);
      context.beginPath();
      context.moveTo(knee.x - width * 0.13, knee.y);
      context.lineTo(knee.x + width * 0.13, knee.y);
      context.stroke();
      context.restore();
    }
  }
  const torsoLeaning = theta !== null && Number.isFinite(theta) && theta > thetaLimit;
  const torsoColor = torsoLeaning ? AMBER : PLATINUM;
  if (hip && shoulder) {
    strokeSegment(context, hip, shoulder, torsoColor, baseWidth * 1.5, glow);
    // plumb reference line from hip
    if (torsoLeaning || theta !== null) {
      context.save();
      context.setLineDash([4, 5]);
      context.strokeStyle = torsoLeaning ? "rgba(251,191,36,0.65)" : "rgba(224,242,254,0.35)";
      context.lineWidth = Math.max(1, baseWidth * 0.6);
      context.beginPath();
      context.moveTo(hip.x, hip.y);
      context.lineTo(hip.x, Math.max(0, hip.y - Math.abs(hip.y - shoulder.y) * 1.05));
      context.stroke();
      ctxArc(context, hip, shoulder, torsoLeaning);
      context.restore();
    }
  }
  if (knee && ankle) {
    strokeSegment(context, knee, ankle, CYAN, baseWidth * 1.4, glow);
  }

  // 3) head ring instead of face landmarks (privacy)
  const head = get(0);
  if (head) {
    const shA = get(11);
    const shB = get(12);
    const shoulderSpan = shA && shB ? Math.hypot(shA.x - shB.x, shA.y - shB.y) : width * 0.08;
    const radius = Math.max(width * 0.022, shoulderSpan * 0.36);
    context.save();
    context.strokeStyle = HEAD_RING;
    context.lineWidth = Math.max(1.2, baseWidth * 0.7);
    context.beginPath();
    context.arc(head.x, head.y, radius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  // 4) optical crosshairs on near-side joints
  const jointRadius = Math.max(3.5, baseWidth * 2.1);
  if (shoulder) {
    crosshair(context, shoulder, torsoColor, jointRadius, glow);
  }
  if (hip) {
    crosshair(context, hip, torsoLeaning ? AMBER : PLATINUM, jointRadius, glow);
  }
  if (knee) {
    crosshair(context, knee, thighColor, jointRadius, glow);
  }
  if (ankle) {
    crosshair(context, ankle, CYAN, jointRadius, glow);
  }

  // 5) upright angle labels (mirror-safe because geometry is already mirrored)
  if (showAngles && knee) {
    const label = beta !== null && Number.isFinite(beta) ? `β ${Math.round(beta)}°` : "β --";
    drawLabel(context, label, knee.x + width * 0.05, knee.y - height * 0.03, thighColor, Math.max(12, width / 44));
  }
  if (showAngles && hip && theta !== null && Number.isFinite(theta)) {
    drawLabel(context, `θ ${Math.round(theta)}°`, hip.x + width * 0.05, hip.y + height * 0.06, torsoColor, Math.max(12, width / 44));
  }
}

function ctxArc(ctx: CanvasRenderingContext2D, hip: Point, shoulder: Point, highlight: boolean): void {
  const vertical = Math.atan2(-1, 0); // straight up
  const torsoAngle = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x);
  const r = Math.max(24, Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) * 0.55);
  let diff = torsoAngle - vertical;
  while (diff > Math.PI) {
    diff -= 2 * Math.PI;
  }
  while (diff < -Math.PI) {
    diff += 2 * Math.PI;
  }
  ctx.beginPath();
  ctx.arc(hip.x, hip.y, r, vertical, vertical + diff, diff < 0);
  ctx.strokeStyle = highlight ? "rgba(251,191,36,0.5)" : "rgba(224,242,254,0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
