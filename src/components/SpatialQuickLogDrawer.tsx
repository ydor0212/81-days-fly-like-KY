import { useEffect, useMemo, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useDragControls,
  type PanInfo,
} from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  Dumbbell,
  HeartPulse,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import {
  type AthleteProfile,
  type LoggedDrillItem,
  type MetricLog,
  type PhaseNumber,
  type RecoveryLog,
  type TakeoffType,
  type WorkoutLog,
  clampNumber,
  computeReadiness,
  computeRecommendedSprintCap,
  formatIsoDate,
  getDayKeyFromIsoDate,
} from '../types';
import { TUESDAY_WAVE_SQUATS } from '../data/programData';
import { estimateComposite1Rm } from '../utils/performanceModel';
import { type WorkoutFeedbackPayload } from './GymSessionView';
import { RollingNumber } from './RollingNumber';
import {
  SPRING_LENS,
  SPRING_SHEET,
  SPRING_TACTILE,
  TACTILE_BUTTON_MOTION,
} from '../utils/spatialMotion';

export type SpatialSheetMode = 'squat' | 'metric' | 'recovery';

interface SpatialQuickLogDrawerProps {
  open: boolean;
  initialMode: SpatialSheetMode;
  profile: AthleteProfile;
  selectedPhase: PhaseNumber;
  latestMetric?: MetricLog;
  latestRecovery?: RecoveryLog;
  onClose: () => void;
  onSaveWorkout: (
    entry: Omit<WorkoutLog, 'id' | 'ownerId'>,
    feedback?: WorkoutFeedbackPayload,
  ) => Promise<void>;
  onSaveMetric: (entry: Omit<MetricLog, 'id' | 'ownerId'>) => Promise<void>;
  onSaveRecovery: (
    entry: Omit<RecoveryLog, 'id' | 'ownerId'>,
    nextSprintCap: number,
  ) => Promise<void>;
}

const QUICK_WAVE_INDICES = [1, 2, 3, 5, 6]; // 105 4x4, 110 4x3, 112.5 3x2, 115 4x3, 125 3x2

function shiftIsoDate(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  return formatIsoDate(dt);
}

export function SpatialQuickLogDrawer({
  open,
  initialMode,
  profile,
  selectedPhase,
  latestMetric,
  latestRecovery,
  onClose,
  onSaveWorkout,
  onSaveMetric,
  onSaveRecovery,
}: SpatialQuickLogDrawerProps) {
  const isZh = profile.language === 'zh';
  const dragControls = useDragControls();

  const [mode, setMode] = useState<SpatialSheetMode>(initialMode);
  const [dateIso, setDateIso] = useState<string>(() => formatIsoDate(new Date()));
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Squat quick-log state (defaults to next Tuesday wave: 105 kg 4×4)
  const defaultWave = TUESDAY_WAVE_SQUATS[1] ?? TUESDAY_WAVE_SQUATS[0];
  const [waveSessionIndex, setWaveSessionIndex] = useState<number>(defaultWave.sessionIndex);
  const [loadKg, setLoadKg] = useState<number>(defaultWave.loadKg);
  const [setsCount, setSetsCount] = useState<number>(defaultWave.sets);
  const [repsCount, setRepsCount] = useState<number>(Number.parseInt(defaultWave.reps, 10) || 4);
  const [rir, setRir] = useState<number>(2);
  const [squatPain, setSquatPain] = useState<number>(0);
  const [completedSetMask, setCompletedSetMask] = useState<boolean[]>([true, true, true, true]);
  const [squatNote, setSquatNote] = useState<string>('');

  // Metric quick-log state
  const [touchCm, setTouchCm] = useState<number>(
    latestMetric?.touchHeightCm ?? profile.priorPeakTouchCm,
  );
  const [bodyWeightKg, setBodyWeightKg] = useState<number>(
    latestMetric?.bodyWeightKg ?? profile.currentWeightKg,
  );
  const [takeoffType, setTakeoffType] = useState<TakeoffType>(
    latestMetric?.takeoffType ?? 'oneFoot',
  );

  // Recovery quick-log state
  const [injuryPain, setInjuryPain] = useState<number>(latestRecovery?.injuryPain ?? 0);
  const [stiffness, setStiffness] = useState<number>(latestRecovery?.morningStiffness ?? 1);
  const [sleepHours, setSleepHours] = useState<number>(latestRecovery?.sleepHours ?? 7.8);
  const [proteinGrams, setProteinGrams] = useState<number>(latestRecovery?.proteinGrams ?? 168);

  // Sync mode and fresh baseline values each time drawer opens
  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setJustSaved(false);
    setSaving(false);
    setDateIso(formatIsoDate(new Date()));
    setTouchCm(latestMetric?.touchHeightCm ?? profile.priorPeakTouchCm);
    setBodyWeightKg(latestMetric?.bodyWeightKg ?? profile.currentWeightKg);
    setTakeoffType(latestMetric?.takeoffType ?? 'oneFoot');
    setInjuryPain(latestRecovery?.injuryPain ?? 0);
    setStiffness(latestRecovery?.morningStiffness ?? 1);
    setSleepHours(latestRecovery?.sleepHours ?? 7.8);
    setProteinGrams(latestRecovery?.proteinGrams ?? 168);
  }, [open, initialMode, latestMetric, latestRecovery, profile.currentWeightKg, profile.priorPeakTouchCm]);

  // Lock background scroll & support Escape to dismiss
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, saving, onClose]);

  // Keep completedSetMask length synced with setsCount
  useEffect(() => {
    setCompletedSetMask((prev) => {
      if (prev.length === setsCount) return prev;
      return Array.from({ length: setsCount }, (_, idx) => prev[idx] ?? true);
    });
  }, [setsCount]);

  const liveEst1Rm = useMemo(
    () => estimateComposite1Rm(loadKg, repsCount, rir),
    [loadKg, repsCount, rir],
  );
  const relativeStrength = useMemo(
    () => Number((liveEst1Rm / Math.max(40, profile.currentWeightKg)).toFixed(2)),
    [liveEst1Rm, profile.currentWeightKg],
  );
  const completedSetsCount = useMemo(
    () => completedSetMask.filter(Boolean).length,
    [completedSetMask],
  );

  const rimClearanceCm = Math.round(touchCm - 305);
  const weightDeltaTo80 = Number((profile.targetWeightKg - bodyWeightKg).toFixed(1));

  const liveReadiness = useMemo(
    () => computeReadiness(injuryPain, stiffness, 1, 1, sleepHours),
    [injuryPain, stiffness, sleepHours],
  );
  const liveSprintCap = useMemo(
    () => computeRecommendedSprintCap(profile.sprintCapPct, injuryPain, selectedPhase),
    [profile.sprintCapPct, injuryPain, selectedPhase],
  );

  const wavePresets = useMemo(
    () =>
      QUICK_WAVE_INDICES.map((idx) => TUESDAY_WAVE_SQUATS[idx]).filter(
        Boolean,
      ),
    [],
  );

  const todayIso = useMemo(() => shiftIsoDate(0), []);
  const yesterdayIso = useMemo(() => shiftIsoDate(-1), []);
  const twoDaysAgoIso = useMemo(() => shiftIsoDate(-2), []);

  const handleApplyWavePreset = (presetIndex: number) => {
    const step = TUESDAY_WAVE_SQUATS.find((w) => w.sessionIndex === presetIndex);
    if (!step) return;
    setWaveSessionIndex(step.sessionIndex);
    setLoadKg(step.loadKg);
    setSetsCount(step.sets);
    setRepsCount(Number.parseInt(step.reps, 10) || 3);
    setCompletedSetMask(Array.from({ length: step.sets }, () => true));
  };

  const handleToggleSet = (idx: number) => {
    setCompletedSetMask((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 520) {
      if (!saving) onClose();
    }
  };

  const finishWithPulse = () => {
    setJustSaved(true);
    window.setTimeout(() => {
      setJustSaved(false);
      onClose();
    }, 380);
  };

  const handleSubmitSquat = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const safeSets = clampNumber(setsCount, 1, 8);
      const safeDone = Math.max(1, completedSetsCount);
      const safeLoad = clampNumber(loadKg, 20, 260);
      const safeReps = clampNumber(repsCount, 1, 12);
      const safeRir = clampNumber(rir, 0, 5);
      const safePain = clampNumber(squatPain, 0, 10);

      const drillSnapshot: LoggedDrillItem = {
        drillId: `spatial-squat-w${waveSessionIndex}`,
        name: isZh ? '杠铃高杠后蹲（速度波浪主项）' : 'High-Bar Back Squat (Wave Primary)',
        sectionLabel: isZh ? '主项力量' : 'Primary Strength',
        reps: String(safeReps),
        loadKg: safeLoad,
        completedSets: safeDone,
        totalSets: safeSets,
        setStates: completedSetMask.slice(0, safeSets),
      };

      const rpeEstimate = clampNumber(Number((10 - safeRir).toFixed(1)), 5, 10);
      const sessionTitle = isZh
        ? `极速深蹲打卡 · ${safeLoad} kg ${safeDone}×${safeReps}`
        : `Quick Squat Log · ${safeLoad} kg ${safeDone}×${safeReps}`;

      await onSaveWorkout(
        {
          date: dateIso,
          weekNumber: selectedPhase === 1 ? 1 : selectedPhase === 2 ? 5 : 9,
          dayKey: getDayKeyFromIsoDate(dateIso),
          sessionTitle,
          completedSets: safeDone,
          totalSets: safeSets,
          durationMin: Math.max(15, safeSets * 5 + 8),
          rpe: rpeEstimate,
          painScore: safePain,
          topLoadKg: safeLoad,
          notes:
            squatNote.trim() ||
            (isZh
              ? `空间快记 · 推算 1RM ${liveEst1Rm} kg · RIR ${safeRir} · 腘绳肌痛感 ${safePain}/10`
              : `Spatial quick log · est. 1RM ${liveEst1Rm} kg · RIR ${safeRir} · pain ${safePain}/10`),
          source: 'gym',
          phaseNumber: selectedPhase,
          waveIndex: waveSessionIndex,
          rirEstimate: safeRir,
          drills: [drillSnapshot],
        },
        {
          est1RmKg: liveEst1Rm,
          painScore: safePain,
          strengthSetsDone: safeDone,
          plyoSetsDone: 0,
          rehabSetsDone: 0,
        },
      );
      finishWithPulse();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitMetric = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSaveMetric({
        date: dateIso,
        bodyWeightKg: clampNumber(Number(bodyWeightKg.toFixed(1)), 45, 140),
        touchHeightCm: clampNumber(Math.round(touchCm), 240, 380),
        takeoffType,
        squatEst1RmKg: profile.squat1RmKg,
        bench5x5Kg: profile.bench5x5Kg,
        pullUpReps: profile.pullUpMaxReps,
        notes: isZh ? '空间面板快速录入' : 'Spatial quick metric entry',
      });
      finishWithPulse();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRecovery = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSaveRecovery(
        {
          date: dateIso,
          injuryPain: clampNumber(injuryPain, 0, 10),
          morningStiffness: clampNumber(stiffness, 0, 10),
          patellarSoreness: latestRecovery?.patellarSoreness ?? 1,
          achillesSoreness: latestRecovery?.achillesSoreness ?? 1,
          sleepHours: clampNumber(Number(sleepHours.toFixed(1)), 3, 13),
          proteinGrams: clampNumber(Math.round(proteinGrams), 40, 300),
          rehabCompletedCount: latestRecovery?.rehabCompletedCount ?? 3,
          readinessStatus: liveReadiness,
        },
        liveSprintCap,
      );
      finishWithPulse();
    } finally {
      setSaving(false);
    }
  };

  const modeTabs: Array<{
    key: SpatialSheetMode;
    label: string;
    icon: typeof Dumbbell;
  }> = [
    { key: 'squat', label: isZh ? '深蹲快记' : 'Squat', icon: Dumbbell },
    { key: 'metric', label: isZh ? '摸高 / 体重' : 'Touch / Mass', icon: Activity },
    { key: 'recovery', label: isZh ? '痛感门控' : 'Pain Gate', icon: HeartPulse },
  ];

  const readinessTone =
    liveReadiness === 'ready'
      ? 'text-emerald-400'
      : liveReadiness === 'caution'
        ? 'text-amber-300'
        : 'text-red-400';

  const readinessText =
    liveReadiness === 'ready'
      ? isZh
        ? '状态良好 · 可按计划执行'
        : 'Ready · Full Protocol'
      : liveReadiness === 'caution'
        ? isZh
          ? '谨慎监控 · 控制速度与余力'
          : 'Caution · Monitor Bar Speed'
        : isZh
          ? '红线保护 · 暂停跳跃与大重量'
          : 'Red Line · Pause Jumps & Heavy Load';

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={isZh ? '空间极速记录抽屉' : 'Spatial Quick Log Drawer'}
        >
          {/* Spatial Dimmed Blur Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SPRING_SHEET}
            onClick={() => !saving && onClose()}
            className="fixed inset-0 bg-black/72 backdrop-blur-2xl"
          />

          {/* Subtle Deep Tinted Diffuse Cushion Behind Smoked Glass Sheet */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={SPRING_SHEET}
            className="pointer-events-none fixed bottom-0 sm:bottom-auto left-1/2 -translate-x-1/2 w-[min(92vw,600px)] h-[360px] rounded-full blur-[120px]"
            style={{
              background:
                'radial-gradient(circle at 34% 48%, rgba(56,189,248,0.18) 0%, rgba(124,58,237,0.14) 52%, rgba(0,0,0,0) 78%)',
            }}
          />

          {/* Spatial Frosted Glass Drawer */}
          <motion.section
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.52 }}
            onDragEnd={handleDragEnd}
            initial={{ opacity: 0, y: 120, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 96, scale: 0.92 }}
            transition={SPRING_SHEET}
            className="spatial-sheet relative z-10 w-full max-w-xl rounded-t-[32px] sm:rounded-[32px] max-h-[91dvh] flex flex-col overflow-hidden"
          >
            {/* Fine Specular Light Catch Across Top Glass Edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[140px] rounded-full bg-gradient-to-r from-sky-400/10 via-white/8 to-violet-400/10 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
            />

            {/* Drag Handle & Spatial Header */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="relative shrink-0 pt-3 pb-3 px-5 sm:px-6 cursor-grab active:cursor-grabbing select-none border-b border-white/[0.08]"
            >
              <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-white/25" />

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    {isZh ? '零摩擦空间快记' : 'ZERO-FRICTION SPATIAL LOG'}
                  </p>
                  <h2 className="text-lg font-bold tracking-tight text-white truncate">
                    {mode === 'squat'
                      ? isZh
                        ? '杠铃深蹲波浪数据'
                        : 'Barbell Squat Wave Log'
                      : mode === 'metric'
                        ? isZh
                          ? '摸高与体重标定'
                          : 'Touch & Mass Calibration'
                        : isZh
                          ? '腘绳肌痛感与恢复门控'
                          : 'Hamstring Pain & Readiness'}
                  </h2>
                </div>

                <motion.button
                  type="button"
                  onClick={() => !saving && onClose()}
                  {...TACTILE_BUTTON_MOTION}
                  aria-label={isZh ? '关闭记录抽屉' : 'Close drawer'}
                  className="w-11 h-11 rounded-full bg-white/[0.08] border border-white/[0.16] text-zinc-200 hover:bg-white/[0.14] hover:text-white flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>

              {/* Sliding Liquid Glass Mode Switcher */}
              <div className="mt-3.5 grid grid-cols-3 p-1 rounded-2xl bg-black/50 border border-white/[0.10] backdrop-blur-xl">
                {modeTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = mode === tab.key;
                  return (
                    <motion.button
                      key={tab.key}
                      type="button"
                      onClick={() => setMode(tab.key)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_TACTILE}
                      className={`relative min-h-[42px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                        active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="spatialSheetModeLens"
                          transition={SPRING_LENS}
                          className="absolute inset-0 rounded-xl bg-white/[0.14] border border-white/[0.20] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
                        />
                      )}
                      <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" />
                      <span className="relative z-10">{tab.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Interactive Content Body */}
            <div className="relative flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-5">
              {/* Retroactive Date Selector Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {[
                    { iso: todayIso, label: isZh ? '今天' : 'Today' },
                    { iso: yesterdayIso, label: isZh ? '昨天' : 'Yesterday' },
                    { iso: twoDaysAgoIso, label: isZh ? '前天' : '2d Ago' },
                  ].map((item) => {
                    const selected = dateIso === item.iso;
                    return (
                      <motion.button
                        key={item.iso}
                        type="button"
                        onClick={() => setDateIso(item.iso)}
                        {...TACTILE_BUTTON_MOTION}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                          selected
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.05] text-zinc-300 border-white/[0.12] hover:bg-white/[0.10]'
                        }`}
                      >
                        {item.label}
                      </motion.button>
                    );
                  })}
                </div>

                <label className="relative flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.12] text-xs font-medium text-zinc-300">
                  <Calendar className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <input
                    type="date"
                    value={dateIso}
                    onChange={(e) => e.target.value && setDateIso(e.target.value)}
                    className="bg-transparent text-xs font-semibold tabular-nums text-white focus:outline-none [color-scheme:dark]"
                  />
                </label>
              </div>

              <AnimatePresence mode="wait">
                {mode === 'squat' && (
                  <motion.div
                    key="mode-squat"
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.98 }}
                    transition={SPRING_TACTILE}
                    className="space-y-5"
                  >
                    {/* Hero Oversized Spatial Weight Readout */}
                    <div className="rounded-[24px] p-5 bg-white/[0.045] backdrop-blur-2xl border border-white/[0.15] shadow-[0_14px_36px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)]">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '本次工作负重' : 'WORKING LOAD'}
                          </p>
                          <div className="mt-1 flex items-baseline gap-2">
                            <RollingNumber
                              value={loadKg}
                              decimals={loadKg % 1 === 0 ? 0 : 1}
                              className="text-6xl sm:text-7xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-xl font-bold text-zinc-400">kg</span>
                          </div>
                        </div>

                        <div className="text-right space-y-1">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                            {isZh ? '实时推算 1RM' : 'LIVE EST. 1RM'}
                          </p>
                          <div className="flex items-baseline justify-end gap-1">
                            <RollingNumber
                              value={liveEst1Rm}
                              decimals={1}
                              className="text-3xl font-extrabold tracking-tight text-white tabular-nums"
                            />
                            <span className="text-xs font-semibold text-zinc-400">kg</span>
                          </div>
                          <p className="text-xs font-medium text-zinc-400 tabular-nums">
                            {relativeStrength.toFixed(2)}× BW
                            {liveEst1Rm > profile.squat1RmKg ? (
                              <span className="ml-1.5 text-emerald-400 font-semibold">
                                +{(liveEst1Rm - profile.squat1RmKg).toFixed(1)} PR
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>

                      {/* Tactile Detent Steppers */}
                      <div className="mt-4 grid grid-cols-4 gap-2">
                        {[-5, -2.5, 2.5, 5].map((delta) => (
                          <motion.button
                            key={delta}
                            type="button"
                            onClick={() =>
                              setLoadKg((prev) => clampNumber(prev + delta, 40, 180))
                            }
                            {...TACTILE_BUTTON_MOTION}
                            className="min-h-[44px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white tabular-nums"
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </motion.button>
                        ))}
                      </div>

                      {/* Precision Weight Scrub Slider */}
                      <div className="mt-4">
                        <input
                          type="range"
                          min={40}
                          max={180}
                          step={2.5}
                          value={loadKg}
                          onChange={(e) => setLoadKg(Number(e.target.value))}
                          aria-label={isZh ? '调节深蹲重量' : 'Adjust squat weight'}
                          className="w-full accent-white cursor-pointer"
                        />
                        <div className="mt-1 flex justify-between text-[11px] text-zinc-500 tabular-nums">
                          <span>40 kg</span>
                          <span>110 kg</span>
                          <span>180 kg</span>
                        </div>
                      </div>
                    </div>

                    {/* Wave Preset One-Tap Row */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-zinc-300">
                          {isZh ? '周二波浪处方一键填入' : 'Tuesday Wave Presets'}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {isZh ? '基准 1RM' : 'Baseline'} {profile.squat1RmKg} kg
                        </span>
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {wavePresets.map((step) => {
                          const active =
                            waveSessionIndex === step.sessionIndex &&
                            loadKg === step.loadKg &&
                            setsCount === step.sets;
                          return (
                            <motion.button
                              key={step.sessionIndex}
                              type="button"
                              onClick={() => handleApplyWavePreset(step.sessionIndex)}
                              {...TACTILE_BUTTON_MOTION}
                              className={`shrink-0 min-h-[44px] px-3.5 py-2 rounded-2xl border text-left transition-colors ${
                                active
                                  ? 'bg-white text-black border-white shadow-[0_6px_22px_rgba(255,255,255,0.22)]'
                                  : 'bg-white/[0.05] text-zinc-200 border-white/[0.12] hover:bg-white/[0.10]'
                              }`}
                            >
                              <div className="text-xs font-bold tabular-nums whitespace-nowrap">
                                {step.loadKg} kg · {step.sets}×{step.reps}
                              </div>
                              <div
                                className={`text-[10px] mt-0.5 whitespace-nowrap ${
                                  active ? 'text-zinc-600' : 'text-zinc-400'
                                }`}
                              >
                                {step.dateLabel.split(' ')[0]}
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Interactive Set Toggle Strip */}
                    <div className="rounded-[20px] p-4 bg-white/[0.035] backdrop-blur-2xl border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-300">
                          {isZh ? '完成组数打勾' : 'Completed Sets'}
                        </span>
                        <span className="text-xs font-bold text-white tabular-nums">
                          {completedSetsCount} / {setsCount} {isZh ? '组' : 'sets'}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {completedSetMask.map((done, idx) => (
                          <motion.button
                            key={idx}
                            type="button"
                            onClick={() => handleToggleSet(idx)}
                            {...TACTILE_BUTTON_MOTION}
                            className={`min-h-[46px] rounded-xl border flex flex-col items-center justify-center gap-0.5 font-bold tabular-nums ${
                              done
                                ? 'bg-white text-black border-white'
                                : 'bg-white/[0.04] text-zinc-400 border-white/[0.12]'
                            }`}
                          >
                            <span className="text-[11px]">S{idx + 1}</span>
                            {done ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <span className="text-[10px] font-medium">
                                ×{repsCount}
                              </span>
                            )}
                          </motion.button>
                        ))}
                      </div>
                    </div>

                    {/* Compact Sets / Reps / RIR / Pain Controls */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[
                        {
                          label: isZh ? '组数' : 'Sets',
                          value: setsCount,
                          unit: '',
                          onDec: () => setSetsCount((v) => clampNumber(v - 1, 1, 6)),
                          onInc: () => setSetsCount((v) => clampNumber(v + 1, 1, 6)),
                        },
                        {
                          label: isZh ? '每组次数' : 'Reps',
                          value: repsCount,
                          unit: '',
                          onDec: () => setRepsCount((v) => clampNumber(v - 1, 1, 10)),
                          onInc: () => setRepsCount((v) => clampNumber(v + 1, 1, 10)),
                        },
                        {
                          label: isZh ? '余力 RIR' : 'RIR',
                          value: rir,
                          unit: '',
                          onDec: () => setRir((v) => clampNumber(v - 1, 0, 5)),
                          onInc: () => setRir((v) => clampNumber(v + 1, 0, 5)),
                        },
                        {
                          label: isZh ? '腘绳肌痛感' : 'Pain',
                          value: squatPain,
                          unit: '/10',
                          onDec: () => setSquatPain((v) => clampNumber(v - 1, 0, 10)),
                          onInc: () => setSquatPain((v) => clampNumber(v + 1, 0, 10)),
                          highlightRed: squatPain >= 2,
                        },
                      ].map((ctrl) => (
                        <div
                          key={ctrl.label}
                          className={`rounded-2xl p-3 bg-white/[0.04] border ${
                            ctrl.highlightRed
                              ? 'border-red-400/50 bg-red-500/10'
                              : 'border-white/[0.11]'
                          }`}
                        >
                          <p className="text-[11px] font-medium text-zinc-400">
                            {ctrl.label}
                          </p>
                          <div className="mt-2 flex items-center justify-between gap-1">
                            <motion.button
                              type="button"
                              onClick={ctrl.onDec}
                              {...TACTILE_BUTTON_MOTION}
                              aria-label={`Decrease ${ctrl.label}`}
                              className="w-8 h-8 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </motion.button>
                            <span
                              className={`text-lg font-extrabold tabular-nums ${
                                ctrl.highlightRed ? 'text-red-300' : 'text-white'
                              }`}
                            >
                              {ctrl.value}
                              <span className="text-[10px] font-medium text-zinc-400">
                                {ctrl.unit}
                              </span>
                            </span>
                            <motion.button
                              type="button"
                              onClick={ctrl.onInc}
                              {...TACTILE_BUTTON_MOTION}
                              aria-label={`Increase ${ctrl.label}`}
                              className="w-8 h-8 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </motion.button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {squatPain >= 2 && (
                      <div className="rounded-2xl p-3.5 bg-red-500/12 border border-red-400/35 flex items-start gap-2.5 text-xs text-red-200">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <span>
                          {isZh
                            ? '检测到腘绳肌痛感 ≥ 2/10：保存后将自动保护冲刺速度上限，建议暂停当天额外跳跃加组。'
                            : 'Hamstring pain >= 2/10 detected: sprint speed cap will auto-protect on save; avoid extra jump sets today.'}
                        </span>
                      </div>
                    )}

                    {/* Optional One-line Note */}
                    <input
                      type="text"
                      value={squatNote}
                      onChange={(e) => setSquatNote(e.target.value)}
                      placeholder={
                        isZh
                          ? '一句话备注（可选，例如：第 4 组起立速度依然很快）'
                          : 'Quick note (optional, e.g. bar speed crisp on set 4)'
                      }
                      className="w-full min-h-[44px] px-4 rounded-2xl bg-white/[0.04] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                    />
                  </motion.div>
                )}

                {mode === 'metric' && (
                  <motion.div
                    key="mode-metric"
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.98 }}
                    transition={SPRING_TACTILE}
                    className="space-y-4"
                  >
                    {/* Max Touch Height Spatial Hero */}
                    <div className="rounded-[24px] p-5 bg-white/[0.045] backdrop-blur-2xl border border-white/[0.15] shadow-[0_14px_36px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)]">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '最高摸高实测' : 'MAX TOUCH HEIGHT'}
                          </p>
                          <div className="mt-1 flex items-baseline gap-2">
                            <RollingNumber
                              value={touchCm}
                              decimals={0}
                              className="text-6xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-xl font-bold text-zinc-400">cm</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                            {isZh ? '超框高度' : 'OVER RIM (305)'}
                          </p>
                          <p
                            className={`text-2xl font-extrabold tabular-nums ${
                              rimClearanceCm >= 20 ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {rimClearanceCm >= 0 ? `+${rimClearanceCm}` : rimClearanceCm} cm
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {isZh ? '目标' : 'Target'} {profile.targetTouchCm} cm
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-4 gap-2">
                        {[-5, -1, 1, 5].map((delta) => (
                          <motion.button
                            key={delta}
                            type="button"
                            onClick={() =>
                              setTouchCm((prev) => clampNumber(prev + delta, 260, 360))
                            }
                            {...TACTILE_BUTTON_MOTION}
                            className="min-h-[44px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white tabular-nums"
                          >
                            {delta > 0 ? `+${delta}` : delta} cm
                          </motion.button>
                        ))}
                      </div>

                      <div className="mt-3 grid grid-cols-3 gap-2">
                        {(
                          [
                            { key: 'oneFoot', label: isZh ? '单脚助跑' : '1-Foot' },
                            { key: 'twoFoot', label: isZh ? '双脚助跑' : '2-Foot' },
                            { key: 'standing', label: isZh ? '原地纵跳' : 'Standing' },
                          ] as const
                        ).map((opt) => (
                          <motion.button
                            key={opt.key}
                            type="button"
                            onClick={() => setTakeoffType(opt.key)}
                            {...TACTILE_BUTTON_MOTION}
                            className={`min-h-[40px] rounded-xl text-xs font-semibold border ${
                              takeoffType === opt.key
                                ? 'bg-white text-black border-white'
                                : 'bg-white/[0.04] text-zinc-300 border-white/[0.12]'
                            }`}
                          >
                            {opt.label}
                          </motion.button>
                        ))}
                      </div>
                    </div>

                    {/* Bodyweight Spatial Card */}
                    <div className="rounded-[24px] p-5 bg-white/[0.04] border border-white/[0.14]">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '晨起空腹体重' : 'BODYWEIGHT'}
                          </p>
                          <div className="mt-1 flex items-baseline gap-2">
                            <RollingNumber
                              value={bodyWeightKg}
                              decimals={1}
                              className="text-5xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-lg font-bold text-zinc-400">kg</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-zinc-400">
                            {isZh ? '距 80 kg 目标' : 'To 80 kg Target'}
                          </p>
                          <p className="text-xl font-bold text-zinc-200 tabular-nums">
                            {weightDeltaTo80 > 0
                              ? `+${weightDeltaTo80.toFixed(1)} kg`
                              : isZh
                                ? '已达标'
                                : 'On Target'}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-4 gap-2">
                        {[-1, -0.5, 0.5, 1].map((delta) => (
                          <motion.button
                            key={delta}
                            type="button"
                            onClick={() =>
                              setBodyWeightKg((prev) =>
                                clampNumber(Number((prev + delta).toFixed(1)), 50, 120),
                              )
                            }
                            {...TACTILE_BUTTON_MOTION}
                            className="min-h-[44px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white tabular-nums"
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}

                {mode === 'recovery' && (
                  <motion.div
                    key="mode-recovery"
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.98 }}
                    transition={SPRING_TACTILE}
                    className="space-y-4"
                  >
                    {/* Readiness & Pain Hero */}
                    <div className="rounded-[24px] p-5 bg-white/[0.045] backdrop-blur-2xl border border-white/[0.15] shadow-[0_14px_36px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)]">
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '腘绳肌痛感门控' : 'HAMSTRING PAIN GATE'}
                          </p>
                          <div className="mt-1 flex items-baseline gap-1.5">
                            <RollingNumber
                              value={injuryPain}
                              decimals={0}
                              className="text-6xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-xl font-bold text-zinc-400">/ 10</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                            {isZh ? '建议冲刺上限' : 'SPRINT CAP'}
                          </p>
                          <div className="flex items-baseline justify-end gap-0.5">
                            <RollingNumber
                              value={liveSprintCap}
                              decimals={0}
                              className="text-3xl font-extrabold text-white tabular-nums"
                            />
                            <span className="text-sm font-bold text-zinc-400">%</span>
                          </div>
                          <p className={`text-xs font-semibold mt-0.5 ${readinessTone}`}>
                            {readinessText}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4">
                        <input
                          type="range"
                          min={0}
                          max={10}
                          step={1}
                          value={injuryPain}
                          onChange={(e) => setInjuryPain(Number(e.target.value))}
                          aria-label={isZh ? '腘绳肌痛感评分' : 'Hamstring pain score'}
                          className="w-full accent-white cursor-pointer"
                        />
                        <div className="mt-1 flex justify-between text-[11px] text-zinc-500 tabular-nums">
                          <span>0 {isZh ? '无痛' : 'None'}</span>
                          <span>2 {isZh ? '警戒' : 'Watch'}</span>
                          <span>4+ {isZh ? '停练' : 'Stop'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Stiffness, Sleep, Protein Cards */}
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        {
                          label: isZh ? '晨起僵硬' : 'Stiffness',
                          display: `${stiffness}/10`,
                          onDec: () => setStiffness((v) => clampNumber(v - 1, 0, 10)),
                          onInc: () => setStiffness((v) => clampNumber(v + 1, 0, 10)),
                        },
                        {
                          label: isZh ? '睡眠时长' : 'Sleep',
                          display: `${sleepHours.toFixed(1)}h`,
                          onDec: () =>
                            setSleepHours((v) => clampNumber(Number((v - 0.5).toFixed(1)), 4, 12)),
                          onInc: () =>
                            setSleepHours((v) => clampNumber(Number((v + 0.5).toFixed(1)), 4, 12)),
                        },
                        {
                          label: isZh ? '蛋白质' : 'Protein',
                          display: `${proteinGrams}g`,
                          onDec: () => setProteinGrams((v) => clampNumber(v - 10, 60, 260)),
                          onInc: () => setProteinGrams((v) => clampNumber(v + 10, 60, 260)),
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="rounded-2xl p-3 bg-white/[0.04] border border-white/[0.11]"
                        >
                          <p className="text-[11px] text-zinc-400">{item.label}</p>
                          <p className="mt-1 text-lg font-extrabold text-white tabular-nums">
                            {item.display}
                          </p>
                          <div className="mt-2.5 flex items-center gap-1.5">
                            <motion.button
                              type="button"
                              onClick={item.onDec}
                              {...TACTILE_BUTTON_MOTION}
                              className="flex-1 h-8 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </motion.button>
                            <motion.button
                              type="button"
                              onClick={item.onInc}
                              {...TACTILE_BUTTON_MOTION}
                              className="flex-1 h-8 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </motion.button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Platinum Action Footer */}
            <div className="relative shrink-0 px-5 sm:px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-black/40 backdrop-blur-xl">
              <motion.button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (mode === 'squat') void handleSubmitSquat();
                  else if (mode === 'metric') void handleSubmitMetric();
                  else void handleSubmitRecovery();
                }}
                {...TACTILE_BUTTON_MOTION}
                className={`w-full min-h-[54px] px-5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                  justSaved
                    ? 'bg-emerald-400 text-black shadow-[0_12px_36px_rgba(52,211,153,0.35)]'
                    : 'bg-white text-black hover:bg-zinc-100 shadow-[0_14px_38px_rgba(255,255,255,0.22)]'
                } disabled:opacity-60`}
              >
                {justSaved ? (
                  <>
                    <Check className="w-5 h-5" />
                    <span>{isZh ? '已写入当日打卡' : 'Synced to Timeline'}</span>
                  </>
                ) : saving ? (
                  <span>{isZh ? '同步中...' : 'Syncing...'}</span>
                ) : mode === 'squat' ? (
                  <>
                    <span>
                      {isZh
                        ? `写入 ${loadKg} kg (${completedSetsCount}×${repsCount}) 并同步 1RM`
                        : `Log ${loadKg} kg (${completedSetsCount}×${repsCount}) & Sync 1RM`}
                    </span>
                    <ArrowUpRight className="w-4 h-4" />
                  </>
                ) : mode === 'metric' ? (
                  <>
                    <span>
                      {isZh
                        ? `写入 ${touchCm} cm · ${bodyWeightKg.toFixed(1)} kg`
                        : `Save ${touchCm} cm · ${bodyWeightKg.toFixed(1)} kg`}
                    </span>
                    <ArrowUpRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>
                      {isZh
                        ? `更新痛感门控 (${injuryPain}/10 · 冲刺上限 ${liveSprintCap}%)`
                        : `Update Pain Gate (${injuryPain}/10 · Cap ${liveSprintCap}%)`}
                    </span>
                    <ArrowUpRight className="w-4 h-4" />
                  </>
                )}
              </motion.button>
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
