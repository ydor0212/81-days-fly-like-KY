import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Edit3,
  Gauge,
  ShieldCheck,
  Sliders,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  type AthleteProfile,
  type CustomGymPlanMap,
  type CustomGymPlanOverride,
  type GymDayKey,
  type MetricLog,
  type PhaseNumber,
  type RecoveryLog,
  type ShootingLog,
  type TakeoffType,
  type WorkoutLog,
  computeReadiness,
  computeRecommendedSprintCap,
  formatIsoDate,
} from '../types';
import { SCIENCE_PAPERS } from '../data/scienceLibrary';
import {
  computeScientificPerformanceModel,
  estimateComposite1Rm,
} from '../utils/performanceModel';
import { classifyWorkoutSession } from '../utils/workoutAnalytics';
import { RollingNumber } from './RollingNumber';
import { DailyCheckInTimeline } from './DailyCheckInTimeline';
import { SessionComparisonStudio } from './SessionComparisonStudio';
import { AiCoachThinkingPanel } from './AiCoachThinkingPanel';

interface ProgressRehabViewProps {
  profile: AthleteProfile;
  selectedPhase: PhaseNumber;
  workoutLogs: WorkoutLog[];
  shootingLogs: ShootingLog[];
  metricLogs: MetricLog[];
  recoveryLogs: RecoveryLog[];
  customGymPlans: CustomGymPlanMap;
  initialSelectedDate?: string | null;
  onEditWorkout: (log: WorkoutLog) => void;
  onBackfillGym: (isoDate: string) => void;
  onBackfillSplitDay: (dayKey: GymDayKey, isoDate?: string) => void;
  onBackfillCourt: (isoDate: string) => void;
  onSaveCustomPlan: (override: CustomGymPlanOverride) => Promise<void>;
  onApplyProfilePatch: (patch: Partial<AthleteProfile>, toastMsg?: string) => Promise<void>;
  onUpdateStandingReach: (reachCm: number) => Promise<void>;
  onSaveMetric: (entry: Omit<MetricLog, 'id' | 'ownerId'>) => Promise<void>;
  onSaveRecovery: (entry: Omit<RecoveryLog, 'id' | 'ownerId'>, nextSprintCap: number) => Promise<void>;
  onDeleteLog: (
    type: 'workoutLogs' | 'shootingLogs' | 'metricLogs' | 'recoveryLogs',
    id: string,
  ) => Promise<void>;
}

export function ProgressRehabView({
  profile,
  selectedPhase,
  workoutLogs,
  shootingLogs,
  metricLogs,
  recoveryLogs,
  customGymPlans,
  initialSelectedDate,
  onEditWorkout,
  onBackfillGym,
  onBackfillSplitDay,
  onBackfillCourt,
  onSaveCustomPlan,
  onApplyProfilePatch,
  onUpdateStandingReach,
  onSaveMetric,
  onSaveRecovery,
  onDeleteLog,
}: ProgressRehabViewProps) {
  const isZh = profile.language === 'zh';
  const [selectedTimelineDate, setSelectedTimelineDate] = useState<string>(
    initialSelectedDate || formatIsoDate(new Date()),
  );
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const recoveryFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (initialSelectedDate) {
      setSelectedTimelineDate(initialSelectedDate);
    }
  }, [initialSelectedDate]);

  const handleBackfillRecovery = (isoDate: string) => {
    setRecoveryDate(isoDate);
    recoveryFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleInspectDateFromArchive = (isoDate: string) => {
    setSelectedTimelineDate(isoDate);
    timelineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Interactive Scientific Simulator Controls (Optional What-If Projection)
  const [showSimulator, setShowSimulator] = useState(false);
  const [simStrengthSessions, setSimStrengthSessions] = useState<number>(9);
  const [simPlyoSessions, setSimPlyoSessions] = useState<number>(9);
  const [simTargetWeight, setSimTargetWeight] = useState<number>(profile.targetWeightKg);
  const [simTargetSprint, setSimTargetSprint] = useState<number>(100);
  const [standingReachDraft, setStandingReachDraft] = useState<number>(profile.standingReachCm);

  // Compute live scientific model from real logged workouts, custom edits, and recovery pain gate
  const model = computeScientificPerformanceModel(
    profile,
    workoutLogs,
    metricLogs,
    recoveryLogs,
    customGymPlans,
    showSimulator
      ? {
          extraStrengthSessions: simStrengthSessions,
          extraPlyoSessions: simPlyoSessions,
          targetWeightKg: simTargetWeight,
          targetSprintCapPct: simTargetSprint,
        }
      : undefined,
  );

  // Quick 1RM Calculator helper for Metric Test Form
  const [calcLoad, setCalcLoad] = useState<number>(105);
  const [calcReps, setCalcReps] = useState<number>(4);
  const [calcRir, setCalcRir] = useState<number>(2);
  const calcPreview1Rm = estimateComposite1Rm(calcLoad, calcReps, calcRir);

  // Metric Test Form State
  const latestMetric = metricLogs[0];
  const [metricDate, setMetricDate] = useState(formatIsoDate(new Date()));
  const [bodyWeightKg, setBodyWeightKg] = useState(
    latestMetric?.bodyWeightKg ?? profile.currentWeightKg,
  );
  const [touchHeightCm, setTouchHeightCm] = useState(latestMetric?.touchHeightCm ?? 308);
  const [takeoffType, setTakeoffType] = useState<TakeoffType>('oneFoot');
  const [squatEst1RmKg, setSquatEst1RmKg] = useState(
    Math.round(model.currentEst1RmKg),
  );
  const [bench5x5Kg, setBench5x5Kg] = useState(
    latestMetric?.bench5x5Kg ?? profile.bench5x5Kg,
  );
  const [pullUpReps, setPullUpReps] = useState(
    latestMetric?.pullUpReps ?? profile.pullUpMaxReps,
  );
  const [metricNotes, setMetricNotes] = useState('');
  const [savingMetric, setSavingMetric] = useState(false);

  // Recovery & Pain Gate Form State (IMG_6593 160-180g protein standard)
  const [recoveryDate, setRecoveryDate] = useState(formatIsoDate(new Date()));
  const [injuryPain, setInjuryPain] = useState(model.latestWorkoutPain);
  const [morningStiffness, setMorningStiffness] = useState(2);
  const [patellarSoreness, setPatellarSoreness] = useState(2);
  const [achillesSoreness, setAchillesSoreness] = useState(1);
  const [sleepHours, setSleepHours] = useState(8);
  const [proteinGrams, setProteinGrams] = useState(170);
  const [rehabChecks, setRehabChecks] = useState<boolean[]>([true, true, false, false]);
  const [savingRecovery, setSavingRecovery] = useState(false);

  const [historyTab, setHistoryTab] = useState<'lower' | 'upper' | 'court' | 'shooting' | 'metrics' | 'recovery'>(
    'lower',
  );
  const [showScience, setShowScience] = useState(false);

  const gymLogs = workoutLogs.filter((w) => !w.sessionTitle.includes('[球场自主]'));
  const lowerLogs = gymLogs.filter((w) => classifyWorkoutSession(w) === 'lower');
  const upperLogs = gymLogs.filter((w) => classifyWorkoutSession(w) === 'upper');
  const courtLogs = workoutLogs.filter((w) => w.sessionTitle.includes('[球场自主]'));

  const liveReadiness = computeReadiness(
    injuryPain,
    morningStiffness,
    patellarSoreness,
    achillesSoreness,
    sleepHours,
  );
  const recommendedCap = computeRecommendedSprintCap(
    profile.sprintCapPct,
    injuryPain,
    selectedPhase,
  );

  const handleSaveMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMetric(true);
    try {
      await onSaveMetric({
        date: metricDate,
        bodyWeightKg,
        touchHeightCm,
        takeoffType,
        squatEst1RmKg,
        bench5x5Kg,
        pullUpReps,
        notes: metricNotes,
      });
      setMetricNotes('');
    } finally {
      setSavingMetric(false);
    }
  };

  const handleSaveRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRecovery(true);
    try {
      await onSaveRecovery(
        {
          date: recoveryDate,
          injuryPain,
          morningStiffness,
          patellarSoreness,
          achillesSoreness,
          sleepHours,
          proteinGrams,
          rehabCompletedCount: rehabChecks.filter(Boolean).length,
          readinessStatus: liveReadiness,
        },
        recommendedCap,
      );
    } finally {
      setSavingRecovery(false);
    }
  };

  // Build chronological points for SVG charts
  const chronologicalMetrics = [...metricLogs].reverse();
  const touchPoints =
    chronologicalMetrics.length > 0
      ? chronologicalMetrics
      : [
          {
            id: 'seed_0',
            ownerId: profile.ownerId,
            date: '2026-12-10',
            bodyWeightKg: 77,
            touchHeightCm: 306,
            takeoffType: 'oneFoot' as TakeoffType,
            squatEst1RmKg: 120,
            bench5x5Kg: 60,
            pullUpReps: 12,
            notes: '',
          },
        ];

  const chartW = 520;
  const chartH = 190;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const minTouch = 295;
  const maxTouch = 335;
  const yForTouch = (cm: number) =>
    padT + ((maxTouch - Math.min(maxTouch, Math.max(minTouch, cm))) / (maxTouch - minTouch)) * (chartH - padT - padB);
  const xForIdx = (idx: number, len: number) =>
    len <= 1 ? padL + (chartW - padL - padR) / 2 : padL + (idx / (len - 1)) * (chartW - padL - padR);

  const touchPolyline = touchPoints
    .map((pt, i) => `${xForIdx(i, touchPoints.length)},${yForTouch(pt.touchHeightCm)}`)
    .join(' ');

  const rehabChecklistLabels = [
    isZh ? '完成今日腘绳肌离心康复（Askling 踢直 / 俯冲 / 滑行 或 北欧弯举）' : 'Completed hamstring eccentric rehab (Askling / Nordic)',
    isZh ? '完成髌腱 45–60° 等长保持（3×40s）与下肢泡沫轴放松' : 'Completed patellar 45–60° isometric holds & foam rolling',
    isZh ? '所有力量组均保留 1–3 次余力且腘绳肌零点状刺痛' : 'Kept 1–3 RIR on strength sets with zero pinpoint hamstring pain',
    isZh ? '达标 80 kg 营养硬指标（+300–400 kcal 盈余 · 蛋白 160–180 g/天）' : 'Hit 80 kg fuel (+300–400 kcal · 160–180 g protein)',
  ];

  const readinessBanner =
    liveReadiness === 'deload'
      ? {
          cls: 'bg-red-500/12 border-red-400/25 text-red-300',
          title: isZh ? '红线保护：立即停止跳跃与大重量负重' : 'Red Line Deload: Pause Jumps & Heavy Load',
          desc: isZh
            ? '腘绳肌痛感或晨僵偏高，今日严禁冲刺与跳深，仅执行轻柔放松与等长护养。'
            : 'Elevated hamstring pain or stiffness; pause max jumps & sprints today.',
        }
      : liveReadiness === 'caution'
      ? {
          cls: 'bg-amber-500/12 border-amber-400/25 text-amber-300',
          title: isZh ? '谨慎监控：允许轻度酸胀，警惕点状刺痛' : 'Caution: Monitor Soreness & Sleep',
          desc: isZh
            ? `冲刺上限维持 ≤${recommendedCap}%；健身房深蹲严守 1–3 RIR，起立速度变慢立即停组。`
            : `Hold sprint cap ≤${recommendedCap}%; keep strict 1–3 RIR and stop if bar speed drops.`,
        }
      : {
          cls: 'bg-emerald-500/12 border-emerald-400/25 text-emerald-300',
          title: isZh ? '状态极佳：可按阶段上限全效推进' : 'Cleared: Full Phase Output',
          desc: isZh
            ? `腘绳肌痛感门控通过，冲刺上限同步至 ${recommendedCap}%，可顺利执行周二波浪深蹲与周四爆发课。`
            : `Pain gate passed; sprint cap synced to ${recommendedCap}% for full scheduled gym & court work.`,
        };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="space-y-1.5">
        <div className="text-xs font-mono text-zinc-400">
          {isZh
            ? '每日打卡时间轴 · 训练数据自动反馈 · Epley/Brzycki RIR 1RM · Wisløff/Suchomel 相对力弹跳模型'
            : 'Daily Check-In Timeline · Auto Training Feedback · Epley/Brzycki RIR 1RM · Vertical Model'}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
          {isZh ? '每日训练档案、1RM 与弹跳康复实验室' : 'Daily Training Logbook, 1RM & Rehab Lab'}
        </h1>
      </section>

      {/* === Apple Health-Style Daily Check-In Timeline & Day Inspector === */}
      <div ref={timelineRef}>
        <DailyCheckInTimeline
          language={profile.language}
          workoutLogs={workoutLogs}
          shootingLogs={shootingLogs}
          metricLogs={metricLogs}
          recoveryLogs={recoveryLogs}
          selectedDate={selectedTimelineDate}
          onSelectDate={setSelectedTimelineDate}
          onEditWorkout={onEditWorkout}
          onBackfillGym={onBackfillGym}
          onBackfillCourt={onBackfillCourt}
          onBackfillRecovery={handleBackfillRecovery}
        />
      </div>

      {/* === Upper/Lower Split Induction & Same-Split Comparison Studio === */}
      <SessionComparisonStudio
        language={profile.language}
        workoutLogs={workoutLogs}
        focusedDate={selectedTimelineDate}
        onBackfillSplitDay={onBackfillSplitDay}
      />

      {/* === Embedded AI Coach Thinking, 1RM Estimator & Plan Auto-Adjuster === */}
      <AiCoachThinkingPanel
        profile={profile}
        selectedPhase={selectedPhase}
        workoutLogs={workoutLogs}
        recoveryLogs={recoveryLogs}
        metricLogs={metricLogs}
        customGymPlans={customGymPlans}
        onSaveCustomPlan={onSaveCustomPlan}
        onApplyProfilePatch={onApplyProfilePatch}
      />

      {/* === Scientific Training Feedback & 1RM / Vertical / Max Touch Projection Engine === */}
      <section className="card-lab rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-300 font-semibold">
              <Gauge className="w-4 h-4 text-white" aria-hidden="true" />
              <span>{isZh ? '动态训练反馈引擎（基于你的力量、爆发打卡与自定义动作实时推演）' : 'Live Sports-Science Projection Engine'}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {isZh
                ? '完成本周期力量 + 爆发力训练后预期达到的 1RM、最大弹跳与摸高'
                : 'Projected Post-Cycle 1RM, Max Vertical & Max Touch Height'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setShowSimulator((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap min-h-[40px] ${
                showSimulator
                  ? 'bg-white text-black border-white shadow-[0_0_16px_rgba(255,255,255,0.22)]'
                  : 'btn-glass text-zinc-200 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showSimulator ? (isZh ? '关闭参数推演' : 'Hide Simulator') : isZh ? '自定义参数推演' : 'What-If Simulator'}</span>
            </motion.button>
          </div>
        </div>

        {/* Obsidian Spotlight Strip for the 4 Core Rolling Projections */}
        <div className="card-spotlight text-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-white/10 border-b border-white/10">
          <div className="p-5 sm:p-6 space-y-2">
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '推算深蹲 1RM（当前 → 预期）' : 'Est. Squat 1RM (Now → Peak)'}
            </div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-zinc-300 tabular-nums">
              <RollingNumber value={model.currentEst1RmKg} decimals={1} duration={0.55} />
              <span className="text-zinc-600 font-normal"> → </span>
              <RollingNumber
                value={model.projected1RmKg}
                decimals={1}
                suffix=" kg"
                duration={0.6}
                className="text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.28)]"
              />
            </div>
            <div className="text-xs font-mono text-zinc-400 tabular-nums">
              {isZh ? '相对力量比：' : 'Rel. Strength: '}
              {model.currentRelativeStrength}× → {model.projectedRelativeStrength}× BW
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-2">
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '原地纵跳 CMJ（当前 → 预期）' : 'Standing CMJ (Now → Peak)'}
            </div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-zinc-300 tabular-nums">
              <RollingNumber value={model.currentStandingVertCm} decimals={1} duration={0.55} />
              <span className="text-zinc-600 font-normal"> → </span>
              <RollingNumber
                value={model.projectedStandingVertCm}
                decimals={1}
                suffix=" cm"
                duration={0.6}
                className="text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.28)]"
              />
            </div>
            <div className="text-xs font-mono text-zinc-400 tabular-nums">
              Sayers {isZh ? '峰值功率' : 'Power'}:{' '}
              <RollingNumber value={model.currentPeakPowerW} decimals={0} duration={0.5} /> →{' '}
              <RollingNumber value={model.projectedPeakPowerW} decimals={0} suffix=" W" duration={0.6} className="text-zinc-200" />
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-2">
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '助跑最大弹跳（当前 → 预期）' : 'Max Approach Vert (Now → Peak)'}
            </div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-zinc-300 tabular-nums">
              <RollingNumber value={model.currentApproachVertCm} decimals={1} duration={0.55} />
              <span className="text-zinc-600 font-normal"> → </span>
              <RollingNumber
                value={model.projectedApproachVertCm}
                decimals={1}
                suffix=" cm"
                duration={0.6}
                className="text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.28)]"
              />
            </div>
            <div className="text-xs font-mono text-zinc-400 tabular-nums">
              {isZh ? `站立摸高基准 ${model.standingReachCm} cm` : `Standing reach ${model.standingReachCm} cm`}
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-2 bg-white/[0.03]">
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '极限助跑摸高（当前 → 预期）' : 'Max Approach Touch (Now → Peak)'}
            </div>
            <div className="font-mono text-xl sm:text-2xl font-bold text-zinc-300 tabular-nums">
              <RollingNumber value={model.currentMaxTouchCm} decimals={1} duration={0.55} />
              <span className="text-zinc-600 font-normal"> → </span>
              <RollingNumber
                value={model.projectedMaxTouchCm}
                decimals={1}
                suffix=" cm"
                duration={0.6}
                className="text-white drop-shadow-[0_0_12px_rgba(255,255,255,0.28)]"
              />
            </div>
            <div className="text-xs font-mono font-semibold text-emerald-400 tabular-nums">
              {isZh ? '超 305 cm 标准篮筐 ' : 'Over 305 cm rim '}
              <RollingNumber
                value={model.dunkClearanceCm}
                decimals={1}
                prefix="+"
                suffix=" cm"
                duration={0.55}
              />
            </div>
          </div>
        </div>

        {/* Optional Interactive What-If Scientific Simulator */}
        {showSimulator && (
          <div className="p-5 bg-black/45 border-b border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">
                {isZh ? '科学模型参数推演（调节站立摸高、后续力量/爆发课次与目标体重）' : 'Interactive Model Calibration & What-If Sliders'}
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                {isZh ? '实时重算上述 4 项预测结果' : 'Updates all 4 projections live'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
              <label className="space-y-1.5">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-400">{isZh ? '站立摸高 (cm)' : 'Standing Reach'}</span>
                  <span className="font-bold text-white">{standingReachDraft} cm</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={200}
                    max={270}
                    value={standingReachDraft}
                    onChange={(e) => setStandingReachDraft(Number(e.target.value))}
                    className="input-glass w-full px-2.5 py-1.5 font-mono rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void onUpdateStandingReach(standingReachDraft)}
                    className="px-3 py-1.5 bg-white text-black hover:bg-zinc-200 font-semibold rounded-lg whitespace-nowrap transition-colors"
                  >
                    {isZh ? '保存' : 'Set'}
                  </button>
                </div>
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-400">{isZh ? '后续力量课次' : 'More Strength'}</span>
                  <span className="font-bold text-white">{simStrengthSessions} 次</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={14}
                  value={simStrengthSessions}
                  onChange={(e) => setSimStrengthSessions(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-400">{isZh ? '后续爆发/反差课' : 'More Plyo/PAP'}</span>
                  <span className="font-bold text-white">{simPlyoSessions} 次</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={14}
                  value={simPlyoSessions}
                  onChange={(e) => setSimPlyoSessions(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-400">{isZh ? '目标体重' : 'Target Mass'}</span>
                  <span className="font-bold text-white">{simTargetWeight} kg</span>
                </div>
                <input
                  type="range"
                  min={74}
                  max={85}
                  step={0.5}
                  value={simTargetWeight}
                  onChange={(e) => setSimTargetWeight(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between font-mono">
                  <span className="text-zinc-400">{isZh ? '冲刺恢复上限' : 'Sprint Cap'}</span>
                  <span className="font-bold text-white">{simTargetSprint}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={100}
                  step={5}
                  value={simTargetSprint}
                  onChange={(e) => setSimTargetSprint(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </label>
            </div>
          </div>
        )}

        {/* Transparent Scientific Breakdown + Dynamic Feedback Diagnosis */}
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-3">
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '弹跳增长科学拆解（可验证力学因子）' : 'Biomechanical Vertical Gain Decomposition'}
            </div>
            <div className="divide-y divide-white/10 border-y border-white/10 text-xs font-mono tabular-nums">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-zinc-300 font-sans">
                  {isZh ? '① 下肢最大肌力提升贡献（Wisløff / Suchomel 相对力模型）' : '① Lower-Body Max Strength Gain (Wisløff / Suchomel)'}
                </span>
                <span className="font-bold text-emerald-400">+{model.strengthGainVertCm} cm</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-zinc-300 font-sans">
                  {isZh ? '② 增强式与法国反差 RFD 弹性转化（Cormier / Cal Dietz）' : '② Plyo & French Contrast RFD Conversion (Cormier)'}
                </span>
                <span className="font-bold text-emerald-400">+{model.plyoElasticVertCm} cm</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-zinc-300 font-sans">
                  {isZh ? '③ 腘绳肌康复解锁 100% 助跑速度转化（Askling 协议）' : '③ Hamstring Sprint-Clearance Transfer (Askling)'}
                </span>
                <span className="font-bold text-white">+{model.sprintUnlockVertCm} cm</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-zinc-300 font-sans">
                  {isZh ? `④ 体重从 ${model.currentWeightKg}→${model.targetWeightKg} kg 对抗增重抵消` : `④ Mass Offset (${model.currentWeightKg}→${model.targetWeightKg} kg)`}
                </span>
                <span className="font-bold text-zinc-400">-{model.massPenaltyCm} cm</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-400 tabular-nums">
              <span>{isZh ? '实时训练 → 康复联动诊断' : 'Live Training-to-Rehab Diagnosis'}</span>
              <span>
                {isZh
                  ? `力量 ${model.strengthSessionsLogged} · 爆发 ${model.plyoSessionsLogged} · 康复 ${model.rehabSessionsLogged} · 自调 ${model.totalCustomEditsCount} 项`
                  : `Str ${model.strengthSessionsLogged} · Plyo ${model.plyoSessionsLogged} · Rehab ${model.rehabSessionsLogged} · Edits ${model.totalCustomEditsCount}`}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-2">
              <div className="text-sm font-bold text-white">
                {isZh ? model.feedbackHeadlineZh : model.feedbackHeadlineEn}
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isZh ? model.feedbackDetailsZh : model.feedbackDetailsEn}
              </p>
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-3 text-[11px] font-mono text-zinc-400 tabular-nums">
                <span>{isZh ? `平均完成率 ${model.avgAdherencePct}%` : `Adherence ${model.avgAdherencePct}%`}</span>
                <span aria-hidden="true">·</span>
                <span>{isZh ? `最近痛感 ${model.latestWorkoutPain}/10` : `Latest Pain ${model.latestWorkoutPain}/10`}</span>
                <span aria-hidden="true">·</span>
                <span>{isZh ? `安全冲刺上限 ${model.effectiveSprintCapPct}%` : `Sprint Cap ${model.effectiveSprintCapPct}%`}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SVG Touch Height Progression Chart + Relative Strength Telemetry */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 card-lab rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                {isZh ? '实测摸高曲线（305 篮筐 → 315 历史 → 325 目标）' : 'Measured Touch Trajectory (305 → 315 → 325)'}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isZh
                  ? '虚线标注 325 cm 目标（亮白）、315 cm 历史峰值（70 kg 时）与 305 cm 标准篮筐'
                  : 'Reference lines mark 325 cm goal (white), 315 cm prior peak, and 305 cm rim'}
              </p>
            </div>
            <div className="font-mono text-xs tabular-nums text-zinc-400">
              {isZh ? '最新实测：' : 'Latest: '}
              <span className="font-bold text-white">
                {touchPoints[touchPoints.length - 1].touchHeightCm} cm
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto bg-black/45 border border-white/10 rounded-xl p-3">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto min-w-[360px]">
              {[
                { cm: 325, stroke: '#FFFFFF', dash: '5 4' },
                { cm: 315, stroke: '#A1A1AA', dash: '3 3' },
                { cm: 305, stroke: '#52525B', dash: '2 4' },
              ].map((ref) => {
                const y = yForTouch(ref.cm);
                return (
                  <g key={ref.cm}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke={ref.stroke}
                      strokeWidth="1.2"
                      strokeDasharray={ref.dash}
                      strokeOpacity={ref.cm === 325 ? 0.8 : 0.55}
                    />
                    <text
                      x={4}
                      y={y + 3}
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                      fill={ref.stroke}
                    >
                      {ref.cm}
                    </text>
                  </g>
                );
              })}

              {touchPoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  points={touchPolyline}
                />
              )}

              {touchPoints.map((pt, i) => {
                const cx = xForIdx(i, touchPoints.length);
                const cy = yForTouch(pt.touchHeightCm);
                return (
                  <g key={pt.id}>
                    <circle cx={cx} cy={cy} r="5" fill="#FFFFFF" stroke="#000000" strokeWidth="2" />
                    <text
                      x={cx}
                      y={cy - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                      fill="#FAFAFA"
                    >
                      {pt.touchHeightCm}
                    </text>
                    <text
                      x={cx}
                      y={chartH - 6}
                      textAnchor="middle"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#A1A1AA"
                    >
                      {pt.date.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: Quick Epley/Brzycki 1RM Calculator */}
        <div className="lg:col-span-4 card-lab rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-mono text-zinc-300 font-semibold">
              <TrendingUp className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              <span>{isZh ? 'RIR 复合 1RM 换算器' : 'RIR-Adjusted 1RM Calculator'}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              {isZh ? 'Epley + Brzycki 精准推算' : 'Epley + Brzycki Estimator'}
            </h2>
            <p className="text-xs text-zinc-400">
              {isZh
                ? '无需冒险测极限单次，输入某组重量、次数与保留余力即可推算真实 1RM'
                : 'Estimate true 1RM safely from any working set + Reps in Reserve'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '重量(kg)' : 'Load'}</span>
              <input
                type="number"
                min={20}
                max={300}
                step={2.5}
                value={calcLoad}
                onChange={(e) => setCalcLoad(Number(e.target.value))}
                className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '次数' : 'Reps'}</span>
              <input
                type="number"
                min={1}
                max={12}
                value={calcReps}
                onChange={(e) => setCalcReps(Number(e.target.value))}
                className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '余力 RIR' : 'RIR'}</span>
              <input
                type="number"
                min={0}
                max={4}
                value={calcRir}
                onChange={(e) => setCalcRir(Number(e.target.value))}
                className="input-glass w-full px-2.5 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
          </div>

          <div className="p-4 rounded-xl bg-black/45 border border-white/10 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono text-zinc-400">{isZh ? '推算深蹲 1RM' : 'Composite 1RM'}</div>
              <div className="font-mono text-2xl font-bold text-white tabular-nums drop-shadow-[0_0_10px_rgba(255,255,255,0.25)]">
                <RollingNumber value={calcPreview1Rm} decimals={1} suffix=" kg" duration={0.35} />
              </div>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setSquatEst1RmKg(Math.round(calcPreview1Rm))}
              className="px-3.5 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap transition-colors"
            >
              {isZh ? '填入下方测试' : 'Apply to Form'}
            </motion.button>
          </div>
        </div>
      </section>

      {/* Dual Interactive Entry Forms: Metric Test + Daily Pain Gate */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          onSubmit={handleSaveMetric}
          className="card-lab rounded-2xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-white" aria-hidden="true" />
            <h2 className="font-display text-2xl font-bold text-white">
              {isZh ? '录入摸高、体重与力量测试' : 'Log Jump, Weight & Strength Test'}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '测试日期' : 'Date'}</span>
              <input
                type="date"
                required
                value={metricDate}
                onChange={(e) => setMetricDate(e.target.value)}
                className="input-glass w-full px-3 py-2 font-mono rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '起跳方式' : 'Takeoff Type'}</span>
              <select
                value={takeoffType}
                onChange={(e) => setTakeoffType(e.target.value as TakeoffType)}
                className="input-glass w-full px-3 py-2 rounded-xl [&>option]:bg-zinc-950 [&>option]:text-white"
              >
                <option value="oneFoot">{isZh ? '单脚助跑起跳' : '1-Foot Approach'}</option>
                <option value="twoFoot">{isZh ? '双脚助跑起跳' : '2-Foot Approach'}</option>
                <option value="standing">{isZh ? '原地纵跳' : 'Standing Vert'}</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '最高摸高 (cm)' : 'Max Touch (cm)'}</span>
              <input
                type="number"
                required
                min={240}
                max={380}
                step={1}
                value={touchHeightCm}
                onChange={(e) => setTouchHeightCm(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '晨起空腹体重 (kg)' : 'Bodyweight (kg)'}</span>
              <input
                type="number"
                required
                min={40}
                max={160}
                step={0.1}
                value={bodyWeightKg}
                onChange={(e) => setBodyWeightKg(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '推算深蹲 1RM (kg)' : 'Est. Squat 1RM (kg)'}</span>
              <input
                type="number"
                required
                min={40}
                max={300}
                step={1}
                value={squatEst1RmKg}
                onChange={(e) => setSquatEst1RmKg(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '卧推 5×5 (kg)' : 'Bench 5×5 (kg)'}</span>
              <input
                type="number"
                required
                min={20}
                max={200}
                step={2.5}
                value={bench5x5Kg}
                onChange={(e) => setBench5x5Kg(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '自重标准引体 (次)' : 'Strict Pull-Ups'}</span>
              <input
                type="number"
                required
                min={0}
                max={60}
                value={pullUpReps}
                onChange={(e) => setPullUpReps(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="sm:col-span-2 space-y-1.5">
              <span className="text-zinc-400">{isZh ? '测试备注' : 'Notes'}</span>
              <input
                type="text"
                maxLength={300}
                value={metricNotes}
                onChange={(e) => setMetricNotes(e.target.value)}
                placeholder={isZh ? '例如：单脚抓筐更轻松，无拉扯感' : 'e.g., Clean rim grab, zero tightness'}
                className="input-glass w-full px-3 py-2 text-sm rounded-xl"
              />
            </label>
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.98 }}
            disabled={savingMetric}
            className="btn-shimmer w-full py-3 px-4 text-sm font-semibold text-black bg-white hover:bg-zinc-200 disabled:opacity-50 rounded-xl transition-colors min-h-[48px]"
          >
            {savingMetric
              ? isZh
                ? '正在写入测试曲线...'
                : 'Saving Metric...'
              : isZh
              ? '保存摸高与体能测试'
              : 'Save Jump & Biometric Test'}
          </motion.button>
        </form>

        <form
          ref={recoveryFormRef}
          onSubmit={handleSaveRecovery}
          className="card-lab rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-white">
                {isZh ? '腘绳肌疼痛门控与恢复打卡' : 'Hamstring Pain Gate & Recovery'}
              </h2>
            </div>
            <input
              type="date"
              required
              aria-label={isZh ? '打卡日期' : 'Check-in date'}
              value={recoveryDate}
              onChange={(e) => setRecoveryDate(e.target.value)}
              className="input-glass px-2.5 py-1.5 text-xs font-mono rounded-xl"
            />
          </div>

          <div className={`p-3.5 rounded-xl border text-xs space-y-1 ${readinessBanner.cls}`}>
            <div className="font-bold">{readinessBanner.title}</div>
            <div className="text-zinc-300 leading-relaxed">{readinessBanner.desc}</div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '腘绳肌痛感 (0–10)' : 'Hamstring Pain'}</span>
              <input
                type="number"
                min={0}
                max={10}
                value={injuryPain}
                onChange={(e) => setInjuryPain(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '次日晨僵 (0–10)' : 'Morning Stiffness'}</span>
              <input
                type="number"
                min={0}
                max={10}
                value={morningStiffness}
                onChange={(e) => setMorningStiffness(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '膝盖/髌腱酸痛 (1–5)' : 'Patellar (1–5)'}</span>
              <input
                type="number"
                min={1}
                max={5}
                value={patellarSoreness}
                onChange={(e) => setPatellarSoreness(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '跟腱/小腿酸痛 (1–5)' : 'Achilles (1–5)'}</span>
              <input
                type="number"
                min={1}
                max={5}
                value={achillesSoreness}
                onChange={(e) => setAchillesSoreness(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '睡眠时长 (小时)' : 'Sleep (hrs)'}</span>
              <input
                type="number"
                min={0}
                max={16}
                step={0.5}
                value={sleepHours}
                onChange={(e) => setSleepHours(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '蛋白质 (目标 160–180g)' : 'Protein (160–180g)'}</span>
              <input
                type="number"
                min={0}
                max={400}
                step={5}
                value={proteinGrams}
                onChange={(e) => setProteinGrams(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
          </div>

          <div className="space-y-2 pt-1">
            {rehabChecklistLabels.map((label, idx) => (
              <label
                key={idx}
                className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer min-h-[32px]"
              >
                <input
                  type="checkbox"
                  checked={rehabChecks[idx]}
                  onChange={() =>
                    setRehabChecks((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                  }
                  className="w-4 h-4 accent-white rounded"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: 0.98 }}
            disabled={savingRecovery}
            className="btn-shimmer w-full py-3 px-4 text-sm font-semibold text-black bg-white hover:bg-zinc-200 disabled:opacity-50 rounded-xl min-h-[48px] transition-colors"
          >
            {savingRecovery
              ? isZh
                ? '正在更新门控状态...'
                : 'Saving Check-In...'
              : isZh
              ? `保存今日恢复并同步冲刺上限 (${recommendedCap}%)`
              : `Save Check-In & Update Sprint Cap (${recommendedCap}%)`}
          </motion.button>
        </form>
      </section>

      {/* Dual-Track History Tables */}
      <section className="card-lab rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold text-white">
            {isZh ? '双轨训练与测试档案' : 'Dual-Track History Archive'}
          </h2>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-white/[0.06] border border-white/10 rounded-xl">
            {(
              [
                { key: 'lower', zh: `下肢日 (${lowerLogs.length})`, en: `Lower (${lowerLogs.length})` },
                { key: 'upper', zh: `上肢日 (${upperLogs.length})`, en: `Upper (${upperLogs.length})` },
                { key: 'court', zh: `球场自主 (${courtLogs.length})`, en: `Court (${courtLogs.length})` },
                { key: 'shooting', zh: `6 区投篮 (${shootingLogs.length})`, en: `Shots (${shootingLogs.length})` },
                { key: 'metrics', zh: `摸高/力量 (${metricLogs.length})`, en: `Tests (${metricLogs.length})` },
                { key: 'recovery', zh: `恢复 (${recoveryLogs.length})`, en: `Recovery (${recoveryLogs.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setHistoryTab(t.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  historyTab === t.key
                    ? 'bg-white text-black font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t[profile.language]}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {(historyTab === 'lower' || historyTab === 'upper' || historyTab === 'court') && (() => {
            const list =
              historyTab === 'lower'
                ? lowerLogs
                : historyTab === 'upper'
                ? upperLogs
                : courtLogs;
            if (list.length === 0) {
              return (
                <div className="p-8 text-center text-sm text-zinc-400">
                  {historyTab === 'lower'
                    ? isZh
                      ? '暂无下肢日记录，去“健身房打卡”记录周二深蹲、周四增强式或周六康复日吧。'
                      : 'No lower-body sessions logged yet.'
                    : historyTab === 'upper'
                    ? isZh
                      ? '暂无上肢日记录，去“健身房打卡”记录周一上肢力量与核心训练吧。'
                      : 'No upper-body sessions logged yet.'
                    : isZh
                    ? '暂无球场自主练记录，有空去球场时打开“篮球自主练”随手打卡。'
                    : 'No standalone court sessions logged yet.'}
                </div>
              );
            }
            return (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400 font-mono">
                    <th className="py-3 px-4">{isZh ? '日期' : 'Date'}</th>
                    <th className="py-3 px-4">{isZh ? '训练科目与反馈摘要' : 'Session & Feedback'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '完成' : 'Sets'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '最高负重' : 'Top Load'}</th>
                    <th className="py-3 px-4 text-right">RPE</th>
                    <th className="py-3 px-4 text-right">{isZh ? '痛感' : 'Pain'}</th>
                    <th className="py-3 px-4 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 font-mono tabular-nums">
                  {list.map((w) => (
                    <tr key={w.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleInspectDateFromArchive(w.date)}
                          className="text-zinc-200 hover:text-white underline decoration-white/25 underline-offset-2 transition-colors"
                        >
                          {w.date}
                        </button>
                      </td>
                      <td className="py-3 px-4 font-sans font-medium text-white">
                        <div>{w.sessionTitle}</div>
                        {w.notes && <div className="text-[11px] text-zinc-400 mt-0.5">{w.notes}</div>}
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-300">
                        {w.completedSets}/{w.totalSets}
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-300">
                        {w.topLoadKg > 0 ? `${w.topLoadKg} kg` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-300">{w.rpe}</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{w.painScore}/10</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={isZh ? '打开并编辑此训练日' : 'Open & edit day'}
                            onClick={() => onEditWorkout(w)}
                            className="text-zinc-500 hover:text-white p-1 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={isZh ? '删除记录' : 'Delete log'}
                            onClick={() => onDeleteLog('workoutLogs', w.id)}
                            className="text-zinc-500 hover:text-red-400 p-1 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })()}

          {historyTab === 'shooting' && (
            shootingLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                {isZh ? '暂无 6 区投篮记录，前往“篮球自主练”使用半场投篮图记录命中率。' : 'No shooting logs recorded yet.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400 font-mono">
                    <th className="py-3 px-4">{isZh ? '日期' : 'Date'}</th>
                    <th className="py-3 px-4">{isZh ? '科目' : 'Drill'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '命中/出手' : 'Made/Att'}</th>
                    <th className="py-3 px-4 text-right">FG%</th>
                    <th className="py-3 px-4 text-right">eFG%</th>
                    <th className="py-3 px-4 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 font-mono tabular-nums">
                  {shootingLogs.map((s) => (
                    <tr key={s.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">{s.date}</td>
                      <td className="py-3 px-4 font-sans font-medium text-white">{s.drillName}</td>
                      <td className="py-3 px-4 text-right text-zinc-300">
                        {s.totalMade}/{s.totalAtt}
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-300">{s.fgPct.toFixed(1)}%</td>
                      <td className="py-3 px-4 text-right font-bold text-white">
                        {s.efgPct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          aria-label={isZh ? '删除记录' : 'Delete log'}
                          onClick={() => onDeleteLog('shootingLogs', s.id)}
                          className="text-zinc-500 hover:text-red-400 p-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {historyTab === 'metrics' && (
            metricLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                {isZh ? '暂无摸高或力量测试记录，请在上方表单添加。' : 'No metric tests recorded yet.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400 font-mono">
                    <th className="py-3 px-4">{isZh ? '日期' : 'Date'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '摸高' : 'Touch'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '体重' : 'Weight'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '深蹲 1RM' : 'Squat 1RM'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '卧推 5×5' : 'Bench 5×5'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '引体' : 'Pull-Ups'}</th>
                    <th className="py-3 px-4 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 font-mono tabular-nums">
                  {metricLogs.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">{m.date}</td>
                      <td className="py-3 px-4 text-right font-bold text-white">
                        {m.touchHeightCm} cm
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-300">{m.bodyWeightKg.toFixed(1)} kg</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{m.squatEst1RmKg} kg</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{m.bench5x5Kg} kg</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{m.pullUpReps}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          aria-label={isZh ? '删除记录' : 'Delete log'}
                          onClick={() => onDeleteLog('metricLogs', m.id)}
                          className="text-zinc-500 hover:text-red-400 p-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {historyTab === 'recovery' && (
            recoveryLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                {isZh ? '暂无每日恢复打卡，请在上方记录拉伤痛感与睡眠。' : 'No recovery check-ins yet.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400 font-mono">
                    <th className="py-3 px-4">{isZh ? '日期' : 'Date'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '痛感' : 'Pain'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '晨僵' : 'Stiff'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '睡眠' : 'Sleep'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '蛋白' : 'Protein'}</th>
                    <th className="py-3 px-4 text-right">{isZh ? '状态' : 'Status'}</th>
                    <th className="py-3 px-4 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 font-mono tabular-nums">
                  {recoveryLogs.map((r) => (
                    <tr key={r.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 text-zinc-400 whitespace-nowrap">{r.date}</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{r.injuryPain}/10</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{r.morningStiffness}/10</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{r.sleepHours} h</td>
                      <td className="py-3 px-4 text-right text-zinc-300">{r.proteinGrams} g</td>
                      <td
                        className={`py-3 px-4 text-right font-semibold ${
                          r.readinessStatus === 'deload'
                            ? 'text-red-400'
                            : r.readinessStatus === 'caution'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {r.readinessStatus === 'deload'
                          ? isZh
                            ? '红线减量'
                            : 'Deload'
                          : r.readinessStatus === 'caution'
                          ? isZh
                            ? '谨慎监控'
                            : 'Caution'
                          : isZh
                          ? '状态良好'
                          : 'Ready'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          aria-label={isZh ? '删除记录' : 'Delete log'}
                          onClick={() => onDeleteLog('recoveryLogs', r.id)}
                          className="text-zinc-500 hover:text-red-400 p-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      </section>

      {/* Collapsible SCI Evidence Reference */}
      <section className="card-lab rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowScience((s) => !s)}
          className="w-full p-5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-center gap-3">
            <BookOpen className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-display text-xl font-bold text-white">
                {isZh ? 'SCI 科研文献与预测模型公式依据' : 'SCI Research & Mathematical Model Basis'}
              </div>
              <div className="text-xs text-zinc-400">
                {isZh
                  ? `收录 ${SCIENCE_PAPERS.length} 篇核心文献（Suchomel / Wisløff / Askling / Cormier / Sayers / Cal Dietz）`
                  : `${SCIENCE_PAPERS.length} peer-reviewed sports science papers behind the plan & projection model`}
              </div>
            </div>
          </div>
          {showScience ? (
            <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showScience && (
          <div className="border-t border-white/10 divide-y divide-white/10">
            {SCIENCE_PAPERS.map((paper) => (
              <div key={paper.id} className="p-5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-zinc-400">
                  <span className="text-white font-semibold">
                    {paper.authors} ({paper.year}) · {paper.journal}
                  </span>
                  <span className="text-zinc-300">{paper.appliedCycles}</span>
                </div>
                <div className="text-sm font-semibold text-white">
                  {paper.title[profile.language]}
                </div>
                <p className="text-zinc-400 leading-relaxed">
                  <span className="font-semibold text-zinc-200">
                    {isZh ? '核心机制：' : 'Mechanism: '}
                  </span>
                  {paper.coreMechanism[profile.language]}
                </p>
                <p className="text-zinc-400 leading-relaxed">
                  <span className="font-semibold text-white">
                    {isZh ? '如何落地到你的计划：' : 'Your Application: '}
                  </span>
                  {paper.applicationToYou[profile.language]}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
