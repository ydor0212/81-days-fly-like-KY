import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X, Camera } from "lucide-react";

import { RollingNumber } from "./RollingNumber";
import { triggerHaptic } from "../utils/haptics";
import { SPRING_CARD, SPRING_SHEET, SPRING_TACTILE, SPRING_VIEW } from "../utils/spatialMotion";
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
import {
  formatPoseCopy,
  getPoseCopy,
  localizedRuleCue,
  localizeCalibrationError,
  type PoseCopy,
} from "../pose/ui-copy";

const CONFIGS = parseThresholds(rawThresholds);
const DEFAULT_EXERCISE = Object.keys(CONFIGS)[0] ?? "squat";
const CONFIG = CONFIGS.squat ?? CONFIGS[DEFAULT_EXERCISE];
const FORM_SPEC = CONFIG?.form as FormSpec | undefined;
const FORM_LIMITS_KEY = FORM_LIMITS_STORAGE_KEY;
const CALIBRATION_TARGET = 5;
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface PoseSheetProps {
  open: boolean;
  label: string;
  onClose: () => void;
  surfaceRef: RefObject<HTMLDivElement | null>;
  reducedMotion: boolean;
  children: ReactNode;
}

/** Rimline's spatial sheet with a spring entrance, reduced-motion off-switch and dialog semantics. */
function PoseSheet({ open, label, onClose, surfaceRef, reducedMotion, children }: PoseSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="pose-sheet-backdrop"
          className="absolute inset-0 z-30 flex items-end bg-black/55"
          onClick={onClose}
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
        >
          <motion.div
            ref={surfaceRef}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            className="spatial-sheet w-full space-y-3 rounded-t-[28px] p-4 focus:outline-none"
            onClick={(event) => event.stopPropagation()}
            initial={reducedMotion ? false : { opacity: 0, y: 48 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0, y: 0 } : { opacity: 0, y: 48 }}
            transition={reducedMotion ? { duration: 0 } : SPRING_SHEET}
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-white/25" />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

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

const PHASE_COPY_KEY: Record<Exclude<SkeletonPhase, null>, keyof PoseCopy> = {
  descending: "phaseDescending",
  parallel: "phaseParallel",
  rising: "phaseRising",
  gated: "phaseGated",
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
  /** Rimline's profile language; used for all copy, ARIA labels and TTS. */
  isZh?: boolean;
  onComplete: (count: number) => void;
  onClose: () => void;
}

/**
 * Full-screen pose tracker built on Rimline's spatial glass system. The camera/landmark loop is
 * independent of presentation: copy, motion, haptics and focus handling only wrap the existing
 * counting, quality and calibration behaviour.
 */
export default function PoseTrackerModal({
  drillName,
  targetReps,
  exerciseId,
  isZh = true,
  onComplete,
  onClose,
}: PoseTrackerModalProps) {
  const copy = getPoseCopy(isZh);
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const prefersReducedMotion = useReducedMotion() === true;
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const sheetDialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const sheetReturnFocusRef = useRef<HTMLElement | null>(null);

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

  const closeModal = useCallback(() => {
    release();
    onClose();
  }, [release, onClose]);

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
            const activeCopy = copyRef.current;
            const results = formEval.finishCycle();
            const violated = results.filter((res) => !res.skipped && res.violated);
            violated.sort((a, b) => rulePriority(a.ruleId) - rulePriority(b.ruleId));
            const worst = violated[0];
            const worstRule = worst ? FORM_SPEC?.rules.find((item) => item.id === worst.ruleId) : undefined;
            setQualityEvents((prev) =>
              [
                ...prev,
                {
                  rep: next.reps,
                  ok: !worst,
                  cue: worst ? localizedRuleCue(worstRule, activeCopy.lang === "zh", activeCopy.genericCue) : "",
                  ruleId: worst ? worst.ruleId : null,
                  value: worst ? worst.value : null,
                  limit: worst ? worst.limit : null,
                },
              ].slice(-50),
            );
            if (worst) {
              const rule = FORM_SPEC?.rules.find((item) => item.id === worst.ruleId);
              const cue = localizedRuleCue(rule, activeCopy.lang === "zh", activeCopy.genericCue);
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
                  .map(([id, n]) => {
                    const rule = FORM_SPEC?.rules.find((item) => item.id === id);
                    return `${localizedRuleCue(rule, activeCopy.lang === "zh", id)} ×${n}`;
                  })
                  .join(" · "),
              );
              if (quality.streak >= 2 && performance.now() - quality.lastSpeakMs >= 8000) {
                quality.lastSpeakMs = performance.now();
                audioRef.current?.speak(cue, activeCopy.speechLang);
              }
            } else {
              qualityRef.current.lastRule = null;
              qualityRef.current.streak = 0;
              const thighVal = results.find((item) => item.ruleId === "squat_thigh_parallel")?.value ?? null;
              setBadge("");
              setPassBadge(
                thighVal !== null
                  ? formatPoseCopy(activeCopy.passLocked, { value: Math.round(thighVal) })
                  : activeCopy.passPlain,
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
      const unavailable = cameraUnavailableReason(copyRef.current.lang === "zh");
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
        throw new CalibrationError(copyRef.current.calNeedFour);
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
          formatPoseCopy(copyRef.current.calReplayMismatch, {
            replayed: replay.state.reps,
            sampled: cal.minima.length,
          }),
        );
      }
      // Do not persist yet: show the calibration confirmation sheet (R3-B), apply only on confirm.
      setPendingCalibration({ result, applied, limits });
      setCalError("");
      setCalProgress({ active: false, samples: cal.minima.length, message: "" });
      setSheet("calibration");
    } catch (err) {
      const message = localizeCalibrationError(err, copyRef.current);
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
    setCalProgress({ active: false, samples: calRef.current.minima.length, message: copyRef.current.calApplied });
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
    setCalProgress({ active: false, samples: 0, message: copyRef.current.calResetDone });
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
      triggerHaptic("tick");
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

  // Dialog focus contract: trap Tab inside the active surface, close the topmost sheet on
  // Escape, and give focus back to the invoking control when the tracker unmounts.
  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus({ preventScroll: true }), 0);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      const previous = previousFocusRef.current;
      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  const sheetOpen = sheet !== "none";
  useEffect(() => {
    if (!sheetOpen) {
      return;
    }
    sheetReturnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      const root = sheetDialogRef.current;
      if (!root) {
        return;
      }
      const first = root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (first ?? root).focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      const previous = sheetReturnFocusRef.current;
      const active = document.activeElement;
      if (
        previous &&
        document.contains(previous) &&
        (active === null || active === document.body || sheetDialogRef.current?.contains(active as Node))
      ) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [sheetOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (sheet !== "none") {
          setSheet("none");
        } else {
          closeModal();
        }
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const root = sheet !== "none" ? sheetDialogRef.current : dialogRef.current;
      if (!root) {
        return;
      }
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.offsetParent !== null || element === document.activeElement,
      );
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (active === root || !root.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [sheet, closeModal]);

  const mirrored = facing === "user";
  const betaLimit = formLimitsRef.current.squat_thigh_parallel ?? 15;
  const thetaLimit = formLimitsRef.current.squat_torso_lean ?? 50;
  const safeBeta = Number.isFinite(beta) ? beta : null;
  const railPct = safeBeta === null ? 0 : Math.max(0, Math.min(100, (safeBeta / 90) * 100));
  const recentEvents = qualityEvents.slice(-8);
  const sourceLabel = calibration
    ? formatPoseCopy(copy.sourcePersonal, { samples: calibration.samples })
    : copy.sourceGlobal;
  const target = Math.max(1, targetReps);
  const ringPct = Math.max(0, Math.min(1, count / target));
  const canFill = isFillBackAllowed(exerciseId);
  const passedReps = qualityEvents.filter((event) => event.ok).length;
  const latestEvent = selectedRep === null ? null : qualityEvents.find((event) => event.rep === selectedRep) ?? null;
  const phaseText = phase ? copy[PHASE_COPY_KEY[phase]] : copy.phaseDetecting;
  const latestEventUnit = latestEvent?.ruleId === "squat_tempo_fast" ? "ms" : "°";
  const latestEventText = !latestEvent
    ? ""
    : latestEvent.ok
      ? formatPoseCopy(copy.repPassed, { rep: latestEvent.rep })
      : `#${latestEvent.rep} ${latestEvent.cue}` +
        (latestEvent.value !== null
          ? ` · ${formatPoseCopy(copy.measured, { value: Math.round(latestEvent.value), unit: latestEventUnit })}`
          : "") +
        (latestEvent.limit !== null
          ? ` · ${formatPoseCopy(copy.limit, { value: Math.round(latestEvent.limit), unit: latestEventUnit })}`
          : "");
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
  const tapScale = prefersReducedMotion ? undefined : { scale: 0.96 };

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      tabIndex={-1}
      className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-black text-white focus:outline-none"
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={prefersReducedMotion ? { duration: 0 } : SPRING_VIEW}
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {formatPoseCopy(copy.liveRepProgress, { count, target: targetReps })}
      </p>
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
            ref={closeButtonRef}
            type="button"
            onClick={() => {
              triggerHaptic("tick");
              closeModal();
            }}
            className="liquid-glass-popover pointer-events-auto flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:scale-95"
            aria-label={copy.closeTracking}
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

        <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex justify-center">
          <AnimatePresence>
            {badge && (
              <motion.div
                key="quality-badge"
                role="status"
                aria-live="polite"
                initial={prefersReducedMotion ? false : { opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={prefersReducedMotion ? { duration: 0 } : SPRING_CARD}
                className="rounded-full bg-amber-400/90 px-4 py-1.5 text-sm font-semibold text-black"
              >
                {badge}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div
          className={`pointer-events-none absolute inset-x-0 z-10 flex justify-center ${badge ? "top-28" : "top-16"}`}
        >
          <AnimatePresence>
            {passBadge && (
              <motion.div
                key="pass-badge"
                role="status"
                aria-live="polite"
                initial={prefersReducedMotion ? false : { opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={prefersReducedMotion ? { duration: 0 } : SPRING_CARD}
                className="rounded-full bg-emerald-400/90 px-4 py-1.5 text-sm font-semibold text-black"
              >
                {passBadge}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {calProgress.active && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-cyan-500/85 px-3 py-1 text-xs font-medium text-black"
          >
            {formatPoseCopy(copy.calibratingBadge, {
              samples: calProgress.samples,
              target: CALIBRATION_TARGET,
            })}
          </div>
        )}
        {!calProgress.active && calProgress.message && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1 text-xs text-cyan-200"
          >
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
                <span aria-hidden="true" className="inline-flex">
                  <RollingNumber value={count} className="font-display! text-3xl font-black leading-none" />
                </span>
                <span className="text-xs text-zinc-300">/ {targetReps}</span>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="rounded-full bg-black/50 px-2 py-0.5 text-xs text-zinc-100">
                {phaseText}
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
              {copy.privacyBadge}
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
            <p className="text-sm text-zinc-200">{copy.idleGuide}</p>
            <p className="text-xs text-zinc-400">
              {formatPoseCopy(copy.activeThresholds, { source: sourceLabel })}
            </p>
            {isIOS() && (
              <p className="text-xs text-zinc-400">{copy.iosNote}</p>
            )}
            <motion.button
              type="button"
              onClick={() => {
                triggerHaptic("tick");
                start();
              }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              transition={SPRING_TACTILE}
              className="btn-shimmer mt-2 min-h-[50px] w-full max-w-xs rounded-2xl bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-zinc-200"
            >
              {copy.startTracking}
            </motion.button>
          </div>
        )}

        {status === "starting" && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-sm">
            {copy.loadingModel}
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/75 px-6 text-center">
            <p role="alert" className="text-sm text-rose-300">
              {formatPoseCopy(copy.startFailed, { error })}
            </p>
            <p className="text-xs leading-tight text-slate-400">
              secure={String(typeof window !== "undefined" && window.isSecureContext)} · media=
              {String(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia)} ·{" "}
              {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 48) : ""}
            </p>
            <p className="text-xs text-slate-400">{copy.cameraSettingsHint}</p>
          </div>
        )}

        {status !== "running" && status !== "starting" && (
          <p className="pointer-events-none absolute inset-x-0 bottom-3 z-10 px-6 text-center text-xs leading-tight text-slate-500">
            {copy.disclaimer}
          </p>
        )}

        {status === "running" && (
          <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-[max(env(safe-area-inset-bottom),12px)]">
            <div className="liquid-glass-dock mx-auto flex max-w-md items-center justify-between gap-2 rounded-[26px] px-3 py-2">
              <div className="flex items-center overflow-hidden rounded-full border border-white/15 bg-white/[0.06]">
                <motion.button
                  type="button"
                  onClick={() => bump(-1)}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  className="min-h-[44px] min-w-[44px] px-3 text-lg font-semibold"
                >
                  −1
                </motion.button>
                <span className="h-5 w-px bg-white/15" />
                <motion.button
                  type="button"
                  onClick={() => bump(1)}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  className="min-h-[44px] min-w-[44px] px-3 text-lg font-semibold"
                >
                  +1
                </motion.button>
              </div>
              <motion.button
                type="button"
                onClick={() => {
                  triggerHaptic("tick");
                  if (count > 0) {
                    setSheet("summary");
                  } else {
                    stop();
                  }
                }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                transition={SPRING_TACTILE}
                className="btn-shimmer min-h-[44px] flex-1 whitespace-nowrap rounded-2xl bg-white px-3 text-sm font-semibold text-black hover:bg-zinc-200"
              >
                {count > 0 ? copy.finishSet : copy.stop}
              </motion.button>
              <motion.button
                type="button"
                disabled={calProgress.active}
                onClick={() => {
                  triggerHaptic("tick");
                  beginCalibration();
                }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                transition={SPRING_TACTILE}
                className="min-h-[44px] rounded-full border border-cyan-300/40 bg-cyan-400/10 px-3 text-xs font-semibold text-cyan-200 disabled:opacity-40"
              >
                {copy.calibrate}
              </motion.button>
              <motion.button
                type="button"
                onClick={() => {
                  triggerHaptic("tick");
                  setSheet("more");
                }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                transition={SPRING_TACTILE}
                className="btn-glass min-h-[44px] min-w-[44px] rounded-full px-2 text-lg"
                aria-label={copy.more}
              >
                ⋯
              </motion.button>
            </div>
          </div>
        )}
      </div>

      <PoseSheet
        open={sheet === "more"}
        label={copy.more}
        onClose={() => setSheet("none")}
        surfaceRef={sheetDialogRef}
        reducedMotion={prefersReducedMotion}
      >
        <motion.button
          type="button"
          onClick={() => {
            triggerHaptic("tick");
            resetCounts();
            setSheet("none");
          }}
          whileTap={tapScale}
          transition={SPRING_TACTILE}
          className="btn-glass min-h-[44px] w-full rounded-2xl px-4 text-left text-sm"
        >
          {copy.resetCount}
        </motion.button>
        <motion.button
          type="button"
          onClick={() => {
            triggerHaptic("tick");
            switchCamera();
            setSheet("none");
          }}
          whileTap={tapScale}
          transition={SPRING_TACTILE}
          className="btn-glass min-h-[44px] w-full rounded-2xl px-4 text-left text-sm"
        >
          {formatPoseCopy(copy.switchCamera, { facing: mirrored ? copy.facingFront : copy.facingBack })}
        </motion.button>
        {calibration && (
          <motion.button
            type="button"
            onClick={() => {
              triggerHaptic("tick");
              resetCalibration();
              setSheet("none");
            }}
            whileTap={tapScale}
            transition={SPRING_TACTILE}
            className="min-h-[44px] w-full rounded-2xl bg-white/[0.07] px-4 text-left text-sm text-amber-200"
          >
            {copy.restoreDefaults}
          </motion.button>
        )}
        <div className="rounded-2xl bg-white/[0.04] p-3 text-xs text-zinc-400">
          <div>{formatPoseCopy(copy.thresholdSource, { source: sourceLabel })}</div>
          <div>
            {formatPoseCopy(copy.countingSummary, {
              minRep: Math.round(configRef.current.counting.min_rep_ms),
              minProminence: configRef.current.counting.min_prominence_deg,
              maxProminence: configRef.current.counting.max_prominence_deg,
              valley: configRef.current.counting.valley_max_deg ?? 180,
            })}
          </div>
          <div>{formatPoseCopy(copy.formSummary, { theta: thetaLimit, beta: betaLimit })}</div>
        </div>
        <motion.button
          type="button"
          onClick={() => {
            triggerHaptic("tick");
            setSheet("none");
          }}
          whileTap={tapScale}
          transition={SPRING_TACTILE}
          className="btn-glass min-h-[44px] w-full rounded-2xl px-4 text-sm"
        >
          {copy.close}
        </motion.button>
      </PoseSheet>

      <PoseSheet
        open={sheet === "calibration"}
        label={copy.calibrationTitle}
        onClose={() => setSheet("none")}
        surfaceRef={sheetDialogRef}
        reducedMotion={prefersReducedMotion}
      >
        <h3 className="text-sm font-semibold">{copy.calibrationTitle}</h3>
        {calError ? (
          <>
            <p role="alert" className="text-sm text-rose-300">
              {calError}
            </p>
            <div className="flex gap-2">
              <motion.button
                type="button"
                onClick={() => {
                  triggerHaptic("tick");
                  beginCalibration();
                  setSheet("none");
                }}
                whileTap={tapScale}
                transition={SPRING_TACTILE}
                className="min-h-[44px] flex-1 rounded-2xl bg-cyan-500/80 px-4 text-sm font-semibold text-black"
              >
                {copy.recalibrate}
              </motion.button>
              <motion.button
                type="button"
                onClick={() => {
                  triggerHaptic("tick");
                  setSheet("none");
                }}
                whileTap={tapScale}
                transition={SPRING_TACTILE}
                className="btn-glass min-h-[44px] flex-1 rounded-2xl px-4 text-sm"
              >
                {copy.keepCurrent}
              </motion.button>
            </div>
          </>
        ) : pendingCalibration ? (
          <>
            <div className="space-y-1 rounded-2xl bg-white/[0.05] p-3 text-xs">
              <div className="grid grid-cols-3 gap-1 text-zinc-400">
                <span>{copy.metric}</span><span>{copy.globalDefault}</span><span>{copy.personalCalibration}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span>minRepMs</span><span>{CONFIG.counting.min_rep_ms}</span><span>{pendingCalibration.result.minRepMs}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span>{copy.metricP1}</span><span>50°</span><span>{pendingCalibration.limits.squat_torso_lean ? `${pendingCalibration.limits.squat_torso_lean.limit}°` : copy.notCalibrated}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span>{copy.metricP2}</span><span>15°</span><span>{pendingCalibration.limits.squat_thigh_parallel ? `${pendingCalibration.limits.squat_thigh_parallel.limit}°` : copy.notCalibrated}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span>{copy.metricP3}</span><span>500 ms</span><span>{pendingCalibration.limits.squat_tempo_fast ? `${pendingCalibration.limits.squat_tempo_fast.limit}ms` : copy.notCalibrated}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span>{copy.metricP4}</span><span>115°</span><span>{copy.lockedGlobal}</span>
              </div>
              <div className="pt-1 text-xs text-zinc-500">
                {formatPoseCopy(copy.angleLimits, {
                  down: pendingCalibration.result.angleDown,
                  up: pendingCalibration.result.angleUp,
                  samples: pendingCalibration.result.samples,
                })}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <motion.button
                type="button"
                onClick={() => {
                  triggerHaptic("success");
                  applyPersonalCalibration();
                }}
                whileTap={tapScale}
                transition={SPRING_TACTILE}
                className="btn-shimmer min-h-[50px] w-full rounded-2xl bg-white px-4 text-sm font-semibold text-black hover:bg-zinc-200"
              >
                {copy.applyStart}
              </motion.button>
              <div className="flex gap-2">
                <motion.button
                  type="button"
                  onClick={() => {
                    triggerHaptic("tick");
                    beginCalibration();
                    setSheet("none");
                  }}
                  whileTap={tapScale}
                  transition={SPRING_TACTILE}
                  className="btn-glass min-h-[44px] flex-1 rounded-2xl px-4 text-sm"
                >
                  {copy.recalibrate}
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => {
                    triggerHaptic("tick");
                    setPendingCalibration(null);
                    setSheet("none");
                  }}
                  whileTap={tapScale}
                  transition={SPRING_TACTILE}
                  className="btn-glass min-h-[44px] flex-1 rounded-2xl px-4 text-sm"
                >
                  {copy.keepCurrent}
                </motion.button>
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-zinc-400">{copy.noCalibration}</p>
        )}
      </PoseSheet>

      <PoseSheet
        open={sheet === "summary"}
        label={copy.summaryTitle}
        onClose={() => setSheet("none")}
        surfaceRef={sheetDialogRef}
        reducedMotion={prefersReducedMotion}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{copy.summaryTitle}</h3>
          <div className="flex items-center gap-3">
            <motion.button
              type="button"
              onClick={() => bump(-1)}
              whileTap={tapScale}
              transition={SPRING_TACTILE}
              className="btn-glass min-h-[44px] min-w-[44px] rounded-full px-3 text-lg font-semibold"
            >
              −1
            </motion.button>
            <span aria-hidden="true" className="inline-flex">
              <RollingNumber value={count} className="font-display! text-4xl font-black leading-none" />
            </span>
            <motion.button
              type="button"
              onClick={() => bump(1)}
              whileTap={tapScale}
              transition={SPRING_TACTILE}
              className="btn-glass min-h-[44px] min-w-[44px] rounded-full px-3 text-lg font-semibold"
            >
              +1
            </motion.button>
          </div>
        </div>
        <p className="text-xs text-zinc-400">
          {formatPoseCopy(copy.summaryMeta, {
            target: targetReps,
            passed: passedReps,
            total: qualityEvents.length,
          })}
        </p>
        {qualityEvents.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {qualityEvents.map((event) => (
              <motion.button
                type="button"
                key={`${event.rep}-${event.ok ? "ok" : event.ruleId}`}
                aria-pressed={selectedRep === event.rep}
                onClick={() => {
                  triggerHaptic("tick");
                  setSelectedRep(event.rep);
                }}
                whileTap={tapScale}
                transition={SPRING_TACTILE}
                className={`min-h-[44px] min-w-[44px] rounded-full px-2.5 py-0.5 text-xs ${
                  event.ok ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"
                } ${selectedRep === event.rep ? "ring-1 ring-white/40" : ""}`}
              >
                #{event.rep} {event.ok ? "✓" : "!"}
              </motion.button>
            ))}
          </div>
        )}
        {latestEvent && (
          <p className="rounded-2xl bg-white/[0.06] px-3 py-2 text-xs text-zinc-200">{latestEventText}</p>
        )}
        {topAdvice && (
          <p className="rounded-2xl bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {formatPoseCopy(copy.topAdvice, { advice: topAdvice })}
          </p>
        )}
        {qualitySummary && (
          <p className="text-xs text-zinc-400">
            {formatPoseCopy(copy.qualityPrefix, { summary: qualitySummary })}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <motion.button
            type="button"
            disabled={!canFill || count <= 0}
            onClick={() => {
              triggerHaptic("success");
              onComplete(count);
              setSheet("none");
            }}
            whileTap={tapScale}
            transition={SPRING_TACTILE}
            className="btn-shimmer min-h-[50px] w-full rounded-2xl bg-white px-4 text-sm font-semibold text-black hover:bg-zinc-200 disabled:bg-white/20 disabled:text-zinc-400 disabled:opacity-100"
          >
            {canFill ? copy.confirmFill : copy.fillUnavailable}
          </motion.button>
          <motion.button
            type="button"
            onClick={() => {
              triggerHaptic("tick");
              setSheet("none");
            }}
            whileTap={tapScale}
            transition={SPRING_TACTILE}
            className="btn-glass min-h-[44px] w-full rounded-2xl px-4 text-sm"
          >
            {copy.cancel}
          </motion.button>
        </div>
      </PoseSheet>
    </motion.div>
  );
}
