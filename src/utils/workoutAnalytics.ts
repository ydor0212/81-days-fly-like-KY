import { type GymDrillItem, type Language, type LoggedDrillItem, type WorkoutLog } from '../types';
import { estimateComposite1Rm } from './performanceModel';

export type BarVelocityTag = 'fast' | 'steady' | 'slow' | null;

/**
 * 4 Core Training Categories requested by athlete:
 * - lower_strength: 下肢力量
 * - plyo: 增强式
 * - upper_accessory: 上肢/辅助
 * - core: 核心
 */
export type DrillCategory = 'lower_strength' | 'plyo' | 'upper_accessory' | 'core';

/**
 * Strict Upper vs Lower Day split for autonomous induction & apples-to-apples comparison
 */
export type SessionSplitType = 'lower' | 'upper';

export const DRILL_CATEGORY_META: Record<
  DrillCategory,
  { zh: string; en: string; shortZh: string; badgeCls: string; barCls: string }
> = {
  lower_strength: {
    zh: '下肢力量',
    en: 'Lower Strength',
    shortZh: '下肢力量',
    badgeCls: 'bg-white/[0.12] text-white border-white/25',
    barCls: 'bg-white',
  },
  plyo: {
    zh: '增强式',
    en: 'Plyometrics',
    shortZh: '增强式',
    badgeCls: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    barCls: 'bg-sky-400',
  },
  upper_accessory: {
    zh: '上肢/辅助',
    en: 'Upper / Accessory',
    shortZh: '上肢/辅助',
    badgeCls: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
    barCls: 'bg-violet-400',
  },
  core: {
    zh: '核心',
    en: 'Core',
    shortZh: '核心',
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    barCls: 'bg-emerald-400',
  },
};

export interface CategoryVolumeBucket {
  sets: number;
  tonnageKg: number;
  drillCount: number;
}

export type CategoryBreakdownMap = Record<DrillCategory, CategoryVolumeBucket>;

export interface SessionTelemetry {
  splitType: SessionSplitType;
  totalTonnageKg: number;
  est1RmKg: number | null;
  benchEst1RmKg: number | null;
  sRpeLoad: number;
  completionPct: number;
  primaryReps: number;
  velocityTag: BarVelocityTag;
  drillCount: number;
  weightedDrillCount: number;
  categoryBreakdown: CategoryBreakdownMap;
}

export interface DrillComparisonRow {
  key: string;
  name: string;
  sectionLabel: string;
  category: DrillCategory;
  status: 'matched' | 'added' | 'removed';
  baseLoadKg: number | null;
  targetLoadKg: number | null;
  loadDeltaKg: number | null;
  baseSetsReps: string;
  targetSetsReps: string;
  baseVolumeKg: number;
  targetVolumeKg: number;
  volumeDeltaKg: number;
}

export interface SessionComparisonResult {
  splitType: SessionSplitType;
  baseLog: WorkoutLog;
  targetLog: WorkoutLog;
  baseTelemetry: SessionTelemetry;
  targetTelemetry: SessionTelemetry;
  deltas: {
    topLoadKg: number;
    est1RmKg: number | null;
    totalTonnageKg: number;
    tonnagePct: number | null;
    completedSets: number;
    durationMin: number;
    rpe: number;
    sRpeLoad: number;
    painScore: number;
    completionPct: number;
  };
  drillRows: DrillComparisonRow[];
}

export interface SplitPortfolioSummary {
  lowerLogs: WorkoutLog[];
  upperLogs: WorkoutLog[];
  lowerLatestTopLoadKg: number;
  upperLatestTopLoadKg: number;
  lowerAvgTonnageKg: number;
  upperAvgTonnageKg: number;
  lowerBestEst1RmKg: number | null;
  upperBestBenchEst1RmKg: number | null;
  totalCategoryBreakdown: CategoryBreakdownMap;
  lowerCategoryBreakdown: CategoryBreakdownMap;
  upperCategoryBreakdown: CategoryBreakdownMap;
}

export function createEmptyCategoryBreakdown(): CategoryBreakdownMap {
  return {
    lower_strength: { sets: 0, tonnageKg: 0, drillCount: 0 },
    plyo: { sets: 0, tonnageKg: 0, drillCount: 0 },
    upper_accessory: { sets: 0, tonnageKg: 0, drillCount: 0 },
    core: { sets: 0, tonnageKg: 0, drillCount: 0 },
  };
}

/**
 * Classifies any drill (from gym plan OR logged workout) into the 4 requested pillars:
 * lower_strength | plyo | upper_accessory | core
 */
export function classifyDrillCategory(
  name: string,
  sectionLabel = '',
  sectionHint?: GymDrillItem['section'],
): DrillCategory {
  const text = `${name} ${sectionLabel}`.toLowerCase();

  // 1. Core (核心)
  if (
    /核心|抗旋|pallof|悬垂举腿|举腿|卷腹|平板支撑|死虫|侧桥|药球旋转|腹肌|core|anti-rotation|hanging leg|plank|dead bug|rotational/i.test(
      text,
    )
  ) {
    return 'core';
  }

  // 2. Plyometrics (增强式)
  if (
    sectionHint === 'contrast' ||
    /增强式|法国反差|箱跳|跳箱|深跳|垂直跳|深蹲跳|跳蹲|超速跳|助力跳|栏架跳|踝跳|连续跳|摸板|扣篮|冲刺|加速跑|plyo|contrast|box jump|depth jump|vertical jump|jump squat|overspeed|pogo|hurdle|sprint|dunk/i.test(
      text,
    )
  ) {
    return 'plyo';
  }

  // 3. Upper / Accessory (上肢/辅助)
  if (
    /卧推|引体|推举|划船|面拉|侧平举|二头|三头|二\/三头|肩袖|胸椎|地雷管|上肢|小肌群|手臂|臂屈伸|bench|pull-up|pullup|press|row|face pull|lateral raise|arms|upper|shoulder|landmine|rotator/i.test(
      text,
    )
  ) {
    return 'upper_accessory';
  }

  // 4. Lower Strength (下肢力量 — includes squat, split squat, RDL, leg press, calf, hamstring eccentric/Nordic/Askling)
  if (
    /深蹲|后蹲|半蹲|保加利亚|单腿蹲|分腿蹲|箭步蹲|硬拉|rdl|腿举|倒蹬|提踵|腿弯举|臀桥|倒退跑|倒退走|腘绳肌|askling|北欧|静蹲|髌腱|下肢|squat|deadlift|leg press|lunge|calf|glute|hamstring|nordic|wall sit|retro|backward|lower/i.test(
      text,
    )
  ) {
    return 'lower_strength';
  }

  if (sectionHint === 'rehab' || sectionHint === 'main' || sectionHint === 'ramp') {
    return 'lower_strength';
  }
  return 'upper_accessory';
}

export function classifyGymDrill(drill: GymDrillItem): DrillCategory {
  return classifyDrillCategory(
    `${drill.name.zh} ${drill.name.en}`,
    `${drill.sectionLabel.zh} ${drill.sectionLabel.en}`,
    drill.section,
  );
}

/**
 * Autonomously classifies any WorkoutLog into Upper Day ('upper') vs Lower Day ('lower')
 * using both drill composition and session metadata.
 */
export function classifyWorkoutSession(log: WorkoutLog): SessionSplitType {
  const drills = Array.isArray(log.drills) ? log.drills : [];
  let lowerWeight = 0;
  let upperWeight = 0;

  for (const d of drills) {
    const cat = classifyDrillCategory(d.name, d.sectionLabel);
    const setsScore = Math.max(1, d.completedSets || d.totalSets || 1);
    const loadBonus = d.loadKg >= 40 ? 1.5 : 1;
    if (cat === 'lower_strength' || cat === 'plyo') {
      lowerWeight += setsScore * loadBonus;
    } else if (cat === 'upper_accessory') {
      upperWeight += setsScore * loadBonus;
    } else if (cat === 'core') {
      // Core appears on both; slight tie-break toward upper if paired with upper
      upperWeight += setsScore * 0.25;
    }
  }

  if (lowerWeight > 0 || upperWeight > 0) {
    if (upperWeight > lowerWeight * 1.15) return 'upper';
    if (lowerWeight >= upperWeight) return 'lower';
  }

  const title = `${log.sessionTitle} ${log.notes}`.toLowerCase();
  if (/上肢|卧推|引体|推拉|推举|upper|bench|pull-up|press/i.test(title) && !/深蹲|squat|箱跳|深跳|反差|askling|北欧/i.test(title)) {
    return 'upper';
  }
  if (log.dayKey === 'mon') {
    return 'upper';
  }
  return 'lower';
}

export function getSplitLabel(split: SessionSplitType, language: Language): string {
  if (language === 'zh') {
    return split === 'upper' ? '上肢日' : '下肢日';
  }
  return split === 'upper' ? 'Upper Day' : 'Lower Day';
}

export function parseRepCount(repsText: string): number {
  if (!repsText) return 1;
  const trimmed = repsText.trim();
  const timesMatch = trimmed.match(/\d+\s*[×xX*]\s*(\d+)/);
  if (timesMatch) {
    return Math.max(1, Number.parseInt(timesMatch[1], 10) || 1);
  }
  const rangeMatch = trimmed.match(/(\d+)\s*[-–~]\s*(\d+)/);
  if (rangeMatch) {
    const lo = Number.parseInt(rangeMatch[1], 10) || 1;
    const hi = Number.parseInt(rangeMatch[2], 10) || lo;
    return Math.max(1, Math.round((lo + hi) / 2));
  }
  const singleMatch = trimmed.match(/(\d+)/);
  if (singleMatch) {
    return Math.max(1, Number.parseInt(singleMatch[1], 10) || 1);
  }
  return 1;
}

export function computeDrillVolumeKg(
  drill: Pick<LoggedDrillItem, 'loadKg' | 'reps' | 'completedSets'>,
): number {
  const load = Number.isFinite(drill.loadKg) ? Math.max(0, drill.loadKg) : 0;
  if (load <= 0 || drill.completedSets <= 0) return 0;
  const reps = parseRepCount(drill.reps);
  return Math.round(load * reps * drill.completedSets);
}

export function extractVelocityTag(notes: string): BarVelocityTag {
  if (!notes) return null;
  const tagMatch = notes.match(/\[VEL:(fast|steady|slow)\]/i);
  if (tagMatch) {
    return tagMatch[1].toLowerCase() as BarVelocityTag;
  }
  if (/极快|速度很快|爆发极快|起立轻快|bar speed crisp|explosive/i.test(notes)) return 'fast';
  if (/偏慢|掉速|略沉|slow|grind/i.test(notes)) return 'slow';
  if (/稳健|稳定|steady/i.test(notes)) return 'steady';
  return null;
}

export function extractEst1RmFromLog(log: WorkoutLog, primaryReps: number, splitType: SessionSplitType): number | null {
  const notes = log.notes || '';
  const tagMatch = notes.match(/\[e1RM:(\d+(?:\.\d+)?)\]/i);
  if (tagMatch) {
    const val = Number.parseFloat(tagMatch[1]);
    if (Number.isFinite(val) && val > 20) return Number(val.toFixed(1));
  }
  const textMatch = notes.match(/(?:推算\s*1RM|est\.?\s*1RM)\s*(\d+(?:\.\d+)?)\s*kg/i);
  if (textMatch) {
    const val = Number.parseFloat(textMatch[1]);
    if (Number.isFinite(val) && val > 20) return Number(val.toFixed(1));
  }
  const minThreshold = splitType === 'upper' ? 35 : 40;
  if (log.topLoadKg >= minThreshold) {
    const rir =
      typeof log.rirEstimate === 'number'
        ? log.rirEstimate
        : Math.max(0, Math.min(4, Math.round(10 - log.rpe)));
    return estimateComposite1Rm(log.topLoadKg, primaryReps, rir);
  }
  return null;
}

export function analyzeWorkoutSession(log: WorkoutLog): SessionTelemetry {
  const drills = Array.isArray(log.drills) ? log.drills : [];
  const splitType = classifyWorkoutSession(log);
  const categoryBreakdown = createEmptyCategoryBreakdown();

  let totalTonnageKg = 0;
  let weightedDrillCount = 0;
  let benchEst1RmKg: number | null = null;

  const rirFallback =
    typeof log.rirEstimate === 'number'
      ? log.rirEstimate
      : Math.max(0, Math.min(4, Math.round(10 - log.rpe)));

  if (drills.length > 0) {
    for (const d of drills) {
      const cat = classifyDrillCategory(d.name, d.sectionLabel);
      const vol = computeDrillVolumeKg(d);
      categoryBreakdown[cat].sets += Math.max(0, d.completedSets);
      categoryBreakdown[cat].tonnageKg += vol;
      categoryBreakdown[cat].drillCount += 1;

      if (vol > 0) {
        totalTonnageKg += vol;
        weightedDrillCount += 1;
      }

      if (/卧推|bench/i.test(d.name) && d.loadKg >= 30 && d.completedSets > 0) {
        const est = estimateComposite1Rm(d.loadKg, parseRepCount(d.reps), rirFallback);
        if (benchEst1RmKg === null || est > benchEst1RmKg) {
          benchEst1RmKg = est;
        }
      }
    }
  } else if (log.topLoadKg > 0 && log.completedSets > 0) {
    const titleRepsMatch = log.sessionTitle.match(/[×xX]\s*(\d+)/);
    const inferredReps = titleRepsMatch
      ? Math.max(1, Number.parseInt(titleRepsMatch[1], 10) || 3)
      : splitType === 'upper'
        ? 5
        : 3;
    totalTonnageKg = Math.round(log.topLoadKg * log.completedSets * inferredReps);
    weightedDrillCount = 1;
    const defaultCat: DrillCategory = splitType === 'upper' ? 'upper_accessory' : 'lower_strength';
    categoryBreakdown[defaultCat].sets += log.completedSets;
    categoryBreakdown[defaultCat].tonnageKg += totalTonnageKg;
    categoryBreakdown[defaultCat].drillCount += 1;
    if (splitType === 'upper' && log.topLoadKg >= 30) {
      benchEst1RmKg = estimateComposite1Rm(log.topLoadKg, inferredReps, rirFallback);
    }
  }

  if (totalTonnageKg === 0 && log.notes) {
    const tonMatch = log.notes.match(/\[TON:(\d+)\]/i);
    if (tonMatch) {
      totalTonnageKg = Number.parseInt(tonMatch[1], 10) || 0;
    }
  }

  const heaviestDrill = drills.reduce<LoggedDrillItem | null>(
    (best, cur) => (!best || cur.loadKg > best.loadKg ? cur : best),
    null,
  );
  const primaryReps = heaviestDrill
    ? parseRepCount(heaviestDrill.reps)
    : (() => {
        const m = log.sessionTitle.match(/[×xX]\s*(\d+)/);
        return m ? Math.max(1, Number.parseInt(m[1], 10) || 3) : splitType === 'upper' ? 5 : 3;
      })();

  const est1RmKg = extractEst1RmFromLog(log, primaryReps, splitType);
  const sRpeLoad = Math.round((log.rpe || 7) * Math.max(1, log.durationMin || 30));
  const completionPct = Math.round(
    (Math.max(0, log.completedSets) / Math.max(1, log.totalSets)) * 100,
  );

  return {
    splitType,
    totalTonnageKg,
    est1RmKg,
    benchEst1RmKg,
    sRpeLoad,
    completionPct,
    primaryReps,
    velocityTag: extractVelocityTag(log.notes),
    drillCount: drills.length,
    weightedDrillCount,
    categoryBreakdown,
  };
}

export function summarizeSplitPortfolio(workoutLogs: WorkoutLog[]): SplitPortfolioSummary {
  const gymOnlyLogs = workoutLogs.filter((w) => !w.sessionTitle.includes('[球场自主]'));
  const sorted = [...gymOnlyLogs].sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    return d !== 0 ? d : b.id.localeCompare(a.id);
  });

  const lowerLogs: WorkoutLog[] = [];
  const upperLogs: WorkoutLog[] = [];
  const totalCategoryBreakdown = createEmptyCategoryBreakdown();
  const lowerCategoryBreakdown = createEmptyCategoryBreakdown();
  const upperCategoryBreakdown = createEmptyCategoryBreakdown();

  let lowerTonnageSum = 0;
  let upperTonnageSum = 0;
  let lowerBestEst1RmKg: number | null = null;
  let upperBestBenchEst1RmKg: number | null = null;

  for (const log of sorted) {
    const tel = analyzeWorkoutSession(log);
    const targetBreakdown = tel.splitType === 'lower' ? lowerCategoryBreakdown : upperCategoryBreakdown;

    (['lower_strength', 'plyo', 'upper_accessory', 'core'] as DrillCategory[]).forEach((cat) => {
      totalCategoryBreakdown[cat].sets += tel.categoryBreakdown[cat].sets;
      totalCategoryBreakdown[cat].tonnageKg += tel.categoryBreakdown[cat].tonnageKg;
      totalCategoryBreakdown[cat].drillCount += tel.categoryBreakdown[cat].drillCount;

      targetBreakdown[cat].sets += tel.categoryBreakdown[cat].sets;
      targetBreakdown[cat].tonnageKg += tel.categoryBreakdown[cat].tonnageKg;
      targetBreakdown[cat].drillCount += tel.categoryBreakdown[cat].drillCount;
    });

    if (tel.splitType === 'lower') {
      lowerLogs.push(log);
      lowerTonnageSum += tel.totalTonnageKg;
      if (tel.est1RmKg !== null && (lowerBestEst1RmKg === null || tel.est1RmKg > lowerBestEst1RmKg)) {
        lowerBestEst1RmKg = tel.est1RmKg;
      }
    } else {
      upperLogs.push(log);
      upperTonnageSum += tel.totalTonnageKg;
      const benchEst = tel.benchEst1RmKg ?? tel.est1RmKg;
      if (benchEst !== null && (upperBestBenchEst1RmKg === null || benchEst > upperBestBenchEst1RmKg)) {
        upperBestBenchEst1RmKg = benchEst;
      }
    }
  }

  return {
    lowerLogs,
    upperLogs,
    lowerLatestTopLoadKg: lowerLogs[0]?.topLoadKg ?? 0,
    upperLatestTopLoadKg: upperLogs[0]?.topLoadKg ?? 0,
    lowerAvgTonnageKg: lowerLogs.length > 0 ? Math.round(lowerTonnageSum / lowerLogs.length) : 0,
    upperAvgTonnageKg: upperLogs.length > 0 ? Math.round(upperTonnageSum / upperLogs.length) : 0,
    lowerBestEst1RmKg,
    upperBestBenchEst1RmKg,
    totalCategoryBreakdown,
    lowerCategoryBreakdown,
    upperCategoryBreakdown,
  };
}

function normalizeDrillKey(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
  if (
    cleaned.includes('后蹲') ||
    cleaned.includes('深蹲') ||
    cleaned.includes('backsquat') ||
    cleaned.includes('squat')
  ) {
    if (
      cleaned.includes('保加利亚') ||
      cleaned.includes('单腿') ||
      cleaned.includes('bulgarian') ||
      cleaned.includes('split')
    ) {
      return 'bulgarian_split_squat';
    }
    if (cleaned.includes('半蹲') || cleaned.includes('half')) {
      return 'heavy_half_squat';
    }
    if (cleaned.includes('跳') || cleaned.includes('jump')) {
      return 'db_jump_squat';
    }
    return 'barbell_back_squat';
  }
  if (cleaned.includes('卧推') || cleaned.includes('bench')) return 'bench_press';
  if (cleaned.includes('引体') || cleaned.includes('pullup')) return 'pull_up';
  if (cleaned.includes('推举') || cleaned.includes('shoulderpress') || cleaned.includes('landmine')) {
    return 'shoulder_press';
  }
  if (cleaned.includes('抗旋') || cleaned.includes('pallof')) return 'core_pallof_press';
  if (cleaned.includes('悬垂举腿') || cleaned.includes('hangingleg')) return 'core_hanging_leg_raise';
  if (cleaned.includes('面拉') || cleaned.includes('facepull')) return 'upper_face_pull_small';
  if (cleaned.includes('罗马尼亚') || cleaned.includes('硬拉') || cleaned.includes('rdl')) {
    return 'romanian_deadlift';
  }
  if (cleaned.includes('askling') || cleaned.includes('离心') || cleaned.includes('北欧') || cleaned.includes('nordic')) {
    return 'hamstring_eccentric_rehab';
  }
  if (cleaned.includes('箱跳') || cleaned.includes('跳箱') || cleaned.includes('boxjump')) return 'box_jump';
  if (cleaned.includes('深跳') || cleaned.includes('depthjump')) return 'depth_jump';
  return cleaned || name.trim().toLowerCase();
}

export function formatCleanNote(notes: string): string {
  if (!notes) return '';
  return notes
    .replace(/\[(?:e1RM|TON|VEL|STR|PLYO|REHAB|CUSTOM):?[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function compareWorkoutSessions(
  baseLog: WorkoutLog,
  targetLog: WorkoutLog,
): SessionComparisonResult {
  const baseTelemetry = analyzeWorkoutSession(baseLog);
  const targetTelemetry = analyzeWorkoutSession(targetLog);

  const tonnageDelta = targetTelemetry.totalTonnageKg - baseTelemetry.totalTonnageKg;
  const tonnagePct =
    baseTelemetry.totalTonnageKg > 0
      ? Number(((tonnageDelta / baseTelemetry.totalTonnageKg) * 100).toFixed(1))
      : null;

  const est1RmDelta =
    baseTelemetry.est1RmKg !== null && targetTelemetry.est1RmKg !== null
      ? Number((targetTelemetry.est1RmKg - baseTelemetry.est1RmKg).toFixed(1))
      : null;

  const baseDrills = Array.isArray(baseLog.drills) ? baseLog.drills : [];
  const targetDrills = Array.isArray(targetLog.drills) ? targetLog.drills : [];

  const baseMap = new Map<string, LoggedDrillItem>();
  for (const d of baseDrills) {
    const key = normalizeDrillKey(d.name);
    if (!baseMap.has(key) || d.loadKg > (baseMap.get(key)?.loadKg ?? 0)) {
      baseMap.set(key, d);
    }
  }

  const targetMap = new Map<string, LoggedDrillItem>();
  for (const d of targetDrills) {
    const key = normalizeDrillKey(d.name);
    if (!targetMap.has(key) || d.loadKg > (targetMap.get(key)?.loadKg ?? 0)) {
      targetMap.set(key, d);
    }
  }

  const allKeys = Array.from(new Set([...targetMap.keys(), ...baseMap.keys()]));
  const drillRows: DrillComparisonRow[] = allKeys.map((key) => {
    const b = baseMap.get(key);
    const t = targetMap.get(key);
    const baseVol = b ? computeDrillVolumeKg(b) : 0;
    const targetVol = t ? computeDrillVolumeKg(t) : 0;
    const displayName = t?.name ?? b?.name ?? key;
    const displaySection = t?.sectionLabel ?? b?.sectionLabel ?? '';

    return {
      key,
      name: displayName,
      sectionLabel: displaySection,
      category: classifyDrillCategory(displayName, displaySection),
      status: b && t ? 'matched' : t ? 'added' : 'removed',
      baseLoadKg: b ? b.loadKg : null,
      targetLoadKg: t ? t.loadKg : null,
      loadDeltaKg: b && t ? Number((t.loadKg - b.loadKg).toFixed(1)) : null,
      baseSetsReps: b ? `${b.completedSets}/${b.totalSets} × ${b.reps}` : '—',
      targetSetsReps: t ? `${t.completedSets}/${t.totalSets} × ${t.reps}` : '—',
      baseVolumeKg: baseVol,
      targetVolumeKg: targetVol,
      volumeDeltaKg: targetVol - baseVol,
    };
  });

  drillRows.sort((a, b) => {
    const rank = (s: DrillComparisonRow['status']) => (s === 'matched' ? 0 : s === 'added' ? 1 : 2);
    const rDiff = rank(a.status) - rank(b.status);
    if (rDiff !== 0) return rDiff;
    return (
      Math.max(b.targetLoadKg ?? 0, b.baseLoadKg ?? 0) -
      Math.max(a.targetLoadKg ?? 0, a.baseLoadKg ?? 0)
    );
  });

  return {
    splitType: targetTelemetry.splitType,
    baseLog,
    targetLog,
    baseTelemetry,
    targetTelemetry,
    deltas: {
      topLoadKg: Number((targetLog.topLoadKg - baseLog.topLoadKg).toFixed(1)),
      est1RmKg: est1RmDelta,
      totalTonnageKg: tonnageDelta,
      tonnagePct,
      completedSets: targetLog.completedSets - baseLog.completedSets,
      durationMin: targetLog.durationMin - baseLog.durationMin,
      rpe: Number((targetLog.rpe - baseLog.rpe).toFixed(1)),
      sRpeLoad: targetTelemetry.sRpeLoad - baseTelemetry.sRpeLoad,
      painScore: targetLog.painScore - baseLog.painScore,
      completionPct: targetTelemetry.completionPct - baseTelemetry.completionPct,
    },
    drillRows,
  };
}
