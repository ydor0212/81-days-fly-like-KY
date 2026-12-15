import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Minus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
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
  getGymPlanKey,
} from '../types';
import {
  GYM_PHASES,
  PHASE_PLAIN_GOALS,
  RED_LINES,
  TUESDAY_WAVE_SQUATS,
  getGymSession,
} from '../data/programData';
import { resolveCustomizedGymSession } from '../utils/performanceModel';
import { DRILL_CATEGORY_META, classifyGymDrill } from '../utils/workoutAnalytics';

interface GymPlanViewProps {
  profile: AthleteProfile;
  selectedPhase: PhaseNumber;
  selectedGymDay: GymDayKey;
  selectedWaveIndex: number;
  workoutLogs: WorkoutLog[];
  customGymPlans: CustomGymPlanMap;
  onSelectPhase: (phase: PhaseNumber) => void;
  onSelectGymDay: (day: GymDayKey) => void;
  onSelectWaveIndex: (index: number) => void;
  onStartGymSession: (phase: PhaseNumber, day: GymDayKey, waveIndex?: number) => void;
  onSaveCustomPlan: (override: CustomGymPlanOverride) => Promise<void>;
  onResetCustomPlan: (phase: PhaseNumber, day: GymDayKey) => Promise<void>;
}

const GYM_DAYS: { key: GymDayKey; zh: string; en: string; roleZh: string; roleEn: string }[] = [
  { key: 'mon', zh: '周一', en: 'Mon', roleZh: '上肢对抗', roleEn: 'Upper Contact' },
  { key: 'tue', zh: '周二', en: 'Tue', roleZh: '下肢最大肌力', roleEn: 'Lower Strength' },
  { key: 'thu', zh: '周四', en: 'Thu', roleZh: '增强式爆发', roleEn: 'Plyo Power' },
  { key: 'sat', zh: '周六', en: 'Sat', roleZh: '腘绳肌康复', roleEn: 'Hamstring Rehab' },
];

const QUICK_CUSTOM_PRESETS: {
  nameZh: string;
  nameEn: string;
  section: GymDrillItem['section'];
  sets: number;
  reps: string;
  loadKg?: number;
  restSeconds: number;
  cueZh: string;
}[] = [
  {
    nameZh: '45° 倒蹬腿举机（替代深蹲/护腰）',
    nameEn: '45° Leg Press (Lower Strength Alt)',
    section: 'main',
    sets: 4,
    reps: '6',
    loadKg: 140,
    restSeconds: 150,
    cueZh: '双脚偏高放置保护膝盖，下放控制 2 秒、爆发蹬出不锁死膝关节。',
  },
  {
    nameZh: '六角杠硬拉（Trap Bar Deadlift）',
    nameEn: 'Trap Bar Deadlift',
    section: 'main',
    sets: 4,
    reps: '4',
    loadKg: 110,
    restSeconds: 180,
    cueZh: '垂直发力矢量最接近起跳角度，极速拉起并保留 1–2 次余力。',
  },
  {
    nameZh: '单腿箱跳 / 连续栏架跳',
    nameEn: 'Single-Leg Box / Hurdle Jump',
    section: 'contrast',
    sets: 4,
    reps: '4 次/腿',
    restSeconds: 150,
    cueZh: '缩短触地时间、提升单脚起跳刚度与弹性转化效率。',
  },
  {
    nameZh: '俯卧/坐姿器械腿弯举（慢离心）',
    nameEn: 'Seated/Prone Hamstring Curl (Eccentric)',
    section: 'rehab',
    sets: 3,
    reps: '8',
    loadKg: 35,
    restSeconds: 90,
    cueZh: '双腿勾起、单腿 4 秒极慢回放，安全强化腘绳肌离心耐力。',
  },
  {
    nameZh: '哑铃走步箭步蹲 / 分腿蹲',
    nameEn: 'DB Walking Lunges / Split Squat',
    section: 'accessory',
    sets: 3,
    reps: '8 次/腿',
    loadKg: 24,
    restSeconds: 90,
    cueZh: '稳定骨盆、强化单腿支撑对抗与急停制动。',
  },
];

const SECTION_LABELS: Record<GymDrillItem['section'], { zh: string; en: string }> = {
  main: { zh: '主项力量', en: 'Primary Strength' },
  contrast: { zh: '爆发/增强式', en: 'Plyo / Contrast' },
  rehab: { zh: '离心康复', en: 'Eccentric Rehab' },
  accessory: { zh: '辅助/上肢', en: 'Accessory / Upper' },
  warmup: { zh: '热身激活', en: 'Warm-Up' },
  ramp: { zh: '递增预热', en: 'Ramp-Up' },
};

export function GymPlanView({
  profile,
  selectedPhase,
  selectedGymDay,
  selectedWaveIndex,
  workoutLogs,
  customGymPlans,
  onSelectPhase,
  onSelectGymDay,
  onSelectWaveIndex,
  onStartGymSession,
  onSaveCustomPlan,
  onResetCustomPlan,
}: GymPlanViewProps) {
  const isZh = profile.language === 'zh';
  const activePhase = GYM_PHASES.find((p) => p.phaseNumber === selectedPhase) ?? GYM_PHASES[0];
  const baseSession = getGymSession(selectedPhase, selectedGymDay, selectedWaveIndex);
  const { session, override, removedBaseDrills, isCustomized } = resolveCustomizedGymSession(
    baseSession,
    customGymPlans,
  );

  const [editMode, setEditMode] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  // New custom drill form state
  const [newName, setNewName] = useState('');
  const [newSection, setNewSection] = useState<GymDrillItem['section']>('main');
  const [newSets, setNewSets] = useState<number>(3);
  const [newReps, setNewReps] = useState<string>('6');
  const [newLoadKg, setNewLoadKg] = useState<string>('');
  const [newRestSec, setNewRestSec] = useState<number>(120);
  const [newCue, setNewCue] = useState<string>('');

  const completedWaveCount = workoutLogs.filter(
    (w) => w.sessionTitle.includes('波浪') || w.sessionTitle.includes('深蹲'),
  ).length;

  const planKey = getGymPlanKey(selectedPhase, selectedGymDay);

  const buildCurrentOverride = (): CustomGymPlanOverride => ({
    planKey,
    phaseNumber: selectedPhase,
    dayKey: selectedGymDay,
    removedDrillIds: override?.removedDrillIds ? [...override.removedDrillIds] : [],
    drillAdjustments: override?.drillAdjustments ? { ...override.drillAdjustments } : {},
    addedDrills: override?.addedDrills ? [...override.addedDrills] : [],
    updatedAtIso: new Date().toISOString(),
  });

  const handleAdjustDrill = async (
    drill: GymDrillItem,
    patch: { sets?: number; reps?: string; defaultLoadKg?: number },
  ) => {
    const next = buildCurrentOverride();
    const isAdded = next.addedDrills.some((d) => d.id === drill.id);
    if (isAdded) {
      next.addedDrills = next.addedDrills.map((d) =>
        d.id === drill.id
          ? {
              ...d,
              sets: patch.sets !== undefined ? clampNumber(patch.sets, 1, 12) : d.sets,
              reps: patch.reps !== undefined ? patch.reps : d.reps,
              defaultLoadKg:
                patch.defaultLoadKg !== undefined ? patch.defaultLoadKg : d.defaultLoadKg,
            }
          : d,
      );
    } else {
      const prevAdj = next.drillAdjustments[drill.id] ?? {};
      next.drillAdjustments[drill.id] = {
        ...prevAdj,
        ...(patch.sets !== undefined ? { sets: clampNumber(patch.sets, 1, 12) } : {}),
        ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
        ...(patch.defaultLoadKg !== undefined ? { defaultLoadKg: patch.defaultLoadKg } : {}),
      };
    }
    await onSaveCustomPlan(next);
  };

  const handleRemoveDrill = async (drillId: string) => {
    const next = buildCurrentOverride();
    const isAdded = next.addedDrills.some((d) => d.id === drillId);
    if (isAdded) {
      next.addedDrills = next.addedDrills.filter((d) => d.id !== drillId);
    } else if (!next.removedDrillIds.includes(drillId)) {
      next.removedDrillIds.push(drillId);
    }
    await onSaveCustomPlan(next);
  };

  const handleRestoreBaseDrill = async (drillId: string) => {
    const next = buildCurrentOverride();
    next.removedDrillIds = next.removedDrillIds.filter((id) => id !== drillId);
    await onSaveCustomPlan(next);
  };

  const handleAddCustomDrill = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const parsedLoad = newLoadKg.trim() !== '' ? Number(newLoadKg) : undefined;
    const customItem: GymDrillItem = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      section: newSection,
      sectionLabel: {
        zh: `自定义 · ${SECTION_LABELS[newSection].zh}`,
        en: `Custom · ${SECTION_LABELS[newSection].en}`,
      },
      name: { zh: trimmed, en: trimmed },
      sets: clampNumber(Math.round(newSets), 1, 12),
      reps: newReps.trim() || '6',
      loadSpec: {
        zh:
          parsedLoad && parsedLoad > 0
            ? `${parsedLoad} kg（自选动作 · 保留 1–3 次余力）`
            : '按自身器械与体感控制负荷（保留 1–3 次余力）',
        en:
          parsedLoad && parsedLoad > 0
            ? `${parsedLoad} kg (Custom · Keep 1–3 RIR)`
            : 'Autoregulated load (Keep 1–3 RIR)',
      },
      defaultLoadKg: parsedLoad && parsedLoad > 0 ? clampNumber(parsedLoad, 0, 300) : undefined,
      restSeconds: clampNumber(Math.round(newRestSec), 15, 300),
      cue: {
        zh:
          newCue.trim() ||
          '自定义替代动作：保证全程动作标准、起立速度可控，如腘绳肌出现点状刺痛立刻停止。',
        en: newCue.trim() || 'Custom exercise: maintain crisp velocity and stop if pinpoint pain occurs.',
      },
    };
    const next = buildCurrentOverride();
    next.addedDrills.push(customItem);
    await onSaveCustomPlan(next);
    setNewName('');
    setNewLoadKg('');
    setNewCue('');
    setShowAddForm(false);
  };

  const applyQuickPreset = (preset: (typeof QUICK_CUSTOM_PRESETS)[number]) => {
    setNewName(isZh ? preset.nameZh : preset.nameEn);
    setNewSection(preset.section);
    setNewSets(preset.sets);
    setNewReps(preset.reps);
    setNewLoadKg(preset.loadKg !== undefined ? String(preset.loadKg) : '');
    setNewRestSec(preset.restSeconds);
    setNewCue(preset.cueZh);
    setShowAddForm(true);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="space-y-2">
        <div className="text-xs font-mono text-zinc-400 tabular-nums">
          2026.12.10 – 2027.02.15 · {isZh ? '纯健身房周期（每阶段目标一目了然 · 固定课表随时可调）' : 'Pure Gym Cycle (Clear Phase Goals · Editable Weekly Plan)'}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          {isZh ? '80 kg 对抗与 325 cm 摸高健身房三阶段总表' : '3-Phase Pure Gym Plan (80 kg & 325 cm)'}
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
          {RED_LINES.separationRule[profile.language]}
        </p>
      </section>

      {/* Plain-Language 3-Phase Goal Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {PHASE_PLAIN_GOALS.map((card) => {
          const active = selectedPhase === card.phaseNumber;
          const phaseMeta = GYM_PHASES.find((p) => p.phaseNumber === card.phaseNumber);
          return (
            <motion.button
              key={card.phaseNumber}
              type="button"
              whileTap={{ scale: 0.985 }}
              onClick={() => onSelectPhase(card.phaseNumber)}
              className={`text-left rounded-2xl p-5 border transition-all flex flex-col justify-between gap-3.5 ${
                active
                  ? 'bg-white/[0.09] border-white/45 shadow-[0_14px_34px_-16px_rgba(255,255,255,0.28)]'
                  : 'card-lab border-white/10 hover:border-white/25'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold ${
                      active ? 'bg-white text-black' : 'bg-white/10 text-zinc-200'
                    }`}
                  >
                    {isZh ? `阶段 ${card.phaseNumber}` : `Phase ${card.phaseNumber}`}
                  </span>
                  <span className="text-zinc-400">{card.dateRange}</span>
                </div>

                <h2 className="text-base font-bold text-white leading-snug">
                  {isZh ? card.headlineZh : card.headlineEn}
                </h2>

                <ul className="space-y-1.5 pt-1">
                  {(isZh ? card.targetsZh : card.targetsEn).map((line, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          active ? 'text-white' : 'text-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-zinc-400">
                  {phaseMeta?.targetWeightRange} · {isZh ? '冲刺' : 'Sprint'} {phaseMeta?.sprintCapRange}
                </span>
                <span className="text-amber-300/90 font-sans">
                  {isZh ? card.redLineZh : card.redLineEn}
                </span>
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* 3-Phase × 4-Day Interactive Matrix */}
      <section className="card-lab rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              {isZh ? '健身房三阶段 × 每周四练周期矩阵' : '3-Phase × 4-Day Gym Matrix'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {isZh
                ? '点击任意单元格查看当天课表，并可按自身器械/体感自由删减、替换或新增动作，修改自动同步到打卡页与预测模型'
                : 'Select any cell to view or personalize drills, sets, and loads—changes sync automatically to check-in & projection'}
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-200 font-semibold">
            {isZh ? '保留 1–3 次余力 · 绝不做力竭' : 'Keep 1–3 RIR · Never To Failure'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-mono text-zinc-400">
                <th className="py-3 px-4 w-40">{isZh ? '周期 / 日期' : 'Phase / Dates'}</th>
                {GYM_DAYS.map((d) => (
                  <th key={d.key} className="py-3 px-4">
                    <span className="text-white font-semibold">{d[profile.language]}</span> ·{' '}
                    <span>{isZh ? d.roleZh : d.roleEn}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-xs">
              {GYM_PHASES.map((phase) => (
                <tr key={phase.phaseNumber} className="align-top">
                  <td className="p-4 font-mono tabular-nums bg-white/[0.02]">
                    <div className="font-bold text-white text-sm">
                      {isZh ? `阶段 ${phase.phaseNumber}` : `Phase ${phase.phaseNumber}`}
                    </div>
                    <div className="text-zinc-400 mt-0.5">{phase.dateRange}</div>
                    <div className="text-zinc-200 mt-1.5 font-medium">
                      {phase.targetWeightRange}
                    </div>
                    <div className="text-zinc-500">
                      {isZh ? `冲刺 ${phase.sprintCapRange}` : `Sprint ${phase.sprintCapRange}`}
                    </div>
                  </td>
                  {GYM_DAYS.map((d) => {
                    const slot = phase.slots[d.key];
                    const isSelected =
                      selectedPhase === phase.phaseNumber && selectedGymDay === d.key;
                    const cellKey = getGymPlanKey(phase.phaseNumber, d.key);
                    const cellOverride = customGymPlans[cellKey];
                    const hasCustom = Boolean(
                      cellOverride &&
                        (cellOverride.addedDrills.length > 0 ||
                          cellOverride.removedDrillIds.length > 0 ||
                          Object.keys(cellOverride.drillAdjustments).length > 0),
                    );
                    return (
                      <td key={d.key} className="p-2.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                          onClick={() => {
                            onSelectPhase(phase.phaseNumber);
                            onSelectGymDay(d.key);
                            if (d.key === 'tue') {
                              const firstWaveInPhase = TUESDAY_WAVE_SQUATS.find(
                                (w) => w.phaseNumber === phase.phaseNumber && !w.isBaseline,
                              );
                              if (firstWaveInPhase) {
                                onSelectWaveIndex(firstWaveInPhase.sessionIndex);
                              }
                            }
                          }}
                          className={`w-full text-left p-3.5 rounded-xl border transition-all duration-150 min-h-[86px] flex flex-col justify-between gap-1.5 ${
                            isSelected
                              ? 'bg-white text-black border-white shadow-[0_10px_28px_-10px_rgba(255,255,255,0.45)]'
                              : 'bg-white/[0.03] text-zinc-100 border-white/10 hover:border-white/25 hover:bg-white/[0.065]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-sm leading-snug">
                              {slot.shortTitle[profile.language]}
                            </div>
                            {hasCustom && (
                              <span
                                className={`text-[10px] font-mono shrink-0 ${
                                  isSelected ? 'text-zinc-700 font-bold' : 'text-zinc-300'
                                }`}
                              >
                                {isZh ? '已自调' : 'Edited'}
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-xs leading-snug ${
                              isSelected ? 'text-zinc-700' : 'text-zinc-400'
                            }`}
                          >
                            {slot.shortDetail[profile.language]}
                          </div>
                        </motion.button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* IMG_6581 Tuesday Wave-Loaded Squat Progression Strip */}
      <section className="card-lab rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <div className="text-xs font-mono text-zinc-300 font-semibold">
              {isZh ? '周二下肢主项 · IMG_6581 波浪式周期深蹲表' : 'Tuesday Primary · IMG_6581 Wave Squat Sequence'}
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-0.5">
              {isZh
                ? '10 次周二波浪深蹲序列（前 5 次严格对齐您的纠偏处方）'
                : '10-Session Tuesday Wave Squat Sequence'}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              {isZh
                ? `避免 1RM ≈ 120 kg 时激进直冲 115 kg 3×2（96% 1RM），采用波浪起伏保留 1–3 次余力；点击任意一次即可切换周二实操负荷（已记录深蹲课：${completedWaveCount} 次）。`
                : 'Replaces overly aggressive 115 kg 3×2 with wave loading (1–3 RIR). Click any session below to load it into Tuesday.'}
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => onStartGymSession(selectedPhase, 'tue', selectedWaveIndex)}
            className="btn-shimmer inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>
              {isZh
                ? `去打卡第 ${selectedWaveIndex} 次波浪深蹲`
                : `Run Wave Squat #${selectedWaveIndex}`}
            </span>
          </motion.button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {TUESDAY_WAVE_SQUATS.map((wave) => {
            const active = selectedWaveIndex === wave.sessionIndex && selectedGymDay === 'tue';
            return (
              <motion.button
                key={wave.sessionIndex}
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                onClick={() => {
                  onSelectPhase(wave.phaseNumber);
                  onSelectGymDay('tue');
                  onSelectWaveIndex(wave.sessionIndex);
                }}
                className={`text-left p-3 rounded-xl border transition-all duration-150 flex flex-col justify-between gap-1.5 min-h-[92px] ${
                  active
                    ? 'bg-white text-black border-white shadow-[0_10px_24px_-10px_rgba(255,255,255,0.45)]'
                    : wave.isBaseline
                    ? 'bg-emerald-500/[0.06] text-zinc-200 border-emerald-400/20 hover:border-emerald-400/40'
                    : 'bg-white/[0.03] text-zinc-100 border-white/10 hover:border-white/25 hover:bg-white/[0.065]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums">
                  <span className={active ? 'text-zinc-700 font-semibold' : 'text-zinc-400'}>
                    #{wave.sessionIndex} · {isZh ? `阶${wave.phaseNumber}` : `P${wave.phaseNumber}`}
                  </span>
                  {wave.isBaseline && (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${active ? 'text-emerald-700' : 'text-emerald-400'}`}
                      aria-label={isZh ? '基准已完成' : 'Baseline done'}
                    />
                  )}
                </div>
                <div className="font-mono text-sm font-bold tabular-nums">{wave.prescription}</div>
                <div
                  className={`text-[11px] truncate ${
                    active ? 'text-zinc-700' : wave.isDeload ? 'text-emerald-400 font-medium' : 'text-zinc-400'
                  }`}
                >
                  {wave.dateLabel}
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Selected Gym Day Complete Execution Detail + Personalization Controls */}
      <section className="card-lab rounded-2xl overflow-hidden">
        <div className="p-6 border-b border-white/10 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400 tabular-nums">
              <span className="text-white font-semibold">
                {isZh ? `阶段 ${activePhase.phaseNumber} (${activePhase.dateRange})` : `Phase ${activePhase.phaseNumber}`}
              </span>
              <span className="text-white/20" aria-hidden="true">·</span>
              <span className="text-zinc-200 font-semibold">{session.dayLabel[profile.language]}</span>
              <span className="text-white/20" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {session.durationMin} min
              </span>
              {isCustomized && (
                <>
                  <span className="text-white/20" aria-hidden="true">·</span>
                  <span className="text-emerald-400 font-semibold">
                    {isZh ? '已启用个性化课表' : 'Customized Plan Active'}
                  </span>
                </>
              )}
            </div>

            <h3 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {session.title[profile.language]}
            </h3>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
              {session.coachingNote[profile.language]}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditMode((v) => !v);
                if (editMode) setShowAddForm(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                editMode
                  ? 'bg-white text-black border-white'
                  : 'btn-glass'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{editMode ? (isZh ? '完成动作调整' : 'Done Editing') : isZh ? '自主加减动作 / 调组数' : 'Customize Drills'}</span>
            </button>

            {isCustomized && (
              <button
                type="button"
                onClick={() => void onResetCustomPlan(selectedPhase, selectedGymDay)}
                className="btn-glass inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-zinc-300 hover:text-white rounded-xl whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isZh ? '恢复默认' : 'Reset'}</span>
              </button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => onStartGymSession(selectedPhase, selectedGymDay, selectedWaveIndex)}
              className="btn-shimmer inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>{isZh ? '进入进房实操打卡' : 'Start Gym Check-In'}</span>
            </motion.button>
          </div>
        </div>

        {/* Drill List with Inline Set/Reps/Load Adjustment & Removal */}
        <div className="divide-y divide-white/10">
          {session.drills.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-400">
              {isZh
                ? '当前当日动作列表为空，请点击下方「添加自定义动作」或「恢复默认」。'
                : 'No drills remaining for this day. Add a custom drill or reset to defaults.'}
            </div>
          ) : (
            session.drills.map((drill, idx) => {
              const cat = classifyGymDrill(drill);
              const catMeta = DRILL_CATEGORY_META[cat];
              return (
              <div key={drill.id} className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                      <span className="text-white font-semibold">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-sans font-semibold ${catMeta.badgeCls}`}>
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
                    </div>
                    <h4 className="text-base font-semibold text-white">
                      {drill.name[profile.language]}
                    </h4>
                  </div>

                  {/* Right Side: Either Clean Summary OR Interactive Set/Reps/Load/Remove Controls */}
                  {editMode ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="inline-flex items-center border border-white/15 rounded-xl bg-white/[0.05]">
                        <button
                          type="button"
                          aria-label={isZh ? '减少一组' : 'Decrease sets'}
                          onClick={() => void handleAdjustDrill(drill, { sets: drill.sets - 1 })}
                          className="p-2 text-zinc-400 hover:text-white disabled:opacity-30"
                          disabled={drill.sets <= 1}
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="px-2 text-xs font-mono font-bold tabular-nums text-white">
                          {drill.sets} {isZh ? '组' : 'sets'}
                        </span>
                        <button
                          type="button"
                          aria-label={isZh ? '增加一组' : 'Increase sets'}
                          onClick={() => void handleAdjustDrill(drill, { sets: drill.sets + 1 })}
                          className="p-2 text-zinc-400 hover:text-white disabled:opacity-30"
                          disabled={drill.sets >= 12}
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <label className="inline-flex items-center gap-1 text-xs font-mono text-zinc-400">
                        <span>{isZh ? '次数' : 'Reps'}</span>
                        <input
                          type="text"
                          value={drill.reps}
                          onChange={(e) => void handleAdjustDrill(drill, { reps: e.target.value })}
                          className="input-glass w-16 px-2 py-1.5 text-center rounded-xl"
                        />
                      </label>

                      <label className="inline-flex items-center gap-1 text-xs font-mono text-zinc-400">
                        <span>kg</span>
                        <input
                          type="number"
                          min={0}
                          max={300}
                          step={2.5}
                          value={drill.defaultLoadKg ?? ''}
                          placeholder="—"
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v !== '') {
                              void handleAdjustDrill(drill, { defaultLoadKg: Number(v) });
                            }
                          }}
                          className="input-glass w-16 px-2 py-1.5 text-right tabular-nums rounded-xl"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => void handleRemoveDrill(drill.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-400/25 rounded-xl transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isZh ? '移除' : 'Remove'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1 font-mono text-xs tabular-nums shrink-0">
                      <span className="text-sm font-bold text-white">
                        {drill.sets} × {drill.reps}
                        {drill.defaultLoadKg !== undefined && drill.defaultLoadKg > 0
                          ? ` · ${drill.defaultLoadKg} kg`
                          : ''}
                      </span>
                      <span className="text-zinc-400">
                        {isZh ? `组休 ${drill.restSeconds} 秒` : `Rest ${drill.restSeconds}s`}
                      </span>
                    </div>
                  )}
                </div>

                <div className="text-xs font-medium text-zinc-200">
                  {isZh ? '负荷标准：' : 'Load: '}
                  {drill.loadSpec[profile.language]}
                </div>
                <p className="text-sm text-zinc-400 leading-relaxed">{drill.cue[profile.language]}</p>
              </div>
              );
            })
          )}
        </div>

        {/* Removed Base Drills Recovery Strip */}
        {removedBaseDrills.length > 0 && (
          <div className="px-6 py-4 bg-white/[0.02] border-t border-white/10 space-y-2">
            <div className="text-xs font-mono text-zinc-400">
              {isZh ? '已从当日移除的原计划动作（点击可随时恢复）：' : 'Removed default drills (click to restore):'}
            </div>
            <div className="flex flex-wrap gap-2">
              {removedBaseDrills.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => void handleRestoreBaseDrill(d.id)}
                  className="btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl"
                >
                  <Plus className="w-3 h-3 text-white" aria-hidden="true" />
                  <span>{d.name[profile.language]}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Add Custom Exercise Drawer / Quick Presets */}
        <div className="p-6 bg-white/[0.02] border-t border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-white">
                {isZh ? '在当天加入你的自定义动作' : 'Add Your Own Exercise to This Day'}
              </div>
              <div className="text-xs text-zinc-400">
                {isZh
                  ? '找不到某些器械或想补充下肢/爆发/康复动作时直接添加，打卡后自动参与 1RM 与弹跳预测计算'
                  : 'Add alternative gym machines or extra drills—completed sets feed straight into 1RM & vertical projections'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                if (!editMode) setEditMode(true);
              }}
              className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showAddForm ? (isZh ? '收起表单' : 'Close Form') : isZh ? '添加自定义动作' : 'Add Custom Exercise'}</span>
            </button>
          </div>

          {/* Quick 1-click common gym substitutes */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-zinc-500">
              {isZh ? '常用替代模板：' : 'Quick Fill:'}
            </span>
            {QUICK_CUSTOM_PRESETS.map((preset) => (
              <button
                key={preset.nameZh}
                type="button"
                onClick={() => applyQuickPreset(preset)}
                className="btn-glass px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white rounded-xl"
              >
                + {isZh ? preset.nameZh.split('（')[0] : preset.nameEn.split(' (')[0]}
              </button>
            ))}
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddCustomDrill}
              className="bg-black/45 border border-white/12 rounded-2xl p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="sm:col-span-2 space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '动作名称 *' : 'Exercise Name *'}</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={isZh ? '例如：45° 倒蹬腿举机 / 箱式深蹲 / 哑铃保加利亚蹲' : 'e.g., 45° Leg Press / Box Squat'}
                    className="input-glass w-full px-3 py-2 text-sm rounded-xl"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '科学模型归类' : 'Adaptation Category'}</span>
                  <select
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value as GymDrillItem['section'])}
                    className="input-glass w-full px-3 py-2 rounded-xl"
                  >
                    <option value="main">{isZh ? '主项力量（计入 1RM/相对力）' : 'Primary Strength'}</option>
                    <option value="contrast">{isZh ? '爆发/增强式（计入弹性转化）' : 'Plyo / Explosive'}</option>
                    <option value="rehab">{isZh ? '离心康复（计入腘绳肌解锁）' : 'Eccentric Rehab'}</option>
                    <option value="accessory">{isZh ? '辅助/上肢对抗' : 'Accessory / Upper'}</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '组数 (1–12)' : 'Sets'}</span>
                  <input
                    type="number"
                    required
                    min={1}
                    max={12}
                    value={newSets}
                    onChange={(e) => setNewSets(Number(e.target.value))}
                    className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '每组次数/时长' : 'Reps / Duration'}</span>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={newReps}
                    onChange={(e) => setNewReps(e.target.value)}
                    placeholder="6"
                    className="input-glass w-full px-3 py-2 font-mono rounded-xl"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '目标负重 (kg, 可选)' : 'Target Load (kg)'}</span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    step={2.5}
                    value={newLoadKg}
                    onChange={(e) => setNewLoadKg(e.target.value)}
                    placeholder="80"
                    className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '组间休息 (秒)' : 'Rest (sec)'}</span>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    step={15}
                    value={newRestSec}
                    onChange={(e) => setNewRestSec(Number(e.target.value))}
                    className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400 font-medium">{isZh ? '动作要领备注' : 'Coaching Cue'}</span>
                  <input
                    type="text"
                    maxLength={140}
                    value={newCue}
                    onChange={(e) => setNewCue(e.target.value)}
                    placeholder={isZh ? '控制下放，快速起立' : 'Controlled eccentric, fast up'}
                    className="input-glass w-full px-3 py-2 rounded-xl"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="btn-glass px-3.5 py-2 text-xs font-medium rounded-xl"
                >
                  {isZh ? '取消' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-shimmer inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isZh ? '保存到当日课表' : 'Save to Day Plan'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* IMG_6593 Red Lines & 80 kg Nutrition Standards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card-lab card-lab-hover rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-red-400">
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            <span>{isZh ? '速度与痛感红线（IMG_6593 严守）' : 'Velocity & Pain Red Line'}</span>
          </div>
          <p className="text-sm text-zinc-300 leading-relaxed">
            {RED_LINES.velocityAndPain[profile.language]}
          </p>
        </div>

        <div className="card-lab card-lab-hover rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-amber-400">
            <Flame className="w-4 h-4" aria-hidden="true" />
            <span>{isZh ? '80 kg 营养硬指标（IMG_6593 严守）' : '80 kg Nutrition Target'}</span>
          </div>
          <p className="text-sm text-zinc-300 leading-relaxed">
            {RED_LINES.nutrition80kg[profile.language]}
          </p>
        </div>
      </section>
    </div>
  );
}
