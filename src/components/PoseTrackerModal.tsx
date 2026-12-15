import { useCallback, useEffect, useRef, useState } from "react";
import { X, Camera, SwitchCamera, Play, Square } from "lucide-react";

import { MonotonicClock, createPoseEngine, type PoseEngine } from "../pose/pose-landmarker";
import { drawSkeleton } from "../pose/draw-skeleton";
import { cameraUnavailableReason, isIOS } from "../pose/platform";
import { createAudioFeedback, type AudioFeedback } from "../pose/audio-feedback";
import { isFillBackAllowed, type ExerciseId } from "../pose/drill-mapper";
import rawThresholds from "../pose/exercise-thresholds.json";
import { angleFromTriplet, fuseJointAngles, visibilityOf } from "../pose/engine/angles";
import { ValleyCounter } from "../pose/engine/counter";
import { StreamingSavGol } from "../pose/engine/smoothing";
import { parseThresholds, type ExerciseConfig } from "../pose/engine/thresholds";
import { applyCalibration, calibrateFromSamples, CalibrationError, parseCalibrationStore, CALIBRATION_STORAGE_KEY, type CalibrationResult } from "../pose/engine/calibration";
import { FormEvaluator, calibrateFormLimits, FORM_LIMITS_STORAGE_KEY, type FormLimit, type FormSpec } from "../pose/engine/form";

const CONFIGS = parseThresholds(rawThresholds);
const DEFAULT_EXERCISE = Object.keys(CONFIGS)[0] ?? "squat";
const CONFIG = CONFIGS.squat ?? CONFIGS[DEFAULT_EXERCISE];
const FORM_SPEC = CONFIG?.form as FormSpec | undefined;
const FORM_LIMITS_KEY = FORM_LIMITS_STORAGE_KEY;
const CALIBRATION_TARGET = 5;

function makeCounter(cfg: ExerciseConfig): ValleyCounter {
  return new ValleyCounter({
    prominenceFrac: cfg.counting.prominence_frac,
    minRepMs: cfg.counting.min_rep_ms,
    envelopeMs: cfg.counting.envelope_ms,
    warmupMs: cfg.counting.warmup_ms,
    maxMissingFrames: cfg.maxMissingFrames,
    minProminenceDeg: cfg.counting.min_prominence_deg,
    maxProminenceDeg: cfg.counting.max_prominence_deg,
    valleyMaxDeg: cfg.counting.valley_max_deg ?? 180,
  });
}

type Status = "idle" | "starting" | "running" | "error";
type Facing = "environment" | "user";

function rulePriority(id: string): number {
  return FORM_SPEC?.rules.find((rule) => rule.id === id)?.priority ?? 99;
}

type SkeletonPhase = "descending" | "parallel" | "rising" | "gated" | null;

/** Near-side thigh horizontal angle β and torso lean θ (same geometry as form.ts). */
function computeBiomechanics(
  xs: number[],
  ys: number[],
  vis: number[],
  width: number,
  height: number,
): { beta: number; theta: number } {
  const meanVis = (ids: number[]) =>
    ids.reduce((sum, id) => sum + (Number.isFinite(vis[id]) ? vis[id] : 0), 0) / ids.length;
  const side = meanVis([11, 23, 25, 27]) >= meanVis([12, 24, 26, 28]) ? "left" : "right";
  const hip = side === "left" ? 23 : 24;
  const knee = side === "left" ? 25 : 26;
  const shoulder = side === "left" ? 11 : 12;
  let beta = Number.NaN;
  let theta = Number.NaN;
  if (
    Number.isFinite(xs[hip]) && Number.isFinite(ys[hip]) && Number.isFinite(xs[knee]) && Number.isFinite(ys[knee]) &&
    (vis[hip] ?? 0) >= 0.5 && (vis[knee] ?? 0) >= 0.5
  ) {
    const dx = Math.abs(xs[knee] - xs[hip]) * width;
    const dy = (ys[knee] - ys[hip]) * height;
    beta = (Math.atan2(dy, Math.max(dx, 1e-6)) * 180) / Math.PI;
  }
  if (
    Number.isFinite(xs[shoulder]) && Number.isFinite(ys[shoulder]) &&
    Number.isFinite(xs[hip]) && Number.isFinite(ys[hip]) &&
    (vis[shoulder] ?? 0) >= 0.5 && (vis[hip] ?? 0) >= 0.5
  ) {
    const dx = Math.abs(xs[shoulder] - xs[hip]) * width;
    const dy = Math.abs(ys[hip] - ys[shoulder]) * height;
    theta = (Math.atan2(dx, Math.max(dy, 1e-6)) * 180) / Math.PI;
  }
  return { beta, theta };
}

const PHASE_LABEL: Record<string, string> = {
  descending: "下蹲离心",
  parallel: "平行锁定 ✓",
  rising: "起身向心",
  gated: "门限拦截",
};

interface QualityEvent {
  rep: number;
  ok: boolean;
  cue: string;
  ruleId: string | null;
  value: number | null;
  limit: number | null;
}

type Sheet = "none" | "more" | "calibration" | "summary";

export interface PoseTrackerModalProps {
  drillName: string;
  targetReps: number;
  exerciseId: ExerciseId | null;
  onComplete: (count: number) => void;
  onClose: () => void;
}

/**
 * Full-screen camera overlay. Round 1 (S2) ships the smoke-test surface: offline model load,
 * GPU→CPU fallback, 33-landmark overlay and an fps/delegate HUD. Rep counting and the
 * GymSessionView write-back are added in S3 on top of the same loop.
 */
export default function PoseTrackerModal({ drillName, targetReps, exerciseId, onComplete, onClose }: PoseTrackerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PoseEngine | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const clockRef = useRef(new MonotonicClock());
  const lastVideoTimeRef = useRef(-1);
  const fpsCounterRef = useRef({ frames: 0, since: 0 });
  const audioRef = useRef<AudioFeedback | null>(null);
  const smootherRef = useRef(new StreamingSavGol());
  const counterRef = useRef<ValleyCounter | null>(null);
  const configRef = useRef<ExerciseConfig>(CONFIG);
  const facingRef = useRef<Facing>("environment");
  const delegateRef = useRef<string>("-");
  const formEvalRef = useRef<FormEvaluator | null>(null);
  const formLimitsRef = useRef<Record<string, number>>({});
  const calRef = useRef({
    active: false,
    minima: [] as number[],
    maxima: [] as number[],
    cycleMs: [] as number[],
    lastRepMs: null as number | null,
    cycleMin: Infinity,
    cycleMax: -Infinity,
    frames: [] as Array<{ angle: number; tMs: number }>,
    ruleSamples: {} as Record<string, number[]>,
    evaluator: null as FormEvaluator | null,
  });
  const badgeTimerRef = useRef<number | null>(null);
  const passBadgeTimerRef = useRef<number | null>(null);
  const sheetRef = useRef<Sheet>("none");
  const qualityRef = useRef({ session: {} as Record<string, number>, lastRule: null as string | null, streak: 0, lastSpeakMs: 0 });

  const [calibration, setCalibration] = useState<CalibrationResult | null>(null);
  const [badge, setBadge] = useState<string>("");
  const [passBadge, setPassBadge] = useState<string>("");
  const [qualitySummary, setQualitySummary] = useState<string>("");
  const [calProgress, setCalProgress] = useState<{ active: boolean; samples: number; message: string }>({
    active: false,
    samples: 0,
    message: "",
  });
  const [beta, setBeta] = useState<number>(Number.NaN);
  const [theta, setTheta] = useState<number>(Number.NaN);
  const [phase, setPhase] = useState<SkeletonPhase>(null);
  const [sheet, setSheet] = useState<Sheet>("none");
  const [qualityEvents, setQualityEvents] = useState<QualityEvent[]>([]);
  const [selectedRep, setSelectedRep] = useState<number | null>(null);
  const [pendingCalibration, setPendingCalibration] = useState<{
    result: CalibrationResult;
    applied: ExerciseConfig;
    limits: Record<string, FormLimit>;
  } | null>(null);
  const [calError, setCalError] = useState<string>("");

  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>("");
  const [facing, setFacing] = useState<Facing>("environment");
  const [delegate, setDelegate] = useState<string>("-");
  const [fps, setFps] = useState(0);
  const [autoCount, setAutoCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [angle, setAngle] = useState<number>(Number.NaN);
  const count = Math.max(0, Math.min(999, autoCount + offset));

  const release = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    engineRef.current?.landmarker.close();
    engineRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    audioRef.current?.close();
    audioRef.current = null;
  }, []);

  const stop = useCallback(() => {
    release();
    setStatus("idle");
    setFps(0);
  }, [release]);

  const loop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!video || !canvas || !engine) {
      return;
    }
    // Freeze inference/counting while a review or calibration sheet is open (R3 review P1-2).
    if (sheetRef.current === "summary" || sheetRef.current === "calibration") {
      rafRef.current = requestAnimationFrame(loop);
      return;
    }
    if (video.readyState < 2) {
      rafRef.current = requestAnimationFrame(loop);
      return;
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    if (video.currentTime !== lastVideoTimeRef.current) {
      lastVideoTimeRef.current = video.currentTime;
      const timestamp = clockRef.current.next(video.currentTime * 1000);
      const result = engine.landmarker.detectForVideo(video, timestamp);
      const context = canvas.getContext("2d");
      const landmarks = result.landmarks?.[0];
      const counter = counterRef.current;
      const cfg = configRef.current;
      if (context && !landmarks) {
        drawSkeleton(context, undefined, width, height);
      }
      if (landmarks && counter && cfg) {
        const xs = landmarks.map((point) => point.x);
        const ys = landmarks.map((point) => point.y);
        const vis = landmarks.map((point) => point.visibility ?? 1);
        const angles = cfg.joints.map((joint) =>
          angleFromTriplet(xs, ys, vis, joint.triplet, width, height, cfg.minVisibility),
        );
        const visibilities = cfg.joints.map((joint) => visibilityOf(vis, joint.triplet));
        const fused = fuseJointAngles(
          angles,
          cfg.joints.map((joint) => joint.weight),
          visibilities,
          cfg.minVisibility,
          cfg.fusion,
        );
        const smoothed = smootherRef.current.push(fused);
        const before = counter.state.reps;
        const next = counter.update(smoothed, timestamp);
        setAutoCount(next.reps);
        setAngle(smoothed);

        // Optical Lab overlays: biomechanics + phase + skeleton with semantic colors / angles.
        const { beta: nextBeta, theta: nextTheta } = computeBiomechanics(xs, ys, vis, width, height);
        const betaLimit = formLimitsRef.current.squat_thigh_parallel ?? 15;
        const thetaLimit = formLimitsRef.current.squat_torso_lean ?? 50;
        const nextPhase: SkeletonPhase =
          Number.isFinite(nextBeta) && nextBeta <= betaLimit
            ? "parallel"
            : next.stage === "SEEK_PEAK"
              ? "rising"
              : Number.isFinite(smoothed) && smoothed > (cfg.counting.valley_max_deg ?? 145)
                ? "gated"
                : "descending";
        setBeta(nextBeta);
        setTheta(nextTheta);
        setPhase(nextPhase);
        if (context) {
          drawSkeleton(context, landmarks, width, height, {
            mirrored: facingRef.current === "user",
            betaDeg: Number.isFinite(nextBeta) ? nextBeta : null,
            betaLimit,
            thetaDeg: Number.isFinite(nextTheta) ? nextTheta : null,
            thetaLimit,
            phase: nextPhase,
            glow: delegateRef.current !== "CPU",
            showAngles: true,
          });
        }

        // Calibration collection: 3-5 standard reps produce count params AND form baselines.
        const cal = calRef.current;
        if (cal.active) {
          cal.frames.push({ angle: smoothed, tMs: timestamp });
          if (smoothed < cal.cycleMin) cal.cycleMin = smoothed;
          if (smoothed > cal.cycleMax) cal.cycleMax = smoothed;
          cal.evaluator?.push(xs, ys, vis, timestamp, smoothed);
          if (next.reps > before) {
            if (cal.lastRepMs !== null && next.lastRepMs !== null) {
              cal.cycleMs.push(next.lastRepMs - cal.lastRepMs);
            }
            cal.lastRepMs = next.lastRepMs;
            cal.minima.push(cal.cycleMin);
            cal.maxima.push(cal.cycleMax);
            cal.cycleMin = Infinity;
            cal.cycleMax = -Infinity;
            const calResults = cal.evaluator?.finishCycle() ?? [];
            for (const res of calResults) {
              if (!res.skipped && res.value !== null) {
                const bucket = cal.ruleSamples[res.ruleId] ?? [];
                bucket.push(res.value);
                cal.ruleSamples[res.ruleId] = bucket;
              }
            }
            setCalProgress({ active: true, samples: cal.minima.length, message: "" });
            if (cal.minima.length >= CALIBRATION_TARGET) {
              finishCalibration();
            }
          }
        }

        // Quality feedback: 2 s badge per violated rule, speech only after 2 consecutive
        // violations of the same rule and at most once every 8 s.
        const formEval = formEvalRef.current;
        if (formEval) {
          formEval.push(xs, ys, vis, timestamp, smoothed);
          if (next.reps > before) {
            const results = formEval.finishCycle();
            const violated = results.filter((res) => !res.skipped && res.violated);
            violated.sort((a, b) => rulePriority(a.ruleId) - rulePriority(b.ruleId));
            const worst = violated[0];
            setQualityEvents((prev) =>
              [
                ...prev,
                {
                  rep: next.reps,
                  ok: !worst,
                  cue: worst ? (FORM_SPEC?.rules.find((item) => item.id === worst.ruleId)?.cue_zh ?? "注意动作标准") : "",
                  ruleId: worst ? worst.ruleId : null,
                  value: worst ? worst.value : null,
                  limit: worst ? worst.limit : null,
                },
              ].slice(-50),
            );
            if (worst) {
              const rule = FORM_SPEC?.rules.find((item) => item.id === worst.ruleId);
              const cue = rule?.cue_zh ?? "注意动作标准";
              const unit = rule?.metric === "eccentric_ms" ? "ms" : "°";
              setBadge(worst.value !== null ? `${cue} · ${Math.round(worst.value)}${unit}` : cue);
              setPassBadge("");
              if (badgeTimerRef.current !== null) {
                window.clearTimeout(badgeTimerRef.current);
              }
              badgeTimerRef.current = window.setTimeout(() => setBadge(""), 2000);
              const quality = qualityRef.current;
              quality.session[worst.ruleId] = (quality.session[worst.ruleId] ?? 0) + 1;
              quality.streak = quality.lastRule === worst.ruleId ? quality.streak + 1 : 1;
              quality.lastRule = worst.ruleId;
              setQualitySummary(
                Object.entries(quality.session)
                  .map(([id, n]) => `${FORM_SPEC?.rules.find((item) => item.id === id)?.cue_zh ?? id} ×${n}`)
                  .join(" · "),
              );
              if (quality.streak >= 2 && performance.now() - quality.lastSpeakMs >= 8000) {
                quality.lastSpeakMs = performance.now();
                audioRef.current?.speak(cue);
              }
            } else {
              qualityRef.current.lastRule = null;
              qualityRef.current.streak = 0;
              const thighVal = results.find((item) => item.ruleId === "squat_thigh_parallel")?.value ?? null;
              setBadge("");
              setPassBadge(
                thighVal !== null ? `动作标准 · 深度锁定 β ${Math.round(thighVal)}°` : "动作标准",
              );
              if (passBadgeTimerRef.current !== null) {
                window.clearTimeout(passBadgeTimerRef.current);
              }
              passBadgeTimerRef.current = window.setTimeout(() => setPassBadge(""), 1200);
            }
          }
        }
      }

      const fpsCounter = fpsCounterRef.current;
      fpsCounter.frames += 1;
      const now = performance.now();
      if (!fpsCounter.since) {
        fpsCounter.since = now;
      } else if (now - fpsCounter.since >= 1000) {
        setFps(Math.round((fpsCounter.frames * 1000) / (now - fpsCounter.since)));
        fpsCounter.frames = 0;
        fpsCounter.since = now;
      }
    }
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const startWith = useCallback(
    async (nextFacing: Facing) => {
      setStatus("starting");
      setError("");
      const unavailable = cameraUnavailableReason();
      if (unavailable) {
        setStatus("error");
        setError(unavailable);
        return;
      }
      try {
        if (!audioRef.current) {
          audioRef.current = createAudioFeedback();
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: nextFacing, width: { ideal: 640 }, height: { ideal: 480 } },
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          throw new Error("video element missing");
        }
        video.srcObject = stream;
        try {
          await video.play();
        } catch (playError) {
          // iOS Safari can reject the first play() even for muted inline video; one retry after
          // the stream is attached is enough in practice.
          await new Promise((resolve) => setTimeout(resolve, 120));
          await video.play();
          console.warn("[pose] video.play() retried", playError);
        }

        const engine = await createPoseEngine();
        engineRef.current = engine;
        smootherRef.current = new StreamingSavGol();
        counterRef.current = makeCounter(configRef.current);
        formEvalRef.current = FORM_SPEC
          ? new FormEvaluator(
              FORM_SPEC,
              video.videoWidth || 640,
              video.videoHeight || 480,
              0.5,
              formLimitsRef.current,
            )
          : null;
        qualityRef.current = { session: {}, lastRule: null, streak: 0, lastSpeakMs: 0 };
        setBadge("");
        setPassBadge("");
        setQualitySummary("");
        setQualityEvents([]);
        setBeta(Number.NaN);
        setTheta(Number.NaN);
        setSheet("none");
        setPendingCalibration(null);
        setCalError("");
        setCalProgress({ active: false, samples: 0, message: "" });
        setAutoCount(0);
        setOffset(0);
        setAngle(Number.NaN);
        setDelegate(engine.delegate);
        delegateRef.current = engine.delegate;
        setStatus("running");
        clockRef.current = new MonotonicClock();
        lastVideoTimeRef.current = -1;
        fpsCounterRef.current = { frames: 0, since: 0 };
        rafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        release();
        setStatus("error");
        setError(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      }
    },
    [loop, release],
  );

  const start = useCallback(() => startWith(facing), [facing, startWith]);

  useEffect(() => release, [release]);

  useEffect(() => {
    facingRef.current = facing;
  }, [facing]);

  useEffect(() => {
    sheetRef.current = sheet;
  }, [sheet]);

  // Restore a personal calibration (count parameters + absolute form limits) on mount.
  useEffect(() => {
    try {
      const store = parseCalibrationStore(window.localStorage.getItem(CALIBRATION_STORAGE_KEY));
      const entry = store.by_exercise.squat;
      if (entry) {
        configRef.current = applyCalibration(CONFIG, entry);
        setCalibration(entry);
      }
      const raw = window.localStorage.getItem(FORM_LIMITS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (parsed && typeof parsed === "object") {
          formLimitsRef.current = parsed;
        }
      }
    } catch (err) {
      console.warn("[pose] calibration load skipped", err);
    }
  }, []);

  const finishCalibration = useCallback(() => {
    const cal = calRef.current;
    cal.active = false;
    cal.evaluator = null;
    try {
      if (cal.cycleMs.length < 3) {
        throw new CalibrationError("至少完成 4 次标准动作（需要 3 个完整周期）");
      }
      const result = calibrateFromSamples({
        minima: cal.minima,
        maxima: cal.maxima,
        cycleMs: cal.cycleMs,
        detectionRate: 1,
      });
      const applied = applyCalibration(CONFIG, result);
      const limits = FORM_SPEC ? calibrateFormLimits(FORM_SPEC, cal.ruleSamples) : {};
      // Self-consistency gate: replay the recorded curve with the new parameters and require the
      // same repetition count; otherwise reject and keep the previous configuration.
      const replay = makeCounter(applied);
      // Replay with the real timestamps recorded during sampling (no synthetic 30 fps clock).
      for (const frame of cal.frames) {
        replay.update(frame.angle, frame.tMs);
      }
      if (replay.state.reps !== cal.minima.length) {
        throw new CalibrationError(
          `校准未通过自洽校验（复现 ${replay.state.reps} 次 ≠ 采样 ${cal.minima.length} 次），已保留原参数`,
        );
      }
      // Do not persist yet: show the calibration confirmation sheet (R3-B), apply only on confirm.
      setPendingCalibration({ result, applied, limits });
      setCalError("");
      setCalProgress({ active: false, samples: cal.minima.length, message: "" });
      setSheet("calibration");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setPendingCalibration(null);
      setCalError(message);
      setCalProgress({ active: false, samples: cal.minima.length, message });
      setSheet("calibration");
    }
  }, []);

  const applyPersonalCalibration = useCallback(() => {
    if (!pendingCalibration) {
      return;
    }
    const { result, applied, limits } = pendingCalibration;
    configRef.current = applied;
    setCalibration(result);
    try {
      window.localStorage.setItem(
        CALIBRATION_STORAGE_KEY,
        JSON.stringify({
          schema_version: 1,
          by_exercise: {
            squat: {
              ...result,
              exercise: "squat",
              createdAt: new Date().toISOString(),
              device: navigator.userAgent.slice(0, 24),
            },
          },
        }),
      );
    } catch {
      // storage unavailable (private mode): keep in-memory only
    }
    const flatLimits: Record<string, number> = {};
    for (const [key, value] of Object.entries(limits)) {
      flatLimits[key] = value.limit;
    }
    formLimitsRef.current = flatLimits;
    try {
      window.localStorage.setItem(FORM_LIMITS_KEY, JSON.stringify(flatLimits));
    } catch {
      // ignore
    }
    counterRef.current = makeCounter(applied);
    smootherRef.current = new StreamingSavGol();
    formEvalRef.current = FORM_SPEC
      ? new FormEvaluator(
          FORM_SPEC,
          videoRef.current?.videoWidth || 640,
          videoRef.current?.videoHeight || 480,
          0.5,
          flatLimits,
        )
      : null;
    setAutoCount(0);
    setOffset(0);
    setAngle(Number.NaN);
    setBeta(Number.NaN);
    setTheta(Number.NaN);
    setQualityEvents([]);
    setQualitySummary("");
    setPendingCalibration(null);
    setSheet("none");
    setCalProgress({ active: false, samples: calRef.current.minima.length, message: "校准完成，参数已生效" });
  }, [pendingCalibration]);

  const beginCalibration = useCallback(() => {
    const video = videoRef.current;
    calRef.current = {
      active: true,
      minima: [],
      maxima: [],
      cycleMs: [],
      lastRepMs: null,
      cycleMin: Infinity,
      cycleMax: -Infinity,
      frames: [],
      ruleSamples: {},
      evaluator: FORM_SPEC
        ? new FormEvaluator(
            FORM_SPEC,
            video?.videoWidth || 640,
            video?.videoHeight || 480,
            0.5,
            formLimitsRef.current,
          )
        : null,
    };
    counterRef.current?.reset(false);
    setAutoCount(0);
    setOffset(0);
    setQualitySummary("");
    qualityRef.current = { session: {}, lastRule: null, streak: 0, lastSpeakMs: 0 };
    setCalProgress({ active: true, samples: 0, message: "" });
    setQualityEvents([]);
    setQualitySummary("");
    setBeta(Number.NaN);
    setTheta(Number.NaN);
    setSheet("none");
    setPendingCalibration(null);
    setCalError("");
  }, []);

  const resetCalibration = useCallback(() => {
    try {
      window.localStorage.removeItem(CALIBRATION_STORAGE_KEY);
      window.localStorage.removeItem(FORM_LIMITS_KEY);
    } catch {
      // ignore storage failures
    }
    configRef.current = CONFIG;
    formLimitsRef.current = {};
    counterRef.current = makeCounter(CONFIG);
    smootherRef.current = new StreamingSavGol();
    formEvalRef.current = FORM_SPEC
      ? new FormEvaluator(
          FORM_SPEC,
          videoRef.current?.videoWidth || 640,
          videoRef.current?.videoHeight || 480,
          0.5,
          {},
        )
      : null;
    setCalibration(null);
    setAutoCount(0);
    setOffset(0);
    setQualitySummary("");
    setQualityEvents([]);
    setBeta(Number.NaN);
    setTheta(Number.NaN);
    setPendingCalibration(null);
    setCalError("");
    setSheet("none");
    setCalProgress({ active: false, samples: 0, message: "已恢复默认阈值" });
  }, []);

  // Camera kill-switch: backgrounding, locking the phone or leaving the page must stop the
  // stream immediately so the system camera indicator goes out. `blur` is deliberately NOT
  // used: the permission prompt itself blurs the window and would abort the first start.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        stop();
      }
    };
    const handlePageHide = () => stop();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [stop]);

  // iOS Safari honours playsinline only when it is present before the stream is attached.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.setAttribute("playsinline", "true");
    video.setAttribute("webkit-playsinline", "true");
    video.disablePictureInPicture = true;
  }, []);

  const switchCamera = useCallback(() => {
    const next: Facing = facing === "environment" ? "user" : "environment";
    const wasRunning = status === "running";
    stop();
    setFacing(next);
    if (wasRunning) {
      void startWith(next);
    }
  }, [facing, startWith, status, stop]);

  const bump = useCallback(
    (delta: number) => {
      setOffset((prev) => {
        const next = Math.max(-999, Math.min(999, prev + delta));
        const total = Math.max(0, Math.min(999, autoCount + next));
        if (delta > 0) {
          const audio = audioRef.current;
          if (audio) {
            audio.beep(880, 80);
            if (targetReps > 0 && total === targetReps) {
              audio.milestone();
            }
          }
        }
        return next;
      });
    },
    [autoCount, targetReps],
  );

  const resetCounts = useCallback(() => {
    counterRef.current?.reset(false);
    setAutoCount(0);
    setOffset(0);
    setAngle(Number.NaN);
    setBeta(Number.NaN);
    setTheta(Number.NaN);
    setQualityEvents([]);
    setQualitySummary("");
    setBadge("");
    setPassBadge("");
  }, []);

  const mirrored = facing === "user";
  const betaLimit = formLimitsRef.current.squat_thigh_parallel ?? 15;
  const thetaLimit = formLimitsRef.current.squat_torso_lean ?? 50;
  const safeBeta = Number.isFinite(beta) ? beta : null;
  const railPct = safeBeta === null ? 0 : Math.max(0, Math.min(100, (safeBeta / 90) * 100));
  const recentEvents = qualityEvents.slice(-8);
  const sourceLabel = calibration ? `个人校准 · ${calibration.samples} 样本` : "全局默认";
  const target = Math.max(1, targetReps);
  const ringPct = Math.max(0, Math.min(1, count / target));
  const canFill = isFillBackAllowed(exerciseId);
  const passedReps = qualityEvents.filter((event) => event.ok).length;
  const latestEvent = selectedRep === null ? null : qualityEvents.find((event) => event.rep === selectedRep) ?? null;
  const failingByRule = new Map<string, { count: number; cue: string }>();
  for (const event of qualityEvents) {
    if (!event.ok && event.cue && event.ruleId) {
      const prev = failingByRule.get(event.ruleId);
      failingByRule.set(event.ruleId, { count: (prev?.count ?? 0) + 1, cue: event.cue });
    }
  }
  const topAdvice =
    [...failingByRule.entries()]
      .sort((a, b) => rulePriority(a[0]) - rulePriority(b[0]) || b[1].count - a[1].count)[0]?.[1].cue ?? "";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 px-3 pt-[max(env(safe-area-inset-top),10px)]">
        <div className="liquid-glass-popover pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1.5 text-xs">
          <span className={`h-2 w-2 rounded-full ${status === "running" ? "bg-cyan-300" : "bg-zinc-500"}`} />
          <span className="font-medium">{drillName}</span>
          <span className="text-zinc-400">{delegate === "-" ? "…" : `${delegate} · ${fps} FPS`}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="liquid-glass-popover rounded-full px-2.5 py-1.5 text-xs text-zinc-200">
            {sourceLabel}
          </span>
          <button
            type="button"
            onClick={() => {
              release();
              onClose();
            }}
            className="liquid-glass-popover flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full"
            aria-label="关闭追踪"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden" style={{ touchAction: "none" }}>
        <video
          ref={videoRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ transform: mirrored ? "scaleX(-1)" : "none" }}
          playsInline
          muted
          autoPlay
          controls={false}
          disablePictureInPicture
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />

        {badge && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-amber-400/90 px-4 py-1.5 text-sm font-semibold text-black">
            {badge}
          </div>
        )}
        {passBadge && (
          <div
            className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full bg-emerald-400/90 px-4 py-1.5 text-sm font-semibold text-black ${
              badge ? "top-28" : "top-16"
            }`}
          >
            {passBadge}
          </div>
        )}
        {calProgress.active && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-cyan-500/85 px-3 py-1 text-xs font-medium text-black">
            校准中：请做标准动作（已采样 {calProgress.samples}/{CALIBRATION_TARGET} · 至少 4 次）
          </div>
        )}
        {!calProgress.active && calProgress.message && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs text-cyan-200">
            {calProgress.message}
          </div>
        )}

        {status === "running" && (
          <div className="pointer-events-none absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-1">
            <div className="relative h-44 w-3 overflow-hidden rounded-full border border-white/20 bg-black/40">
              <div
                className="absolute inset-x-0 bottom-0 bg-emerald-400/35"
                style={{ height: `${Math.max(2, Math.min(100, (betaLimit / 90) * 100))}%` }}
              />
              {safeBeta !== null && (
                <div
                  className="absolute left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-white shadow"
                  style={{ bottom: `calc(${railPct}% - 4px)` }}
                />
              )}
            </div>
            <span className="font-mono text-xs text-zinc-200">β {safeBeta === null ? "--" : Math.round(safeBeta)}°</span>
          </div>
        )}

        {status === "running" && (
          <div className="absolute bottom-24 left-3 z-10 flex items-end gap-2">
            <div className="relative h-24 w-24">
              <svg viewBox="0 0 96 96" className="h-24 w-24 -rotate-90">
                <circle cx="48" cy="48" r="42" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="6" />
                <circle
                  cx="48"
                  cy="48"
                  r="42"
                  fill="none"
                  stroke={count >= target ? "#34D399" : "#38BDF8"}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={`${ringPct * 264} 264`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  className="text-3xl font-black leading-none tabular-nums"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {count}
                </span>
                <span className="text-xs text-zinc-300">/ {targetReps}</span>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="rounded-full bg-black/50 px-2 py-0.5 text-xs text-zinc-100">
                {phase ? PHASE_LABEL[phase] : "检测中"}
              </span>
              <div className="flex gap-1">
                {recentEvents.map((event, index) => (
                  <span
                    key={index}
                    className={`h-1.5 w-1.5 rounded-full ${event.ok ? "bg-emerald-400" : "bg-amber-400"}`}
                  />
                ))}
              </div>
              <span className="font-mono text-xs text-zinc-400">
                θ {Number.isFinite(theta) ? Math.round(theta) : "--"}°
              </span>
            </div>
          </div>
        )}

        {status === "idle" && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/65 px-6 text-center">
            <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-300">
              纯端侧实时计算 · 不录制 · 不上传
            </span>
            <Camera size={36} className="text-cyan-300" />
            <svg viewBox="0 0 140 92" className="h-20 w-32" aria-hidden="true">
              <line x1="12" y1="44" x2="130" y2="44" stroke="#34D399" strokeWidth="1.5" strokeDasharray="5 4" />
              <circle cx="100" cy="16" r="7" fill="none" stroke="#E0F2FE" strokeWidth="2" />
              <path d="M96 26 L86 44" stroke="#E0F2FE" strokeWidth="3" strokeLinecap="round" />
              <path d="M86 44 L48 44" stroke="#34D399" strokeWidth="3" strokeLinecap="round" />
              <path d="M48 44 L48 68 L62 70" fill="none" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M96 28 L112 40" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <p className="text-sm text-zinc-200">侧身 45°–90°、距机 2 米、全身入镜</p>
            <p className="text-xs text-zinc-400">当前阈值来源：{sourceLabel}</p>
            {isIOS() && (
              <p className="text-xs text-zinc-400">
                iPhone 需在 App 内或 https 页面打开；首次会请求“相机”权限，允许后请稍候模型加载。
              </p>
            )}
            <button
              type="button"
              onClick={start}
              className="btn-shimmer mt-2 min-h-[50px] w-full max-w-xs rounded-2xl bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-zinc-200"
            >
              启动光学追踪
            </button>
          </div>
        )}

        {status === "starting" && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-sm">
            正在加载本地模型与相机…
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/75 px-6 text-center">
            <p className="text-sm text-rose-300">无法启动追踪：{error}</p>
            <p className="text-xs leading-tight text-slate-400">
              secure={String(typeof window !== "undefined" && window.isSecureContext)} · media=
              {String(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia)} ·{" "}
              {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 48) : ""}
            </p>
            <p className="text-xs text-slate-400">
              请确认已在系统设置中允许 Rimline 使用相机，并保证在 https 或 App 内打开。
            </p>
          </div>
        )}

        {status !== "running" && status !== "starting" && (
          <p className="pointer-events-none absolute inset-x-0 bottom-3 z-10 px-6 text-center text-xs leading-tight text-slate-500">
            AI 计数仅作训练辅助，请保持动作标准并量力而行；如有疼痛请立即停止。
          </p>
        )}

        {status === "running" && (
          <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-[max(env(safe-area-inset-bottom),12px)]">
            <div className="liquid-glass-dock mx-auto flex max-w-md items-center justify-between gap-2 rounded-[26px] px-3 py-2">
              <div className="flex items-center overflow-hidden rounded-full border border-white/15 bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => bump(-1)}
                  className="min-h-[44px] min-w-[44px] px-3 text-lg font-semibold"
                >
                  −1
                </button>
                <span className="h-5 w-px bg-white/15" />
                <button
                  type="button"
                  onClick={() => bump(1)}
                  className="min-h-[44px] min-w-[44px] px-3 text-lg font-semibold"
                >
                  +1
                </button>
              </div>
              <button
                type="button"
                onClick={() => (count > 0 ? setSheet("summary") : stop())}
                className="btn-shimmer min-h-[44px] flex-1 rounded-2xl bg-white px-3 text-sm font-semibold text-black hover:bg-zinc-200"
              >
                {count > 0 ? "完组回填" : "停止"}
              </button>
              <button
                type="button"
                disabled={calProgress.active}
                onClick={beginCalibration}
                className="min-h-[44px] rounded-full border border-cyan-300/40 bg-cyan-400/10 px-3 text-xs font-semibold text-cyan-200 disabled:opacity-40"
              >
                校准
              </button>
              <button
                type="button"
                onClick={() => setSheet("more")}
                className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 px-2 text-lg"
                aria-label="更多"
              >
                ⋯
              </button>
            </div>
          </div>
        )}
      </div>

      {sheet === "more" && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/55" onClick={() => setSheet("none")}>
          <div className="spatial-sheet w-full space-y-2 rounded-t-[28px] p-4" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/25" />
            <button
              type="button"
              onClick={() => {
                resetCounts();
                setSheet("none");
              }}
              className="min-h-[44px] w-full rounded-2xl bg-white/[0.07] px-4 text-left text-sm"
            >
              重置计数
            </button>
            <button
              type="button"
              onClick={() => {
                switchCamera();
                setSheet("none");
              }}
              className="min-h-[44px] w-full rounded-2xl bg-white/[0.07] px-4 text-left text-sm"
            >
              切换镜头（当前：{mirrored ? "前置" : "后置"}）
            </button>
            {calibration && (
              <button
                type="button"
                onClick={() => {
                  resetCalibration();
                  setSheet("none");
                }}
                className="min-h-[44px] w-full rounded-2xl bg-white/[0.07] px-4 text-left text-sm text-amber-200"
              >
                恢复全局默认
              </button>
            )}
            <div className="rounded-2xl bg-white/[0.04] p-3 text-xs text-zinc-400">
              <div>阈值来源：{sourceLabel}</div>
              <div>
                计数：minRep {Math.round(configRef.current.counting.min_rep_ms)}ms · prominence{" "}
                {configRef.current.counting.min_prominence_deg}–{configRef.current.counting.max_prominence_deg}° · 谷底 ≤
                {configRef.current.counting.valley_max_deg ?? 180}°
              </div>
              <div>
                质量：θ≤{thetaLimit}° · β≤{betaLimit}° · 兜底膝角 115°（锁定全局）
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSheet("none")}
              className="min-h-[44px] w-full rounded-2xl bg-white/10 px-4 text-sm"
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {sheet === "calibration" && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/55" onClick={() => setSheet("none")}>
          <div className="spatial-sheet w-full space-y-3 rounded-t-[28px] p-4" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto h-1 w-10 rounded-full bg-white/25" />
            <h3 className="text-sm font-semibold">校准自洽确认</h3>
            {calError ? (
              <>
                <p className="text-sm text-rose-300">{calError}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      beginCalibration();
                      setSheet("none");
                    }}
                    className="min-h-[44px] flex-1 rounded-2xl bg-cyan-500/80 px-4 text-sm font-semibold text-black"
                  >
                    重新校准
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheet("none")}
                    className="min-h-[44px] flex-1 rounded-2xl bg-white/10 px-4 text-sm"
                  >
                    保持当前参数
                  </button>
                </div>
              </>
            ) : pendingCalibration ? (
              <>
                <div className="space-y-1 rounded-2xl bg-white/[0.05] p-3 text-xs">
                  <div className="grid grid-cols-3 gap-1 text-zinc-400">
                    <span>参数</span><span>全局默认</span><span>个人校准</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <span>minRepMs</span><span>{CONFIG.counting.min_rep_ms}</span><span>{pendingCalibration.result.minRepMs}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <span>P1 躯干前倾</span><span>50°</span><span>{pendingCalibration.limits.squat_torso_lean ? `${pendingCalibration.limits.squat_torso_lean.limit}°` : "未校准"}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <span>P2 大腿平行</span><span>15°</span><span>{pendingCalibration.limits.squat_thigh_parallel ? `${pendingCalibration.limits.squat_thigh_parallel.limit}°` : "未校准"}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <span>P3 下放节奏</span><span>500 ms</span><span>{pendingCalibration.limits.squat_tempo_fast ? `${pendingCalibration.limits.squat_tempo_fast.limit}ms` : "未校准"}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <span>P4 兜底膝角</span><span>115°</span><span>115°（锁定全局）</span>
                  </div>
                  <div className="pt-1 text-xs text-zinc-500">
                    角度下/上限 {pendingCalibration.result.angleDown}° / {pendingCalibration.result.angleUp}° · 样本{" "}
                    {pendingCalibration.result.samples}
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={applyPersonalCalibration}
                    className="btn-shimmer min-h-[50px] w-full rounded-2xl bg-white px-4 text-sm font-semibold text-black hover:bg-zinc-200"
                  >
                    应用并开始追踪
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        beginCalibration();
                        setSheet("none");
                      }}
                      className="min-h-[44px] flex-1 rounded-2xl bg-white/10 px-4 text-sm"
                    >
                      重新校准
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingCalibration(null);
                        setSheet("none");
                      }}
                      className="min-h-[44px] flex-1 rounded-2xl bg-white/10 px-4 text-sm"
                    >
                      保持当前参数
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-zinc-400">暂无校准结果</p>
            )}
          </div>
        </div>
      )}

      {sheet === "summary" && (
        <div className="absolute inset-0 z-30 flex items-end bg-black/55" onClick={() => setSheet("none")}>
          <div className="spatial-sheet w-full space-y-3 rounded-t-[28px] p-4" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto h-1 w-10 rounded-full bg-white/25" />
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">完组复盘</h3>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => bump(-1)}
                  className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 px-3 text-lg font-semibold"
                >
                  −1
                </button>
                <span
                  className="text-4xl font-black tabular-nums"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {count}
                </span>
                <button
                  type="button"
                  onClick={() => bump(1)}
                  className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 px-3 text-lg font-semibold"
                >
                  +1
                </button>
              </div>
            </div>
            <p className="text-xs text-zinc-400">
              目标 {targetReps} 次 · 姿态达标 {passedReps} / {qualityEvents.length} 次 · 永不阻断回填
            </p>
            {qualityEvents.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {qualityEvents.map((event) => (
                  <button
                    type="button"
                    key={`${event.rep}-${event.ok ? "ok" : event.ruleId}`}
                    onClick={() => setSelectedRep(event.rep)}
                    className={`min-h-[32px] rounded-full px-2.5 py-0.5 text-xs ${
                      event.ok ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"
                    } ${selectedRep === event.rep ? "ring-1 ring-white/40" : ""}`}
                  >
                    #{event.rep} {event.ok ? "✓" : "!"}
                  </button>
                ))}
              </div>
            )}
            {latestEvent && (
              <p className="rounded-2xl bg-white/[0.06] px-3 py-2 text-xs text-zinc-200">
                {latestEvent.ok
                  ? `#${latestEvent.rep} 达标（无规则触发）`
                  : `#${latestEvent.rep} ${latestEvent.cue}${latestEvent.value !== null ? ` · 实测 ${Math.round(latestEvent.value)}${latestEvent.ruleId === "squat_tempo_fast" ? "ms" : "°"}` : ""}${latestEvent.limit !== null ? ` / 限 ${Math.round(latestEvent.limit)}${latestEvent.ruleId === "squat_tempo_fast" ? "ms" : "°"}` : ""}`}
              </p>
            )}
            {topAdvice && (
              <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                本组最值得改进：{topAdvice}
              </p>
            )}
            {qualitySummary && <p className="text-xs text-zinc-400">质量提示：{qualitySummary}</p>}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={!canFill || count <= 0}
                onClick={() => {
                  onComplete(count);
                  setSheet("none");
                }}
                className="btn-shimmer min-h-[50px] w-full rounded-2xl bg-white px-4 text-sm font-semibold text-black hover:bg-zinc-200 disabled:bg-white/20 disabled:text-zinc-400 disabled:opacity-100"
              >
                {canFill ? "确认回填 [AI:squat]" : "该动作暂仅提供计数与姿态参考"}
              </button>
              <button
                type="button"
                onClick={() => setSheet("none")}
                className="min-h-[44px] w-full rounded-2xl bg-white/10 px-4 text-sm"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
