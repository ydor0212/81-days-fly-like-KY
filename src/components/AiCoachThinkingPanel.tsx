import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Brain,
  Check,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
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
  type WorkoutLog,
  clampNumber,
  getGymPlanKey,
} from '../types';
import { getGymSession } from '../data/programData';
import { resolveCustomizedGymSession } from '../utils/performanceModel';
import {
  DRILL_CATEGORY_META,
  type DrillCategory,
  analyzeWorkoutSession,
  summarizeSplitPortfolio,
} from '../utils/workoutAnalytics';
import { RollingNumber } from './RollingNumber';
import { TACTILE_BUTTON_MOTION } from '../utils/spatialMotion';
import { triggerHaptic } from '../utils/haptics';

export interface AiCoachAdjustment {
  id: string;
  title: string;
  reason: string;
  category: 'lower_strength' | 'plyo' | 'upper_accessory' | 'core' | 'recovery';
  targetType: 'gym_drill' | 'profile_metrics';
  phaseNumber: number;
  dayKey: string;
  drillMatchKeyword: string;
  recommendedLoadKg?: number;
  recommendedSets?: number;
  recommendedReps?: string;
  recommendedSquat1RmKg?: number;
  recommendedBench5x5Kg?: number;
  recommendedSprintCapPct?: number;
}

export interface AiCoachAnalysisPayload {
  thinkingSummary: string;
  estimated1Rm: {
    squatKg: number;
    benchKg: number;
    squatTrend: 'up' | 'stable' | 'fatigue_dip' | string;
    benchTrend: 'up' | 'stable' | 'fatigue_dip' | string;
    rationale: string;
  };
  readinessAssessment: {
    status: 'peak' | 'ready' | 'caution' | 'deload' | string;
    headline: string;
    lowerBodyStatus: string;
    upperBodyStatus: string;
    coreAndPlyoNote: string;
    recommendedSprintCapPct: number;
  };
  actionableAdjustments: AiCoachAdjustment[];
}

interface AiCoachThinkingPanelProps {
  profile: AthleteProfile;
  selectedPhase: PhaseNumber;
  workoutLogs: WorkoutLog[];
  recoveryLogs: RecoveryLog[];
  metricLogs: MetricLog[];
  customGymPlans: CustomGymPlanMap;
  onSaveCustomPlan: (override: CustomGymPlanOverride) => Promise<void>;
  onApplyProfilePatch: (patch: Partial<AthleteProfile>, toastMsg?: string) => Promise<void>;
}

const DAY_KEY_LABELS: Record<GymDayKey, { zh: string; en: string }> = {
  mon: { zh: '周一 · 上肢日', en: 'Mon · Upper' },
  tue: { zh: '周二 · 下肢力量日', en: 'Tue · Lower Squat' },
  thu: { zh: '周四 · 增强式日', en: 'Thu · Plyo' },
  sat: { zh: '周六 · 下肢康复/辅助', en: 'Sat · Rehab/Acc' },
};

const QUICK_FEEDBACK_CHIPS = [
  {
    zh: '周二深蹲起立很轻快，余力充足想小幅加重',
    en: 'Tuesday squats felt fast with plenty in reserve—ready for a small load bump',
  },
  {
    zh: '大腿后侧略紧，本周下肢需保守控量护腘绳肌',
    en: 'Hamstring feels slightly tight—protect lower-body load & sprint cap this week',
  },
  {
    zh: '周一卧推第5组略沉，上肢恢复一般',
    en: 'Monday bench set 5 felt heavy—moderate upper fatigue',
  },
  {
    zh: '最近睡眠不足7小时，感觉整体有点疲惫',
    en: 'Sleep under 7h lately, feeling slightly fatigued overall',
  },
];

function isValidGymDayKey(val: string): val is GymDayKey {
  return val === 'mon' || val === 'tue' || val === 'thu' || val === 'sat';
}

export function AiCoachThinkingPanel({
  profile,
  selectedPhase,
  workoutLogs,
  recoveryLogs,
  metricLogs,
  customGymPlans,
  onSaveCustomPlan,
  onApplyProfilePatch,
}: AiCoachThinkingPanelProps) {
  const isZh = profile.language === 'zh';
  const [windowDays, setWindowDays] = useState<7 | 14 | 90>(14);
  const [feedbackText, setFeedbackText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AiCoachAnalysisPayload | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const portfolio = useMemo(() => summarizeSplitPortfolio(workoutLogs), [workoutLogs]);

  const handleRunAnalysis = async () => {
    if (loading) return;
    triggerHaptic('heavy');
    setLoading(true);
    setErrorMsg(null);
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - windowDays);
      const cutoffIso = cutoffDate.toISOString().slice(0, 10);

      const filteredWorkouts = workoutLogs
        .filter((w) => windowDays >= 90 || w.date >= cutoffIso)
        .slice(0, 14)
        .map((w) => {
          const t = analyzeWorkoutSession(w);
          return {
            date: w.date,
            dayKey: w.dayKey,
            splitType: t.splitType,
            sessionTitle: w.sessionTitle,
            topLoadKg: w.topLoadKg,
            totalTonnageKg: t.totalTonnageKg,
            est1RmKg: t.est1RmKg,
            benchEst1RmKg: t.benchEst1RmKg,
            completedSets: w.completedSets,
            totalSets: w.totalSets,
            durationMin: w.durationMin,
            rpe: w.rpe,
            rirEstimate: w.rirEstimate,
            painScore: w.painScore,
            velocityTag: t.velocityTag,
            categorySets: {
              lower_strength: t.categoryBreakdown.lower_strength.sets,
              plyo: t.categoryBreakdown.plyo.sets,
              upper_accessory: t.categoryBreakdown.upper_accessory.sets,
              core: t.categoryBreakdown.core.sets,
            },
            notes: w.notes,
            drills: (w.drills ?? []).map((d) => ({
              name: d.name,
              loadKg: d.loadKg,
              sets: `${d.completedSets}/${d.totalSets}`,
              reps: d.reps,
            })),
          };
        });

      const response = await fetch('/api/coach/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: profile.language,
          windowDays,
          selectedPhase,
          userFeedback: feedbackText.trim(),
          profile,
          summaryStats: {
            lowerDaysLogged: portfolio.lowerLogs.length,
            upperDaysLogged: portfolio.upperLogs.length,
            lowerBestEst1RmKg: portfolio.lowerBestEst1RmKg,
            upperBestBenchEst1RmKg: portfolio.upperBestBenchEst1RmKg,
            lowerAvgTonnageKg: portfolio.lowerAvgTonnageKg,
            upperAvgTonnageKg: portfolio.upperAvgTonnageKg,
            fourPillarTotals: portfolio.totalCategoryBreakdown,
          },
          recentWorkouts: filteredWorkouts,
          recentRecovery: recoveryLogs.slice(0, 8),
          recentMetrics: metricLogs.slice(0, 6),
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof payload?.error === 'string'
            ? payload.error
            : isZh
              ? `分析请求失败 (HTTP ${response.status})`
              : `Analysis failed (HTTP ${response.status})`,
        );
      }
      if (!payload?.analysis) {
        throw new Error(isZh ? '模型未返回有效推演结果，请重试' : 'Empty model analysis response.');
      }

      setResult(payload.analysis as AiCoachAnalysisPayload);
      setGeneratedAt(payload.generatedAt ?? new Date().toISOString());
      setAppliedIds({});
      triggerHaptic('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleApplyAdjustment = async (adj: AiCoachAdjustment) => {
    if (applyingId) return;
    setApplyingId(adj.id);
    triggerHaptic('heavy');
    try {
      if (adj.targetType === 'profile_metrics') {
        const patch: Partial<AthleteProfile> = {};
        if (adj.recommendedSquat1RmKg && adj.recommendedSquat1RmKg >= 40) {
          patch.squat1RmKg = clampNumber(Math.round(adj.recommendedSquat1RmKg), 40, 300);
        }
        if (adj.recommendedBench5x5Kg && adj.recommendedBench5x5Kg >= 20) {
          patch.bench5x5Kg = clampNumber(
            Math.round(adj.recommendedBench5x5Kg * 2) / 2,
            20,
            200,
          );
        }
        if (adj.recommendedSprintCapPct && adj.recommendedSprintCapPct >= 50) {
          patch.sprintCapPct = clampNumber(Math.round(adj.recommendedSprintCapPct), 50, 100);
        }
        if (Object.keys(patch).length > 0) {
          await onApplyProfilePatch(
            patch,
            isZh ? `已应用 AI 建议：${adj.title}` : `Applied AI adjustment: ${adj.title}`,
          );
        }
        setAppliedIds((prev) => ({ ...prev, [adj.id]: true }));
        return;
      }

      // Target a specific gym day drill inside customGymPlans
      const targetPhase = clampNumber(Math.round(adj.phaseNumber || selectedPhase), 1, 3) as PhaseNumber;
      const targetDay: GymDayKey = isValidGymDayKey(adj.dayKey) ? adj.dayKey : 'tue';
      const baseSession = getGymSession(targetPhase, targetDay);
      const { session, override } = resolveCustomizedGymSession(baseSession, customGymPlans);

      const kw = (adj.drillMatchKeyword || '').trim().toLowerCase();
      const matchedDrill =
        session.drills.find((d) =>
          `${d.name.zh} ${d.name.en} ${d.sectionLabel.zh}`.toLowerCase().includes(kw),
        ) ??
        session.drills.find((d) => d.section === 'main') ??
        session.drills[0];

      if (matchedDrill) {
        const planKey = getGymPlanKey(targetPhase, targetDay);
        const nextOverride: CustomGymPlanOverride = {
          planKey,
          phaseNumber: targetPhase,
          dayKey: targetDay,
          removedDrillIds: override?.removedDrillIds ? [...override.removedDrillIds] : [],
          drillAdjustments: override?.drillAdjustments ? { ...override.drillAdjustments } : {},
          addedDrills: override?.addedDrills ? [...override.addedDrills] : [],
          updatedAtIso: new Date().toISOString(),
        };

        const patch: { sets?: number; reps?: string; defaultLoadKg?: number } = {};
        if (adj.recommendedLoadKg && adj.recommendedLoadKg > 0) {
          patch.defaultLoadKg = clampNumber(
            Math.round(adj.recommendedLoadKg * 2) / 2,
            0,
            300,
          );
        }
        if (adj.recommendedSets && adj.recommendedSets >= 1) {
          patch.sets = clampNumber(Math.round(adj.recommendedSets), 1, 12);
        }
        if (adj.recommendedReps && adj.recommendedReps.trim().length > 0) {
          patch.reps = adj.recommendedReps.trim().slice(0, 24);
        }

        const isAdded = nextOverride.addedDrills.some((d) => d.id === matchedDrill.id);
        if (isAdded) {
          nextOverride.addedDrills = nextOverride.addedDrills.map((d) =>
            d.id === matchedDrill.id ? { ...d, ...patch } : d,
          );
        } else {
          nextOverride.drillAdjustments[matchedDrill.id] = {
            ...(nextOverride.drillAdjustments[matchedDrill.id] ?? {}),
            ...patch,
          };
        }

        await onSaveCustomPlan(nextOverride);
        setAppliedIds((prev) => ({ ...prev, [adj.id]: true }));
        triggerHaptic('success');
      }
    } finally {
      setApplyingId(null);
    }
  };

  const readinessTone = (status: string) => {
    if (status === 'peak' || status === 'ready') return 'text-emerald-400 border-emerald-400/30 bg-emerald-500/10';
    if (status === 'caution') return 'text-amber-300 border-amber-400/30 bg-amber-500/10';
    return 'text-red-400 border-red-400/30 bg-red-500/10';
  };

  const readinessLabel = (status: string) => {
    if (status === 'peak') return isZh ? '巅峰状态' : 'Peak Ready';
    if (status === 'ready') return isZh ? '状态良好' : 'Ready';
    if (status === 'caution') return isZh ? '谨慎控量' : 'Caution';
    return isZh ? '建议减载' : 'Deload';
  };

  const renderTrendIcon = (trend: string) => {
    if (trend === 'up') return <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />;
    if (trend === 'fatigue_dip') return <TrendingDown className="w-3.5 h-3.5 text-amber-300" />;
    return null;
  };

  return (
    <section className="card-lab rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-300 font-semibold">
            <Brain className="w-4 h-4 text-white" aria-hidden="true" />
            <span>
              {isZh
                ? 'AI 教练实时推理引擎 · 上下肢独立评估 · 一键自动调课'
                : 'AI Coach Reasoning Engine · Adaptive RM & Plan Tuning'}
            </span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {isZh ? '智能推算 1RM、状态评估与自动训练调整' : 'AI 1RM Estimation, Readiness & Plan Adjustment'}
          </h2>
          <p className="text-xs text-zinc-400 max-w-3xl leading-relaxed">
            {isZh
              ? '输入你今天或本周的训练体感，模型会综合你的上下肢历史打卡、四大专项负荷、睡眠与腘绳肌痛感，推算真实 RM 并生成可一键写入健身房课表的调整方案。'
              : 'Share daily or weekly feedback—the model synthesizes your Upper/Lower logs, 4-pillar volume, sleep & hamstring pain to estimate 1RM and propose one-tap plan adjustments.'}
          </p>
        </div>

        {/* Window Selector */}
        <div className="inline-flex items-center p-1 rounded-xl bg-black/50 border border-white/10 shrink-0 self-start lg:self-center">
          {(
            [
              { days: 7, zh: '近 7 天', en: '7 Days' },
              { days: 14, zh: '近 14 天', en: '14 Days' },
              { days: 90, zh: '全周期', en: 'Full Cycle' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setWindowDays(opt.days);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                windowDays === opt.days
                  ? 'bg-white text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {isZh ? opt.zh : opt.en}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback Input & Trigger Bar */}
      <div className="p-5 sm:p-6 bg-black/35 border-b border-white/10 space-y-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-mono text-zinc-500 mr-1">
            {isZh ? '快捷体感填入：' : 'Quick feedback:'}
          </span>
          {QUICK_FEEDBACK_CHIPS.map((chip) => (
            <button
              key={chip.zh}
              type="button"
              onClick={() => {
                triggerHaptic('tick');
                setFeedbackText(isZh ? chip.zh : chip.en);
              }}
              className="btn-glass px-2.5 py-1 rounded-xl text-[11px] text-zinc-300 hover:text-white"
            >
              {isZh ? chip.zh : chip.en}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={280}
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)}
            placeholder={
              isZh
                ? '补充你今天或这周的真实体感（可选，例如：深蹲 105 kg 很轻，但左腿后侧微紧，卧推有点累）'
                : 'Add your daily or weekly training feel (optional)...'
            }
            className="input-glass flex-1 px-4 py-3 text-sm rounded-xl min-h-[48px]"
          />
          <motion.button
            type="button"
            disabled={loading}
            {...TACTILE_BUTTON_MOTION}
            onClick={() => void handleRunAnalysis()}
            className="btn-shimmer inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-black bg-white hover:bg-zinc-200 disabled:opacity-60 rounded-xl whitespace-nowrap shrink-0 min-h-[48px]"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>{isZh ? '模型深度思考中...' : 'Thinking...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{isZh ? 'AI 思考并生成调课方案' : 'Run AI Coach Analysis'}</span>
              </>
            )}
          </motion.button>
        </div>

        {errorMsg && (
          <div className="rounded-xl p-3.5 bg-red-500/12 border border-red-400/30 flex items-start gap-2.5 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Model Output: 1RM Estimates, Split Readiness, Thinking Trace & One-Tap Adjustments */}
      {result && (
        <div className="divide-y divide-white/10">
          {/* 4-Column Estimated 1RM & Readiness Spotlight */}
          <div className="card-spotlight text-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-white/10">
            <div className="p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                <span>{isZh ? 'AI 推算深蹲 1RM' : 'AI Est. Squat 1RM'}</span>
                {renderTrendIcon(result.estimated1Rm.squatTrend)}
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                <RollingNumber value={result.estimated1Rm.squatKg} decimals={1} suffix=" kg" />
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                {isZh ? `当前档案基准 ${profile.squat1RmKg} kg` : `Baseline ${profile.squat1RmKg} kg`}
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                <span>{isZh ? 'AI 推算卧推 1RM' : 'AI Est. Bench 1RM'}</span>
                {renderTrendIcon(result.estimated1Rm.benchTrend)}
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                <RollingNumber value={result.estimated1Rm.benchKg} decimals={1} suffix=" kg" />
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                {isZh ? `当前 5×5 基准 ${profile.bench5x5Kg} kg` : `5×5 Base ${profile.bench5x5Kg} kg`}
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <div className="text-xs font-mono text-zinc-400">
                {isZh ? '当前身体准备度判定' : 'Readiness Verdict'}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <span
                  className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${readinessTone(
                    result.readinessAssessment.status,
                  )}`}
                >
                  {readinessLabel(result.readinessAssessment.status)}
                </span>
              </div>
              <div className="text-xs text-zinc-200 font-medium leading-snug">
                {result.readinessAssessment.headline}
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <div className="text-xs font-mono text-zinc-400">
                {isZh ? 'AI 建议安全冲刺上限' : 'Safe Sprint Cap'}
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums">
                <RollingNumber
                  value={result.readinessAssessment.recommendedSprintCapPct}
                  decimals={0}
                  suffix="%"
                />
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                {generatedAt
                  ? `${isZh ? '推演于 ' : 'At '}${new Date(generatedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
              </div>
            </div>
          </div>

          {/* Model Thinking Summary + Separate Upper/Lower/Core-Plyo Diagnostics */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="rounded-xl p-4 bg-white/[0.035] border border-white/12 space-y-2">
              <div className="text-xs font-mono font-semibold text-white">
                {isZh ? '模型综合推理依据' : 'Coach Reasoning Synthesis'}
              </div>
              <p className="text-sm text-zinc-200 leading-relaxed">{result.thinkingSummary}</p>
              <p className="text-xs text-zinc-400 leading-relaxed pt-1 border-t border-white/[0.08]">
                {result.estimated1Rm.rationale}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl p-3.5 bg-black/45 border border-white/10 space-y-1.5">
                <div className="font-mono font-semibold text-sky-300">
                  {isZh ? '下肢力量与康复状态' : 'Lower Body Status'}
                </div>
                <p className="text-zinc-300 leading-relaxed">
                  {result.readinessAssessment.lowerBodyStatus}
                </p>
              </div>
              <div className="rounded-xl p-3.5 bg-black/45 border border-white/10 space-y-1.5">
                <div className="font-mono font-semibold text-violet-300">
                  {isZh ? '上肢对抗与推拉状态' : 'Upper Body Status'}
                </div>
                <p className="text-zinc-300 leading-relaxed">
                  {result.readinessAssessment.upperBodyStatus}
                </p>
              </div>
              <div className="rounded-xl p-3.5 bg-black/45 border border-white/10 space-y-1.5">
                <div className="font-mono font-semibold text-emerald-300">
                  {isZh ? '核心与增强式平衡' : 'Core & Plyo Balance'}
                </div>
                <p className="text-zinc-300 leading-relaxed">
                  {result.readinessAssessment.coreAndPlyoNote}
                </p>
              </div>
            </div>
          </div>

          {/* Actionable One-Tap Software Adjustments */}
          <div className="p-5 sm:p-6 space-y-3.5 bg-black/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <SlidersHorizontal className="w-4 h-4 text-zinc-300" aria-hidden="true" />
                <span>
                  {isZh
                    ? '可一键写入软件的智能训练调整方案'
                    : 'One-Tap Executable Training Adjustments'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                {isZh ? '点击即可自动修改对应健身房课表或个人基准' : 'Updates gym plan or profile automatically'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {result.actionableAdjustments.map((adj) => {
                const isApplied = Boolean(appliedIds[adj.id]);
                const isBusy = applyingId === adj.id;
                const catKey = (
                  ['lower_strength', 'plyo', 'upper_accessory', 'core'].includes(adj.category)
                    ? adj.category
                    : 'lower_strength'
                ) as DrillCategory;
                const catMeta = DRILL_CATEGORY_META[catKey];
                const dayMeta = isValidGymDayKey(adj.dayKey)
                  ? DAY_KEY_LABELS[adj.dayKey]
                  : DAY_KEY_LABELS.tue;

                const changeChips: string[] = [];
                if (adj.targetType === 'profile_metrics') {
                  if (adj.recommendedSquat1RmKg && adj.recommendedSquat1RmKg > 0) {
                    changeChips.push(`深蹲 1RM → ${Math.round(adj.recommendedSquat1RmKg)} kg`);
                  }
                  if (adj.recommendedBench5x5Kg && adj.recommendedBench5x5Kg > 0) {
                    changeChips.push(`卧推 5×5 → ${adj.recommendedBench5x5Kg} kg`);
                  }
                  if (adj.recommendedSprintCapPct && adj.recommendedSprintCapPct > 0) {
                    changeChips.push(`冲刺上限 → ${adj.recommendedSprintCapPct}%`);
                  }
                } else {
                  if (adj.recommendedLoadKg && adj.recommendedLoadKg > 0) {
                    changeChips.push(`${adj.recommendedLoadKg} kg`);
                  }
                  if (adj.recommendedSets && adj.recommendedSets > 0) {
                    changeChips.push(`${adj.recommendedSets} ${isZh ? '组' : 'sets'}`);
                  }
                  if (adj.recommendedReps && adj.recommendedReps.trim()) {
                    changeChips.push(`× ${adj.recommendedReps.trim()}`);
                  }
                }

                return (
                  <div
                    key={adj.id}
                    className="rounded-2xl p-4 bg-black/50 border border-white/12 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span
                          className={`px-2 py-0.5 rounded-md border font-sans font-semibold ${
                            adj.category === 'recovery'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                              : catMeta.badgeCls
                          }`}
                        >
                          {adj.category === 'recovery'
                            ? isZh
                              ? '康复/保护'
                              : 'Recovery'
                            : isZh
                              ? catMeta.zh
                              : catMeta.en}
                        </span>
                        <span className="text-zinc-400">
                          {adj.targetType === 'profile_metrics'
                            ? isZh
                              ? '更新个人基准档案'
                              : 'Profile Baseline'
                            : isZh
                              ? `阶段 ${adj.phaseNumber} · ${dayMeta.zh}`
                              : `P${adj.phaseNumber} · ${dayMeta.en}`}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-white leading-snug">{adj.title}</h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">{adj.reason}</p>

                      {changeChips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 font-mono text-[11px] text-zinc-200">
                          {changeChips.map((chip) => (
                            <span
                              key={chip}
                              className="px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/15"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <motion.button
                      type="button"
                      disabled={isApplied || isBusy}
                      {...TACTILE_BUTTON_MOTION}
                      onClick={() => void handleApplyAdjustment(adj)}
                      className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                        isApplied
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                          : 'bg-white text-black hover:bg-zinc-200'
                      } disabled:opacity-75`}
                    >
                      {isApplied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{isZh ? '已应用到软件课表' : 'Applied to Plan'}</span>
                        </>
                      ) : isBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{isZh ? '写入中...' : 'Applying...'}</span>
                        </>
                      ) : (
                        <span>
                          {adj.targetType === 'profile_metrics'
                            ? isZh
                              ? '一键同步到个人基准'
                              : 'Apply to Profile'
                            : isZh
                              ? '一键应用到健身房课表'
                              : 'Apply to Gym Plan'}
                        </span>
                      )}
                    </motion.button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
