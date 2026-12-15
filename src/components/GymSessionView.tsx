import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  Lock,
  Minus,
  Pencil,
  Plus,
  Save,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  type AthleteProfile,
  type CustomGymPlanMap,
  type CustomGymPlanOverride,
  type GymDayKey,
  type GymDrillItem,
  type LoggedDrillItem,
  type PhaseNumber,
  type WorkoutLog,
  clampNumber,
  formatIsoDate,
  getGymPlanKey,
} from '../types';
import {
  FIXED_WEEKLY_SCHEDULE,
  GYM_PHASES,
  TUESDAY_WAVE_SQUATS,
  getGymSession,
} from '../data/programData';
import {
  estimateComposite1Rm,
  resolveCustomizedGymSession,
} from '../utils/performanceModel';
import { DRILL_CATEGORY_META, classifyGymDrill } from '../utils/workoutAnalytics';
import { RestTimerCard } from './RestTimerCard';
import { RollingNumber } from './RollingNumber';
import { mapDrillToExercise } from '../pose/drill-mapper';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_TACTILE } from '../utils/spatialMotion';

const PoseTrackerModal = lazy(() => import('./PoseTrackerModal'));

export interface WorkoutFeedbackPayload {
  est1RmKg: number | null;
  painScore: number;
  strengthSetsDone: number;
  plyoSetsDone: number;
  rehabSetsDone: number;
}

interface GymSessionViewProps {
  profile: AthleteProfile;
  phaseNumber: PhaseNumber;
  dayKey: GymDayKey;
  waveIndex: number;
  customGymPlans: CustomGymPlanMap;
  targetDate?: string | null;
  editingLog?: WorkoutLog | null;
  onCancelEditing?: () => void;
  onViewInTimeline?: (isoDate: string) => void;
  onChangeSelection: (phase: PhaseNumber, day: GymDayKey, waveIndex?: number) => void;
  onSaveCustomPlan: (override: CustomGymPlanOverride) => Promise<void>;
  onResetCustomPlan: (phase: PhaseNumber, day: GymDayKey) => Promise<void>;
  onSaveWorkout: (
    log: Omit<WorkoutLog, 'id' | 'ownerId'>,
    feedback?: WorkoutFeedbackPayload,
    editingId?: string,
  ) => Promise<void>;
}

const GYM_DAY_OPTIONS: { key: GymDayKey; zh: string; en: string }[] = [
  { key: 'mon', zh: '周一·上肢', en: 'Mon Upper' },
  { key: 'tue', zh: '周二·波浪深蹲', en: 'Tue Squat' },
  { key: 'thu', zh: '周四·爆发', en: 'Thu Plyo' },
  { key: 'sat', zh: '周六·康复', en: 'Sat Rehab' },
];

function parseFirstRepNumber(repsStr: string): number {
  const m = repsStr.match(/\d+/);
  return m ? clampNumber(Number(m[0]), 1, 15) : 4;
}

function getRelativeIsoDate(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return formatIsoDate(d);
}

function stripTelemetryTags(notes: string): string {
  return notes
    .replace(/\[(?:e1RM|STR|PLYO|REHAB|CUSTOM)[^\]]*\]/g, '')
    .replace(/^(?:余力\d+次|接近力竭)\/(?:起立轻快|掉速停组)\s*·?\s*/, '')
    .replace(/^[\s·]+/, '')
    .trim();
}

export function GymSessionView({
  profile,
  phaseNumber,
  dayKey,
  waveIndex,
  customGymPlans,
  targetDate,
  editingLog,
  onCancelEditing,
  onViewInTimeline,
  onChangeSelection,
  onSaveCustomPlan,
  onResetCustomPlan,
  onSaveWorkout,
}: GymSessionViewProps) {
  const isZh = profile.language === 'zh';
  const baseSession = getGymSession(phaseNumber, dayKey, waveIndex);
  const { session, override, removedBaseDrills, isCustomized } = resolveCustomizedGymSession(
    baseSession,
    customGymPlans,
  );

  // Default to post-workout logging mode so checking sets never interrupts with countdowns
  const [checkInMode, setCheckInMode] = useState<'post' | 'live'>('post');
  const [sessionDate, setSessionDate] = useState(
    editingLog?.date ?? targetDate ?? formatIsoDate(new Date()),
  );
  const [completedMap, setCompletedMap] = useState<Record<string, boolean[]>>({});
  const [loadMap, setLoadMap] = useState<Record<string, number>>({});
  const [durationMin, setDurationMin] = useState<number>(
    editingLog?.durationMin ?? session.durationMin,
  );
  const [rpe, setRpe] = useState<number>(editingLog?.rpe ?? 8);
  const [rirEstimate, setRirEstimate] = useState<number>(editingLog?.rirEstimate ?? 2);
  const [painScore, setPainScore] = useState<number>(editingLog?.painScore ?? 1);
  const [keptRir, setKeptRir] = useState<boolean>(true);
  const [velocityCrisp, setVelocityCrisp] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>(
    editingLog ? stripTelemetryTags(editingLog.notes) : '',
  );
  const [poseTarget, setPoseTarget] = useState<{
    drillId: string;
    name: string;
    target: number;
    exerciseId: 'squat';
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Fixed weekly template is ready by default; toggle adjustMode only when user wants to customize drills/sets
  const [adjustTemplateMode, setAdjustTemplateMode] = useState(false);
  // Quick inline custom exercise adder inside session runner
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickSection, setQuickSection] = useState<GymDrillItem['section']>('main');
  const [quickSets, setQuickSets] = useState(3);
  const [quickReps, setQuickReps] = useState('6');
  const [quickLoad, setQuickLoad] = useState('');

  // Dual-mode timer (15s French Contrast intra-rest up to 300s inter-set rest)
  const [timerPreset, setTimerPreset] = useState<number>(session.isFrenchContrast ? 15 : 180);
  const [timerLeft, setTimerLeft] = useState<number>(session.isFrenchContrast ? 15 : 180);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  const drillSignature = session.drills.map((d) => `${d.id}:${d.sets}:${d.defaultLoadKg ?? ''}`).join('|');

  useEffect(() => {
    if (editingLog) {
      setSessionDate(editingLog.date);
      setDurationMin(editingLog.durationMin);
      setRpe(editingLog.rpe);
      setRirEstimate(editingLog.rirEstimate ?? 2);
      setPainScore(editingLog.painScore);
      setNotes(stripTelemetryTags(editingLog.notes));
      setCheckInMode('post');
    } else if (targetDate) {
      setSessionDate(targetDate);
      setCheckInMode('post');
    }
  }, [editingLog?.id, targetDate]);

  useEffect(() => {
    setCompletedMap((prev) => {
      const nextChecked: Record<string, boolean[]> = {};
      session.drills.forEach((d) => {
        const existing = prev[d.id] ?? [];
        nextChecked[d.id] = Array.from({ length: d.sets }, (_, i) => Boolean(existing[i]));
      });
      return nextChecked;
    });
    setLoadMap((prev) => {
      const nextLoads: Record<string, number> = { ...prev };
      session.drills.forEach((d) => {
        if (d.defaultLoadKg !== undefined && nextLoads[d.id] === undefined) {
          nextLoads[d.id] = d.defaultLoadKg;
        }
      });
      return nextLoads;
    });
  }, [drillSignature]);

  useEffect(() => {
    const nextChecked: Record<string, boolean[]> = {};
    const nextLoads: Record<string, number> = {};
    const savedDrillMap = new Map<string, LoggedDrillItem>();
    if (editingLog?.drills) {
      editingLog.drills.forEach((item) => {
        savedDrillMap.set(item.drillId, item);
      });
    }

    session.drills.forEach((d) => {
      const saved = savedDrillMap.get(d.id);
      if (saved) {
        nextChecked[d.id] = Array.from({ length: d.sets }, (_, i) => Boolean(saved.setStates[i]));
        if (saved.loadKg > 0) {
          nextLoads[d.id] = saved.loadKg;
        } else if (d.defaultLoadKg !== undefined) {
          nextLoads[d.id] = d.defaultLoadKg;
        }
      } else {
        nextChecked[d.id] = Array.from({ length: d.sets }, () => false);
        if (d.defaultLoadKg !== undefined) {
          nextLoads[d.id] = d.defaultLoadKg;
        }
      }
    });
    setCompletedMap(nextChecked);
    setLoadMap(nextLoads);
    if (!editingLog) {
      setDurationMin(session.durationMin);
    }
    const defaultRest = session.isFrenchContrast ? 15 : 180;
    setTimerPreset(defaultRest);
    setTimerLeft(defaultRest);
    setTimerRunning(false);
  }, [phaseNumber, dayKey, waveIndex, editingLog?.id]);

  useEffect(() => {
    if (!timerRunning) return;
    if (timerLeft <= 0) {
      setTimerRunning(false);
      return;
    }
    const id = window.setInterval(() => {
      setTimerLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerLeft]);

  const planKey = getGymPlanKey(phaseNumber, dayKey);
  const buildOverride = (): CustomGymPlanOverride => ({
    planKey,
    phaseNumber,
    dayKey,
    removedDrillIds: override?.removedDrillIds ? [...override.removedDrillIds] : [],
    drillAdjustments: override?.drillAdjustments ? { ...override.drillAdjustments } : {},
    addedDrills: override?.addedDrills ? [...override.addedDrills] : [],
    updatedAtIso: new Date().toISOString(),
  });

  const handleAdjustLoad = (drillId: string, defaultLoadKg: number | undefined, delta: number) => {
    setLoadMap((prev) => {
      const base = prev[drillId] ?? defaultLoadKg ?? 0;
      const nextVal = clampNumber(Math.round((base + delta) * 2) / 2, 0, 300);
      return { ...prev, [drillId]: nextVal };
    });
  };

  const handleAdjustSetsInline = async (drill: GymDrillItem, delta: number) => {
    const nextSets = clampNumber(drill.sets + delta, 1, 12);
    if (nextSets === drill.sets) return;
    const next = buildOverride();
    const isAdded = next.addedDrills.some((d) => d.id === drill.id);
    if (isAdded) {
      next.addedDrills = next.addedDrills.map((d) =>
        d.id === drill.id ? { ...d, sets: nextSets } : d,
      );
    } else {
      next.drillAdjustments[drill.id] = {
        ...(next.drillAdjustments[drill.id] ?? {}),
        sets: nextSets,
      };
    }
    await onSaveCustomPlan(next);
  };

  const handleRemoveDrillInline = async (drillId: string) => {
    const next = buildOverride();
    const isAdded = next.addedDrills.some((d) => d.id === drillId);
    if (isAdded) {
      next.addedDrills = next.addedDrills.filter((d) => d.id !== drillId);
    } else if (!next.removedDrillIds.includes(drillId)) {
      next.removedDrillIds.push(drillId);
    }
    await onSaveCustomPlan(next);
  };

  const handleRestoreBaseInline = async (drillId: string) => {
    const next = buildOverride();
    next.removedDrillIds = next.removedDrillIds.filter((id) => id !== drillId);
    await onSaveCustomPlan(next);
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    const loadVal = quickLoad.trim() !== '' ? Number(quickLoad) : undefined;
    const labelMap: Record<GymDrillItem['section'], { zh: string; en: string }> = {
      main: { zh: '自定义 · 主项力量', en: 'Custom · Strength' },
      contrast: { zh: '自定义 · 爆发增强式', en: 'Custom · Plyo' },
      rehab: { zh: '自定义 · 离心康复', en: 'Custom · Rehab' },
      accessory: { zh: '自定义 · 辅助动作', en: 'Custom · Accessory' },
      warmup: { zh: '自定义 · 热身', en: 'Custom · Warm-Up' },
      ramp: { zh: '自定义 · 递增', en: 'Custom · Ramp' },
    };
    const item: GymDrillItem = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      section: quickSection,
      sectionLabel: labelMap[quickSection],
      name: { zh: trimmed, en: trimmed },
      sets: clampNumber(Math.round(quickSets), 1, 12),
      reps: quickReps.trim() || '6',
      loadSpec: {
        zh: loadVal && loadVal > 0 ? `${loadVal} kg（自定义动作 · 留 1–3 次余力）` : '自调负荷（留 1–3 次余力）',
        en: loadVal && loadVal > 0 ? `${loadVal} kg (Custom · 1–3 RIR)` : 'Custom load (1–3 RIR)',
      },
      defaultLoadKg: loadVal && loadVal > 0 ? clampNumber(loadVal, 0, 300) : undefined,
      restSeconds: quickSection === 'main' ? 150 : 90,
      cue: {
        zh: '自选补充动作：完成组数和负重将自动反馈至「进度与康复」的科学预测模型。',
        en: 'Custom drill: completed sets and loads automatically feed the scientific projection model.',
      },
    };
    const next = buildOverride();
    next.addedDrills.push(item);
    await onSaveCustomPlan(next);
    setQuickName('');
    setQuickLoad('');
    setShowQuickAdd(false);
  };

  const totalSets = session.drills.reduce((sum, d) => sum + d.sets, 0);
  const completedSets = Object.values(completedMap).reduce(
    (sum, arr) => sum + arr.filter(Boolean).length,
    0,
  );
  const progressPct = totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;

  // Live scientific 1RM preview from lower-body main compound lifts in this session
  let liveEst1Rm: number | null = null;
  let strengthSetsDone = 0;
  let plyoSetsDone = 0;
  let rehabSetsDone = 0;

  session.drills.forEach((d) => {
    const done = (completedMap[d.id] ?? []).filter(Boolean).length;
    if (d.section === 'main' || d.section === 'accessory') {
      if (dayKey === 'tue' || d.name.zh.includes('蹲') || d.name.zh.includes('腿') || d.name.zh.includes('硬拉')) {
        strengthSetsDone += done;
      }
    }
    if (d.section === 'contrast' || (dayKey === 'thu' && d.section === 'main')) {
      plyoSetsDone += done;
    }
    if (d.section === 'rehab') {
      rehabSetsDone += done;
    }

    const load = loadMap[d.id] ?? d.defaultLoadKg ?? 0;
    const isLowerSquatCompound =
      d.section === 'main' &&
      load >= 60 &&
      (dayKey === 'tue' ||
        d.name.zh.includes('深蹲') ||
        d.name.zh.includes('半蹲') ||
        d.name.zh.includes('腿举') ||
        d.name.zh.includes('六角杠'));
    if (isLowerSquatCompound && (done > 0 || completedSets === 0)) {
      const repsNum = parseFirstRepNumber(d.reps);
      const effectiveRir = velocityCrisp ? rirEstimate : Math.max(0, rirEstimate - 1);
      const est = estimateComposite1Rm(load, repsNum, effectiveRir);
      if (liveEst1Rm === null || est > liveEst1Rm) {
        liveEst1Rm = est;
      }
    }
  });

  const toggleSet = (drillId: string, setIndex: number, restSeconds: number) => {
    setCompletedMap((prev) => {
      const current = prev[drillId] ? [...prev[drillId]] : [];
      const nextVal = !current[setIndex];
      current[setIndex] = nextVal;
      if (nextVal && checkInMode === 'live') {
        setTimerPreset(restSeconds);
        setTimerLeft(restSeconds);
        setTimerRunning(true);
      }
      return { ...prev, [drillId]: current };
    });
  };

  const handlePoseComplete = (count: number) => {
    if (!poseTarget) {
      return;
    }
    const { drillId, target, exerciseId } = poseTarget;
    const drill = session.drills.find((item) => item.id === drillId);
    if (!drill) {
      return;
    }
    const states = completedMap[drillId] ?? Array.from({ length: drill.sets }, () => false);
    const nextIndex = states.findIndex((done) => !done);
    if (nextIndex === -1) {
      setPoseTarget(null);
      return;
    }
    toggleSet(drillId, nextIndex, drill.restSeconds);
    const clamped = Math.max(0, Math.min(999, Math.floor(count)));
    const tag = `[AI:${exerciseId} ${clamped}/${target}]`;
    setNotes((prev) => {
      const merged = `${prev} ${tag}`.trim();
      return merged.length > 480 ? merged.slice(merged.length - 480) : merged;
    });
    setPoseTarget(null);
  };

  const toggleAllSetsForDrill = (drillId: string, setCount: number) => {
    setCompletedMap((prev) => {
      const current = prev[drillId] ?? Array.from({ length: setCount }, () => false);
      const shouldCheckAll = !current.every(Boolean);
      return {
        ...prev,
        [drillId]: Array.from({ length: setCount }, () => shouldCheckAll),
      };
    });
  };

  const handleToggleAllSessionSets = () => {
    const shouldCheckAll = completedSets < totalSets;
    const nextMap: Record<string, boolean[]> = {};
    session.drills.forEach((d) => {
      nextMap[d.id] = Array.from({ length: d.sets }, () => shouldCheckAll);
    });
    setCompletedMap(nextMap);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const drillsSnapshot: LoggedDrillItem[] = session.drills.map((d) => {
        const rawStates = completedMap[d.id] ?? [];
        const setStates = Array.from({ length: d.sets }, (_, i) => Boolean(rawStates[i]));
        const doneCount = setStates.filter(Boolean).length;
        const loadVal = loadMap[d.id] ?? d.defaultLoadKg ?? 0;
        return {
          drillId: d.id,
          name: d.name[profile.language],
          sectionLabel: d.sectionLabel[profile.language],
          reps: d.reps,
          loadKg: clampNumber(Number(loadVal || 0), 0, 300),
          completedSets: doneCount,
          totalSets: d.sets,
          setStates,
        };
      });

      const loads = drillsSnapshot.map((d) => d.loadKg).filter((n) => Number.isFinite(n) && n > 0);
      const topLoadKg = loads.length > 0 ? Math.max(...loads) : 0;
      const phaseObj = GYM_PHASES.find((p) => p.phaseNumber === phaseNumber) ?? GYM_PHASES[0];
      const mappedWeek =
        dayKey === 'tue' ? Math.min(10, Math.max(1, waveIndex)) : phaseObj.weekSpan[0];

      const telemetryTags = [
        liveEst1Rm ? `[e1RM:${liveEst1Rm}]` : '',
        strengthSetsDone > 0 ? `[STR:${strengthSetsDone}]` : '',
        plyoSetsDone > 0 ? `[PLYO:${plyoSetsDone}]` : '',
        rehabSetsDone > 0 ? `[REHAB:${rehabSetsDone}]` : '',
        isCustomized ? '[CUSTOM]' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const redLineSummary = [
        keptRir ? `余力${rirEstimate}次` : '接近力竭',
        velocityCrisp ? '起立轻快' : '掉速停组',
      ].join('/');

      const mergedNotes = [telemetryTags, redLineSummary, notes.trim()]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 490);

      await onSaveWorkout(
        {
          date: sessionDate,
          weekNumber: mappedWeek,
          dayKey,
          sessionTitle: `[健身房] ${session.title[profile.language]}`,
          completedSets,
          totalSets: Math.max(1, totalSets),
          durationMin,
          rpe,
          painScore,
          topLoadKg,
          notes: mergedNotes,
          source: 'gym',
          phaseNumber,
          waveIndex: dayKey === 'tue' ? waveIndex : undefined,
          rirEstimate,
          drills: drillsSnapshot,
        },
        {
          est1RmKg: liveEst1Rm,
          painScore,
          strengthSetsDone,
          plyoSetsDone,
          rehabSetsDone,
        },
        editingLog?.id,
      );
      if (!editingLog) {
        setNotes('');
      }
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2400);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Editing Existing Training Day Banner */}
      <AnimatePresence initial={false}>
        {editingLog && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="card-spotlight text-white rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5 text-xs">
              <div className="font-mono text-white font-semibold">
                {isZh ? `正在修改历史训练日 · ${editingLog.date}` : `Editing Logged Day · ${editingLog.date}`}
              </div>
              <div className="text-zinc-400">
                {isZh
                  ? '修改任意动作负重、每组勾选或备注后点击保存，将直接更新该日档案，不会重复生成多条记录。'
                  : 'Update any load, set checkmarks, or notes and save to update this training day in place.'}
              </div>
            </div>
            {onCancelEditing && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={onCancelEditing}
                className="btn-glass inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isZh ? '退出编辑' : 'Cancel Edit'}</span>
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header & Selector Bar */}
      <section className="card-lab rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-300 font-semibold">
              <span>
                {checkInMode === 'post'
                  ? isZh
                    ? '练后补录模式 · 随时回填具体动作与负重'
                    : 'Post-Workout Log · Fast Retroactive Check-In'
                  : isZh
                  ? '实时带练模式 · 勾组自动启动组间计时'
                  : 'Live Session Mode · Auto Rest Timer'}
              </span>
              {isCustomized && (
                <>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span className="text-emerald-400">{isZh ? '已载入个性化课表' : 'Custom Plan Active'}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {session.title[profile.language]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Post-Workout vs Live Mode Toggle */}
            <div className="inline-flex items-center p-1 bg-white/[0.06] border border-white/10 rounded-xl">
              {(
                [
                  { key: 'post', zh: '练后补录', en: 'Post-Log' },
                  { key: 'live', zh: '实时带练', en: 'Live' },
                ] as const
              ).map((m) => {
                const active = checkInMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setCheckInMode(m.key)}
                    className={`relative px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                      active ? 'text-black font-semibold' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="gymModeTab"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 bg-white rounded-lg shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{m[profile.language]}</span>
                  </button>
                );
              })}
            </div>

            <select
              aria-label={isZh ? '选择阶段' : 'Select phase'}
              value={phaseNumber}
              onChange={(e) => onChangeSelection(Number(e.target.value) as PhaseNumber, dayKey)}
              className="input-glass px-3 py-2 text-xs font-mono rounded-xl min-h-[40px]"
            >
              {GYM_PHASES.map((p) => (
                <option key={p.phaseNumber} value={p.phaseNumber}>
                  {isZh ? `阶段 ${p.phaseNumber} (${p.dateRange})` : `Phase ${p.phaseNumber}`}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-white/[0.06] border border-white/10 rounded-xl">
              {GYM_DAY_OPTIONS.map((d) => {
                const active = d.key === dayKey;
                return (
                  <motion.button
                    key={d.key}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => onChangeSelection(phaseNumber, d.key)}
                    className={`relative px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                      active
                        ? 'text-black font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="gymSessionDayTab"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 bg-white rounded-lg shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{d[profile.language]}</span>
                  </motion.button>
                );
              })}
            </div>

            {dayKey === 'tue' && (
              <select
                aria-label={isZh ? '选择周二波浪深蹲次数' : 'Select Tuesday wave squat'}
                value={waveIndex}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  const w = TUESDAY_WAVE_SQUATS.find((item) => item.sessionIndex === idx);
                  onChangeSelection(w?.phaseNumber ?? phaseNumber, 'tue', idx);
                }}
                className="input-glass px-3 py-2 text-xs font-mono rounded-xl min-h-[40px] border-white/25"
              >
                {TUESDAY_WAVE_SQUATS.map((w) => (
                  <option key={w.sessionIndex} value={w.sessionIndex}>
                    #{w.sessionIndex} · {w.prescription} ({w.dateLabel})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Fixed Weekly Mon/Tue/Thu/Sat Schedule Selector (Pre-Loaded Fixed Drills, Opt-In Adjust) */}
        <div className="pt-3 border-t border-white/10 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-zinc-300 font-semibold">
              <Lock className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>
                {isZh
                  ? '每周固定 4 天动作模板已放好（选当天直接勾组打卡，需修改再点右侧“调整动作”）'
                  : 'Fixed 4-Day Weekly Drills Pre-Loaded (Tap a day to log; toggle Adjust only when needed)'}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {FIXED_WEEKLY_SCHEDULE.map((slot) => {
              const active = slot.dayKey === dayKey;
              const isUpper = slot.split === 'upper';
              return (
                <motion.button
                  key={slot.dayKey}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onChangeSelection(phaseNumber, slot.dayKey)}
                  className={`text-left p-3 rounded-xl border transition-all flex flex-col justify-between gap-1.5 ${
                    active
                      ? 'bg-white text-black border-white shadow-[0_8px_22px_-10px_rgba(255,255,255,0.45)]'
                      : 'bg-white/[0.03] text-zinc-200 border-white/10 hover:border-white/25 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-xs">
                      {isZh ? slot.dayZh : slot.dayEn}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-semibold ${
                        active
                          ? 'bg-black/10 text-black'
                          : isUpper
                            ? 'bg-violet-500/15 text-violet-300'
                            : 'bg-sky-500/15 text-sky-300'
                      }`}
                    >
                      {isZh ? slot.splitLabelZh : slot.splitLabelEn}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] leading-snug line-clamp-1 ${
                      active ? 'text-zinc-700 font-medium' : 'text-zinc-400'
                    }`}
                  >
                    {isZh ? slot.focusZh : slot.focusEn}
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Prominent Retroactive Training Date Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-zinc-400 font-semibold">
              <Calendar className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              <span>{isZh ? '训练日期：' : 'Date:'}</span>
            </span>
            <input
              type="date"
              aria-label={isZh ? '选择训练日期' : 'Select workout date'}
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="input-glass px-2.5 py-1.5 text-xs font-mono rounded-xl min-h-[36px]"
            />
            {(
              [
                { offset: 0, zh: '今天', en: 'Today' },
                { offset: -1, zh: '昨天', en: 'Yesterday' },
                { offset: -2, zh: '前天', en: '2d Ago' },
              ] as const
            ).map((chip) => {
              const targetIso = getRelativeIsoDate(chip.offset);
              const active = sessionDate === targetIso;
              return (
                <motion.button
                  key={chip.offset}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setSessionDate(targetIso)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    active
                      ? 'bg-white text-black border-white font-semibold'
                      : 'btn-glass text-zinc-300'
                  }`}
                >
                  {chip[profile.language]}
                </motion.button>
              );
            })}
          </div>

          {onViewInTimeline && (
            <button
              type="button"
              onClick={() => onViewInTimeline(sessionDate)}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isZh ? '在时间轴查看此日档案 →' : 'View in Timeline →'}</span>
            </button>
          )}
        </div>

        {/* Progress Bar + Live e1RM Preview */}
        <div className="space-y-2 pt-3 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span className="text-zinc-400">{isZh ? '本次进房完成进度' : 'Gym Set Progress'}</span>
            <div className="flex flex-wrap items-center gap-4">
              {liveEst1Rm !== null && (
                <span className="text-white font-semibold inline-flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>{isZh ? '本课推算深蹲 1RM ≈' : 'Est. 1RM ≈'}</span>
                  <RollingNumber value={liveEst1Rm} decimals={1} suffix=" kg" duration={0.45} />
                </span>
              )}
              <span className="font-semibold text-white">
                {completedSets} / {totalSets} {isZh ? '组' : 'sets'} ({progressPct}%)
              </span>
            </div>
          </div>
          <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-zinc-400 via-zinc-200 to-white rounded-full"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ type: 'spring', stiffness: 220, damping: 28 }}
            />
          </div>
        </div>
      </section>

      {/* Main Split: Drills Checklist (with live -/+ load & sets) + Dark Spotlight Timer & Save Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 card-lab rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-white/[0.03] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-zinc-400">
              {checkInMode === 'post'
                ? isZh
                  ? '练后快录：点“全勾”快速勾选完成动作 · 保存时自动记下全部动作与负重'
                  : 'Post-log: tap "All" per drill to check off fast · saves full breakdown'
                : isZh
                ? '实时带练：勾选组数自动启动组间休息计时 · 单手 +/- 调负重'
                : 'Live mode: tap sets to auto-time · one-hand +/- load & sets'}
            </span>
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={handleToggleAllSessionSets}
                className="btn-glass inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap min-h-[34px]"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>
                  {completedSets >= totalSets
                    ? isZh
                      ? '清空勾选'
                      : 'Clear All'
                    : isZh
                    ? '一键全选'
                    : 'Check All'}
                </span>
              </motion.button>
              {isCustomized && (
                <button
                  type="button"
                  onClick={() => void onResetCustomPlan(phaseNumber, dayKey)}
                  className="text-xs font-mono text-zinc-400 hover:text-white underline"
                >
                  {isZh ? '还原默认' : 'Reset'}
                </button>
              )}
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  const nextVal = !adjustTemplateMode;
                  setAdjustTemplateMode(nextVal);
                  if (!nextVal) setShowQuickAdd(false);
                }}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl border whitespace-nowrap min-h-[34px] transition-colors ${
                  adjustTemplateMode
                    ? 'bg-white text-black border-white'
                    : 'btn-glass text-zinc-200 hover:text-white'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {adjustTemplateMode
                    ? isZh
                      ? '完成模板调整'
                      : 'Done Adjusting'
                    : isZh
                      ? '调整动作/组数'
                      : 'Adjust Drills'}
                </span>
              </motion.button>
              {adjustTemplateMode && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setShowQuickAdd((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap min-h-[34px] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isZh ? '加自定义动作' : 'Add Drill'}</span>
                </motion.button>
              )}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {showQuickAdd && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.18 }}
                onSubmit={handleQuickAddSubmit}
                className="overflow-hidden border-b border-white/10 bg-black/45"
              >
                <div className="p-5 space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={quickName}
                      onChange={(e) => setQuickName(e.target.value)}
                      placeholder={isZh ? '输入动作名（如 腿举机 / 箱式深蹲）' : 'Exercise name...'}
                      className="input-glass col-span-2 px-3 py-2 rounded-xl"
                    />
                    <select
                      value={quickSection}
                      onChange={(e) => setQuickSection(e.target.value as GymDrillItem['section'])}
                      className="input-glass px-2.5 py-2 rounded-xl"
                    >
                      <option value="main">{isZh ? '主项力量' : 'Strength'}</option>
                      <option value="contrast">{isZh ? '爆发增强式' : 'Plyo'}</option>
                      <option value="rehab">{isZh ? '离心康复' : 'Rehab'}</option>
                      <option value="accessory">{isZh ? '辅助/上肢' : 'Accessory'}</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      step={2.5}
                      value={quickLoad}
                      onChange={(e) => setQuickLoad(e.target.value)}
                      placeholder={isZh ? '负重 kg' : 'Load kg'}
                      className="input-glass px-2.5 py-2 font-mono rounded-xl"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-zinc-400">
                        <span>{isZh ? '组数' : 'Sets'}</span>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={quickSets}
                          onChange={(e) => setQuickSets(Number(e.target.value))}
                          className="input-glass w-14 px-2 py-1.5 font-mono rounded-xl"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-zinc-400">
                        <span>{isZh ? '次数' : 'Reps'}</span>
                        <input
                          type="text"
                          value={quickReps}
                          onChange={(e) => setQuickReps(e.target.value)}
                          className="input-glass w-16 px-2 py-1.5 font-mono rounded-xl"
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQuickAdd(false)}
                        className="px-3 py-1.5 text-zinc-400 hover:text-white"
                      >
                        {isZh ? '取消' : 'Cancel'}
                      </button>
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.95 }}
                        className="btn-shimmer px-3.5 py-1.5 font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl"
                      >
                        {isZh ? '加入本课' : 'Add'}
                      </motion.button>
                    </div>
                  </div>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="divide-y divide-white/10">
            {session.drills.map((drill, idx) => {
              const setStates =
                completedMap[drill.id] ?? Array.from({ length: drill.sets }, () => false);
              const allDone = setStates.length > 0 && setStates.every(Boolean);
              const currentLoad = loadMap[drill.id] ?? drill.defaultLoadKg;
              const drillCat = classifyGymDrill(drill);
              const catMeta = DRILL_CATEGORY_META[drillCat];

              return (
                <div
                  key={drill.id}
                  className={`p-5 sm:p-6 space-y-4 transition-colors duration-200 ${
                    allDone ? 'bg-emerald-500/[0.06]' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                        <span className="text-white font-semibold">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-sans font-semibold ${catMeta.badgeCls}`}
                        >
                          {isZh ? catMeta.zh : catMeta.en}
                        </span>
                        <span className="text-zinc-300 font-medium">
                          {drill.sectionLabel[profile.language]}
                        </span>
                        {drill.tempo && (
                          <>
                            <span className="text-white/20" aria-hidden="true">·</span>
                            <span>{isZh ? `节奏 ${drill.tempo}` : `Tempo ${drill.tempo}`}</span>
                          </>
                        )}
                        {allDone && (
                          <>
                            <span className="text-white/20" aria-hidden="true">·</span>
                            <span className="text-emerald-400 font-semibold">
                              {isZh ? '已全部完成' : 'Completed'}
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="text-base font-semibold text-white">
                        {drill.name[profile.language]}
                      </h2>
                      <div className="text-xs text-zinc-400">{drill.loadSpec[profile.language]}</div>
                    </div>

                    {/* One-Handed Tactile Load (-2.5 / +2.5 kg) & Set (- / +) Steppers */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {checkInMode === 'live' &&
                        (() => {
                          const exerciseId = mapDrillToExercise(drill.name);
                          if (!exerciseId) {
                            return null;
                          }
                          return (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              transition={SPRING_TACTILE}
                              onClick={() => {
                                triggerHaptic('tick');
                                setPoseTarget({
                                  drillId: drill.id,
                                  name: drill.name[profile.language],
                                  target: parseFirstRepNumber(drill.reps),
                                  exerciseId,
                                });
                              }}
                              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-cyan-400/40 text-cyan-300 bg-cyan-400/10 hover:bg-cyan-400/20 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                              title={isZh ? '打开 AI 姿态追踪' : 'Open AI pose tracking'}
                            >
                              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{isZh ? 'AI 追踪' : 'AI Track'}</span>
                            </motion.button>
                          );
                        })()}
                      <div
                        className="inline-flex items-center border border-white/15 rounded-xl bg-white/[0.04] overflow-hidden"
                        role="group"
                        aria-label={isZh ? '负重微调 (kg)' : 'Load adjustment (kg)'}
                      >
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          aria-label={isZh ? '减 2.5 kg' : 'Decrease 2.5 kg'}
                          disabled={(currentLoad ?? 0) <= 0}
                          onClick={() => handleAdjustLoad(drill.id, drill.defaultLoadKg, -2.5)}
                          className="min-w-[38px] min-h-[40px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </motion.button>
                        <div className="flex items-center px-1 bg-black/40 border-x border-white/10 min-h-[40px]">
                          <input
                            type="number"
                            aria-label={isZh ? '负重数值 (kg)' : 'Load kg'}
                            min={0}
                            max={300}
                            step={2.5}
                            value={currentLoad ?? ''}
                            placeholder="—"
                            onChange={(e) =>
                              setLoadMap((prev) => ({
                                ...prev,
                                [drill.id]: e.target.value === '' ? 0 : Number(e.target.value),
                              }))
                            }
                            className="w-13 py-1 text-right font-mono text-xs font-semibold tabular-nums bg-transparent text-white focus:outline-none"
                          />
                          <span className="pl-0.5 pr-1 text-[11px] font-mono text-zinc-500">kg</span>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          aria-label={isZh ? '加 2.5 kg' : 'Increase 2.5 kg'}
                          disabled={(currentLoad ?? 0) >= 300}
                          onClick={() => handleAdjustLoad(drill.id, drill.defaultLoadKg, 2.5)}
                          className="min-w-[38px] min-h-[40px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </motion.button>
                      </div>

                      {adjustTemplateMode && (
                        <>
                          <div className="inline-flex items-center border border-white/15 rounded-xl bg-white/[0.04] overflow-hidden">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.88 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                              aria-label={isZh ? '减一组' : 'Remove 1 set'}
                              disabled={drill.sets <= 1}
                              onClick={() => void handleAdjustSetsInline(drill, -1)}
                              className="min-w-[34px] min-h-[40px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </motion.button>
                            <span className="px-2 text-[11px] font-mono font-semibold tabular-nums text-zinc-200 whitespace-nowrap">
                              {drill.sets}{isZh ? '组' : 's'}
                            </span>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.88 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                              aria-label={isZh ? '加一组' : 'Add 1 set'}
                              disabled={drill.sets >= 12}
                              onClick={() => void handleAdjustSetsInline(drill, 1)}
                              className="min-w-[34px] min-h-[40px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </motion.button>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            aria-label={isZh ? '移除此动作' : 'Remove exercise'}
                            onClick={() => void handleRemoveDrillInline(drill.id)}
                            className="min-w-[38px] min-h-[40px] flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </motion.button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {drill.cue[profile.language]}
                  </p>

                  {/* Spring-Tap Set Check-In Buttons + Per-Drill Fast Check-All */}
                  <div className="flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                      onClick={() => toggleAllSetsForDrill(drill.id, drill.sets)}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors min-h-[44px] whitespace-nowrap select-none ${
                        allDone
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                          : 'btn-glass text-zinc-300'
                      }`}
                    >
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{allDone ? (isZh ? '已全勾' : 'All Done') : isZh ? '全勾' : 'All'}</span>
                    </motion.button>

                    {setStates.map((checked, sIdx) => (
                      <motion.button
                        key={sIdx}
                        type="button"
                        whileTap={{ scale: 0.93 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                        onClick={() => toggleSet(drill.id, sIdx, drill.restSeconds)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono border transition-all duration-150 min-h-[44px] whitespace-nowrap select-none ${
                          checked
                            ? 'bg-white text-black border-white font-semibold shadow-[0_8px_20px_-8px_rgba(255,255,255,0.48)]'
                            : 'bg-white/[0.05] text-zinc-300 border-white/12 hover:border-white/30 hover:bg-white/[0.1] hover:text-white'
                        }`}
                      >
                        <AnimatePresence mode="popLayout" initial={false}>
                          {checked && (
                            <motion.span
                              key="chk"
                              initial={{ scale: 0.3, opacity: 0, rotate: -20 }}
                              animate={{ scale: 1, opacity: 1, rotate: 0 }}
                              exit={{ scale: 0.4, opacity: 0 }}
                              transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                              className="inline-flex items-center justify-center"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[2.8]" aria-hidden="true" />
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <span>
                          {isZh ? `第 ${sIdx + 1} 组` : `Set ${sIdx + 1}`} · {drill.reps}
                        </span>
                      </motion.button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {removedBaseDrills.length > 0 && (
            <div className="px-5 py-3.5 bg-white/[0.02] border-t border-white/10 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-zinc-500">
                {isZh ? '已跳过（点此恢复）：' : 'Skipped (restore):'}
              </span>
              {removedBaseDrills.map((d) => (
                <motion.button
                  key={d.id}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => void handleRestoreBaseInline(d.id)}
                  className="btn-glass px-2.5 py-1.5 rounded-xl text-xs"
                >
                  + {d.name[profile.language]}
                </motion.button>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Dark Spotlight Dual-Mode Rest Timer + Red-Line Check & Auto Feedback Save */}
        <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-20">
          <RestTimerCard
            isZh={isZh}
            isFrenchContrast={Boolean(session.isFrenchContrast)}
            timerPreset={timerPreset}
            timerLeft={timerLeft}
            timerRunning={timerRunning}
            onSelectPreset={(sec) => {
              setTimerPreset(sec);
              setTimerLeft(sec);
              setTimerRunning(true);
            }}
            onToggleRunning={() => {
              if (!timerRunning && timerLeft === 0) {
                setTimerLeft(timerPreset);
                setTimerRunning(true);
              } else {
                setTimerRunning((r) => !r);
              }
            }}
            onReset={() => {
              setTimerRunning(false);
              setTimerLeft(timerPreset);
            }}
          />

          <div className="card-lab rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-white">
                {isZh ? '打卡并反馈至「进度与康复」' : 'Check-In & Sync to Progress'}
              </h2>
              <input
                type="date"
                aria-label={isZh ? '训练日期' : 'Workout date'}
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="input-glass px-2.5 py-1.5 text-xs font-mono rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-zinc-400">{isZh ? '时长(分)' : 'Min'}</span>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">RPE</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={rpe}
                  onChange={(e) => setRpe(Number(e.target.value))}
                  className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">{isZh ? '保留余力' : 'RIR'}</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={rirEstimate}
                  onChange={(e) => setRirEstimate(Number(e.target.value))}
                  className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">{isZh ? '腘绳肌痛感' : 'Pain'}</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={painScore}
                  onChange={(e) => setPainScore(Number(e.target.value))}
                  className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
                />
              </label>
            </div>

            <div className="space-y-2 pt-1 text-xs text-zinc-300">
              <label className="flex items-center gap-2.5 cursor-pointer min-h-[34px]">
                <input
                  type="checkbox"
                  checked={keptRir}
                  onChange={(e) => setKeptRir(e.target.checked)}
                  className="w-4 h-4 accent-white rounded"
                />
                <span>{isZh ? '每组均保留 1–3 次余力（绝不做到力竭）' : 'Kept 1–3 RIR on every working set'}</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer min-h-[34px]">
                <input
                  type="checkbox"
                  checked={velocityCrisp}
                  onChange={(e) => setVelocityCrisp(e.target.checked)}
                  className="w-4 h-4 accent-white rounded"
                />
                <span>{isZh ? '起立速度保持轻快爆发（参与 e1RM 速度修正）' : 'Bar velocity stayed crisp (applies to e1RM)'}</span>
              </label>
            </div>

            <AnimatePresence initial={false}>
              {painScore >= 2 && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="p-3.5 rounded-xl bg-red-500/12 border border-red-400/25 text-xs text-red-300 flex items-start gap-2 leading-relaxed"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
                  <span>
                    {isZh
                      ? '腘绳肌红线警报：保存后将自动把痛感反馈至「进度与康复」并下调冲刺上限，保护拉伤肌束！'
                      : 'Hamstring Red Line: Saving will automatically alert Progress & Rehab and cap sprint velocity.'}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <label className="block space-y-1 text-xs">
              <span className="text-zinc-400">{isZh ? '起立速度、动作替换与腘绳肌体感备注' : 'Velocity & Feel Notes'}</span>
              <textarea
                rows={2}
                maxLength={320}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isZh
                    ? '例如：105 kg 4×4 起立非常干脆，额外加了 3 组腿举机，腘绳肌零拉扯感'
                    : 'e.g., 105 kg 4×4 moved fast, added 3 sets of leg press, zero hamstring pull...'
                }
                className="input-glass w-full px-3 py-2 text-sm rounded-xl"
              />
            </label>

            <motion.button
              type="button"
              disabled={saving}
              whileTap={{ scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 460, damping: 26 }}
              onClick={handleSave}
              className={`btn-shimmer w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-semibold text-black disabled:opacity-60 rounded-xl min-h-[50px] ${
                justSaved
                  ? 'bg-emerald-400 hover:bg-emerald-300'
                  : 'bg-white hover:bg-zinc-200'
              }`}
            >
              {justSaved ? (
                <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {saving
                  ? isZh
                    ? '正在保存并更新科学预测...'
                    : 'Saving & Updating Projections...'
                  : justSaved
                    ? isZh
                      ? editingLog
                        ? '训练日已更新 · 档案已同步'
                        : '打卡已保存 · 预测已更新'
                      : editingLog
                        ? 'Day Updated · Archive Synced'
                        : 'Saved · Forecast Updated'
                    : editingLog
                      ? isZh
                        ? `保存修改并更新 ${sessionDate} 训练档案`
                        : `Update Logged Day (${sessionDate})`
                      : isZh
                        ? `保存 ${sessionDate} 打卡并更新 1RM 与摸高预测`
                        : `Save ${sessionDate} Log & Update Forecast`}
              </span>
            </motion.button>
          </div>
        </div>
      </section>

      {poseTarget && (
        <Suspense fallback={null}>
          <PoseTrackerModal
            drillName={poseTarget.name}
            targetReps={poseTarget.target}
            exerciseId={poseTarget.exerciseId}
            isZh={isZh}
            onComplete={handlePoseComplete}
            onClose={() => setPoseTarget(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
