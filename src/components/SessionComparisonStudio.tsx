import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  GitCompare,
  Layers,
  Lock,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { type GymDayKey, type Language, type WorkoutLog } from '../types';
import {
  DRILL_CATEGORY_META,
  type DrillCategory,
  type SessionSplitType,
  analyzeWorkoutSession,
  classifyWorkoutSession,
  compareWorkoutSessions,
  formatCleanNote,
  summarizeSplitPortfolio,
} from '../utils/workoutAnalytics';
import { RollingNumber } from './RollingNumber';
import { TACTILE_BUTTON_MOTION } from '../utils/spatialMotion';
import { triggerHaptic } from '../utils/haptics';

interface SessionComparisonStudioProps {
  language: Language;
  workoutLogs: WorkoutLog[];
  focusedDate?: string;
  onBackfillSplitDay?: (dayKey: GymDayKey, isoDate?: string) => void;
}

const ALL_CATEGORIES: DrillCategory[] = ['lower_strength', 'plyo', 'upper_accessory', 'core'];

function formatSigned(val: number, suffix = '', decimals = 0): string {
  const fixed = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
  if (val > 0) return `+${fixed}${suffix}`;
  if (val < 0) return `${fixed}${suffix}`;
  return `0${suffix}`;
}

export function SessionComparisonStudio({
  language,
  workoutLogs,
  focusedDate,
  onBackfillSplitDay,
}: SessionComparisonStudioProps) {
  const isZh = language === 'zh';

  // Autonomously induct all gym workouts into Upper vs Lower days + 4 functional pillars
  const portfolio = useMemo(() => summarizeSplitPortfolio(workoutLogs), [workoutLogs]);

  const [activeSplit, setActiveSplit] = useState<SessionSplitType>(() =>
    portfolio.lowerLogs.length >= portfolio.upperLogs.length ? 'lower' : 'upper',
  );

  // Strict same-split session pool: Lower compares ONLY with Lower; Upper compares ONLY with Upper
  const activeSplitLogs = useMemo(
    () => (activeSplit === 'lower' ? portfolio.lowerLogs : portfolio.upperLogs),
    [activeSplit, portfolio.lowerLogs, portfolio.upperLogs],
  );

  const [targetId, setTargetId] = useState<string>(() => activeSplitLogs[0]?.id ?? '');
  const [baseId, setBaseId] = useState<string>(
    () => activeSplitLogs[1]?.id ?? activeSplitLogs[0]?.id ?? '',
  );
  const [stripMetric, setStripMetric] = useState<'tonnage' | 'load'>('tonnage');

  // Keep A/B selections strictly inside the active split pool
  useEffect(() => {
    if (activeSplitLogs.length === 0) {
      setTargetId('');
      setBaseId('');
      return;
    }
    const ids = new Set(activeSplitLogs.map((l) => l.id));
    const validTarget = ids.has(targetId) ? targetId : activeSplitLogs[0].id;
    let validBase = ids.has(baseId) ? baseId : activeSplitLogs[1]?.id ?? activeSplitLogs[0].id;
    if (activeSplitLogs.length >= 2 && validBase === validTarget) {
      const other = activeSplitLogs.find((l) => l.id !== validTarget);
      if (other) validBase = other.id;
    }
    if (validTarget !== targetId) setTargetId(validTarget);
    if (validBase !== baseId) setBaseId(validBase);
  }, [activeSplitLogs, targetId, baseId]);

  const focusedDayLog = useMemo(() => {
    if (!focusedDate) return undefined;
    return [...portfolio.lowerLogs, ...portfolio.upperLogs].find((l) => l.date === focusedDate);
  }, [focusedDate, portfolio.lowerLogs, portfolio.upperLogs]);

  const focusedDaySplit: SessionSplitType | null = focusedDayLog
    ? classifyWorkoutSession(focusedDayLog)
    : null;

  const baseLog = useMemo(
    () => activeSplitLogs.find((l) => l.id === baseId) ?? activeSplitLogs[1] ?? activeSplitLogs[0],
    [activeSplitLogs, baseId],
  );
  const targetLog = useMemo(
    () => activeSplitLogs.find((l) => l.id === targetId) ?? activeSplitLogs[0],
    [activeSplitLogs, targetId],
  );

  const comparison = useMemo(() => {
    if (!baseLog || !targetLog) return null;
    return compareWorkoutSessions(baseLog, targetLog);
  }, [baseLog, targetLog]);

  const recentStrip = useMemo(() => {
    return activeSplitLogs
      .slice(0, 8)
      .reverse()
      .map((log) => ({
        log,
        telemetry: analyzeWorkoutSession(log),
      }));
  }, [activeSplitLogs]);

  const maxStripValue = useMemo(() => {
    const vals = recentStrip.map((item) =>
      stripMetric === 'tonnage' ? item.telemetry.totalTonnageKg : item.log.topLoadKg,
    );
    return Math.max(1, ...vals);
  }, [recentStrip, stripMetric]);

  const totalCategorySets = useMemo(
    () =>
      ALL_CATEGORIES.reduce(
        (sum, cat) => sum + portfolio.totalCategoryBreakdown[cat].sets,
        0,
      ),
    [portfolio.totalCategoryBreakdown],
  );

  const handleSelectSplit = (split: SessionSplitType) => {
    if (split === activeSplit) return;
    triggerHaptic('tick');
    setActiveSplit(split);
  };

  const handleSwap = () => {
    triggerHaptic('tick');
    setBaseId(targetId);
    setTargetId(baseId);
  };

  const handleCompareLatestTwo = () => {
    if (activeSplitLogs.length < 2) return;
    triggerHaptic('tick');
    setTargetId(activeSplitLogs[0].id);
    setBaseId(activeSplitLogs[1].id);
  };

  const handleCompareWithOldest = () => {
    if (activeSplitLogs.length < 2) return;
    triggerHaptic('tick');
    setTargetId(activeSplitLogs[0].id);
    setBaseId(activeSplitLogs[activeSplitLogs.length - 1].id);
  };

  const velocityLabel = (tag: 'fast' | 'steady' | 'slow' | null) => {
    if (tag === 'fast') return isZh ? '速度极快' : 'Crisp';
    if (tag === 'steady') return isZh ? '速度稳健' : 'Steady';
    if (tag === 'slow') return isZh ? '略沉偏慢' : 'Grind';
    return null;
  };

  const splitTitleZh = activeSplit === 'lower' ? '下肢日' : '上肢日';
  const splitTitleEn = activeSplit === 'lower' ? 'Lower Day' : 'Upper Day';

  return (
    <section className="card-lab rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-300 font-semibold">
            <GitCompare className="w-4 h-4 text-white" aria-hidden="true" />
            <span>
              {isZh
                ? '上下肢自动归纳 · 严格同类日对比（下肢比下肢 / 上肢比上肢）'
                : 'Auto Upper/Lower Induction · Strict Same-Split Comparison'}
            </span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {isZh ? '上下肢分化档案与同类日对比工作室' : 'Upper/Lower Split Archive & Diff Studio'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {focusedDayLog && focusedDaySplit && (
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => {
                triggerHaptic('tick');
                setActiveSplit(focusedDaySplit);
                setTargetId(focusedDayLog.id);
              }}
              className="px-3 py-2 text-xs font-semibold rounded-xl bg-white text-black hover:bg-zinc-200 whitespace-nowrap min-h-[38px]"
            >
              {isZh
                ? `载入 ${focusedDayLog.date.slice(5)} (${focusedDaySplit === 'upper' ? '上肢日' : '下肢日'})`
                : `Load ${focusedDayLog.date.slice(5)} (${focusedDaySplit})`}
            </motion.button>
          )}
          {activeSplitLogs.length >= 2 && (
            <>
              <motion.button
                type="button"
                {...TACTILE_BUTTON_MOTION}
                onClick={handleCompareLatestTwo}
                className="btn-glass px-3 py-2 text-xs font-medium text-zinc-200 hover:text-white rounded-xl whitespace-nowrap min-h-[38px]"
              >
                {isZh ? `最近两次${splitTitleZh}` : `Latest 2 ${splitTitleEn}s`}
              </motion.button>
              <motion.button
                type="button"
                {...TACTILE_BUTTON_MOTION}
                onClick={handleCompareWithOldest}
                className="btn-glass px-3 py-2 text-xs font-medium text-zinc-200 hover:text-white rounded-xl whitespace-nowrap min-h-[38px]"
              >
                {isZh ? '对比最早基准' : 'Vs Baseline'}
              </motion.button>
            </>
          )}
        </div>
      </div>

      {/* Autonomous Upper vs Lower Split Induction Cards + 4-Pillar Volume Distribution */}
      <div className="p-5 sm:p-6 border-b border-white/10 bg-black/30 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Lower Day Split Card */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.99 }}
            onClick={() => handleSelectSplit('lower')}
            className={`text-left rounded-2xl p-4 border transition-all space-y-3 ${
              activeSplit === 'lower'
                ? 'bg-white/[0.09] border-white/45 shadow-[0_12px_30px_-14px_rgba(255,255,255,0.28)]'
                : 'bg-black/40 border-white/10 hover:border-white/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                    activeSplit === 'lower'
                      ? 'bg-white text-black'
                      : 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
                  }`}
                >
                  {isZh ? '下肢日档案' : 'Lower Days'}
                </span>
                <span className="font-mono text-xs text-zinc-400 tabular-nums">
                  {portfolio.lowerLogs.length} {isZh ? '次已归档' : 'logged'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                {isZh ? '周二深蹲 · 周四增强式 · 周六离心' : 'Tue Squat · Thu Plyo · Sat Rehab'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
              <div className="rounded-xl bg-black/45 border border-white/[0.08] p-2.5">
                <div className="text-[10px] text-zinc-500">{isZh ? '推算深蹲峰值' : 'Best e1RM'}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {portfolio.lowerBestEst1RmKg ? `${portfolio.lowerBestEst1RmKg} kg` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-black/45 border border-white/[0.08] p-2.5">
                <div className="text-[10px] text-zinc-500">{isZh ? '场均下肢吨位' : 'Avg Tonnage'}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {portfolio.lowerAvgTonnageKg} kg
                </div>
              </div>
              <div className="rounded-xl bg-black/45 border border-white/[0.08] p-2.5">
                <div className="text-[10px] text-zinc-500">{isZh ? '下肢+增强组' : 'Str + Plyo'}</div>
                <div className="text-sm font-bold text-sky-300 mt-0.5">
                  {portfolio.lowerCategoryBreakdown.lower_strength.sets +
                    portfolio.lowerCategoryBreakdown.plyo.sets}{' '}
                  {isZh ? '组' : 's'}
                </div>
              </div>
            </div>
          </motion.button>

          {/* Upper Day Split Card */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.99 }}
            onClick={() => handleSelectSplit('upper')}
            className={`text-left rounded-2xl p-4 border transition-all space-y-3 ${
              activeSplit === 'upper'
                ? 'bg-white/[0.09] border-white/45 shadow-[0_12px_30px_-14px_rgba(255,255,255,0.28)]'
                : 'bg-black/40 border-white/10 hover:border-white/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                    activeSplit === 'upper'
                      ? 'bg-white text-black'
                      : 'bg-violet-500/15 text-violet-300 border border-violet-400/25'
                  }`}
                >
                  {isZh ? '上肢日档案' : 'Upper Days'}
                </span>
                <span className="font-mono text-xs text-zinc-400 tabular-nums">
                  {portfolio.upperLogs.length} {isZh ? '次已归档' : 'logged'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                {isZh ? '周一卧推/引体/推举 + 抗旋核心' : 'Mon Bench / Pull-Ups / Press + Core'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
              <div className="rounded-xl bg-black/45 border border-white/[0.08] p-2.5">
                <div className="text-[10px] text-zinc-500">{isZh ? '推算卧推峰值' : 'Bench e1RM'}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {portfolio.upperBestBenchEst1RmKg ? `${portfolio.upperBestBenchEst1RmKg} kg` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-black/45 border border-white/[0.08] p-2.5">
                <div className="text-[10px] text-zinc-500">{isZh ? '场均上肢吨位' : 'Avg Tonnage'}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {portfolio.upperAvgTonnageKg} kg
                </div>
              </div>
              <div className="rounded-xl bg-black/45 border border-white/[0.08] p-2.5">
                <div className="text-[10px] text-zinc-500">{isZh ? '上肢+核心组' : 'Upper + Core'}</div>
                <div className="text-sm font-bold text-violet-300 mt-0.5">
                  {portfolio.upperCategoryBreakdown.upper_accessory.sets +
                    portfolio.upperCategoryBreakdown.core.sets}{' '}
                  {isZh ? '组' : 's'}
                </div>
              </div>
            </div>
          </motion.button>
        </div>

        {/* 4-Pillar Automated Category Induction Strip */}
        <div className="rounded-xl p-3.5 bg-black/45 border border-white/[0.09] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-zinc-200">
              {isZh
                ? '四大训练专项自动归纳（下肢力量 / 增强式 / 上肢·辅助 / 核心）'
                : '4-Pillar Auto Induction (Lower Strength / Plyo / Upper-Acc / Core)'}
            </span>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              {isZh ? `累计 ${totalCategorySets} 有效组` : `${totalCategorySets} total sets`}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {ALL_CATEGORIES.map((cat) => {
              const meta = DRILL_CATEGORY_META[cat];
              const bucket = portfolio.totalCategoryBreakdown[cat];
              const pct =
                totalCategorySets > 0 ? Math.round((bucket.sets / totalCategorySets) * 100) : 0;
              return (
                <div
                  key={cat}
                  className="rounded-xl p-2.5 bg-white/[0.03] border border-white/[0.08] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${meta.badgeCls}`}>
                      {isZh ? meta.zh : meta.en}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">{pct}%</span>
                  </div>
                  <div className="flex items-baseline justify-between font-mono text-xs tabular-nums">
                    <span className="font-bold text-white">
                      {bucket.sets} {isZh ? '组' : 'sets'}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {bucket.tonnageKg > 0 ? `${bucket.tonnageKg} kg` : isZh ? '自重/爆发' : 'BW/Plyo'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${meta.barCls}`}
                      style={{ width: `${Math.max(bucket.sets > 0 ? 8 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Strict Same-Split Comparison Area */}
      {activeSplitLogs.length === 0 ? (
        <div className="p-8 text-center space-y-3.5">
          <p className="text-sm text-zinc-300">
            {activeSplit === 'upper'
              ? isZh
                ? '当前还没有已归档的「上肢日」训练记录。为确保科学对比，上肢日只能与上肢日对比，不会和下肢日混排。'
                : 'No Upper Day sessions logged yet. Upper Days only compare against other Upper Days.'
              : isZh
                ? '当前还没有已归档的「下肢日」训练记录。'
                : 'No Lower Day sessions logged yet.'}
          </p>
          {onBackfillSplitDay && (
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => onBackfillSplitDay(activeSplit === 'upper' ? 'mon' : 'tue')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold min-h-[42px]"
            >
              <Plus className="w-4 h-4" />
              <span>
                {activeSplit === 'upper'
                  ? isZh
                    ? '去打卡 / 补录一次上肢日（周一固定模板）'
                    : 'Log an Upper Day (Mon Template)'
                  : isZh
                    ? '去打卡 / 补录一次下肢日（周二固定模板）'
                    : 'Log a Lower Day (Tue Template)'}
              </span>
            </motion.button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-white/10">
          {/* Dual Session Selector Bar (Strictly Locked to Active Split) */}
          <div className="p-5 sm:p-6 bg-black/35 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono text-zinc-300">
                <Lock className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                <span>
                  {isZh
                    ? `同类日锁定：当前仅在 ${activeSplitLogs.length} 次「${splitTitleZh}」记录之间互相对比`
                    : `Same-Split Lock: Comparing exclusively across ${activeSplitLogs.length} ${splitTitleEn} sessions`}
                </span>
              </span>
            </div>

            {activeSplitLogs.length < 2 && (
              <div className="rounded-xl p-3.5 bg-white/[0.04] border border-white/[0.12] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-zinc-300 leading-relaxed">
                  {isZh
                    ? `当前「${splitTitleZh}」仅有 1 次存档。再完成或补录 1 次${splitTitleZh}后，即可展开两次同类日的负重、吨位与逐动作深度差值对比。`
                    : `Only 1 ${splitTitleEn} archived. Log one more ${splitTitleEn} to unlock full two-day delta analysis.`}
                </div>
                {onBackfillSplitDay && (
                  <motion.button
                    type="button"
                    {...TACTILE_BUTTON_MOTION}
                    onClick={() => onBackfillSplitDay(activeSplit === 'upper' ? 'mon' : 'tue')}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {isZh ? `再录一次${splitTitleZh}` : `Log Another ${splitTitleEn}`}
                    </span>
                  </motion.button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-end">
              <label className="space-y-1.5 min-w-0">
                <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-zinc-400 flex items-center justify-between">
                  <span>{isZh ? `基准${splitTitleZh} A（参照）` : `Baseline ${splitTitleEn} A`}</span>
                  {baseLog && <span className="text-zinc-500 tabular-nums">{baseLog.date}</span>}
                </span>
                <select
                  value={baseLog?.id ?? ''}
                  onChange={(e) => {
                    triggerHaptic('tick');
                    setBaseId(e.target.value);
                  }}
                  className="input-glass w-full px-3 py-2.5 text-xs font-medium rounded-xl [&>option]:bg-zinc-950 [&>option]:text-white min-h-[44px]"
                >
                  {activeSplitLogs.map((log) => {
                    const t = analyzeWorkoutSession(log);
                    return (
                      <option key={log.id} value={log.id}>
                        {log.date} · {log.sessionTitle} ({log.topLoadKg}kg · {t.totalTonnageKg}kg吨位)
                      </option>
                    );
                  })}
                </select>
              </label>

              <motion.button
                type="button"
                {...TACTILE_BUTTON_MOTION}
                disabled={activeSplitLogs.length < 2}
                onClick={handleSwap}
                aria-label={isZh ? '互换对比训练' : 'Swap sessions'}
                className="btn-glass w-full md:w-11 h-11 rounded-xl flex items-center justify-center text-zinc-200 hover:text-white disabled:opacity-40"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </motion.button>

              <label className="space-y-1.5 min-w-0">
                <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-white flex items-center justify-between">
                  <span>{isZh ? `对比${splitTitleZh} B（目标）` : `Target ${splitTitleEn} B`}</span>
                  {targetLog && <span className="text-zinc-400 tabular-nums">{targetLog.date}</span>}
                </span>
                <select
                  value={targetLog?.id ?? ''}
                  onChange={(e) => {
                    triggerHaptic('tick');
                    setTargetId(e.target.value);
                  }}
                  className="input-glass w-full px-3 py-2.5 text-xs font-semibold rounded-xl border-white/25 [&>option]:bg-zinc-950 [&>option]:text-white min-h-[44px]"
                >
                  {activeSplitLogs.map((log) => {
                    const t = analyzeWorkoutSession(log);
                    return (
                      <option key={log.id} value={log.id}>
                        {log.date} · {log.sessionTitle} ({log.topLoadKg}kg · {t.totalTonnageKg}kg吨位)
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>
          </div>

          {/* 4-Column Smoked Obsidian KPI Diff Strip */}
          {comparison && (
            <div className="card-spotlight text-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-white/10">
              {/* 1. Peak Load & e1RM */}
              <div className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                  <span>
                    {activeSplit === 'upper'
                      ? isZh
                        ? '上肢主项负重'
                        : 'Upper Top Load'
                      : isZh
                        ? '下肢主项负重'
                        : 'Lower Top Load'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${
                      comparison.deltas.topLoadKg > 0
                        ? 'text-emerald-400'
                        : comparison.deltas.topLoadKg < 0
                          ? 'text-amber-300'
                          : 'text-zinc-400'
                    }`}
                  >
                    {comparison.deltas.topLoadKg > 0 && <TrendingUp className="w-3 h-3" />}
                    {comparison.deltas.topLoadKg < 0 && <TrendingDown className="w-3 h-3" />}
                    {formatSigned(
                      comparison.deltas.topLoadKg,
                      ' kg',
                      comparison.deltas.topLoadKg % 1 === 0 ? 0 : 1,
                    )}
                  </span>
                </div>
                <div className="font-mono text-xl sm:text-2xl font-bold tabular-nums">
                  <span className="text-zinc-400">{comparison.baseLog.topLoadKg}</span>
                  <span className="text-zinc-600 font-normal"> → </span>
                  <RollingNumber
                    value={comparison.targetLog.topLoadKg}
                    decimals={comparison.targetLog.topLoadKg % 1 === 0 ? 0 : 1}
                    suffix=" kg"
                    className="text-white"
                  />
                </div>
                <div className="text-xs font-mono text-zinc-400 tabular-nums">
                  {comparison.targetTelemetry.est1RmKg !== null ? (
                    <>
                      e1RM:{' '}
                      <span className="text-zinc-200 font-semibold">
                        {comparison.baseTelemetry.est1RmKg ?? '—'} →{' '}
                        {comparison.targetTelemetry.est1RmKg} kg
                      </span>
                      {comparison.deltas.est1RmKg !== null && comparison.deltas.est1RmKg !== 0 && (
                        <span
                          className={`ml-1.5 ${
                            comparison.deltas.est1RmKg > 0 ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          ({formatSigned(comparison.deltas.est1RmKg, '', 1)})
                        </span>
                      )}
                    </>
                  ) : (
                    <span>{isZh ? '无负重主项推算' : 'No weighted e1RM'}</span>
                  )}
                </div>
              </div>

              {/* 2. Total Session Tonnage */}
              <div className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                  <span>{isZh ? '同类日总吨位' : 'Split Total Tonnage'}</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      comparison.deltas.totalTonnageKg > 0
                        ? 'text-emerald-400'
                        : comparison.deltas.totalTonnageKg < 0
                          ? 'text-amber-300'
                          : 'text-zinc-400'
                    }`}
                  >
                    {formatSigned(comparison.deltas.totalTonnageKg, ' kg')}
                  </span>
                </div>
                <div className="font-mono text-xl sm:text-2xl font-bold tabular-nums">
                  <span className="text-zinc-400">
                    {comparison.baseTelemetry.totalTonnageKg}
                  </span>
                  <span className="text-zinc-600 font-normal"> → </span>
                  <RollingNumber
                    value={comparison.targetTelemetry.totalTonnageKg}
                    decimals={0}
                    suffix=" kg"
                    className="text-white"
                  />
                </div>
                <div className="text-xs font-mono text-zinc-400 tabular-nums">
                  {comparison.deltas.tonnagePct !== null
                    ? `${isZh ? '容量变化' : 'Vol Δ'} ${formatSigned(comparison.deltas.tonnagePct, '%', 1)}`
                    : isZh
                      ? `已采 ${comparison.targetTelemetry.drillCount} 项动作`
                      : `${comparison.targetTelemetry.drillCount} drills captured`}
                </div>
              </div>

              {/* 3. Sets & Duration */}
              <div className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                  <span>{isZh ? '完成组数 / 时长' : 'Sets / Duration'}</span>
                  <span className="font-semibold text-zinc-200 tabular-nums">
                    {formatSigned(comparison.deltas.completedSets, isZh ? ' 组' : ' sets')}
                  </span>
                </div>
                <div className="font-mono text-xl sm:text-2xl font-bold tabular-nums">
                  <span className="text-zinc-400">{comparison.baseLog.completedSets}</span>
                  <span className="text-zinc-600 font-normal"> → </span>
                  <RollingNumber
                    value={comparison.targetLog.completedSets}
                    decimals={0}
                    suffix={isZh ? ' 组' : ' sets'}
                    className="text-white"
                  />
                </div>
                <div className="text-xs font-mono text-zinc-400 tabular-nums">
                  {comparison.baseLog.durationMin}m → {comparison.targetLog.durationMin}m (
                  {formatSigned(comparison.deltas.durationMin, 'm')}) ·{' '}
                  {comparison.targetTelemetry.completionPct}%
                </div>
              </div>

              {/* 4. sRPE Load & Pain Gate */}
              <div className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                  <span>{isZh ? 'sRPE 负荷 / 痛感' : 'sRPE / Pain Gate'}</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      comparison.deltas.painScore < 0
                        ? 'text-emerald-400'
                        : comparison.deltas.painScore > 0
                          ? 'text-red-400'
                          : 'text-zinc-400'
                    }`}
                  >
                    {isZh ? '痛感 ' : 'Pain '}
                    {formatSigned(comparison.deltas.painScore)}
                  </span>
                </div>
                <div className="font-mono text-xl sm:text-2xl font-bold tabular-nums">
                  <span className="text-zinc-400">{comparison.baseTelemetry.sRpeLoad}</span>
                  <span className="text-zinc-600 font-normal"> → </span>
                  <RollingNumber
                    value={comparison.targetTelemetry.sRpeLoad}
                    decimals={0}
                    className="text-white"
                  />
                </div>
                <div className="text-xs font-mono text-zinc-400 tabular-nums">
                  RPE {comparison.baseLog.rpe} → {comparison.targetLog.rpe} ·{' '}
                  {isZh ? '痛感' : 'Pain'} {comparison.baseLog.painScore}→
                  {comparison.targetLog.painScore}/10
                  {velocityLabel(comparison.targetTelemetry.velocityTag)
                    ? ` · ${velocityLabel(comparison.targetTelemetry.velocityTag)}`
                    : ''}
                </div>
              </div>
            </div>
          )}

          {/* Drill-by-Drill Comparison Table (Tagged by 4 Pillars) */}
          {comparison && (
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Layers className="w-4 h-4 text-zinc-300" />
                  <span>
                    {isZh
                      ? `${splitTitleZh}逐动作明细对比（含四大专项归类）`
                      : `${splitTitleEn} Drill-by-Drill Diff (4-Pillar Tagged)`}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {comparison.baseLog.date} vs {comparison.targetLog.date}
                </span>
              </div>

              {comparison.drillRows.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/45">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="border-b border-white/10 text-[11px] font-mono text-zinc-400 bg-white/[0.02]">
                      <tr>
                        <th className="py-2.5 px-3.5 font-medium">{isZh ? '动作与专项归类' : 'Exercise & Pillar'}</th>
                        <th className="py-2.5 px-3 font-medium">
                          A ({comparison.baseLog.date.slice(5)})
                        </th>
                        <th className="py-2.5 px-3 font-medium text-white">
                          B ({comparison.targetLog.date.slice(5)})
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          {isZh ? '负重变化' : 'Load Δ'}
                        </th>
                        <th className="py-2.5 px-3.5 font-medium text-right">
                          {isZh ? '吨位变化' : 'Volume Δ'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.07] font-mono tabular-nums">
                      {comparison.drillRows.map((row) => {
                        const catMeta = DRILL_CATEGORY_META[row.category];
                        return (
                          <tr key={row.key} className="hover:bg-white/[0.025] transition-colors">
                            <td className="py-2.5 px-3.5 font-sans">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${catMeta.badgeCls}`}
                                >
                                  {isZh ? catMeta.zh : catMeta.en}
                                </span>
                                <span className="font-semibold text-zinc-100">{row.name}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-zinc-400">
                              {row.baseLoadKg !== null ? (
                                <div>
                                  <span className="text-zinc-200 font-semibold">
                                    {row.baseLoadKg > 0 ? `${row.baseLoadKg} kg` : isZh ? '自重' : 'BW'}
                                  </span>
                                  <span className="block text-[10px] text-zinc-500">
                                    {row.baseSetsReps}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-white">
                              {row.targetLoadKg !== null ? (
                                <div>
                                  <span className="font-bold">
                                    {row.targetLoadKg > 0 ? `${row.targetLoadKg} kg` : isZh ? '自重' : 'BW'}
                                  </span>
                                  <span className="block text-[10px] text-zinc-400">
                                    {row.targetSetsReps}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold">
                              {row.loadDeltaKg !== null ? (
                                <span
                                  className={
                                    row.loadDeltaKg > 0
                                      ? 'text-emerald-400'
                                      : row.loadDeltaKg < 0
                                        ? 'text-amber-300'
                                        : 'text-zinc-400'
                                  }
                                >
                                  {formatSigned(
                                    row.loadDeltaKg,
                                    ' kg',
                                    row.loadDeltaKg % 1 === 0 ? 0 : 1,
                                  )}
                                </span>
                              ) : (
                                <span className="text-[11px] font-sans text-zinc-500">
                                  {row.status === 'added'
                                    ? isZh
                                      ? '本次新增'
                                      : 'Added'
                                    : isZh
                                      ? '本次未练'
                                      : 'Omitted'}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-semibold">
                              {row.baseVolumeKg > 0 || row.targetVolumeKg > 0 ? (
                                <span
                                  className={
                                    row.volumeDeltaKg > 0
                                      ? 'text-emerald-400'
                                      : row.volumeDeltaKg < 0
                                        ? 'text-amber-300'
                                        : 'text-zinc-400'
                                  }
                                >
                                  {formatSigned(row.volumeDeltaKg, ' kg')}
                                </span>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-xl p-4 bg-black/40 border border-white/10 text-xs text-zinc-400">
                  {isZh
                    ? '所选记录暂无分动作明细。通过「健身房打卡」或新版「极速记录」打卡后，将自动展开逐动作对比表。'
                    : 'No drill-level breakdown yet. Log sessions via Gym Check-In or Quick Log for per-exercise diffs.'}
                </div>
              )}

              {(formatCleanNote(comparison.baseLog.notes) ||
                formatCleanNote(comparison.targetLog.notes)) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl p-3 bg-black/40 border border-white/[0.08] space-y-1">
                    <div className="font-mono text-[10px] text-zinc-500">
                      A · {comparison.baseLog.date} {isZh ? '体感备注' : 'Notes'}
                    </div>
                    <p className="text-zinc-300 leading-relaxed">
                      {formatCleanNote(comparison.baseLog.notes) || (isZh ? '无备注' : 'No note')}
                    </p>
                  </div>
                  <div className="rounded-xl p-3 bg-white/[0.03] border border-white/[0.14] space-y-1">
                    <div className="font-mono text-[10px] text-zinc-300">
                      B · {comparison.targetLog.date} {isZh ? '体感备注' : 'Notes'}
                    </div>
                    <p className="text-zinc-100 leading-relaxed">
                      {formatCleanNote(comparison.targetLog.notes) || (isZh ? '无备注' : 'No note')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Same-Split Recent 8 Sessions Interactive Trend Strip */}
          {recentStrip.length > 0 && (
            <div className="p-5 sm:p-6 space-y-3 bg-black/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <BarChart3 className="w-4 h-4 text-zinc-300" />
                  <span>
                    {isZh
                      ? `近 ${recentStrip.length} 次「${splitTitleZh}」趋势对比（点击任意柱体设为对比 B）`
                      : `Recent ${recentStrip.length} ${splitTitleEn}s (Tap any bar to load as Session B)`}
                  </span>
                </div>
                <div className="inline-flex p-0.5 rounded-lg bg-black/50 border border-white/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tick');
                      setStripMetric('tonnage');
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      stripMetric === 'tonnage'
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isZh ? '总吨位 kg' : 'Tonnage'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tick');
                      setStripMetric('load');
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      stripMetric === 'load'
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isZh ? '最高负重 kg' : 'Top Load'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                {recentStrip.map(({ log, telemetry }) => {
                  const val =
                    stripMetric === 'tonnage' ? telemetry.totalTonnageKg : log.topLoadKg;
                  const pct = Math.max(14, Math.round((val / maxStripValue) * 100));
                  const isTarget = log.id === targetLog?.id;
                  const isBase = log.id === baseLog?.id && !isTarget;

                  return (
                    <motion.button
                      key={log.id}
                      type="button"
                      {...TACTILE_BUTTON_MOTION}
                      onClick={() => {
                        triggerHaptic('tick');
                        if (log.id === baseLog?.id) {
                          handleSwap();
                        } else {
                          setTargetId(log.id);
                        }
                      }}
                      className={`rounded-xl p-2.5 border text-left flex flex-col justify-between gap-2 min-h-[112px] transition-colors ${
                        isTarget
                          ? 'bg-white/[0.11] border-white/40'
                          : isBase
                            ? 'bg-white/[0.05] border-zinc-400/35'
                            : 'bg-black/45 border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                        <span className={isTarget ? 'text-white font-bold' : 'text-zinc-400'}>
                          {log.date.slice(5)}
                        </span>
                        {(isTarget || isBase) && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              isTarget ? 'bg-white text-black' : 'bg-white/15 text-zinc-200'
                            }`}
                          >
                            {isTarget ? 'B' : 'A'}
                          </span>
                        )}
                      </div>

                      <div className="h-11 flex items-end">
                        <div
                          className={`w-full rounded-md transition-all ${
                            isTarget
                              ? 'bg-white shadow-[0_0_14px_rgba(255,255,255,0.3)]'
                              : isBase
                                ? 'bg-zinc-400/70'
                                : 'bg-white/25'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>

                      <div className="font-mono text-xs font-bold text-white tabular-nums truncate">
                        {val}
                        <span className="text-[10px] font-normal text-zinc-400"> kg</span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
