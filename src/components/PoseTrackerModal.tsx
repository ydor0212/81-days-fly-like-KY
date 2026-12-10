import { useCallback, useEffect, useRef, useState } from "react";
import { X, Camera, SwitchCamera, Play, Square } from "lucide-react";

import { MonotonicClock, createPoseEngine, type PoseEngine } from "../pose/pose-landmarker";
import { drawSkeleton } from "../pose/draw-skeleton";

type Status = "idle" | "starting" | "running" | "error";
type Facing = "environment" | "user";

export interface PoseTrackerModalProps {
  drillName: string;
  targetReps: number;
  onClose: () => void;
}

/**
 * Full-screen camera overlay. Round 1 (S2) ships the smoke-test surface: offline model load,
 * GPU→CPU fallback, 33-landmark overlay and an fps/delegate HUD. Rep counting and the
 * GymSessionView write-back are added in S3 on top of the same loop.
 */
export default function PoseTrackerModal({ drillName, targetReps, onClose }: PoseTrackerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PoseEngine | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const clockRef = useRef(new MonotonicClock());
  const lastVideoTimeRef = useRef(-1);
  const fpsCounterRef = useRef({ frames: 0, since: 0 });

  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>("");
  const [facing, setFacing] = useState<Facing>("environment");
  const [delegate, setDelegate] = useState<string>("-");
  const [fps, setFps] = useState(0);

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
      const counter = fpsCounterRef.current;
      counter.frames += 1;
      const now = performance.now();
      if (!counter.since) {
        counter.since = now;
      } else if (now - counter.since >= 1000) {
        setFps(Math.round((counter.frames * 1000) / (now - counter.since)));
        counter.frames = 0;
        counter.since = now;
      }
    }
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const startWith = useCallback(
    async (nextFacing: Facing) => {
      setStatus("starting");
      setError("");
      try {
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
        await video.play();

        const engine = await createPoseEngine();
        engineRef.current = engine;
        setDelegate(engine.delegate);
        setStatus("running");
        clockRef.current = new MonotonicClock();
        lastVideoTimeRef.current = -1;
        fpsCounterRef.current = { frames: 0, since: 0 };
        rafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        release();
        setStatus("error");
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [loop, release],
  );

  const start = useCallback(() => startWith(facing), [facing, startWith]);

  useEffect(() => release, [release]);

  const switchCamera = useCallback(() => {
    const next: Facing = facing === "environment" ? "user" : "environment";
    const wasRunning = status === "running";
    stop();
    setFacing(next);
    if (wasRunning) {
      void startWith(next);
    }
  }, [facing, startWith, status, stop]);

  const mirrored = facing === "user";
  const mirrorStyle = mirrored ? "scaleX(-1)" : "none";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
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

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-contain"
          style={{ transform: mirrorStyle }}
          playsInline
          muted
          autoPlay
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full object-contain"
          style={{ transform: mirrorStyle }}
        />

        <div className="absolute left-4 top-3 rounded-lg bg-black/50 px-3 py-1 text-xs">
          {delegate === "-" ? "模型未加载" : `代理 ${delegate} · ${fps} FPS`}
        </div>

        {status === "idle" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60">
            <Camera size={40} className="text-cyan-300" />
            <p className="text-sm text-slate-300">点击开始后将请求相机权限</p>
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
            <p className="text-xs text-slate-400">
              请确认已在系统设置中允许 Rimline 使用相机，并保证在 https 或 App 内打开。
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-4 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),20px)]">
        {status !== "running" ? (
          <button
            type="button"
            onClick={start}
            className="flex items-center gap-2 rounded-full bg-cyan-500 px-6 py-3 font-semibold text-black"
          >
            <Play size={18} /> 开始
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="flex items-center gap-2 rounded-full bg-rose-500 px-6 py-3 font-semibold text-white"
          >
            <Square size={18} /> 停止
          </button>
        )}
        <button
          type="button"
          onClick={switchCamera}
          className="flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm"
        >
          <SwitchCamera size={18} /> {mirrored ? "前置" : "后置"}
        </button>
      </div>
    </div>
  );
}
