import { lazy, Suspense, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Timer,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  type AthleteProfile,
  type CustomGymPlanMap,
  type CustomGymPlanOverride,
  type GymDayKey,
  type GymDrillItem,
  type PhaseNumber,
  type WorkoutLog,
  clampNumber,
  formatIsoDate,
  getGymPlanKey,
} from '../types';
import {
  GYM_PHASES,
  TUESDAY_WAVE_SQUATS,
  getGymSession,
} from '../data/programData';
import {
  estimateComposite1Rm,
  resolveCustomizedGymSession,
} from '../utils/performanceModel';
import { mapDrillToExercise } from '../pose/drill-mapper';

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
  onChangeSelection: (phase: PhaseNumber, day: GymDayKey, waveIndex?: number) => void;
  onSaveCustomPlan: (override: CustomGymPlanOverride) => Promise<void>;
  onResetCustomPlan: (phase: PhaseNumber, day: GymDayKey) => Promise<void>;
  onSaveWorkout: (
    log: Omit<WorkoutLog, 'id' | 'ownerId'>,
    feedback?: WorkoutFeedbackPayload,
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

export function GymSessionView({
  profile,
  phaseNumber,
  dayKey,
  waveIndex,
  customGymPlans,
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

  const [sessionDate, setSessionDate] = useState(formatIsoDate(new Date()));
  const [completedMap, setCompletedMap] = useState<Record<string, boolean[]>>({});
  const [loadMap, setLoadMap] = useState<Record<string, number>>({});
  const [durationMin, setDurationMin] = useState<number>(session.durationMin);
  const [rpe, setRpe] = useState<number>(8);
  const [rirEstimate, setRirEstimate] = useState<number>(2);
  const [painScore, setPainScore] = useState<number>(1);
  const [keptRir, setKeptRir] = useState<boolean>(true);
  const [velocityCrisp, setVelocityCrisp] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>('');
  const [poseTarget, setPoseTarget] = useState<{
    drillId: string;
    name: string;
    target: number;
    exerciseId: 'squat';
  } | null>(null);
  const [saving, setSaving] = useState(false);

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
    session.drills.forEach((d) => {
      nextChecked[d.id] = Array.from({ length: d.sets }, () => false);
      if (d.defaultLoadKg !== undefined) {
        nextLoads[d.id] = d.defaultLoadKg;
      }
    });
    setCompletedMap(nextChecked);
    setLoadMap(nextLoads);
    setDurationMin(session.durationMin);
    const defaultRest = session.isFrenchContrast ? 15 : 180;
    setTimerPreset(defaultRest);
    setTimerLeft(defaultRest);
    setTimerRunning(false);
  }, [phaseNumber, dayKey, waveIndex]);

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
      if (nextVal) {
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

  const handleSave = async () => {
    setSaving(true);
    try {
      const loads = Object.values(loadMap).filter((n) => Number.isFinite(n) && n > 0);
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
        },
        {
          est1RmKg: liveEst1Rm,
          painScore,
          strengthSetsDone,
          plyoSetsDone,
          rehabSetsDone,
        },
      );
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const timerRatio = timerPreset > 0 ? timerLeft / timerPreset : 0;
  const ringCircumference = 2 * Math.PI * 34;

  return (
    <div className="space-y-8">
      {/* Header & Selector Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#EA580C] font-semibold">
              <span>{isZh ? '纯健身房实操打卡（支持临场增减动作与组数）' : 'Pure Gym Session Runner (Live Customization)'}</span>
              {isCustomized && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-900">{isZh ? '已载入个性化课表' : 'Custom Plan Active'}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {session.title[profile.language]}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={isZh ? '选择阶段' : 'Select phase'}
              value={phaseNumber}
              onChange={(e) => onChangeSelection(Number(e.target.value) as PhaseNumber, dayKey)}
              className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 min-h-[40px]"
            >
              {GYM_PHASES.map((p) => (
                <option key={p.phaseNumber} value={p.phaseNumber}>
                  {isZh ? `阶段 ${p.phaseNumber} (${p.dateRange})` : `Phase ${p.phaseNumber}`}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {GYM_DAY_OPTIONS.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => onChangeSelection(phaseNumber, d.key)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    d.key === dayKey
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d[profile.language]}
                </button>
              ))}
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
                className="px-3 py-2 text-xs font-mono bg-slate-900 text-white rounded-lg min-h-[40px]"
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

        {/* Progress Bar + Live e1RM Preview */}
        <div className="space-y-1.5 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span className="text-slate-600">{isZh ? '本次进房完成进度' : 'Gym Set Progress'}</span>
            <div className="flex items-center gap-4">
              {liveEst1Rm !== null && (
                <span className="text-[#EA580C] font-semibold inline-flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  {isZh ? `本课推算深蹲 1RM ≈ ${liveEst1Rm} kg` : `Est. 1RM ≈ ${liveEst1Rm} kg`}
                </span>
              )}
              <span className="font-semibold text-slate-900">
                {completedSets} / {totalSets} {isZh ? '组' : 'sets'} ({progressPct}%)
              </span>
            </div>
          </div>
          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#EA580C] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Main Split: Drills Checklist (with live +/- sets & add/remove) + Timer & Save Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-600">
              {isZh ? '勾选组数自动计时 · 可随时用 +/- 调组数或增删动作' : 'Tap sets to auto-time · Adjust sets or drills live'}
            </span>
            <div className="flex items-center gap-2">
              {isCustomized && (
                <button
                  type="button"
                  onClick={() => void onResetCustomPlan(phaseNumber, dayKey)}
                  className="text-xs font-mono text-slate-500 hover:text-slate-900 underline"
                >
                  {isZh ? '还原默认' : 'Reset'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowQuickAdd((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isZh ? '加自定义动作' : 'Add Drill'}</span>
              </button>
            </div>
          </div>

          {showQuickAdd && (
            <form
              onSubmit={handleQuickAddSubmit}
              className="p-5 bg-slate-50/80 border-b border-slate-200 space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder={isZh ? '输入动作名（如 腿举机 / 箱式深蹲）' : 'Exercise name...'}
                  className="col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
                />
                <select
                  value={quickSection}
                  onChange={(e) => setQuickSection(e.target.value as GymDrillItem['section'])}
                  className="px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-slate-900"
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
                  className="px-2.5 py-2 font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span>{isZh ? '组数' : 'Sets'}</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={quickSets}
                      onChange={(e) => setQuickSets(Number(e.target.value))}
                      className="w-14 px-2 py-1.5 font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <span>{isZh ? '次数' : 'Reps'}</span>
                    <input
                      type="text"
                      value={quickReps}
                      onChange={(e) => setQuickReps(e.target.value)}
                      className="w-16 px-2 py-1.5 font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickAdd(false)}
                    className="px-3 py-1.5 text-slate-600 hover:text-slate-900"
                  >
                    {isZh ? '取消' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 font-semibold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg"
                  >
                    {isZh ? '加入本课' : 'Add'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-200">
            {session.drills.map((drill, idx) => {
              const setStates =
                completedMap[drill.id] ?? Array.from({ length: drill.sets }, () => false);
              return (
                <div key={drill.id} className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                        <span className="text-slate-900 font-semibold">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span className="text-[#EA580C] font-semibold">
                          {drill.sectionLabel[profile.language]}
                        </span>
                        {drill.tempo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{isZh ? `节奏 ${drill.tempo}` : `Tempo ${drill.tempo}`}</span>
                          </>
                        )}
                      </div>
                      <h2 className="text-base font-semibold text-slate-900">
                        {drill.name[profile.language]}
                      </h2>
                      <div className="text-xs text-slate-600">{drill.loadSpec[profile.language]}</div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(() => {
                        const exerciseId = mapDrillToExercise(drill.name);
                        if (!exerciseId) {
                          return null;
                        }
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setPoseTarget({
                                drillId: drill.id,
                                name: drill.name[profile.language],
                                target: parseFirstRepNumber(drill.reps),
                                exerciseId,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-cyan-300 text-cyan-700 bg-cyan-50 hover:bg-cyan-100"
                            title="打开 AI 姿态追踪"
                          >
                            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isZh ? 'AI 追踪' : 'AI Track'}</span>
                          </button>
                        );
                      })()}
                      <label className="flex items-center gap-1.5 text-xs font-mono text-slate-600">
                        <span>{isZh ? '负重' : 'Load'}</span>
                        <input
                          type="number"
                          min={0}
                          max={300}
                          step={2.5}
                          value={loadMap[drill.id] ?? drill.defaultLoadKg ?? ''}
                          placeholder="—"
                          onChange={(e) =>
                            setLoadMap((prev) => ({
                              ...prev,
                              [drill.id]: e.target.value === '' ? 0 : Number(e.target.value),
                            }))
                          }
                          className="w-18 px-2 py-1.5 text-right font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                        />
                        <span>kg</span>
                      </label>

                      <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                        <button
                          type="button"
                          aria-label={isZh ? '减一组' : 'Remove 1 set'}
                          disabled={drill.sets <= 1}
                          onClick={() => void handleAdjustSetsInline(drill, -1)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="px-1.5 text-[11px] font-mono tabular-nums text-slate-700">
                          {drill.sets}组
                        </span>
                        <button
                          type="button"
                          aria-label={isZh ? '加一组' : 'Add 1 set'}
                          disabled={drill.sets >= 12}
                          onClick={() => void handleAdjustSetsInline(drill, 1)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={isZh ? '移除此动作' : 'Remove exercise'}
                        onClick={() => void handleRemoveDrillInline(drill.id)}
                        className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded-md"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {drill.cue[profile.language]}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    {setStates.map((checked, sIdx) => (
                      <button
                        key={sIdx}
                        type="button"
                        onClick={() => toggleSet(drill.id, sIdx, drill.restSeconds)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono border transition-colors min-h-[44px] whitespace-nowrap ${
                          checked
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {checked && (
                          <Check className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
                        )}
                        <span>
                          {isZh ? `第 ${sIdx + 1} 组` : `Set ${sIdx + 1}`} · {drill.reps}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {removedBaseDrills.length > 0 && (
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-slate-500">
                {isZh ? '已跳过（点此恢复）：' : 'Skipped (restore):'}
              </span>
              {removedBaseDrills.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => void handleRestoreBaseInline(d.id)}
                  className="px-2.5 py-1 bg-white border border-slate-300 rounded-md text-slate-700 hover:border-slate-900"
                >
                  + {d.name[profile.language]}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Dual-Mode Rest Timer + Red-Line Check & Auto Feedback Save */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {isZh ? '双模式组间倒计时' : 'Dual-Mode Rest Timer'}
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {timerLeft === 0
                  ? isZh
                    ? '计时结束'
                    : 'Ready'
                  : session.isFrenchContrast
                  ? isZh
                    ? '15s 动作间 / 4-5m 组间'
                    : '15s intra / 4-5m inter'
                  : isZh
                  ? '勾选完成组自动计时'
                  : 'Auto-starts on check'}
              </span>
            </div>

            <div className="flex items-center gap-6">
              <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                  <circle cx="40" cy="40" r="34" fill="none" stroke="#E2E8F0" strokeWidth="6" />
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    stroke="#EA580C"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringCircumference * (1 - timerRatio)}
                    className="transition-all duration-300"
                  />
                </svg>
                <span className="absolute font-mono text-base font-bold tabular-nums text-slate-900">
                  {formatTimer(timerLeft)}
                </span>
              </div>

              <div className="flex-1 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { sec: 15, label: '15s (反差)' },
                    { sec: 60, label: '60s' },
                    { sec: 120, label: '2m' },
                    { sec: 180, label: '3m (深蹲)' },
                    { sec: 270, label: '4.5m (PAP)' },
                  ].map((item) => (
                    <button
                      key={item.sec}
                      type="button"
                      onClick={() => {
                        setTimerPreset(item.sec);
                        setTimerLeft(item.sec);
                        setTimerRunning(true);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-md border transition-colors min-h-[36px] whitespace-nowrap ${
                        timerPreset === item.sec
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
                  >
                    {timerRunning ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isZh ? '暂停' : 'Pause'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isZh ? '开始' : 'Start'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerLeft(timerPreset);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isZh ? '重置' : 'Reset'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900">
                {isZh ? '打卡并反馈至「进度与康复」' : 'Check-In & Sync to Progress'}
              </h2>
              <input
                type="date"
                aria-label={isZh ? '训练日期' : 'Workout date'}
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">{isZh ? '时长(分)' : 'Min'}</span>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  className="w-full px-2.5 py-2 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">RPE</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={rpe}
                  onChange={(e) => setRpe(Number(e.target.value))}
                  className="w-full px-2.5 py-2 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">{isZh ? '保留余力' : 'RIR'}</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={rirEstimate}
                  onChange={(e) => setRirEstimate(Number(e.target.value))}
                  className="w-full px-2.5 py-2 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">{isZh ? '腘绳肌痛感' : 'Pain'}</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={painScore}
                  onChange={(e) => setPainScore(Number(e.target.value))}
                  className="w-full px-2.5 py-2 font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
              </label>
            </div>

            <div className="space-y-2 pt-1 text-xs text-slate-700">
              <label className="flex items-center gap-2.5 cursor-pointer min-h-[30px]">
                <input
                  type="checkbox"
                  checked={keptRir}
                  onChange={(e) => setKeptRir(e.target.checked)}
                  className="w-4 h-4 accent-[#EA580C] rounded"
                />
                <span>{isZh ? '每组均保留 1–3 次余力（绝不做到力竭）' : 'Kept 1–3 RIR on every working set'}</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer min-h-[30px]">
                <input
                  type="checkbox"
                  checked={velocityCrisp}
                  onChange={(e) => setVelocityCrisp(e.target.checked)}
                  className="w-4 h-4 accent-[#EA580C] rounded"
                />
                <span>{isZh ? '起立速度保持轻快爆发（参与 e1RM 速度修正）' : 'Bar velocity stayed crisp (applies to e1RM)'}</span>
              </label>
            </div>

            {painScore >= 2 && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-start gap-2 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isZh
                    ? '腘绳肌红线警报：保存后将自动把痛感反馈至「进度与康复」并下调冲刺上限，保护拉伤肌束！'
                    : 'Hamstring Red Line: Saving will automatically alert Progress & Rehab and cap sprint velocity.'}
                </span>
              </div>
            )}

            <label className="block space-y-1 text-xs">
              <span className="text-slate-500">{isZh ? '起立速度、动作替换与腘绳肌体感备注' : 'Velocity & Feel Notes'}</span>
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
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
              />
            </label>

            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 rounded-lg transition-colors min-h-[48px]"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>
                {saving
                  ? isZh
                    ? '正在保存并更新科学预测...'
                    : 'Saving & Updating Projections...'
                  : isZh
                  ? '保存打卡并自动更新 1RM 与摸高预测'
                  : 'Save & Update 1RM / Jump Forecast'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {poseTarget && (
        <Suspense fallback={null}>
          <PoseTrackerModal
            drillName={poseTarget.name}
            targetReps={poseTarget.target}
            exerciseId={poseTarget.exerciseId}
            onComplete={handlePoseComplete}
            onClose={() => setPoseTarget(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
