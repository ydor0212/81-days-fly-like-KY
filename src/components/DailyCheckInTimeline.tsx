import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Edit3,
  HeartPulse,
  Plus,
  Target,
} from 'lucide-react';
import {
  type Language,
  type MetricLog,
  type RecoveryLog,
  type ShootingLog,
  type WorkoutLog,
  formatIsoDate,
} from '../types';

interface DailyCheckInTimelineProps {
  language: Language;
  workoutLogs: WorkoutLog[];
  shootingLogs: ShootingLog[];
  metricLogs: MetricLog[];
  recoveryLogs: RecoveryLog[];
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  onEditWorkout: (log: WorkoutLog) => void;
  onBackfillGym: (isoDate: string) => void;
  onBackfillCourt: (isoDate: string) => void;
  onBackfillRecovery: (isoDate: string) => void;
}

type RangeDays = 7 | 14 | 30;

function parseIsoNoon(iso: string): Date {
  const dt = new Date(`${iso}T12:00:00`);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const dt = parseIsoNoon(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return formatIsoDate(dt);
}

function getWeekdayLabel(iso: string, isZh: boolean): string {
  const day = parseIsoNoon(iso).getDay();
  const zh = ['日', '一', '二', '三', '四', '五', '六'];
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return isZh ? zh[day] : en[day];
}

function getRelativeDayTag(iso: string, todayIso: string, isZh: boolean): string | null {
  if (iso === todayIso) return isZh ? '今天' : 'Today';
  if (iso === shiftIsoDate(todayIso, -1)) return isZh ? '昨天' : 'Yesterday';
  if (iso === shiftIsoDate(todayIso, -2)) return isZh ? '前天' : '2 days ago';
  return null;
}

function formatReadableDate(iso: string, isZh: boolean): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  if (isZh) return `${y}年${Number(m)}月${Number(d)}日 · 周${getWeekdayLabel(iso, true)}`;
  return `${getWeekdayLabel(iso, false)}, ${y}-${m}-${d}`;
}

function isCourtWorkout(w: WorkoutLog): boolean {
  return w.source === 'court' || w.sessionTitle.includes('[球场自主]');
}

function cleanDisplayNotes(notes: string): string {
  return notes
    .replace(/\[(?:e1RM|STR|PLYO|REHAB|CUSTOM)[^\]]*\]/g, '')
    .replace(/^[\s·]+/, '')
    .trim();
}

function extractE1RmTag(notes: string): string | null {
  const m = notes.match(/\[e1RM:([0-9.]+)\]/);
  return m ? m[1] : null;
}

export function DailyCheckInTimeline({
  language,
  workoutLogs,
  shootingLogs,
  metricLogs,
  recoveryLogs,
  selectedDate,
  onSelectDate,
  onEditWorkout,
  onBackfillGym,
  onBackfillCourt,
  onBackfillRecovery,
}: DailyCheckInTimelineProps) {
  const isZh = language === 'zh';
  const todayIso = formatIsoDate(new Date());

  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [windowEndIso, setWindowEndIso] = useState<string>(todayIso);

  // Index all 4 log collections by YYYY-MM-DD
  const dayMap = useMemo(() => {
    const map = new Map<
      string,
      {
        gym: WorkoutLog[];
        court: WorkoutLog[];
        shooting: ShootingLog[];
        metrics: MetricLog[];
        recovery: RecoveryLog[];
      }
    >();

    const ensure = (iso: string) => {
      const key = iso.slice(0, 10);
      let entry = map.get(key);
      if (!entry) {
        entry = { gym: [], court: [], shooting: [], metrics: [], recovery: [] };
        map.set(key, entry);
      }
      return entry;
    };

    workoutLogs.forEach((w) => {
      const bucket = ensure(w.date);
      if (isCourtWorkout(w)) {
        bucket.court.push(w);
      } else {
        bucket.gym.push(w);
      }
    });
    shootingLogs.forEach((s) => ensure(s.date).shooting.push(s));
    metricLogs.forEach((m) => ensure(m.date).metrics.push(m));
    recoveryLogs.forEach((r) => ensure(r.date).recovery.push(r));

    return map;
  }, [workoutLogs, shootingLogs, metricLogs, recoveryLogs]);

  // All recorded dates sorted newest -> oldest for 1-tap quick jumps
  const recordedDates = useMemo(() => {
    return Array.from(dayMap.keys()).sort((a, b) => (a < b ? 1 : -1));
  }, [dayMap]);

  // Ensure the visible window always spans [windowEndIso - (rangeDays - 1) .. windowEndIso]
  const effectiveEndIso = useMemo(() => {
    const startIso = shiftIsoDate(windowEndIso, -(rangeDays - 1));
    if (selectedDate < startIso) {
      return shiftIsoDate(selectedDate, rangeDays - 1);
    }
    if (selectedDate > windowEndIso) {
      return selectedDate;
    }
    return windowEndIso;
  }, [windowEndIso, rangeDays, selectedDate]);

  const visibleDays = useMemo(() => {
    const days: string[] = [];
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      days.push(shiftIsoDate(effectiveEndIso, -i));
    }
    return days;
  }, [effectiveEndIso, rangeDays]);

  // Aggregate telemetry for visible window
  const periodStats = useMemo(() => {
    let activeDays = 0;
    let gymSessions = 0;
    let courtSessions = 0;
    let recoveryCheckins = 0;
    let totalCompletedSets = 0;
    const painSamples: number[] = [];

    visibleDays.forEach((iso) => {
      const d = dayMap.get(iso);
      if (!d) return;
      const hasAny =
        d.gym.length > 0 ||
        d.court.length > 0 ||
        d.shooting.length > 0 ||
        d.metrics.length > 0 ||
        d.recovery.length > 0;
      if (hasAny) activeDays += 1;

      gymSessions += d.gym.length;
      courtSessions += d.court.length + (d.court.length === 0 && d.shooting.length > 0 ? 1 : 0);
      recoveryCheckins += d.recovery.length;

      d.gym.forEach((w) => {
        totalCompletedSets += w.completedSets;
        painSamples.push(w.painScore);
      });
      d.court.forEach((w) => {
        totalCompletedSets += w.completedSets;
        painSamples.push(w.painScore);
      });
      d.recovery.forEach((r) => {
        painSamples.push(r.injuryPain);
      });
    });

    const avgPain =
      painSamples.length > 0
        ? (painSamples.reduce((a, b) => a + b, 0) / painSamples.length).toFixed(1)
        : null;

    return {
      activeDays,
      gymSessions,
      courtSessions,
      recoveryCheckins,
      totalCompletedSets,
      avgPain,
    };
  }, [visibleDays, dayMap]);

  const handleShiftPeriod = (direction: -1 | 1) => {
    const nextEnd = shiftIsoDate(effectiveEndIso, direction * rangeDays);
    setWindowEndIso(nextEnd);
    const nextSelected = shiftIsoDate(selectedDate, direction * rangeDays);
    onSelectDate(nextSelected);
  };

  const handleJumpToday = () => {
    setWindowEndIso(todayIso);
    onSelectDate(todayIso);
  };

  const handleJumpToDate = (iso: string) => {
    if (!iso) return;
    onSelectDate(iso);
    const startIso = shiftIsoDate(effectiveEndIso, -(rangeDays - 1));
    if (iso < startIso || iso > effectiveEndIso) {
      // Center or align end cleanly toward today
      const candidateEnd = shiftIsoDate(iso, Math.floor(rangeDays / 3));
      setWindowEndIso(candidateEnd > todayIso ? todayIso : candidateEnd);
    }
  };

  const selectedBucket = dayMap.get(selectedDate) ?? {
    gym: [],
    court: [],
    shooting: [],
    metrics: [],
    recovery: [],
  };
  const selectedHasAny =
    selectedBucket.gym.length > 0 ||
    selectedBucket.court.length > 0 ||
    selectedBucket.shooting.length > 0 ||
    selectedBucket.metrics.length > 0 ||
    selectedBucket.recovery.length > 0;

  const selectedRelTag = getRelativeDayTag(selectedDate, todayIso, isZh);
  const startLabel = visibleDays[0]?.slice(5) ?? '';
  const endLabel = visibleDays[visibleDays.length - 1]?.slice(5) ?? '';

  return (
    <section className="card-lab rounded-2xl overflow-hidden">
      {/* Top Bar: Title + Range Switcher + Date Stepper */}
      <div className="p-5 sm:p-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-300 font-semibold">
            <Calendar className="w-3.5 h-3.5 text-white" aria-hidden="true" />
            <span>
              {isZh
                ? '每日打卡时间轴 · 像 Apple 健康一样点开任意一天'
                : 'Daily Check-In Timeline · Tap Any Day to Inspect'}
            </span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {isZh ? '训练日历与练后补录档案' : 'Training Timeline & Post-Session Logbook'}
          </h2>
          <p className="text-xs text-zinc-400">
            {isZh
              ? '训练时没空拿手机？练完或隔天随时点选对应日期补录，或点开历史任意一天查看并修改每个动作、负重与每组完成情况。'
              : 'No phone mid-workout? Select any day to backfill after training or reopen any logged session to edit sets and loads.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* 7D / 14D / 30D Range Switcher */}
          <div className="inline-flex items-center p-1 bg-white/[0.06] border border-white/10 rounded-xl">
            {([7, 14, 30] as const).map((days) => {
              const active = rangeDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`relative px-3 py-1.5 text-xs font-mono rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    active ? 'text-black font-semibold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="timelineRangePill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-0 bg-white rounded-lg shadow-[0_2px_10px_rgba(255,255,255,0.22)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">
                    {isZh ? `近 ${days} 天` : `${days}D`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Period Navigation */}
          <div className="inline-flex items-center border border-white/12 bg-white/[0.06] rounded-xl overflow-hidden">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              aria-label={isZh ? '上一周期' : 'Previous range'}
              onClick={() => handleShiftPeriod(-1)}
              className="min-w-[36px] min-h-[38px] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </motion.button>
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-2.5 min-h-[38px] text-xs font-mono text-zinc-200 hover:text-white hover:bg-white/[0.08] border-x border-white/10 whitespace-nowrap transition-colors"
            >
              {isZh ? '今天' : 'Today'}
            </button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              aria-label={isZh ? '下一周期' : 'Next range'}
              onClick={() => handleShiftPeriod(1)}
              className="min-w-[36px] min-h-[38px] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </motion.button>
          </div>

          {/* Direct Date Picker */}
          <input
            type="date"
            aria-label={isZh ? '跳转到指定日期' : 'Jump to date'}
            value={selectedDate}
            onChange={(e) => handleJumpToDate(e.target.value)}
            className="input-glass px-2.5 py-1.5 text-xs font-mono rounded-xl min-h-[38px]"
          />
        </div>
      </div>

      {/* Obsidian Spotlight Stage Chart (Apple Health Sleep / Activity Stages Inspired) */}
      <div className="card-spotlight text-white p-5 sm:p-6 space-y-5 border-b border-white/10">
        {/* Period Telemetry Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 pb-4 border-b border-white/10 font-mono tabular-nums">
          <div className="space-y-0.5">
            <div className="text-[11px] text-zinc-400">
              {isZh ? `区间活跃 (${startLabel} ~ ${endLabel})` : `Active (${startLabel}–${endLabel})`}
            </div>
            <div className="text-lg sm:text-xl font-bold text-white">
              {periodStats.activeDays}
              <span className="text-xs font-normal text-zinc-400">
                {' '}
                / {rangeDays} {isZh ? '天' : 'd'}
              </span>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] text-zinc-400">
              {isZh ? '累计完成有效组数' : 'Logged Sets'}
            </div>
            <div className="text-lg sm:text-xl font-bold text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.25)]">
              {periodStats.totalCompletedSets}
              <span className="text-xs font-normal text-zinc-400"> {isZh ? '组' : 'sets'}</span>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] text-zinc-400">
              {isZh ? '健身房 / 球场 / 恢复' : 'Gym / Court / Rehab'}
            </div>
            <div className="text-lg sm:text-xl font-bold text-white">
              <span className="text-white">{periodStats.gymSessions}</span>
              <span className="text-zinc-600"> / </span>
              <span className="text-sky-400">{periodStats.courtSessions}</span>
              <span className="text-zinc-600"> / </span>
              <span className="text-emerald-400">{periodStats.recoveryCheckins}</span>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] text-zinc-400">
              {isZh ? '区间平均腘绳肌痛感' : 'Avg Hamstring Pain'}
            </div>
            <div className="text-lg sm:text-xl font-bold text-white">
              {periodStats.avgPain !== null ? (
                <>
                  <span
                    className={
                      Number(periodStats.avgPain) >= 3
                        ? 'text-red-400'
                        : Number(periodStats.avgPain) >= 2
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }
                  >
                    {periodStats.avgPain}
                  </span>
                  <span className="text-xs font-normal text-zinc-400"> / 10</span>
                </>
              ) : (
                <span className="text-zinc-500">—</span>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Apple Health-Style Multi-Lane Stage Columns */}
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <div
            className="grid gap-1 sm:gap-1.5"
            style={{
              gridTemplateColumns: `repeat(${rangeDays}, minmax(${rangeDays === 30 ? '26px' : rangeDays === 14 ? '38px' : '54px'}, 1fr))`,
            }}
          >
            {visibleDays.map((iso) => {
              const bucket = dayMap.get(iso);
              const isSelected = iso === selectedDate;
              const isToday = iso === todayIso;

              const gymList = bucket?.gym ?? [];
              const courtList = bucket?.court ?? [];
              const shotList = bucket?.shooting ?? [];
              const recList = bucket?.recovery ?? [];
              const metList = bucket?.metrics ?? [];

              const gymSetsDone = gymList.reduce((s, w) => s + w.completedSets, 0);
              const gymSetsTotal = gymList.reduce((s, w) => s + Math.max(1, w.totalSets), 0);
              const gymRatio = gymList.length > 0 ? Math.max(0.28, Math.min(1, gymSetsDone / gymSetsTotal)) : 0;

              const hasCourt = courtList.length > 0 || shotList.length > 0;
              const latestRec = recList[0];
              const recColor =
                latestRec?.readinessStatus === 'deload'
                  ? 'bg-red-400'
                  : latestRec?.readinessStatus === 'caution'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';

              const dayNum = Number(iso.slice(8, 10));
              const showShortWeekday = rangeDays <= 14 || dayNum % 3 === 1 || isSelected || isToday;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => onSelectDate(iso)}
                  aria-label={`${iso} ${isZh ? '查看当日打卡明细' : 'Inspect daily check-in'}`}
                  aria-pressed={isSelected}
                  className="group relative flex flex-col items-center pt-2.5 pb-2 px-0.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 min-h-[152px] transition-colors"
                >
                  {/* Apple Health Active Column Highlight Band */}
                  {isSelected && (
                    <motion.div
                      layoutId="appleHealthDayBand"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white/[0.11] ring-1 ring-white/55"
                      aria-hidden="true"
                    />
                  )}
                  {!isSelected && (
                    <div
                      className="absolute inset-0 rounded-xl bg-transparent group-hover:bg-white/[0.045] transition-colors"
                      aria-hidden="true"
                    />
                  )}

                  {/* Top Metric Test Marker */}
                  <div className="relative z-10 h-3 flex items-center justify-center mb-1.5">
                    {metList.length > 0 ? (
                      <span
                        title={isZh ? `摸高测试 ${metList[0].touchHeightCm} cm` : `Test ${metList[0].touchHeightCm} cm`}
                        className="w-2 h-2 rotate-45 bg-white shadow-[0_0_8px_rgba(255,255,255,0.75)]"
                      />
                    ) : (
                      <span className="w-1 h-1 rounded-full bg-white/15" />
                    )}
                  </div>

                  {/* 3 Stacked Stage Lanes: Gym / Court / Recovery */}
                  <div className="relative z-10 w-full flex-1 flex flex-col justify-between gap-1.5 px-1 py-1 border-y border-white/10">
                    {/* Lane 1: Gym Strength/Plyo */}
                    <div className="h-9 w-full flex items-end justify-center">
                      {gymList.length > 0 ? (
                        <div
                          style={{ height: `${Math.round(gymRatio * 100)}%` }}
                          className={`w-full max-w-[18px] rounded-md transition-all ${
                            isSelected
                              ? 'bg-gradient-to-t from-zinc-300 to-white shadow-[0_0_12px_rgba(255,255,255,0.4)]'
                              : 'bg-white/80 group-hover:bg-white'
                          }`}
                        />
                      ) : (
                        <div className="w-full max-w-[14px] h-1 rounded-full bg-white/10" />
                      )}
                    </div>

                    {/* Lane 2: Basketball Court / 6-Zone Shots */}
                    <div className="h-5 w-full flex items-center justify-center">
                      {hasCourt ? (
                        <div
                          className={`w-full max-w-[18px] h-3.5 rounded-md ${
                            isSelected
                              ? 'bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.45)]'
                              : 'bg-sky-400/80 group-hover:bg-sky-300'
                          }`}
                        />
                      ) : (
                        <div className="w-full max-w-[14px] h-1 rounded-full bg-white/10" />
                      )}
                    </div>

                    {/* Lane 3: Recovery & Pain Gate */}
                    <div className="h-4 w-full flex items-center justify-center">
                      {latestRec ? (
                        <div className={`w-full max-w-[18px] h-2.5 rounded-full ${recColor}`} />
                      ) : (
                        <div className="w-full max-w-[14px] h-1 rounded-full bg-white/10" />
                      )}
                    </div>
                  </div>

                  {/* X-Axis Day Label */}
                  <div className="relative z-10 mt-2 text-center font-mono tabular-nums leading-tight">
                    <div
                      className={`text-[10px] ${
                        isSelected
                          ? 'text-white font-semibold'
                          : isToday
                          ? 'text-zinc-200 font-semibold'
                          : 'text-zinc-500'
                      }`}
                    >
                      {showShortWeekday ? getWeekdayLabel(iso, isZh) : '·'}
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        isSelected
                          ? 'text-white font-bold'
                          : isToday
                          ? 'text-zinc-200 font-semibold'
                          : 'text-zinc-500'
                      }`}
                    >
                      {dayNum}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend + Quick Jump to Recorded Dates */}
        <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-zinc-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-white" aria-hidden="true" />
              <span>{isZh ? '健身房力量/爆发' : 'Gym'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" aria-hidden="true" />
              <span>{isZh ? '球场/投篮' : 'Court'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>{isZh ? '恢复门控' : 'Recovery'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rotate-45 bg-white" aria-hidden="true" />
              <span>{isZh ? '摸高测试' : 'Jump Test'}</span>
            </span>
          </div>

          {recordedDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-zinc-400">{isZh ? '已打卡日：' : 'Logged:'}</span>
              {recordedDates.slice(0, 7).map((iso) => {
                const active = iso === selectedDate;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => handleJumpToDate(iso)}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-black font-semibold'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.14] hover:text-white'
                    }`}
                  >
                    {iso.slice(5)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Selected Day Drill-Down Inspector */}
      <div className="p-5 sm:p-6 bg-black/35">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selectedDate}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5"
          >
            {/* Day Inspector Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                  <span className="text-white font-semibold">
                    {formatReadableDate(selectedDate, isZh)}
                  </span>
                  {selectedRelTag && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-200 font-semibold">{selectedRelTag}</span>
                    </>
                  )}
                </div>
                <div className="text-xs text-zinc-400">
                  {selectedHasAny
                    ? isZh
                      ? `当日共记录 ${selectedBucket.gym.length} 节健身房 · ${selectedBucket.court.length} 节球场 · ${selectedBucket.shooting.length} 次投篮 · ${selectedBucket.recovery.length} 次恢复`
                      : `${selectedBucket.gym.length} gym · ${selectedBucket.court.length} court · ${selectedBucket.shooting.length} shooting · ${selectedBucket.recovery.length} recovery`
                    : isZh
                    ? '这一天暂无训练或恢复打卡记录'
                    : 'No training or recovery logged on this date'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => onBackfillGym(selectedDate)}
                  className="btn-shimmer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isZh ? '补录健身房' : 'Log Gym'}</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => onBackfillCourt(selectedDate)}
                  className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  <Target className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>{isZh ? '补录球场' : 'Log Court'}</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => onBackfillRecovery(selectedDate)}
                  className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                >
                  <HeartPulse className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>{isZh ? '补录恢复' : 'Log Rehab'}</span>
                </motion.button>
              </div>
            </div>

            {!selectedHasAny ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-6 sm:p-8 text-center space-y-4">
                <div className="space-y-1 max-w-md mx-auto">
                  <div className="text-sm font-semibold text-white">
                    {isZh
                      ? `${selectedDate} 还没有训练记录`
                      : `Nothing logged for ${selectedDate} yet`}
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {isZh
                      ? '练完回宿舍或隔天想起再补录也没关系：点下方按钮即可直接把日期锁定为这一天，勾选你练过的动作、负重与痛感。'
                      : 'Log after training or days later—tap below to open this exact date pre-selected and check off every exercise and load.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onBackfillGym(selectedDate)}
                    className="btn-shimmer inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl min-h-[42px] whitespace-nowrap transition-colors"
                  >
                    <Dumbbell className="w-3.5 h-3.5 text-black" aria-hidden="true" />
                    <span>{isZh ? `补录 ${selectedDate.slice(5)} 健身房训练` : `Backfill Gym (${selectedDate.slice(5)})`}</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onBackfillCourt(selectedDate)}
                    className="btn-glass inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:text-white rounded-xl min-h-[42px] whitespace-nowrap"
                  >
                    <Target className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>{isZh ? '补录篮球自主练' : 'Backfill Court'}</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onBackfillRecovery(selectedDate)}
                    className="btn-glass inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:text-white rounded-xl min-h-[42px] whitespace-nowrap"
                  >
                    <HeartPulse className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>{isZh ? '补录恢复与痛感' : 'Backfill Recovery'}</span>
                  </motion.button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Gym & Court Workout Cards with Full Per-Exercise Drill Breakdown */}
                {[...selectedBucket.gym, ...selectedBucket.court].map((w) => {
                  const court = isCourtWorkout(w);
                  const pct = w.totalSets > 0 ? Math.round((w.completedSets / w.totalSets) * 100) : 0;
                  const cleanNotes = cleanDisplayNotes(w.notes);
                  const e1Rm = extractE1RmTag(w.notes);

                  return (
                    <div
                      key={w.id}
                      className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden"
                    >
                      <div className="p-4 sm:p-5 bg-white/[0.035] border-b border-white/10 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                            <span
                              className={`font-semibold ${
                                court ? 'text-sky-400' : 'text-white'
                              }`}
                            >
                              {court
                                ? isZh
                                  ? '篮球自主练'
                                  : 'Court Session'
                                : isZh
                                ? '健身房力量 / 爆发'
                                : 'Gym Session'}
                            </span>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="text-zinc-300 tabular-nums">
                              {w.completedSets}/{w.totalSets} {isZh ? '组' : 'sets'} ({pct}%)
                            </span>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="text-zinc-300 tabular-nums">{w.durationMin} min</span>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="text-zinc-300 tabular-nums">RPE {w.rpe}</span>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span
                              className={`tabular-nums font-semibold ${
                                w.painScore >= 3
                                  ? 'text-red-400'
                                  : w.painScore >= 2
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {isZh ? `痛感 ${w.painScore}/10` : `Pain ${w.painScore}/10`}
                            </span>
                            {w.topLoadKg > 0 && (
                              <>
                                <span className="text-zinc-600" aria-hidden="true">·</span>
                                <span className="text-white font-semibold tabular-nums">
                                  {isZh ? `顶组 ${w.topLoadKg} kg` : `Top ${w.topLoadKg} kg`}
                                </span>
                              </>
                            )}
                            {e1Rm && (
                              <>
                                <span className="text-zinc-600" aria-hidden="true">·</span>
                                <span className="text-white font-semibold tabular-nums">
                                  e1RM ≈ {e1Rm} kg
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-white">
                            {w.sessionTitle}
                          </h3>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          onClick={() => onEditWorkout(w)}
                          className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-100 hover:text-white rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isZh ? '打开并补充 / 修改' : 'Open & Edit Day'}</span>
                        </motion.button>
                      </div>

                      {/* Exact Per-Exercise Training Details */}
                      {w.drills && w.drills.length > 0 ? (
                        <div className="divide-y divide-white/8">
                          {w.drills.map((drill, dIdx) => {
                            const doneAll =
                              drill.totalSets > 0 && drill.completedSets >= drill.totalSets;
                            return (
                              <div
                                key={`${drill.drillId}_${dIdx}`}
                                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-zinc-500 tabular-nums">
                                      {String(dIdx + 1).padStart(2, '0')}
                                    </span>
                                    <span className="font-semibold text-white">
                                      {drill.name}
                                    </span>
                                    {drill.sectionLabel && (
                                      <span className="text-[11px] font-mono text-zinc-400">
                                        {drill.sectionLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-[11px] text-zinc-400 tabular-nums pl-6">
                                    {drill.loadKg > 0 ? `${drill.loadKg} kg` : isZh ? '自重 / 球场' : 'BW / Court'}
                                    {drill.reps ? ` × ${drill.reps}` : ''} · {drill.completedSets}/{drill.totalSets}{' '}
                                    {isZh ? '组' : 'sets'}
                                    {doneAll && (
                                      <span className="ml-2 text-emerald-400 font-semibold">
                                        {isZh ? '已完成' : 'Done'}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Visual Per-Set Segment Pills */}
                                <div className="flex flex-wrap items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                                  {drill.setStates.map((done, sIdx) => (
                                    <span
                                      key={sIdx}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-mono text-[11px] tabular-nums ${
                                        done
                                          ? 'bg-white text-black font-semibold'
                                          : 'bg-white/[0.05] text-zinc-500 border border-white/10'
                                      }`}
                                    >
                                      {done && (
                                        <Check
                                          className="w-3 h-3 text-emerald-600 stroke-[2.6]"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span>{`S${sIdx + 1}`}</span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="px-4 sm:px-5 py-3 text-xs text-zinc-400 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {isZh
                              ? '此条记录尚未保存逐动作明细，点右上角“打开并补充 / 修改”可补录具体动作与负重。'
                              : 'No per-exercise breakdown saved yet. Click "Open & Edit Day" to add drill details.'}
                          </span>
                        </div>
                      )}

                      {cleanNotes && (
                        <div className="px-4 sm:px-5 py-3 bg-black/30 border-t border-white/8 text-xs text-zinc-400 leading-relaxed">
                          <span className="font-semibold text-zinc-200">
                            {isZh ? '训练备注：' : 'Notes: '}
                          </span>
                          {cleanNotes}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* 6-Zone Shooting Breakdown */}
                {selectedBucket.shooting.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="text-xs font-mono text-sky-400 font-semibold">
                          {isZh ? '6 区半场投篮效率' : '6-Zone Shooting'}
                        </div>
                        <div className="text-sm font-bold text-white">{s.drillName}</div>
                      </div>
                      <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                        <span className="text-zinc-300">
                          {s.totalMade}/{s.totalAtt}
                        </span>
                        <span className="text-zinc-200 font-semibold">
                          FG {s.fgPct.toFixed(1)}%
                        </span>
                        <span className="text-white font-bold">
                          eFG {s.efgPct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px] font-mono tabular-nums">
                      {[
                        { label: isZh ? '左底角' : 'L-Cor', m: s.leftCornerMade, a: s.leftCornerAtt },
                        { label: isZh ? '左翼' : 'L-Wng', m: s.leftWingMade, a: s.leftWingAtt },
                        { label: isZh ? '弧顶' : 'Top', m: s.topKeyMade, a: s.topKeyAtt },
                        { label: isZh ? '右翼' : 'R-Wng', m: s.rightWingMade, a: s.rightWingAtt },
                        { label: isZh ? '右底角' : 'R-Cor', m: s.rightCornerMade, a: s.rightCornerAtt },
                        { label: isZh ? '篮下' : 'Paint', m: s.paintContactMade, a: s.paintContactAtt },
                      ].map((z) => (
                        <div
                          key={z.label}
                          className="px-2.5 py-2 rounded-xl bg-black/45 border border-white/10 text-center"
                        >
                          <div className="text-zinc-400">{z.label}</div>
                          <div className="font-semibold text-white mt-0.5">
                            {z.m}/{z.a}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {/* Recovery & Metric Summary Grid */}
                {(selectedBucket.recovery.length > 0 || selectedBucket.metrics.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {selectedBucket.recovery.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-emerald-400 inline-flex items-center gap-1.5">
                            <HeartPulse className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isZh ? '恢复与疼痛门控' : 'Recovery & Pain Gate'}</span>
                          </span>
                          <span
                            className={`font-mono font-semibold ${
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
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums pt-1">
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '腘绳肌痛' : 'Pain'}</div>
                            <div className="font-bold text-white">{r.injuryPain}/10</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '次日晨僵' : 'Stiff'}</div>
                            <div className="font-bold text-white">{r.morningStiffness}/10</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '睡眠' : 'Sleep'}</div>
                            <div className="font-bold text-white">{r.sleepHours} h</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '蛋白质' : 'Protein'}</div>
                            <div className="font-bold text-white">{r.proteinGrams} g</div>
                          </div>
                        </div>
                      </div>
                    ))}

                    {selectedBucket.metrics.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-white inline-flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                            <span>{isZh ? '摸高与体能实测' : 'Jump & Biometric Test'}</span>
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {m.touchHeightCm} cm
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums pt-1">
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '体重' : 'Weight'}</div>
                            <div className="font-bold text-white">{m.bodyWeightKg.toFixed(1)} kg</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '深蹲 1RM' : 'Squat 1RM'}</div>
                            <div className="font-bold text-white">{m.squatEst1RmKg} kg</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-zinc-400">{isZh ? '引体' : 'Pull-Ups'}</div>
                            <div className="font-bold text-white">{m.pullUpReps}</div>
                          </div>
                        </div>
                        {m.notes && <p className="text-[11px] text-zinc-400 leading-relaxed">{m.notes}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
