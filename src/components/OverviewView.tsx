import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Dumbbell,
  Flame,
  Play,
  ShieldCheck,
  Target,
} from 'lucide-react';
import {
  type AthleteProfile,
  type CustomGymPlanMap,
  type GymDayKey,
  type MetricLog,
  type PhaseNumber,
  type RecoveryLog,
  type ShootingLog,
  type WorkoutLog,
} from '../types';
import {
  COURT_MODULES,
  GYM_PHASES,
  RED_LINES,
  TUESDAY_WAVE_SQUATS,
  getDaysUntilTarget,
} from '../data/programData';
import { computeScientificPerformanceModel } from '../utils/performanceModel';
import { ImageWithFallback } from './ImageWithFallback';
import { RollingNumber } from './RollingNumber';
import { type SpatialSheetMode } from './SpatialQuickLogDrawer';
import {
  SPRING_SHEET,
  TACTILE_BUTTON_MOTION,
  TACTILE_CARD_MOTION,
} from '../utils/spatialMotion';
import { triggerHaptic } from '../utils/haptics';

interface OverviewViewProps {
  profile: AthleteProfile;
  selectedPhase: PhaseNumber;
  workoutLogs: WorkoutLog[];
  shootingLogs: ShootingLog[];
  metricLogs: MetricLog[];
  recoveryLogs: RecoveryLog[];
  customGymPlans: CustomGymPlanMap;
  activeMorphCardId?: string | null;
  onStartGymSession: (phase: PhaseNumber, day: GymDayKey, waveIndex?: number) => void;
  onOpenGymPlan: (phase: PhaseNumber, day?: GymDayKey, waveIndex?: number) => void;
  onOpenCourtHub: () => void;
  onOpenProgress: () => void;
  onOpenQuickDrawer: (mode: SpatialSheetMode, originCardId?: string) => void;
}

const HERO_RIM_IMG = '/src/assets/images/hero_dunk_rim_1796886837067.jpg';
const GYM_IMG = '/src/assets/images/pillar_strength_squat_1796886857194.jpg';
const COURT_IMG = '/src/assets/images/pillar_court_shooting_1796886840481.jpg';

export function OverviewView({
  profile,
  selectedPhase,
  workoutLogs,
  shootingLogs,
  metricLogs,
  recoveryLogs,
  customGymPlans,
  activeMorphCardId,
  onStartGymSession,
  onOpenGymPlan,
  onOpenCourtHub,
  onOpenProgress,
  onOpenQuickDrawer,
}: OverviewViewProps) {
  const isZh = profile.language === 'zh';
  const latestMetric = metricLogs[0];
  const latestRecovery = recoveryLogs[0];
  const latestShooting = shootingLogs[0];

  const projection = computeScientificPerformanceModel(
    profile,
    workoutLogs,
    metricLogs,
    recoveryLogs,
    customGymPlans,
  );

  const currentWeight = projection.currentWeightKg;
  const currentTouch = latestMetric?.touchHeightCm ?? Math.round(projection.currentMaxTouchCm);
  const currentSquat1Rm = projection.currentEst1RmKg;
  const relativeSquat = projection.currentRelativeStrength.toFixed(2);
  const daysLeft = getDaysUntilTarget('2026-12-10');

  const gymLogCount = workoutLogs.filter((w) => !w.sessionTitle.includes('[球场自主]')).length;
  const courtLogCount = workoutLogs.filter((w) => w.sessionTitle.includes('[球场自主]')).length;

  const activePhase = GYM_PHASES.find((p) => p.phaseNumber === selectedPhase) ?? GYM_PHASES[0];
  const nextWaveStep = TUESDAY_WAVE_SQUATS[1]; // Session #2: Next Tue 12.15 105 kg 4x4

  const readinessText =
    latestRecovery?.readinessStatus === 'deload'
      ? isZh
        ? '保护减量'
        : 'Deload'
      : latestRecovery?.readinessStatus === 'caution'
      ? isZh
        ? '谨慎监控'
        : 'Caution'
      : isZh
      ? '状态良好'
      : 'Ready';

  const readinessColor =
    latestRecovery?.readinessStatus === 'deload'
      ? 'text-red-400'
      : latestRecovery?.readinessStatus === 'caution'
      ? 'text-amber-400'
      : 'text-emerald-400';

  return (
    <div className="space-y-8">
      {/* Hero Split — Balanced 2-col items-stretch */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 card-lab rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400 tabular-nums">
              <span className="text-white font-semibold">2026.12.10 – 2027.02.15</span>
              <span className="text-white/20" aria-hidden="true">·</span>
              <span>{isZh ? `冲刺倒计时 ${daysLeft} 天` : `${daysLeft} Days to Target`}</span>
              <span className="text-white/20" aria-hidden="true">·</span>
              <span>{isZh ? '健身房与球场严格分离' : 'Gym & Court Separated'}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.08]">
              {isZh
                ? '80 kg 对抗与 325 cm 摸高双轨训练总控台'
                : '80 kg Physicality & 325 cm Touch Dual-Track Hub'}
            </h1>

            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl">
              {isZh
                ? '针对 181 cm / 77 kg 与腘绳肌拉伤恢复期专属重构：1 月 20 日前不安排一天两练。健身房按每周四练推进波浪深蹲与离心康复，篮球训练独立在「篮球自主练」模块按空档随练随打。'
                : 'Built for 181 cm / 77 kg hamstring return-to-dunk with zero two-a-days before Jan 20. Pure 4-day gym periodization separated from on-demand basketball court modules.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => onOpenQuickDrawer('squat')}
              className="btn-shimmer inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap shrink-0 min-h-[46px] shadow-[0_12px_32px_rgba(255,255,255,0.18)]"
            >
              <Dumbbell className="w-4 h-4" aria-hidden="true" />
              <span>{isZh ? '极速记深蹲 · 105 kg 4×4' : 'Quick Log Squat · 105 kg'}</span>
            </motion.button>

            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => onStartGymSession(1, 'sat', 2)}
              className="btn-glass inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[46px]"
            >
              <Play className="w-4 h-4 fill-current text-zinc-200" aria-hidden="true" />
              <span>{isZh ? '本周六进房：Askling 离心' : 'Sat Gym: Askling Rehab'}</span>
            </motion.button>

            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={onOpenCourtHub}
              className="btn-glass inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-zinc-300 hover:text-white rounded-xl whitespace-nowrap shrink-0 min-h-[46px]"
            >
              <Target className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span>{isZh ? '有空去球场自主练' : 'Open Court Hub'}</span>
            </motion.button>
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-white/15 shadow-[0_20px_50px_-18px_rgba(0,0,0,0.95)] min-h-[260px] lg:min-h-0">
          <ImageWithFallback
            src={HERO_RIM_IMG}
            alt={isZh ? '标准 3.05 米篮筐扣篮冲刺目标视角' : 'Regulation 3.05m rim dunk target visual'}
            fallbackTitle="325 cm · 80 kg"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15 flex flex-col justify-end p-6 text-white">
            <div className="text-xs font-mono text-zinc-300 font-semibold tabular-nums uppercase tracking-[0.08em]">
              {isZh ? '2027.02.15 验收基准' : 'Feb 15, 2027 Peak Benchmark'}
            </div>
            <div className="font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums mt-0.5 text-white">
              325 cm · 80 kg
            </div>
            <div className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
              {isZh
                ? '超 305 cm 篮筐 20 cm · 历史 70 kg 峰值 315 cm → 增重对抗同步弹跳突破'
                : '+20 cm over 305 cm rim · Surpassing prior 315 cm @ 70 kg peak'}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Interactive Spatial Telemetry Strip — Zero-Friction Shared-Element Morph */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Specular Spotlight Card for Primary Goal: Max Touch & Approach Vert */}
        <motion.button
          type="button"
          layoutId={
            activeMorphCardId === 'kpi-touch'
              ? undefined
              : 'spatial-kpi-morph-kpi-touch'
          }
          {...TACTILE_CARD_MOTION}
          transition={{ layout: SPRING_SHEET, ...TACTILE_CARD_MOTION.transition }}
          onClick={() => {
            triggerHaptic('tick');
            onOpenQuickDrawer('metric', 'kpi-touch');
          }}
          className="card-spotlight rounded-2xl p-5 text-left text-white space-y-2.5 flex flex-col justify-between group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-mono text-zinc-400">
              {isZh ? '极限摸高（当前 → 预期）' : 'Max Touch (Now → Peak)'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors shrink-0" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl sm:text-[32px] font-black tracking-tight text-zinc-300 tabular-nums leading-none">
            <RollingNumber value={currentTouch} decimals={0} />
            <span className="text-zinc-500 font-normal text-base"> → </span>
            <RollingNumber
              value={projection.projectedMaxTouchCm}
              decimals={1}
              className="text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.32)]"
            />
            <span className="text-sm font-semibold text-zinc-400 ml-1">cm</span>
          </div>
          <div className="text-xs text-zinc-400 font-mono tabular-nums pt-2.5 border-t border-white/10 w-full flex items-center justify-between gap-2">
            <span>
              {isZh ? '助跑 ' : 'App. '}
              <RollingNumber
                value={projection.projectedApproachVertCm}
                decimals={1}
                suffix=" cm"
                className="text-white font-semibold"
              />
            </span>
            <span className="text-zinc-300 group-hover:text-white font-sans font-medium">
              {isZh ? '点此快记' : 'Quick log'}
            </span>
          </div>
        </motion.button>

        <motion.button
          type="button"
          layoutId={
            activeMorphCardId === 'kpi-squat'
              ? undefined
              : 'spatial-kpi-morph-kpi-squat'
          }
          {...TACTILE_CARD_MOTION}
          transition={{ layout: SPRING_SHEET, ...TACTILE_CARD_MOTION.transition }}
          onClick={() => {
            triggerHaptic('tick');
            onOpenQuickDrawer('squat', 'kpi-squat');
          }}
          className="card-lab card-lab-hover rounded-2xl p-5 text-left space-y-2.5 flex flex-col justify-between group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-mono text-zinc-400">
              {isZh ? '深蹲 1RM（当前 → 预期）' : 'Squat 1RM (Now → Peak)'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors shrink-0" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl sm:text-[32px] font-black tracking-tight text-zinc-300 tabular-nums leading-none">
            <RollingNumber value={currentSquat1Rm} decimals={1} />
            <span className="text-zinc-500 font-normal text-base"> → </span>
            <RollingNumber
              value={projection.projected1RmKg}
              decimals={1}
              className="text-white"
            />
            <span className="text-sm font-semibold text-zinc-400 ml-1">kg</span>
          </div>
          <div className="text-xs text-zinc-400 font-mono tabular-nums pt-2.5 border-t border-white/10 w-full flex items-center justify-between gap-2">
            <span>{relativeSquat}× → {projection.projectedRelativeStrength}× BW</span>
            <span className="text-zinc-300 group-hover:text-white font-sans font-medium">
              {isZh ? '记深蹲' : 'Log squat'}
            </span>
          </div>
        </motion.button>

        <motion.button
          type="button"
          layoutId={
            activeMorphCardId === 'kpi-weight'
              ? undefined
              : 'spatial-kpi-morph-kpi-weight'
          }
          {...TACTILE_CARD_MOTION}
          transition={{ layout: SPRING_SHEET, ...TACTILE_CARD_MOTION.transition }}
          onClick={() => {
            triggerHaptic('tick');
            onOpenQuickDrawer('metric', 'kpi-weight');
          }}
          className="card-lab card-lab-hover rounded-2xl p-5 text-left space-y-2.5 flex flex-col justify-between group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-mono text-zinc-400">
              {isZh ? '体重对抗推进' : 'Bodyweight Progress'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors shrink-0" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl sm:text-[32px] font-black tracking-tight text-white tabular-nums leading-none">
            <RollingNumber value={currentWeight} decimals={1} />
            <span className="text-sm font-semibold text-zinc-500"> / {profile.targetWeightKg} kg</span>
          </div>
          <div className="text-xs text-zinc-400 font-mono tabular-nums pt-2.5 border-t border-white/10 w-full flex items-center justify-between gap-2">
            <span>{isZh ? '蛋白 160–180g' : '160–180g PRO'}</span>
            <span className="text-zinc-300 group-hover:text-white font-sans font-medium">
              {isZh ? '更新体重' : 'Log mass'}
            </span>
          </div>
        </motion.button>

        <motion.button
          type="button"
          layoutId={
            activeMorphCardId === 'kpi-recovery'
              ? undefined
              : 'spatial-kpi-morph-kpi-recovery'
          }
          {...TACTILE_CARD_MOTION}
          transition={{ layout: SPRING_SHEET, ...TACTILE_CARD_MOTION.transition }}
          onClick={() => {
            triggerHaptic('tick');
            onOpenQuickDrawer('recovery', 'kpi-recovery');
          }}
          className="card-lab card-lab-hover rounded-2xl p-5 text-left space-y-2.5 flex flex-col justify-between group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-mono text-zinc-400">
              {isZh ? '腘绳肌门控 / 冲刺上限' : 'Hamstring Gate / Sprint Cap'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors shrink-0" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl sm:text-[32px] font-black tracking-tight text-white tabular-nums leading-none flex items-baseline gap-2">
            <RollingNumber value={profile.sprintCapPct} decimals={0} suffix="%" />
            <span className={`text-sm font-sans font-semibold ${readinessColor}`}>
              {readinessText}
            </span>
          </div>
          <div className="text-xs text-zinc-400 font-mono tabular-nums pt-2.5 border-t border-white/10 w-full flex items-center justify-between gap-2">
            <span>
              {isZh
                ? `房 ${gymLogCount} · 球 ${courtLogCount}`
                : `Gym ${gymLogCount} · Court ${courtLogCount}`}
            </span>
            <span className="text-zinc-300 group-hover:text-white font-sans font-medium">
              {isZh ? '报痛感' : 'Pain gate'}
            </span>
          </div>
        </motion.button>
      </section>

      {/* Dual-Track Separation Cards: Track 1 (Pure Gym) vs Track 2 (Standalone Court Hub) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Track 1: Pure Gym */}
        <article className="card-lab card-lab-hover rounded-2xl overflow-hidden flex flex-col justify-between">
          <div>
            <div className="relative h-44 overflow-hidden border-b border-white/10">
              <ImageWithFallback
                src={GYM_IMG}
                alt={isZh ? '纯健身房力量与波浪深蹲训练区' : 'Pure gym wave squat and strength training'}
                fallbackTitle={isZh ? '纯健身房 · 每周四练' : 'Pure Gym · 4 Days/Wk'}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent flex items-end p-5">
                <div className="text-white">
                  <div className="text-xs font-mono text-zinc-300 font-semibold">
                    {isZh ? '轨道一 · 纯健身房（周一 / 周二 / 周四 / 周六）' : 'Track 1 · Pure Gym (Mon / Tue / Thu / Sat)'}
                  </div>
                  <h2 className="font-display text-2xl font-bold mt-0.5 text-white">
                    {isZh ? '三阶段四练健身房周期 + IMG_6581 波浪深蹲' : '3-Phase 4-Day Gym Cycle + Wave Squats'}
                  </h2>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-zinc-400 leading-relaxed">
                {activePhase.goal[profile.language]}
              </p>

              <div className="divide-y divide-white/10 border-t border-b border-white/10 text-xs">
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-white">
                      {isZh ? '本周六 12.12（立即执行）' : 'This Sat Dec 12 (Next Up)'}
                    </div>
                    <div className="text-zinc-400">
                      {isZh ? 'Askling 腘绳肌离心康复 + 上肢小肌群（零疲劳护肩）' : 'Askling Hamstring Eccentric + Upper Small Muscles'}
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    {...TACTILE_BUTTON_MOTION}
                    onClick={() => onStartGymSession(1, 'sat', 2)}
                    className="px-3.5 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap shrink-0 min-h-[38px] transition-colors"
                  >
                    {isZh ? '去打卡' : 'Start'}
                  </motion.button>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-white flex flex-wrap items-center gap-1.5">
                      <span>{isZh ? `下周二 12.15（波浪 #${nextWaveStep.sessionIndex}）` : `Next Tue Dec 15 (Wave #${nextWaveStep.sessionIndex})`}</span>
                      <span className="font-mono text-zinc-200">{nextWaveStep.prescription}</span>
                    </div>
                    <div className="text-zinc-400">
                      {isZh ? 'IMG_6592 四步热身递增 + 2s下放/不弹震/留1-3余力 + 5s慢离心辅助' : 'IMG_6592 4-step protocol + 1–3 RIR + 5s eccentric accessories'}
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    {...TACTILE_BUTTON_MOTION}
                    onClick={() => onOpenQuickDrawer('squat')}
                    className="btn-glass px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[38px]"
                  >
                    {isZh ? '快记深蹲' : 'Quick Log'}
                  </motion.button>
                </div>
              </div>
            </div>
          </div>

          <div className="px-6 pb-6 flex items-center justify-between gap-3">
            <span className="text-xs font-mono text-zinc-500">
              {isZh ? '阶段三周四解锁 IMG_6593 法国反差 PAP' : 'Phase 3 Thu unlocks French Contrast PAP'}
            </span>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onOpenGymPlan(selectedPhase, 'tue', 2)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isZh ? '查看 3 阶段完整总表' : 'Full 3-Phase Matrix'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>
          </div>
        </article>

        {/* Track 2: Standalone Basketball Court Hub */}
        <article className="card-lab card-lab-hover rounded-2xl overflow-hidden flex flex-col justify-between">
          <div>
            <div className="relative h-44 overflow-hidden border-b border-white/10">
              <ImageWithFallback
                src={COURT_IMG}
                alt={isZh ? '独立篮球场投篮效率与对抗自主训练' : 'Standalone basketball court shooting and contact training'}
                fallbackTitle={isZh ? '篮球自主练 · 4 套模块' : 'Standalone Court Hub'}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent flex items-end p-5">
                <div className="text-white">
                  <div className="text-xs font-mono text-sky-400 font-semibold">
                    {isZh ? '轨道二 · 篮球自主练（不绑固定周几 · 1.20 前不一天两练）' : 'Track 2 · Standalone Court Hub (Flexible Days)'}
                  </div>
                  <h2 className="font-display text-2xl font-bold mt-0.5 text-white">
                    {isZh ? '4 套独立球场模块 + 6 区半场效率记录仪' : '4 On-Demand Court Modules + 6-Zone Logger'}
                  </h2>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-zinc-400 leading-relaxed">
                {isZh
                  ? '健身房无球场、工作日精力有限时，周三 / 周五 / 周日或任意有空去球场的日子，按腿部疲劳状态任选 1 套独立开练打卡，不打乱健身房周期。'
                  : 'Hit the court on any open day (Wed/Fri/Sun) without fixed weekday pressure—pick one module matching your leg freshness and log directly.'}
              </p>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {COURT_MODULES.map((mod) => (
                  <div
                    key={mod.id}
                    className="p-3 rounded-xl bg-white/[0.035] border border-white/10 space-y-1"
                  >
                    <div className="font-mono text-[11px] text-sky-400 font-semibold">
                      {mod.code} · {mod.durationMin}m
                    </div>
                    <div className="font-semibold text-white line-clamp-1">
                      {mod.title[profile.language]}
                    </div>
                    <div className="text-zinc-500 line-clamp-1">
                      {mod.impactLabel[profile.language]}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-6 pb-6 flex items-center justify-between gap-3">
            <span className="text-xs font-mono text-zinc-500 tabular-nums">
              {latestShooting
                ? isZh
                  ? `最近球场 eFG%：${latestShooting.efgPct.toFixed(1)}%`
                  : `Latest eFG%: ${latestShooting.efgPct.toFixed(1)}%`
                : isZh
                ? '支持 6 区半场命中率与 eFG% 记录'
                : 'Includes 6-Zone FG% & eFG% logger'}
            </span>
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={onOpenCourtHub}
              className="btn-shimmer inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <span>{isZh ? '进入篮球自主练' : 'Open Court Hub'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>
          </div>
        </article>
      </section>

      {/* IMG_6593 Execution Red Lines + Quick Link to Pain Gate */}
      <section className="card-lab rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '全周期硬性纪律（IMG_6593 红线标准）' : 'Macrocycle Discipline (IMG_6593 Red Lines)'}
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              {isZh ? '速度红线 · 腘绳肌零刺痛 · 80 kg 精准增重' : 'Velocity Cap · Zero Sharp Pain · 80 kg Fuel'}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => onOpenQuickDrawer('recovery')}
              className="btn-glass inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>{isZh ? '速记今日痛感门控' : 'Quick Pain Gate'}</span>
            </motion.button>
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={onOpenProgress}
              className="btn-glass inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white rounded-xl whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <span>{isZh ? '完整打卡日历' : 'Timeline'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs leading-relaxed text-zinc-400">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-red-400">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isZh ? '速度与痛感红线' : 'Velocity & Pain Red Line'}</span>
            </div>
            <p>{RED_LINES.velocityAndPain[profile.language]}</p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-amber-400">
              <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isZh ? '80 kg 营养硬指标' : '80 kg Nutrition Rule'}</span>
            </div>
            <p>{RED_LINES.nutrition80kg[profile.language]}</p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-white">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{isZh ? '1 月 20 日节点规则' : 'Jan 20 Milestone Rule'}</span>
            </div>
            <p>{RED_LINES.separationRule[profile.language]}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
