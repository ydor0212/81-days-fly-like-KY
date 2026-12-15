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
import { FormEvaluator, calibrateFormLimits, FORM_LIMITS_STORAGE_KEY, type FormSpec } from "../pose/engine/form";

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
  const qualityRef = useRef({ session: {} as Record<string, number>, lastRule: null as string | null, streak: 0, lastSpeakMs: 0 });

  const [calibration, setCalibration] = useState<CalibrationResult | null>(null);
  const [badge, setBadge] = useState<string>("");
  const [qualitySummary, setQualitySummary] = useState<string>("");
  const [calProgress, setCalProgress] = useState<{ active: boolean; samples: number; message: string }>({
    active: false,
    samples: 0,
    message: "",
  });

  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>("");
  const [facing, setFacing] = useState<Facing>("environment");
  const [delegate, setDelegate] = useState<string>("-");
  const [fps, setFps] = useState(0);
  const [autoCount, setAutoCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [angle, setAngle] = useState<number>(Number.NaN);
  const [confirming, setConfirming] = useState(false);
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
      if (context) {
        drawSkeleton(context, result.landmarks?.[0], width, height);
      }

      // Automatic rep counting: landmarks -> joint angles -> fused -> streaming SG -> valley counter.
      const landmarks = result.landmarks?.[0];
      const counter = counterRef.current;
      const cfg = configRef.current;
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
            if (worst) {
              const rule = FORM_SPEC?.rules.find((item) => item.id === worst.ruleId);
              const cue = rule?.cue_zh ?? "注意动作标准";
              setBadge(cue);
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
        setQualitySummary("");
        setCalProgress({ active: false, samples: 0, message: "" });
        setAutoCount(0);
        setOffset(0);
        setAngle(Number.NaN);
        setDelegate(engine.delegate);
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
      configRef.current = applied;
      setCalibration(result);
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
      const flatLimits: Record<string, number> = {};
      for (const [key, value] of Object.entries(limits)) {
        flatLimits[key] = value.limit;
      }
      formLimitsRef.current = flatLimits;
      window.localStorage.setItem(FORM_LIMITS_KEY, JSON.stringify(flatLimits));
      // Restart counting with the new parameters.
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
      setCalProgress({ active: false, samples: cal.minima.length, message: "校准完成，参数已生效" });
    } catch (err) {
      setCalProgress({
        active: false,
        samples: cal.minima.length,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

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

  const mirrored = facing === "user";
  const mirrorStyle = mirrored ? "scaleX(-1)" : "none";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),16px)] pb-2">
        <div className="text-sm font-medium">
          <span className="text-cyan-300">AI 追踪</span>
          <span className="mx-2 text-slate-500">|</span>
          <span>{drillName}</span>
          <span className="mx-2 text-slate-500">|</span>
          <span className="text-slate-300">目标 {targetReps} 次</span>
        </div>
        <button
          type="button"
          onClick={() => {
            release();
            onClose();
          }}
          className="rounded-full bg-white/10 p-2"
          aria-label="关闭追踪"
        >
          <X size={20} />
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden" style={{ touchAction: "none" }}>
        <video
          ref={videoRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ transform: mirrorStyle }}
          playsInline
          muted
          autoPlay
          controls={false}
          disablePictureInPicture
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ transform: mirrorStyle }}
        />

        <div className="absolute left-4 top-3 rounded-lg bg-black/50 px-3 py-1 text-xs">
          {delegate === "-" ? "模型未加载" : `代理 ${delegate} · ${fps} FPS`}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
          <div className="text-8xl font-black tabular-nums leading-none drop-shadow-lg">{count}</div>
          <div className="mt-1 text-sm text-slate-300">/ 目标 {targetReps} 次</div>
          <div className="mt-1 text-xs text-slate-300">
            {Number.isFinite(angle) ? `角度 ${angle.toFixed(0)}°` : "检测中…"} · 自动计数
            {offset !== 0 ? ` · 手动修正 ${offset > 0 ? "+" : ""}${offset}` : ""}
          </div>
          {qualitySummary && <div className="mt-1 text-[11px] text-amber-300">质量提示：{qualitySummary}</div>}
          {calibration && <div className="mt-1 text-[11px] text-cyan-300">已校准（个人参数生效）</div>}
        </div>

        {badge && (
          <div className="absolute left-1/2 top-16 -translate-x-1/2 rounded-full bg-amber-400/90 px-4 py-1 text-sm font-semibold text-black">
            {badge}
          </div>
        )}
        {calProgress.active && (
          <div className="absolute left-1/2 top-28 -translate-x-1/2 rounded-lg bg-cyan-500/80 px-3 py-1 text-xs font-medium text-black">
            校准中：请做标准动作（已采样 {calProgress.samples}/{CALIBRATION_TARGET}）
          </div>
        )}
        {!calProgress.active && calProgress.message && (
          <div className="absolute left-1/2 top-28 -translate-x-1/2 rounded-lg bg-black/70 px-3 py-1 text-xs text-cyan-200">
            {calProgress.message}
          </div>
        )}

        {status === "idle" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 px-6 text-center">
            <Camera size={40} className="text-cyan-300" />
            <p className="text-sm text-slate-300">点击开始后将请求相机权限</p>
            <p className="text-xs text-slate-400">
              画面仅在本机内存实时计算，不录制、不保存、不上传任何服务器。
            </p>
            {isIOS() && (
              <p className="text-xs text-slate-400">
                iPhone 需在 App 内或 https 页面打开；Safari 首次会请求“相机”权限，允许后请稍候模型加载。
              </p>
            )}
          </div>
        )}

        {status === "starting" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm">
            正在加载本地模型与相机…
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 px-6 text-center">
            <p className="text-sm text-rose-300">无法启动追踪：{error}</p>
            <p className="text-[11px] leading-tight text-slate-400">
              secure={String(typeof window !== "undefined" && window.isSecureContext)} · media=
              {String(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia)} · 
              {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 48) : ""}
            </p>
            <p className="text-xs text-slate-400">
              请确认已在系统设置中允许 Rimline 使用相机，并保证在 https 或 App 内打开。
            </p>
          </div>
        )}
      </div>

      <p className="px-6 pb-1 text-center text-[11px] leading-tight text-slate-500">
        AI 计数仅作训练辅助，请保持动作标准并量力而行；如有疼痛请立即停止。
      </p>

      <div className="flex items-center justify-center gap-3 px-4 pt-2">
        <button
          type="button"
          onClick={() => bump(-1)}
          className="min-h-[48px] rounded-full bg-white/10 px-6 py-2 text-lg font-semibold"
        >
          −1
        </button>
        <button
          type="button"
          onClick={() => bump(1)}
          className="min-h-[48px] rounded-full bg-white/10 px-6 py-2 text-lg font-semibold"
        >
          +1
        </button>
        <button
          type="button"
          onClick={() => {
            counterRef.current?.reset(false);
            setAutoCount(0);
            setOffset(0);
            setAngle(Number.NaN);
          }}
          className="min-h-[48px] rounded-full bg-white/10 px-5 py-2 text-sm"
        >
          重置
        </button>
        <button
          type="button"
          disabled={status !== "running" || calProgress.active}
          onClick={beginCalibration}
          className="min-h-[48px] rounded-full bg-cyan-500/80 px-5 py-2 text-sm font-semibold text-black disabled:bg-white/10 disabled:text-slate-400"
        >
          校准
        </button>
        {calibration && (
          <button
            type="button"
            disabled={calProgress.active}
            onClick={resetCalibration}
            className="min-h-[48px] rounded-full bg-white/10 px-4 py-2 text-xs text-slate-200 disabled:opacity-40"
          >
            恢复默认
          </button>
        )}
      </div>

      <div className="px-4 pt-2">
        {confirming ? (
          <div className="flex items-center justify-center gap-3">
            <span className="text-sm text-slate-300">
              回填 {count} / {targetReps} 次？
            </span>
            <button
              type="button"
              onClick={() => {
                onComplete(count);
                setConfirming(false);
              }}
              className="min-h-[44px] rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-black"
            >
              确认回填
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-[44px] rounded-full bg-white/10 px-5 py-2 text-sm"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!isFillBackAllowed(exerciseId) || count <= 0}
            onClick={() => setConfirming(true)}
            className="w-full min-h-[48px] rounded-lg bg-emerald-500 px-4 py-3 text-sm font-semibold text-black disabled:bg-slate-700 disabled:text-slate-400"
          >
            {isFillBackAllowed(exerciseId) ? "完成本组并回填" : "该动作暂不支持回填"}
          </button>
        )}
      </div>

      <div className="flex items-center justify-center gap-4 px-4 pt-2 pb-[max(env(safe-area-inset-bottom),20px)]">
        {status !== "running" ? (
          <button
            type="button"
            onClick={start}
            className="flex min-h-[48px] items-center gap-2 rounded-full bg-cyan-500 px-6 py-3 font-semibold text-black"
          >
            <Play size={18} /> 开始
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="flex min-h-[48px] items-center gap-2 rounded-full bg-rose-500 px-6 py-3 font-semibold text-white"
          >
            <Square size={18} /> 停止
          </button>
        )}
        <button
          type="button"
          onClick={switchCamera}
          className="flex min-h-[48px] items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm"
        >
          <SwitchCamera size={18} /> {mirrored ? "前置" : "后置"}
        </button>
      </div>
    </div>
  );
}
