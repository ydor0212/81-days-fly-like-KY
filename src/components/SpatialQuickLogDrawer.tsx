import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useDragControls,
  useMotionValue,
  useTransform,
  type MotionValue,
  type PanInfo,
} from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  Clock,
  Dumbbell,
  Gauge,
  HeartPulse,
  Layers,
  Minus,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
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
import { PrecisionScrubDial } from './PrecisionScrubDial';
import {
  isHapticSoundEnabled,
  setHapticSoundEnabled,
  triggerHaptic,
} from '../utils/haptics';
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
  originCardId?: string | null;
  sheetDragY: MotionValue<number>;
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
const SQUAT_MILESTONES = [100, 105, 110, 112.5, 115, 125];
const TOUCH_MILESTONES = [305, 315, 325];
const PAIN_MILESTONES = [2, 4];

interface QuickExtraDrillDraft {
  uid: string;
  name: string;
  sectionLabel: string;
  loadKg: number;
  sets: number;
  reps: number;
}

const QUICK_ACCESSORY_PRESETS: Array<{
  id: string;
  zhName: string;
  enName: string;
  zhSection: string;
  enSection: string;
  loadKg: number;
  sets: number;
  reps: number;
}> = [
  {
    id: 'bss',
    zhName: '保加利亚单腿蹲',
    enName: 'Bulgarian Split Squat',
    zhSection: '单腿力量',
    enSection: 'Unilateral',
    loadKg: 40,
    sets: 3,
    reps: 5,
  },
  {
    id: 'askling',
    zhName: 'Askling 腘绳肌离心',
    enName: 'Askling Hamstring Eccentric',
    zhSection: '康复护养',
    enSection: 'Rehab',
    loadKg: 0,
    sets: 3,
    reps: 10,
  },
  {
    id: 'bench',
    zhName: '杠铃平板卧推',
    enName: 'Barbell Bench Press',
    zhSection: '上肢力量',
    enSection: 'Upper Push',
    loadKg: 60,
    sets: 5,
    reps: 5,
  },
  {
    id: 'pullup',
    zhName: '自重标准引体向上',
    enName: 'Strict Pull-Ups',
    zhSection: '上肢拉力',
    enSection: 'Upper Pull',
    loadKg: 0,
    sets: 4,
    reps: 10,
  },
  {
    id: 'rdl',
    zhName: '罗马尼亚硬拉 RDL',
    enName: 'Romanian Deadlift (RDL)',
    zhSection: '后链强化',
    enSection: 'Posterior',
    loadKg: 70,
    sets: 3,
    reps: 8,
  },
  {
    id: 'boxjump',
    zhName: '高台爆发箱跳',
    enName: 'Explosive Box Jump',
    zhSection: '弹跳爆发',
    enSection: 'Plyo',
    loadKg: 0,
    sets: 4,
    reps: 5,
  },
];

function shiftIsoDate(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  return formatIsoDate(dt);
}

export function SpatialQuickLogDrawer({
  open,
  initialMode,
  originCardId,
  sheetDragY,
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
  const [rippleKey, setRippleKey] = useState(0);
  const [soundOn, setSoundOn] = useState<boolean>(() => isHapticSoundEnabled());

  // Optical detent impulse motion values (zero React re-renders)
  const squatNumScale = useMotionValue(1);
  const touchNumScale = useMotionValue(1);
  const painNumScale = useMotionValue(1);
  const rimFlashOpacity = useMotionValue(0);

  // Real-time 1:1 gesture-linked backdrop dimming & glow cushion falloff
  const backdropDragOpacity = useTransform(sheetDragY, [0, 320], [1, 0.2]);
  const glowDragScale = useTransform(sheetDragY, [0, 320], [1, 0.84]);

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
  const [durationMin, setDurationMin] = useState<number>(55);
  const [velocityFeel, setVelocityFeel] = useState<'fast' | 'steady' | 'slow'>('fast');
  const [extraDrills, setExtraDrills] = useState<QuickExtraDrillDraft[]>([]);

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

  const prevLoadRef = useRef(loadKg);
  const prevTouchRef = useRef(touchCm);
  const prevPainRef = useRef(injuryPain);

  const pulseOpticalDetent = (targetScale: MotionValue<number>, isMilestone: boolean) => {
    animate(targetScale, [1, isMilestone ? 1.075 : 1.038, 1], {
      duration: isMilestone ? 0.24 : 0.16,
      ease: [0.22, 1, 0.36, 1],
    });
    if (isMilestone) {
      animate(rimFlashOpacity, [0, 0.72, 0], {
        duration: 0.42,
        ease: [0.22, 1, 0.36, 1],
      });
    }
  };

  // Trigger crisp optical spring impulse when numeric values step
  useEffect(() => {
    if (!open) {
      prevLoadRef.current = loadKg;
      return;
    }
    if (prevLoadRef.current !== loadKg) {
      prevLoadRef.current = loadKg;
      pulseOpticalDetent(squatNumScale, SQUAT_MILESTONES.includes(loadKg));
    }
  }, [loadKg, open, squatNumScale]);

  useEffect(() => {
    if (!open) {
      prevTouchRef.current = touchCm;
      return;
    }
    if (prevTouchRef.current !== touchCm) {
      prevTouchRef.current = touchCm;
      pulseOpticalDetent(touchNumScale, TOUCH_MILESTONES.includes(touchCm));
    }
  }, [touchCm, open, touchNumScale]);

  useEffect(() => {
    if (!open) {
      prevPainRef.current = injuryPain;
      return;
    }
    if (prevPainRef.current !== injuryPain) {
      prevPainRef.current = injuryPain;
      pulseOpticalDetent(painNumScale, PAIN_MILESTONES.includes(injuryPain));
    }
  }, [injuryPain, open, painNumScale]);

  // Sync mode, reset drag position, and refresh baseline values each time drawer opens
  useEffect(() => {
    if (!open) {
      animate(sheetDragY, 0, SPRING_SHEET);
      return;
    }
    sheetDragY.set(0);
    setMode(initialMode);
    setJustSaved(false);
    setSaving(false);
    setDateIso(formatIsoDate(new Date()));
    setSquatNote('');
    setDurationMin(55);
    setVelocityFeel('fast');
    setExtraDrills([]);
    setTouchCm(latestMetric?.touchHeightCm ?? profile.priorPeakTouchCm);
    setBodyWeightKg(latestMetric?.bodyWeightKg ?? profile.currentWeightKg);
    setTakeoffType(latestMetric?.takeoffType ?? 'oneFoot');
    setInjuryPain(latestRecovery?.injuryPain ?? 0);
    setStiffness(latestRecovery?.morningStiffness ?? 1);
    setSleepHours(latestRecovery?.sleepHours ?? 7.8);
    setProteinGrams(latestRecovery?.proteinGrams ?? 168);
  }, [
    open,
    initialMode,
    latestMetric,
    latestRecovery,
    profile.currentWeightKg,
    profile.priorPeakTouchCm,
    sheetDragY,
  ]);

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
  const liveTotalTonnageKg = useMemo(() => {
    const primaryVol = Math.round(loadKg * repsCount * completedSetsCount);
    const extraVol = extraDrills.reduce(
      (sum, d) => sum + Math.round(Math.max(0, d.loadKg) * Math.max(1, d.reps) * Math.max(1, d.sets)),
      0,
    );
    return primaryVol + extraVol;
  }, [loadKg, repsCount, completedSetsCount, extraDrills]);

  const liveRpeEstimate = useMemo(
    () => clampNumber(Number((10 - rir).toFixed(1)), 5, 10),
    [rir],
  );
  const liveSrpeLoad = useMemo(
    () => Math.round(liveRpeEstimate * durationMin),
    [liveRpeEstimate, durationMin],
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
      QUICK_WAVE_INDICES.map((idx) => TUESDAY_WAVE_SQUATS[idx]).filter(Boolean),
    [],
  );

  const todayIso = useMemo(() => shiftIsoDate(0), []);
  const yesterdayIso = useMemo(() => shiftIsoDate(-1), []);
  const twoDaysAgoIso = useMemo(() => shiftIsoDate(-2), []);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setHapticSoundEnabled(next);
    if (next) triggerHaptic('tick');
  };

  const handleApplyWavePreset = (presetIndex: number) => {
    const step = TUESDAY_WAVE_SQUATS.find((w) => w.sessionIndex === presetIndex);
    if (!step) return;
    triggerHaptic('heavy');
    setWaveSessionIndex(step.sessionIndex);
    setLoadKg(step.loadKg);
    setSetsCount(step.sets);
    setRepsCount(Number.parseInt(step.reps, 10) || 3);
    setCompletedSetMask(Array.from({ length: step.sets }, () => true));
  };

  const handleToggleSet = (idx: number) => {
    triggerHaptic('tick');
    setCompletedSetMask((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    if (info.offset.y > 110 || info.velocity.y > 520) {
      if (!saving) {
        triggerHaptic('tick');
        onClose();
      }
    } else {
      animate(sheetDragY, 0, SPRING_SHEET);
    }
  };

  const finishWithPulse = () => {
    triggerHaptic('success');
    setRippleKey((k) => k + 1);
    setJustSaved(true);
    animate(rimFlashOpacity, [0, 0.85, 0], {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
    });
    window.setTimeout(() => {
      setJustSaved(false);
      onClose();
    }, 440);
  };

  const handleAddPresetDrill = (presetId: string) => {
    const preset = QUICK_ACCESSORY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    triggerHaptic('tick');
    setExtraDrills((prev) => [
      ...prev.slice(0, 14),
      {
        uid: `${preset.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: isZh ? preset.zhName : preset.enName,
        sectionLabel: isZh ? preset.zhSection : preset.enSection,
        loadKg: preset.loadKg,
        sets: preset.sets,
        reps: preset.reps,
      },
    ]);
  };

  const handleAddCustomDrill = () => {
    triggerHaptic('tick');
    setExtraDrills((prev) => [
      ...prev.slice(0, 14),
      {
        uid: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: isZh ? '自定义动作' : 'Custom Drill',
        sectionLabel: isZh ? '附加训练' : 'Accessory',
        loadKg: 40,
        sets: 3,
        reps: 8,
      },
    ]);
  };

  const handleUpdateExtraDrill = (
    uid: string,
    patch: Partial<Omit<QuickExtraDrillDraft, 'uid'>>,
  ) => {
    setExtraDrills((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveExtraDrill = (uid: string) => {
    triggerHaptic('tick');
    setExtraDrills((prev) => prev.filter((item) => item.uid !== uid));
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
      const safeDuration = clampNumber(Math.round(durationMin), 5, 240);

      const primaryDrill: LoggedDrillItem = {
        drillId: `spatial-squat-w${waveSessionIndex}`,
        name: isZh ? '杠铃高杠后蹲（速度波浪主项）' : 'High-Bar Back Squat (Wave Primary)',
        sectionLabel: isZh ? '主项力量' : 'Primary Strength',
        reps: String(safeReps),
        loadKg: safeLoad,
        completedSets: safeDone,
        totalSets: safeSets,
        setStates: completedSetMask.slice(0, safeSets),
      };

      const mappedExtraDrills: LoggedDrillItem[] = extraDrills
        .filter((d) => d.name.trim().length > 0)
        .slice(0, 20)
        .map((d, idx) => {
          const dSets = clampNumber(Math.round(d.sets), 1, 12);
          const dReps = clampNumber(Math.round(d.reps), 1, 50);
          const dLoad = clampNumber(Number(d.loadKg) || 0, 0, 300);
          return {
            drillId: `spatial-extra-${idx}-${Date.now()}`,
            name: d.name.trim().slice(0, 110),
            sectionLabel: (d.sectionLabel || (isZh ? '附加训练' : 'Accessory')).slice(0, 36),
            reps: String(dReps),
            loadKg: dLoad,
            completedSets: dSets,
            totalSets: dSets,
            setStates: Array.from({ length: dSets }, () => true),
          };
        });

      const allDrills = [primaryDrill, ...mappedExtraDrills].slice(0, 25);
      const combinedCompletedSets = allDrills.reduce((sum, d) => sum + d.completedSets, 0);
      const combinedTotalSets = allDrills.reduce((sum, d) => sum + d.totalSets, 0);
      const peakLoadKg = Math.max(safeLoad, ...mappedExtraDrills.map((d) => d.loadKg));

      const plyoSetsDone = mappedExtraDrills
        .filter((d) => /跳|爆发|plyo|jump/i.test(`${d.name} ${d.sectionLabel}`))
        .reduce((s, d) => s + d.completedSets, 0);
      const rehabSetsDone = mappedExtraDrills
        .filter((d) => /离心|康复|askling|北欧|rehab|nordic/i.test(`${d.name} ${d.sectionLabel}`))
        .reduce((s, d) => s + d.completedSets, 0);

      const rpeEstimate = clampNumber(Number((10 - safeRir).toFixed(1)), 5, 10);
      const sessionTitle =
        mappedExtraDrills.length > 0
          ? isZh
            ? `力量全课 · 深蹲 ${safeLoad} kg + ${mappedExtraDrills.length} 项动作`
            : `Full Strength · Squat ${safeLoad} kg + ${mappedExtraDrills.length} drills`
          : isZh
            ? `极速深蹲打卡 · ${safeLoad} kg ${safeDone}×${safeReps}`
            : `Quick Squat Log · ${safeLoad} kg ${safeDone}×${safeReps}`;

      const velZh =
        velocityFeel === 'fast' ? '爆发极快' : velocityFeel === 'steady' ? '速度稳健' : '略沉偏慢';
      const telemetryTags = `[e1RM:${liveEst1Rm}] [TON:${liveTotalTonnageKg}] [VEL:${velocityFeel}]`;
      const baseSummary =
        squatNote.trim() ||
        (isZh
          ? `推算 1RM ${liveEst1Rm} kg · 总吨位 ${liveTotalTonnageKg} kg · 起立${velZh} · RIR ${safeRir} · 痛感 ${safePain}/10`
          : `Est. 1RM ${liveEst1Rm} kg · Tonnage ${liveTotalTonnageKg} kg · Velocity ${velocityFeel} · RIR ${safeRir}`);
      const finalNotes = `${baseSummary} ${telemetryTags}`.slice(0, 490);

      await onSaveWorkout(
        {
          date: dateIso,
          weekNumber: selectedPhase === 1 ? 1 : selectedPhase === 2 ? 5 : 9,
          dayKey: getDayKeyFromIsoDate(dateIso),
          sessionTitle: sessionTitle.slice(0, 120),
          completedSets: clampNumber(combinedCompletedSets, 1, 120),
          totalSets: clampNumber(Math.max(combinedTotalSets, combinedCompletedSets), 1, 120),
          durationMin: safeDuration,
          rpe: rpeEstimate,
          painScore: safePain,
          topLoadKg: clampNumber(peakLoadKg, 0, 300),
          notes: finalNotes,
          source: 'gym',
          phaseNumber: selectedPhase,
          waveIndex: waveSessionIndex,
          rirEstimate: safeRir,
          drills: allDrills,
        },
        {
          est1RmKg: liveEst1Rm,
          painScore: safePain,
          strengthSetsDone: safeDone + mappedExtraDrills.length * 2,
          plyoSetsDone,
          rehabSetsDone,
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

  const squatHeroLayoutId =
    originCardId === 'kpi-squat' ? 'spatial-kpi-morph-kpi-squat' : undefined;
  const touchHeroLayoutId =
    originCardId === 'kpi-touch' ? 'spatial-kpi-morph-kpi-touch' : undefined;
  const weightHeroLayoutId =
    originCardId === 'kpi-weight' ? 'spatial-kpi-morph-kpi-weight' : undefined;
  const recoveryHeroLayoutId =
    originCardId === 'kpi-recovery' ? 'spatial-kpi-morph-kpi-recovery' : undefined;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={isZh ? '空间极速记录抽屉' : 'Spatial Quick Log Drawer'}
        >
          {/* Spatial Dimmed Blur Backdrop — 1:1 Gesture-Linked Opacity */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SPRING_SHEET}
            style={{ opacity: backdropDragOpacity }}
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
            style={{ scale: glowDragScale, opacity: backdropDragOpacity }}
            className="pointer-events-none fixed bottom-0 sm:bottom-auto left-1/2 -translate-x-1/2 w-[min(92vw,600px)] h-[360px] rounded-full blur-[120px]"
          >
            <div
              className="w-full h-full rounded-full"
              style={{
                background:
                  'radial-gradient(circle at 34% 48%, rgba(56,189,248,0.18) 0%, rgba(124,58,237,0.14) 52%, rgba(0,0,0,0) 78%)',
              }}
            />
          </motion.div>

          {/* Spatial Frosted Glass Drawer */}
          <motion.section
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.56 }}
            onDragEnd={handleDragEnd}
            style={{ y: sheetDragY }}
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
            {/* Optical Milestone / Confirmation Rim Pulse */}
            <motion.div
              aria-hidden="true"
              style={{ opacity: rimFlashOpacity }}
              className="pointer-events-none absolute inset-0 rounded-t-[32px] sm:rounded-[32px] border border-sky-300/60 shadow-[inset_0_0_40px_rgba(125,211,252,0.22)] z-30"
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

                <div className="flex items-center gap-2 shrink-0">
                  <motion.button
                    type="button"
                    onClick={handleToggleSound}
                    {...TACTILE_BUTTON_MOTION}
                    aria-label={
                      soundOn
                        ? isZh
                          ? '关闭机械刻度音'
                          : 'Mute haptic ticks'
                        : isZh
                          ? '开启机械刻度音'
                          : 'Enable haptic ticks'
                    }
                    title={
                      soundOn
                        ? isZh
                          ? '刻度反馈音：开'
                          : 'Detent sound: On'
                        : isZh
                          ? '刻度反馈音：关'
                          : 'Detent sound: Off'
                    }
                    className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      soundOn
                        ? 'bg-white/[0.08] border-white/[0.16] text-zinc-200 hover:bg-white/[0.14]'
                        : 'bg-white/[0.03] border-white/[0.1] text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {soundOn ? (
                      <Volume2 className="w-4 h-4" />
                    ) : (
                      <VolumeX className="w-4 h-4" />
                    )}
                  </motion.button>

                  <motion.button
                    type="button"
                    onClick={() => !saving && onClose()}
                    {...TACTILE_BUTTON_MOTION}
                    aria-label={isZh ? '关闭记录抽屉' : 'Close drawer'}
                    className="w-10 h-10 rounded-full bg-white/[0.08] border border-white/[0.16] text-zinc-200 hover:bg-white/[0.14] hover:text-white flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </motion.button>
                </div>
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
                      onClick={() => {
                        triggerHaptic('tick');
                        setMode(tab.key);
                      }}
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
                        onClick={() => {
                          triggerHaptic('tick');
                          setDateIso(item.iso);
                        }}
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
                    {/* Hero Oversized Spatial Weight Readout (Shared-Element Morph Target) */}
                    <motion.div
                      layoutId={squatHeroLayoutId}
                      transition={SPRING_SHEET}
                      className="rounded-[24px] p-5 bg-white/[0.045] backdrop-blur-2xl border border-white/[0.15] shadow-[0_14px_36px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)]"
                    >
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '本次工作负重' : 'WORKING LOAD'}
                          </p>
                          <motion.div
                            style={{ scale: squatNumScale }}
                            className="mt-1 flex items-baseline gap-2 origin-left"
                          >
                            <RollingNumber
                              value={loadKg}
                              decimals={loadKg % 1 === 0 ? 0 : 1}
                              className="text-6xl sm:text-7xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-xl font-bold text-zinc-400">kg</span>
                          </motion.div>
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
                            onClick={() => {
                              const next = clampNumber(loadKg + delta, 40, 180);
                              triggerHaptic(
                                SQUAT_MILESTONES.includes(next) ? 'heavy' : 'tick',
                              );
                              setLoadKg(next);
                            }}
                            {...TACTILE_BUTTON_MOTION}
                            className="min-h-[44px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white tabular-nums"
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </motion.button>
                        ))}
                      </div>

                      {/* Inertial Digital-Crown Precision Weight Dial */}
                      <div className="mt-4 space-y-1.5">
                        <PrecisionScrubDial
                          min={40}
                          max={180}
                          step={2.5}
                          majorStep={10}
                          value={loadKg}
                          onChange={setLoadKg}
                          unit="kg"
                          milestones={SQUAT_MILESTONES}
                          tickSpacingPx={14}
                          ariaLabel={isZh ? '横向滑动调节深蹲重量' : 'Inertial squat weight dial'}
                        />
                        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 px-0.5">
                          <span>{isZh ? '左右惯性滑动刻度尺 · 蓝标为波浪节点' : 'Swipe dial with inertia · Blue = wave targets'}</span>
                          <span className="tabular-nums">40–180 kg</span>
                        </div>
                      </div>
                    </motion.div>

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
                          onDec: () => {
                            triggerHaptic('tick');
                            setSetsCount((v) => clampNumber(v - 1, 1, 6));
                          },
                          onInc: () => {
                            triggerHaptic('tick');
                            setSetsCount((v) => clampNumber(v + 1, 1, 6));
                          },
                        },
                        {
                          label: isZh ? '每组次数' : 'Reps',
                          value: repsCount,
                          unit: '',
                          onDec: () => {
                            triggerHaptic('tick');
                            setRepsCount((v) => clampNumber(v - 1, 1, 10));
                          },
                          onInc: () => {
                            triggerHaptic('tick');
                            setRepsCount((v) => clampNumber(v + 1, 1, 10));
                          },
                        },
                        {
                          label: isZh ? '余力 RIR' : 'RIR',
                          value: rir,
                          unit: '',
                          onDec: () => {
                            triggerHaptic('tick');
                            setRir((v) => clampNumber(v - 1, 0, 5));
                          },
                          onInc: () => {
                            triggerHaptic('tick');
                            setRir((v) => clampNumber(v + 1, 0, 5));
                          },
                        },
                        {
                          label: isZh ? '腘绳肌痛感' : 'Pain',
                          value: squatPain,
                          unit: '/10',
                          onDec: () => {
                            triggerHaptic('tick');
                            setSquatPain((v) => clampNumber(v - 1, 0, 10));
                          },
                          onInc: () => {
                            const next = clampNumber(squatPain + 1, 0, 10);
                            triggerHaptic(next >= 2 ? 'heavy' : 'tick');
                            setSquatPain(next);
                          },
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

                    {/* Session Execution Telemetry: Duration, Bar Velocity & Live Tonnage/sRPE */}
                    <div className="rounded-[20px] p-4 bg-white/[0.035] backdrop-blur-2xl border border-white/[0.12] space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                          <Gauge className="w-3.5 h-3.5 text-zinc-300" />
                          <span>{isZh ? '训练负荷与速度体感采集' : 'Session Load & Bar Velocity'}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                          <span className="text-zinc-400">
                            {isZh ? '总吨位' : 'Tonnage'}{' '}
                            <strong className="text-white">
                              <RollingNumber value={liveTotalTonnageKg} decimals={0} /> kg
                            </strong>
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-400">
                            sRPE <strong className="text-white">{liveSrpeLoad}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {/* Duration Stepper */}
                        <div className="rounded-xl p-2.5 bg-black/45 border border-white/[0.10] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>{isZh ? '时长' : 'Duration'}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <motion.button
                              type="button"
                              {...TACTILE_BUTTON_MOTION}
                              onClick={() => {
                                triggerHaptic('tick');
                                setDurationMin((v) => clampNumber(v - 5, 15, 180));
                              }}
                              aria-label="Decrease duration"
                              className="w-7 h-7 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white"
                            >
                              <Minus className="w-3 h-3" />
                            </motion.button>
                            <span className="min-w-[54px] text-center font-mono text-sm font-bold text-white tabular-nums">
                              {durationMin}m
                            </span>
                            <motion.button
                              type="button"
                              {...TACTILE_BUTTON_MOTION}
                              onClick={() => {
                                triggerHaptic('tick');
                                setDurationMin((v) => clampNumber(v + 5, 15, 180));
                              }}
                              aria-label="Increase duration"
                              className="w-7 h-7 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-white"
                            >
                              <Plus className="w-3 h-3" />
                            </motion.button>
                          </div>
                        </div>

                        {/* Bar Velocity Selector */}
                        <div className="rounded-xl p-1 bg-black/45 border border-white/[0.10] grid grid-cols-3 gap-1">
                          {(
                            [
                              { key: 'fast', zh: '起立极快', en: 'Crisp' },
                              { key: 'steady', zh: '稳健可控', en: 'Steady' },
                              { key: 'slow', zh: '略沉偏慢', en: 'Grind' },
                            ] as const
                          ).map((v) => {
                            const active = velocityFeel === v.key;
                            return (
                              <motion.button
                                key={v.key}
                                type="button"
                                {...TACTILE_BUTTON_MOTION}
                                onClick={() => {
                                  triggerHaptic('tick');
                                  setVelocityFeel(v.key);
                                }}
                                className={`min-h-[34px] rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                  active
                                    ? 'bg-white text-black'
                                    : 'text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {isZh ? v.zh : v.en}
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Multi-Drill Complete Session Capture */}
                    <div className="rounded-[20px] p-4 bg-white/[0.035] backdrop-blur-2xl border border-white/[0.12] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                          <Layers className="w-3.5 h-3.5 text-zinc-300" />
                          <span>
                            {isZh
                              ? `同课附加动作明细（已采 ${extraDrills.length} 项）`
                              : `Additional Session Drills (${extraDrills.length})`}
                          </span>
                        </div>
                        <motion.button
                          type="button"
                          {...TACTILE_BUTTON_MOTION}
                          onClick={handleAddCustomDrill}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-[11px] font-semibold text-white whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{isZh ? '自定义动作' : 'Custom'}</span>
                        </motion.button>
                      </div>

                      {/* 1-Tap Basketball/Strength Accessory Chips */}
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {QUICK_ACCESSORY_PRESETS.map((preset) => (
                          <motion.button
                            key={preset.id}
                            type="button"
                            {...TACTILE_BUTTON_MOTION}
                            onClick={() => handleAddPresetDrill(preset.id)}
                            className="shrink-0 min-h-[34px] px-2.5 py-1 rounded-xl bg-black/50 hover:bg-white/[0.10] border border-white/[0.11] text-[11px] font-medium text-zinc-200 whitespace-nowrap inline-flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3 text-zinc-400" />
                            <span>{isZh ? preset.zhName : preset.enName}</span>
                            {preset.loadKg > 0 && (
                              <span className="font-mono text-[10px] text-zinc-400">
                                {preset.loadKg}kg
                              </span>
                            )}
                          </motion.button>
                        ))}
                      </div>

                      {extraDrills.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {extraDrills.map((item) => {
                            const vol = Math.round(item.loadKg * item.reps * item.sets);
                            return (
                              <div
                                key={item.uid}
                                className="rounded-xl p-2.5 bg-black/50 border border-white/[0.10] space-y-2"
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={item.name}
                                    maxLength={80}
                                    onChange={(e) =>
                                      handleUpdateExtraDrill(item.uid, { name: e.target.value })
                                    }
                                    className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-white focus:outline-none border-b border-transparent focus:border-white/25 pb-0.5"
                                  />
                                  {vol > 0 && (
                                    <span className="font-mono text-[10px] text-zinc-400 tabular-nums shrink-0">
                                      {vol} kg
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveExtraDrill(item.uid)}
                                    aria-label={isZh ? '移除动作' : 'Remove drill'}
                                    className="w-7 h-7 rounded-lg hover:bg-red-500/20 text-zinc-500 hover:text-red-300 flex items-center justify-center shrink-0 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="grid grid-cols-3 gap-2 text-[11px]">
                                  <label className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                                    <span className="text-zinc-500">kg</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={300}
                                      step={2.5}
                                      value={item.loadKg}
                                      onChange={(e) =>
                                        handleUpdateExtraDrill(item.uid, {
                                          loadKg: clampNumber(Number(e.target.value) || 0, 0, 300),
                                        })
                                      }
                                      className="w-12 bg-transparent text-right font-mono font-bold text-white tabular-nums focus:outline-none"
                                    />
                                  </label>
                                  <label className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                                    <span className="text-zinc-500">{isZh ? '组' : 'Sets'}</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={12}
                                      value={item.sets}
                                      onChange={(e) =>
                                        handleUpdateExtraDrill(item.uid, {
                                          sets: clampNumber(Number(e.target.value) || 1, 1, 12),
                                        })
                                      }
                                      className="w-10 bg-transparent text-right font-mono font-bold text-white tabular-nums focus:outline-none"
                                    />
                                  </label>
                                  <label className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                                    <span className="text-zinc-500">{isZh ? '次' : 'Reps'}</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={item.reps}
                                      onChange={(e) =>
                                        handleUpdateExtraDrill(item.uid, {
                                          reps: clampNumber(Number(e.target.value) || 1, 1, 50),
                                        })
                                      }
                                      className="w-10 bg-transparent text-right font-mono font-bold text-white tabular-nums focus:outline-none"
                                    />
                                  </label>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Optional One-line Note */}
                    <input
                      type="text"
                      value={squatNote}
                      onChange={(e) => setSquatNote(e.target.value)}
                      placeholder={
                        isZh
                          ? '一句话备注（可选，例如：12.11 课表起立速度很快，无拉扯感）'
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
                    {/* Max Touch Height Spatial Hero (Shared-Element Morph Target) */}
                    <motion.div
                      layoutId={touchHeroLayoutId}
                      transition={SPRING_SHEET}
                      className="rounded-[24px] p-5 bg-white/[0.045] backdrop-blur-2xl border border-white/[0.15] shadow-[0_14px_36px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)]"
                    >
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '最高摸高实测' : 'MAX TOUCH HEIGHT'}
                          </p>
                          <motion.div
                            style={{ scale: touchNumScale }}
                            className="mt-1 flex items-baseline gap-2 origin-left"
                          >
                            <RollingNumber
                              value={touchCm}
                              decimals={0}
                              className="text-6xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-xl font-bold text-zinc-400">cm</span>
                          </motion.div>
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

                      <div className="mt-4">
                        <PrecisionScrubDial
                          min={260}
                          max={360}
                          step={1}
                          majorStep={10}
                          value={touchCm}
                          onChange={setTouchCm}
                          unit="cm"
                          milestones={TOUCH_MILESTONES}
                          tickSpacingPx={10}
                          ariaLabel={isZh ? '横向滑动调节摸高高度' : 'Inertial touch height dial'}
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-4 gap-2">
                        {[-5, -1, 1, 5].map((delta) => (
                          <motion.button
                            key={delta}
                            type="button"
                            onClick={() => {
                              const next = clampNumber(touchCm + delta, 260, 360);
                              triggerHaptic(
                                TOUCH_MILESTONES.includes(next) ? 'heavy' : 'tick',
                              );
                              setTouchCm(next);
                            }}
                            {...TACTILE_BUTTON_MOTION}
                            className="min-h-[42px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white tabular-nums"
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
                            onClick={() => {
                              triggerHaptic('tick');
                              setTakeoffType(opt.key);
                            }}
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
                    </motion.div>

                    {/* Bodyweight Spatial Card (Shared-Element Morph Target) */}
                    <motion.div
                      layoutId={weightHeroLayoutId}
                      transition={SPRING_SHEET}
                      className="rounded-[24px] p-5 bg-white/[0.04] border border-white/[0.14]"
                    >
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
                            onClick={() => {
                              triggerHaptic('tick');
                              setBodyWeightKg((prev) =>
                                clampNumber(Number((prev + delta).toFixed(1)), 50, 120),
                              );
                            }}
                            {...TACTILE_BUTTON_MOTION}
                            className="min-h-[44px] rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-sm font-bold text-white tabular-nums"
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </motion.button>
                        ))}
                      </div>
                    </motion.div>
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
                    {/* Readiness & Pain Hero (Shared-Element Morph Target) */}
                    <motion.div
                      layoutId={recoveryHeroLayoutId}
                      transition={SPRING_SHEET}
                      className="rounded-[24px] p-5 bg-white/[0.045] backdrop-blur-2xl border border-white/[0.15] shadow-[0_14px_36px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.2)]"
                    >
                      <div className="flex items-end justify-between gap-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                            {isZh ? '腘绳肌痛感门控' : 'HAMSTRING PAIN GATE'}
                          </p>
                          <motion.div
                            style={{ scale: painNumScale }}
                            className="mt-1 flex items-baseline gap-1.5 origin-left"
                          >
                            <RollingNumber
                              value={injuryPain}
                              decimals={0}
                              className="text-6xl font-black tracking-tight text-white tabular-nums leading-none"
                            />
                            <span className="text-xl font-bold text-zinc-400">/ 10</span>
                          </motion.div>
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

                      <div className="mt-4 space-y-1.5">
                        <PrecisionScrubDial
                          min={0}
                          max={10}
                          step={1}
                          majorStep={2}
                          value={injuryPain}
                          onChange={setInjuryPain}
                          milestones={PAIN_MILESTONES}
                          tickSpacingPx={28}
                          ariaLabel={isZh ? '滑动调节腘绳肌痛感评分' : 'Hamstring pain dial'}
                        />
                        <div className="flex justify-between text-[11px] text-zinc-500 tabular-nums px-0.5">
                          <span>0 {isZh ? '无痛' : 'None'}</span>
                          <span>2 {isZh ? '警戒' : 'Watch'}</span>
                          <span>4+ {isZh ? '停练' : 'Stop'}</span>
                        </div>
                      </div>
                    </motion.div>

                    {/* Stiffness, Sleep, Protein Cards */}
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        {
                          label: isZh ? '晨起僵硬' : 'Stiffness',
                          display: `${stiffness}/10`,
                          onDec: () => {
                            triggerHaptic('tick');
                            setStiffness((v) => clampNumber(v - 1, 0, 10));
                          },
                          onInc: () => {
                            triggerHaptic('tick');
                            setStiffness((v) => clampNumber(v + 1, 0, 10));
                          },
                        },
                        {
                          label: isZh ? '睡眠时长' : 'Sleep',
                          display: `${sleepHours.toFixed(1)}h`,
                          onDec: () => {
                            triggerHaptic('tick');
                            setSleepHours((v) =>
                              clampNumber(Number((v - 0.5).toFixed(1)), 4, 12),
                            );
                          },
                          onInc: () => {
                            triggerHaptic('tick');
                            setSleepHours((v) =>
                              clampNumber(Number((v + 0.5).toFixed(1)), 4, 12),
                            );
                          },
                        },
                        {
                          label: isZh ? '蛋白质' : 'Protein',
                          display: `${proteinGrams}g`,
                          onDec: () => {
                            triggerHaptic('tick');
                            setProteinGrams((v) => clampNumber(v - 10, 60, 260));
                          },
                          onInc: () => {
                            triggerHaptic('tick');
                            setProteinGrams((v) => clampNumber(v + 10, 60, 260));
                          },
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

            {/* Bottom Platinum Action Footer with Optical Confirmation Wave */}
            <div className="relative shrink-0 px-5 sm:px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] bg-black/45 backdrop-blur-xl">
              <motion.button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (mode === 'squat') void handleSubmitSquat();
                  else if (mode === 'metric') void handleSubmitMetric();
                  else void handleSubmitRecovery();
                }}
                {...TACTILE_BUTTON_MOTION}
                className={`relative overflow-hidden w-full min-h-[54px] px-5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                  justSaved
                    ? 'bg-emerald-400 text-black shadow-[0_12px_36px_rgba(52,211,153,0.35)]'
                    : 'bg-white text-black hover:bg-zinc-100 shadow-[0_14px_38px_rgba(255,255,255,0.22)]'
                } disabled:opacity-60`}
              >
                {rippleKey > 0 && justSaved && (
                  <motion.span
                    key={rippleKey}
                    aria-hidden="true"
                    initial={{ scale: 0.2, opacity: 0.85 }}
                    animate={{ scale: 2.6, opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute w-40 h-40 rounded-full bg-white/80"
                  />
                )}
                {justSaved ? (
                  <>
                    <Check className="relative z-10 w-5 h-5" />
                    <span className="relative z-10">
                      {isZh ? '已写入当日打卡' : 'Synced to Timeline'}
                    </span>
                  </>
                ) : saving ? (
                  <span className="relative z-10">{isZh ? '同步中...' : 'Syncing...'}</span>
                ) : mode === 'squat' ? (
                  <>
                    <span className="relative z-10">
                      {extraDrills.length > 0
                        ? isZh
                          ? `存档 ${extraDrills.length + 1} 项动作 · 总吨位 ${liveTotalTonnageKg} kg`
                          : `Save ${extraDrills.length + 1} Drills · ${liveTotalTonnageKg} kg Vol`
                        : isZh
                          ? `写入 ${loadKg} kg (${completedSetsCount}×${repsCount}) · 吨位 ${liveTotalTonnageKg} kg`
                          : `Log ${loadKg} kg (${completedSetsCount}×${repsCount}) · ${liveTotalTonnageKg} kg`}
                    </span>
                    <ArrowUpRight className="relative z-10 w-4 h-4" />
                  </>
                ) : mode === 'metric' ? (
                  <>
                    <span className="relative z-10">
                      {isZh
                        ? `写入 ${touchCm} cm · ${bodyWeightKg.toFixed(1)} kg`
                        : `Save ${touchCm} cm · ${bodyWeightKg.toFixed(1)} kg`}
                    </span>
                    <ArrowUpRight className="relative z-10 w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span className="relative z-10">
                      {isZh
                        ? `更新痛感门控 (${injuryPain}/10 · 冲刺上限 ${liveSprintCap}%)`
                        : `Update Pain Gate (${injuryPain}/10 · Cap ${liveSprintCap}%)`}
                    </span>
                    <ArrowUpRight className="relative z-10 w-4 h-4" />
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
