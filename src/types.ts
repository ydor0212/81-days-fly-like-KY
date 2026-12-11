export type Language = 'zh' | 'en';
export type InjurySite = 'hamstring' | 'quadriceps' | 'soleus_calf';
export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type GymDayKey = 'mon' | 'tue' | 'thu' | 'sat';
export type PhaseNumber = 1 | 2 | 3;
export type PillarKey = 'strength' | 'dunk' | 'shooting' | 'contact' | 'recovery';
export type TakeoffType = 'oneFoot' | 'twoFoot' | 'standing';
export type ReadinessStatus = 'ready' | 'caution' | 'deload';
export type NavTab = 'overview' | 'gymPlan' | 'gymSession' | 'courtHub' | 'progress';

export interface BilingualText {
  zh: string;
  en: string;
}

export interface AthleteProfile {
  ownerId: string;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  standingReachCm: number;
  priorPeakTouchCm: number;
  targetTouchCm: number;
  squat1RmKg: number;
  bench5x5Kg: number;
  pullUpMaxReps: number;
  injurySite: InjurySite;
  language: Language;
  sprintCapPct: number;
}

export interface LoggedDrillItem {
  drillId: string;
  name: string;
  sectionLabel: string;
  reps: string;
  loadKg: number;
  completedSets: number;
  totalSets: number;
  setStates: boolean[];
}

export interface WorkoutLog {
  id: string;
  ownerId: string;
  date: string;
  weekNumber: number;
  dayKey: DayKey;
  sessionTitle: string;
  completedSets: number;
  totalSets: number;
  durationMin: number;
  rpe: number;
  painScore: number;
  topLoadKg: number;
  notes: string;
  source?: 'gym' | 'court';
  phaseNumber?: PhaseNumber;
  waveIndex?: number;
  moduleId?: string;
  rirEstimate?: number;
  drills?: LoggedDrillItem[];
}

export interface ShootingLog {
  id: string;
  ownerId: string;
  date: string;
  drillName: string;
  leftCornerMade: number;
  leftCornerAtt: number;
  leftWingMade: number;
  leftWingAtt: number;
  topKeyMade: number;
  topKeyAtt: number;
  rightWingMade: number;
  rightWingAtt: number;
  rightCornerMade: number;
  rightCornerAtt: number;
  paintContactMade: number;
  paintContactAtt: number;
  totalMade: number;
  totalAtt: number;
  fgPct: number;
  efgPct: number;
}

export interface MetricLog {
  id: string;
  ownerId: string;
  date: string;
  bodyWeightKg: number;
  touchHeightCm: number;
  takeoffType: TakeoffType;
  squatEst1RmKg: number;
  bench5x5Kg: number;
  pullUpReps: number;
  notes: string;
}

export interface RecoveryLog {
  id: string;
  ownerId: string;
  date: string;
  injuryPain: number;
  morningStiffness: number;
  patellarSoreness: number;
  achillesSoreness: number;
  sleepHours: number;
  proteinGrams: number;
  rehabCompletedCount: number;
  readinessStatus: ReadinessStatus;
}

export interface GymDrillItem {
  id: string;
  section: 'warmup' | 'ramp' | 'main' | 'accessory' | 'contrast' | 'rehab';
  sectionLabel: BilingualText;
  name: BilingualText;
  sets: number;
  reps: string;
  loadSpec: BilingualText;
  defaultLoadKg?: number;
  restSeconds: number;
  tempo?: string;
  cue: BilingualText;
}

export interface WaveSquatStep {
  sessionIndex: number;
  dateLabel: string;
  phaseNumber: PhaseNumber;
  prescription: string;
  loadKg: number;
  sets: number;
  reps: string;
  rirNote: BilingualText;
  isBaseline?: boolean;
  isDeload?: boolean;
}

export interface GymPhaseSummary {
  phaseNumber: PhaseNumber;
  dateRange: string;
  weekSpan: number[];
  title: BilingualText;
  goal: BilingualText;
  sprintCapRange: string;
  targetWeightRange: string;
  slots: Record<
    GymDayKey,
    {
      shortTitle: BilingualText;
      shortDetail: BilingualText;
      pillarLabel: BilingualText;
    }
  >;
}

export interface GymDaySession {
  phaseNumber: PhaseNumber;
  dayKey: GymDayKey;
  dayLabel: BilingualText;
  title: BilingualText;
  subtitle: BilingualText;
  durationMin: number;
  isFrenchContrast?: boolean;
  isCourtOptionalAfterJan20?: boolean;
  coachingNote: BilingualText;
  drills: GymDrillItem[];
}

export interface CustomGymPlanOverride {
  planKey: string; // e.g., "p1_tue"
  phaseNumber: PhaseNumber;
  dayKey: GymDayKey;
  removedDrillIds: string[];
  drillAdjustments: Record<
    string,
    {
      sets?: number;
      reps?: string;
      defaultLoadKg?: number;
    }
  >;
  addedDrills: GymDrillItem[];
  updatedAtIso: string;
}

export type CustomGymPlanMap = Record<string, CustomGymPlanOverride>;

export function getGymPlanKey(phaseNumber: PhaseNumber, dayKey: GymDayKey): string {
  return `p${phaseNumber}_${dayKey}`;
}

export interface CourtDrillItem {
  id: string;
  name: BilingualText;
  volume: BilingualText;
  cue: BilingualText;
  useShotTracker?: boolean;
}

export interface CourtModule {
  id: string;
  code: string;
  impactLevel: 'zero' | 'low' | 'moderate' | 'high';
  impactLabel: BilingualText;
  bestWhen: BilingualText;
  title: BilingualText;
  subtitle: BilingualText;
  durationMin: number;
  recommendedShotDrill?: string;
  stageProgressionNote: BilingualText;
  drills: CourtDrillItem[];
}

export interface SciencePaper {
  id: string;
  authors: string;
  year: number;
  journal: string;
  title: BilingualText;
  coreMechanism: BilingualText;
  applicationToYou: BilingualText;
  appliedCycles: string;
}

export interface LibraryDrill {
  id: string;
  name: BilingualText;
  pillar: PillarKey;
  environment: 'gym' | 'court' | 'recovery';
  targetAdaptation: BilingualText;
  protocol: BilingualText;
  biomechanicalCues: BilingualText;
  commonMistake: BilingualText;
  sourceFramework: string;
}

export const DEFAULT_PROFILE: AthleteProfile = {
  ownerId: 'local_athlete',
  heightCm: 181,
  currentWeightKg: 77,
  targetWeightKg: 80,
  standingReachCm: 235,
  priorPeakTouchCm: 315,
  targetTouchCm: 325,
  squat1RmKg: 120,
  bench5x5Kg: 60,
  pullUpMaxReps: 12,
  injurySite: 'hamstring',
  language: 'zh',
  sprintCapPct: 75,
};

export function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function sanitizeString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDayKeyFromIsoDate(isoDate: string): DayKey {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  const map: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[dt.getUTCDay()] ?? 'sat';
}

export function computeReadiness(
  injuryPain: number,
  morningStiffness: number,
  patellarSoreness: number,
  achillesSoreness: number,
  sleepHours: number,
): ReadinessStatus {
  if (injuryPain >= 4 || morningStiffness >= 6 || patellarSoreness >= 5 || achillesSoreness >= 5) {
    return 'deload';
  }
  if (injuryPain >= 2 || morningStiffness >= 4 || patellarSoreness >= 4 || achillesSoreness >= 4 || sleepHours < 6.5) {
    return 'caution';
  }
  return 'ready';
}

export function computeRecommendedSprintCap(
  currentCap: number,
  latestPain: number | null,
  phaseNumber: PhaseNumber,
): number {
  const scheduledCap = phaseNumber === 1 ? 80 : phaseNumber === 2 ? 92 : 100;
  if (latestPain !== null && latestPain >= 3) {
    return Math.max(60, Math.min(currentCap, scheduledCap) - 10);
  }
  if (latestPain !== null && latestPain >= 2) {
    return Math.min(currentCap, scheduledCap);
  }
  return scheduledCap;
}
