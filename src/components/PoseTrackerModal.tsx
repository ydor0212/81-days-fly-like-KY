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
import { parseThresholds } from "../pose/engine/thresholds";

const CONFIGS = parseThresholds(rawThresholds);
const DEFAULT_EXERCISE = Object.keys(CONFIGS)[0] ?? "squat";
const CONFIG = CONFIGS.squat ?? CONFIGS[DEFAULT_EXERCISE];

type Status = "idle" | "starting" | "running" | "error";
type Facing = "environment" | "user";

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
      if (landmarks && counter && CONFIG) {
        const xs = landmarks.map((point) => point.x);
        const ys = landmarks.map((point) => point.y);
        const vis = landmarks.map((point) => point.visibility ?? 1);
        const angles = CONFIG.joints.map((joint) =>
          angleFromTriplet(xs, ys, vis, joint.triplet, width, height, CONFIG.minVisibility),
        );
        const visibilities = CONFIG.joints.map((joint) => visibilityOf(vis, joint.triplet));
        const fused = fuseJointAngles(
          angles,
          CONFIG.joints.map((joint) => joint.weight),
          visibilities,
          CONFIG.minVisibility,
          CONFIG.fusion,
        );
        const smoothed = smootherRef.current.push(fused);
        const next = counter.update(smoothed, timestamp);
        setAutoCount(next.reps);
        setAngle(smoothed);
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
        counterRef.current = CONFIG
          ? new ValleyCounter({
              prominenceFrac: CONFIG.counting.prominence_frac,
              minRepMs: CONFIG.counting.min_rep_ms,
              envelopeMs: CONFIG.counting.envelope_ms,
              warmupMs: CONFIG.counting.warmup_ms,
              maxMissingFrames: CONFIG.maxMissingFrames,
              minProminenceDeg: CONFIG.counting.min_prominence_deg,
              maxProminenceDeg: CONFIG.counting.max_prominence_deg,
              valleyMaxDeg: CONFIG.counting.valley_max_deg ?? 180,
            })
          : null;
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
          <div className="mt-1 text-xs text-slate-300">`n            {Number.isFinite(angle) ? `角度 ${angle.toFixed(0)}°` : "检测中…"} · 自动计数`n            {offset !== 0 ? ` · 手动修正 ${offset > 0 ? "+" : ""}${offset}` : ""}`n          </div>
        </div>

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
            <p className="text-sm text-rose-300">无法启动追踪：{error}</p>`n            <p className="text-[11px] leading-tight text-slate-400">`n              secure={String(typeof window !== "undefined" && window.isSecureContext)} · media=`n              {String(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia)} · `n              {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 48) : ""}`n            </p>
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
