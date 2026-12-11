import { useEffect, useState } from 'react';
import { type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  CalendarRange,
  CheckCircle2,
  Cloud,
  Dumbbell,
  Globe,
  LayoutDashboard,
  LogOut,
  Plus,
  Target,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  type AthleteProfile,
  type CustomGymPlanMap,
  type CustomGymPlanOverride,
  type GymDayKey,
  type MetricLog,
  type NavTab,
  type PhaseNumber,
  type RecoveryLog,
  type ShootingLog,
  type WorkoutLog,
  DEFAULT_PROFILE,
  clampNumber,
  computeRecommendedSprintCap,
  getDayKeyFromIsoDate,
  getGymPlanKey,
} from './types';
import {
  addMetricLogCloud,
  addRecoveryLogCloud,
  addShootingLogCloud,
  addWorkoutLogCloud,
  deleteCustomGymPlanCloud,
  deleteUserLogCloud,
  ensureAndLoadProfile,
  loadAllUserLogs,
  saveCustomGymPlanCloud,
  saveProfileCloud,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  updateWorkoutLogCloud,
} from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { GymPlanView } from './components/GymPlanView';
import { GymSessionView, type WorkoutFeedbackPayload } from './components/GymSessionView';
import { CourtHubView } from './components/CourtHubView';
import { ProgressRehabView } from './components/ProgressRehabView';
import {
  SpatialQuickLogDrawer,
  type SpatialSheetMode,
} from './components/SpatialQuickLogDrawer';
import {
  SPRING_LENS,
  SPRING_SHEET,
  SPRING_TACTILE,
  SPRING_VIEW,
  TACTILE_BUTTON_MOTION,
} from './utils/spatialMotion';

const STORAGE_KEYS = {
  profile: 'rimline_profile_v1',
  workouts: 'rimline_workouts_v1',
  shooting: 'rimline_shooting_v1',
  metrics: 'rimline_metrics_v1',
  recovery: 'rimline_recovery_v1',
  customGymPlans: 'rimline_custom_gym_plans_v1',
};

const SEED_WORKOUTS: WorkoutLog[] = [
  {
    id: 'baseline_2026_12_10',
    ownerId: 'local_athlete',
    date: '2026-12-10',
    weekNumber: 1,
    dayKey: 'tue',
    sessionTitle: '[健身房] 下肢最大肌力日（IMG_6581 波浪第 1 次：110 kg 3×3）',
    completedSets: 14,
    totalSets: 14,
    durationMin: 70,
    rpe: 8.5,
    painScore: 1,
    topLoadKg: 110,
    source: 'gym',
    phaseNumber: 1,
    waveIndex: 1,
    rirEstimate: 2,
    drills: [
      {
        drillId: 'gym_tue_warm_p1',
        name: '泡沫轴放松下肢 → 仰卧抓腿踢直 (Askling Extender) 10 次/腿 → 单腿臀桥 3×10 → 连续踝跳 3×10',
        sectionLabel: '1. 热身激活 (15分钟)',
        reps: '15 分钟完整流程',
        loadKg: 0,
        completedSets: 1,
        totalSets: 1,
        setStates: [true],
      },
      {
        drillId: 'gym_tue_ramp_p1',
        name: '空杆 20kg×10 → 60kg×6 → 80kg×3 → 95kg×1',
        sectionLabel: '2. 递增热身',
        reps: '10 / 6 / 3 / 1',
        loadKg: 95,
        completedSets: 4,
        totalSets: 4,
        setStates: [true, true, true, true],
      },
      {
        drillId: 'gym_tue_main_w1',
        name: '杠铃波浪深蹲（第 1 次：110 kg 3×3）',
        sectionLabel: '3. 正式主项 (IMG_6581 波浪)',
        reps: '3',
        loadKg: 110,
        completedSets: 3,
        totalSets: 3,
        setStates: [true, true, true],
      },
      {
        drillId: 'gym_tue_bss_p1',
        name: '保加利亚单腿蹲 3×5/腿（5 秒极慢下放 + 1 秒底停 + 极速起立）',
        sectionLabel: '4. 三阶段离心辅助',
        reps: '5 次/腿',
        loadKg: 24,
        completedSets: 3,
        totalSets: 3,
        setStates: [true, true, true],
      },
      {
        drillId: 'gym_tue_rdl_p1',
        name: '罗马尼亚硬拉（RDL）3×8（下放 3–4 秒）',
        sectionLabel: '4. 后链离心辅助',
        reps: '8',
        loadKg: 60,
        completedSets: 3,
        totalSets: 3,
        setStates: [true, true, true],
      },
    ],
    notes: '[e1RM:122.3] [STR:9] · 12.10 初始基准已完成，下周二 12.15 切入波浪第 2 次 105 kg 4×4。',
  },
];

const SEED_METRICS: MetricLog[] = [
  {
    id: 'baseline_metric_2026_12_10',
    ownerId: 'local_athlete',
    date: '2026-12-10',
    bodyWeightKg: 77,
    touchHeightCm: 306,
    takeoffType: 'oneFoot',
    squatEst1RmKg: 120,
    bench5x5Kg: 60,
    pullUpReps: 12,
    notes: '181 cm / 77 kg 起始基准（70 kg 时期历史峰值 315 cm，目标 2027.02.15 稳控 80 kg + 摸高 325 cm）',
  },
];

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues in private browsing
  }
}

function RimlineShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedPhase, setSelectedPhase] = useState<PhaseNumber>(1);
  const [selectedGymDay, setSelectedGymDay] = useState<GymDayKey>('sat');
  const [selectedWaveIndex, setSelectedWaveIndex] = useState<number>(2);

  const [profile, setProfile] = useState<AthleteProfile>(() =>
    readLocal<AthleteProfile>(STORAGE_KEYS.profile, DEFAULT_PROFILE),
  );
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLog[]>(() =>
    readLocal<WorkoutLog[]>(STORAGE_KEYS.workouts, SEED_WORKOUTS),
  );
  const [shootingLogs, setShootingLogs] = useState<ShootingLog[]>(() =>
    readLocal<ShootingLog[]>(STORAGE_KEYS.shooting, []),
  );
  const [metricLogs, setMetricLogs] = useState<MetricLog[]>(() =>
    readLocal<MetricLog[]>(STORAGE_KEYS.metrics, SEED_METRICS),
  );
  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLog[]>(() =>
    readLocal<RecoveryLog[]>(STORAGE_KEYS.recovery, []),
  );
  const [customGymPlans, setCustomGymPlans] = useState<CustomGymPlanMap>(() =>
    readLocal<CustomGymPlanMap>(STORAGE_KEYS.customGymPlans, {}),
  );

  const [toast, setToast] = useState<string | null>(null);
  const [profilePopoverOpen, setProfilePopoverOpen] = useState(false);
  const [editingWorkoutLog, setEditingWorkoutLog] = useState<WorkoutLog | null>(null);
  const [targetLogDate, setTargetLogDate] = useState<string | null>(null);
  const [timelineFocusDate, setTimelineFocusDate] = useState<string | null>(null);
  const [quickDrawer, setQuickDrawer] = useState<{
    open: boolean;
    mode: SpatialSheetMode;
  }>({ open: false, mode: 'squat' });

  const openQuickDrawer = (mode: SpatialSheetMode = 'squat') => {
    setProfilePopoverOpen(false);
    setQuickDrawer({ open: true, mode });
  };

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  useEffect(() => {
    if (!profilePopoverOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfilePopoverOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profilePopoverOpen]);

  useEffect(() => {
    const unsub = subscribeAuth((firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    const syncFromCloud = async () => {
      setSyncing(true);
      try {
        const cloudProfile = await ensureAndLoadProfile(user.uid, profile);
        const cloudLogs = await loadAllUserLogs(user.uid);
        if (cancelled) return;
        setProfile(cloudProfile);
        writeLocal(STORAGE_KEYS.profile, cloudProfile);

        if (cloudLogs.workoutLogs.length > 0) {
          setWorkoutLogs(cloudLogs.workoutLogs);
          writeLocal(STORAGE_KEYS.workouts, cloudLogs.workoutLogs);
        }
        if (cloudLogs.shootingLogs.length > 0) {
          setShootingLogs(cloudLogs.shootingLogs);
          writeLocal(STORAGE_KEYS.shooting, cloudLogs.shootingLogs);
        }
        if (cloudLogs.metricLogs.length > 0) {
          setMetricLogs(cloudLogs.metricLogs);
          writeLocal(STORAGE_KEYS.metrics, cloudLogs.metricLogs);
        }
        if (cloudLogs.recoveryLogs.length > 0) {
          setRecoveryLogs(cloudLogs.recoveryLogs);
          writeLocal(STORAGE_KEYS.recovery, cloudLogs.recoveryLogs);
        }
        if (Object.keys(cloudLogs.customGymPlans).length > 0) {
          setCustomGymPlans(cloudLogs.customGymPlans);
          writeLocal(STORAGE_KEYS.customGymPlans, cloudLogs.customGymPlans);
        }
      } catch (err) {
        console.error(err);
        showToast(profile.language === 'zh' ? '云端同步失败，已保留本地数据' : 'Cloud sync error; local data kept.');
      } finally {
        if (!cancelled) setSyncing(false);
      }
    };
    void syncFromCloud();
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const isZh = profile.language === 'zh';

  const updateProfile = async (patch: Partial<AthleteProfile>) => {
    const next: AthleteProfile = { ...profile, ...patch };
    setProfile(next);
    writeLocal(STORAGE_KEYS.profile, next);
    if (user) {
      try {
        await saveProfileCloud(user.uid, next);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleToggleLanguage = () => {
    void updateProfile({ language: isZh ? 'en' : 'zh' });
  };

  const handleUpdateStandingReach = async (reachCm: number) => {
    const clamped = clampNumber(Math.round(reachCm), 180, 280);
    await updateProfile({ standingReachCm: clamped });
    showToast(isZh ? `站立摸高已校准为 ${clamped} cm，摸高预测已刷新` : `Standing reach set to ${clamped} cm.`);
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast(isZh ? '已登录 Google，正在同步云端档案与自定义课表' : 'Signed in with Google; syncing cloud logs.');
    } catch (err) {
      console.error(err);
      showToast(isZh ? '登录已取消或失败，您仍可继续本地使用' : 'Sign-in cancelled; local mode active.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    showToast(isZh ? '已退出云端账号，切回本机存储模式' : 'Signed out; local mode active.');
  };

  const handleSaveCustomPlan = async (override: CustomGymPlanOverride) => {
    const next: CustomGymPlanMap = {
      ...customGymPlans,
      [override.planKey]: override,
    };
    setCustomGymPlans(next);
    writeLocal(STORAGE_KEYS.customGymPlans, next);
    if (user) {
      try {
        await saveCustomGymPlanCloud(user.uid, override);
      } catch (err) {
        console.error(err);
      }
    }
    showToast(isZh ? '当日动作调整已保存并同步至打卡页' : 'Custom gym drills saved & synced.');
  };

  const handleResetCustomPlan = async (phase: PhaseNumber, day: GymDayKey) => {
    const key = getGymPlanKey(phase, day);
    const next: CustomGymPlanMap = { ...customGymPlans };
    delete next[key];
    setCustomGymPlans(next);
    writeLocal(STORAGE_KEYS.customGymPlans, next);
    if (user) {
      try {
        await deleteCustomGymPlanCloud(user.uid, key);
      } catch (err) {
        console.error(err);
      }
    }
    showToast(isZh ? '已还原该日默认科学课表' : 'Restored default gym plan for this day.');
  };

  const handleSaveWorkout = async (
    entry: Omit<WorkoutLog, 'id' | 'ownerId'>,
    feedback?: WorkoutFeedbackPayload,
    editingId?: string,
  ) => {
    const sortByDateDesc = (list: WorkoutLog[]) =>
      [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    if (editingId) {
      const existingItem = workoutLogs.find((item) => item.id === editingId);
      const isCloudRecord =
        Boolean(user) &&
        !editingId.startsWith('local_') &&
        !editingId.startsWith('baseline_');

      let updated: WorkoutLog;
      if (isCloudRecord && user) {
        updated = await updateWorkoutLogCloud(user.uid, editingId, entry);
      } else {
        updated = {
          ...entry,
          id: editingId,
          ownerId: existingItem?.ownerId ?? (user ? user.uid : 'local_athlete'),
        };
      }

      const next = sortByDateDesc(
        workoutLogs.map((item) => (item.id === editingId ? updated : item)),
      );
      setWorkoutLogs(next);
      writeLocal(STORAGE_KEYS.workouts, next);
      setEditingWorkoutLog(null);
      setTargetLogDate(null);
      setTimelineFocusDate(entry.date);
    } else if (user) {
      const created = await addWorkoutLogCloud(user.uid, entry);
      const next = sortByDateDesc([created, ...workoutLogs]);
      setWorkoutLogs(next);
      writeLocal(STORAGE_KEYS.workouts, next);
      setTargetLogDate(null);
      setTimelineFocusDate(entry.date);
    } else {
      const localEntry: WorkoutLog = {
        ...entry,
        id: `local_wk_${Date.now()}`,
        ownerId: 'local_athlete',
      };
      const next = sortByDateDesc([localEntry, ...workoutLogs]);
      setWorkoutLogs(next);
      writeLocal(STORAGE_KEYS.workouts, next);
      setTargetLogDate(null);
      setTimelineFocusDate(entry.date);
    }

    // Automatic feedback loop from Gym Check-In -> Athlete Profile & Progress/Rehab model!
    const profilePatch: Partial<AthleteProfile> = {};
    if (feedback?.est1RmKg && feedback.est1RmKg > profile.squat1RmKg) {
      profilePatch.squat1RmKg = Math.round(feedback.est1RmKg);
    }
    if (entry.painScore >= 2) {
      const safeCap = computeRecommendedSprintCap(
        profile.sprintCapPct,
        entry.painScore,
        selectedPhase,
      );
      if (safeCap !== profile.sprintCapPct) {
        profilePatch.sprintCapPct = safeCap;
      }
    }
    if (Object.keys(profilePatch).length > 0) {
      await updateProfile(profilePatch);
    }

    const isCourt = entry.source === 'court' || entry.sessionTitle.includes('[球场自主]');
    if (editingId) {
      showToast(
        isZh
          ? `已更新 ${entry.date} 训练日档案，随时可在「进度与康复」时间轴查看`
          : `Updated ${entry.date} training archive.`,
      );
    } else if (isCourt) {
      showToast(
        isZh
          ? `${entry.date} 球场自主练打卡已保存，已归档至时间轴`
          : `${entry.date} court session archived to timeline.`,
      );
    } else if (feedback?.est1RmKg) {
      showToast(
        isZh
          ? `${entry.date} 打卡已保存！本课推算深蹲 1RM ≈ ${feedback.est1RmKg} kg，已同步至时间轴与预测模型`
          : `Saved ${entry.date}! Est. 1RM ≈ ${feedback.est1RmKg} kg synced to timeline & forecast.`,
      );
    } else {
      showToast(
        isZh
          ? `${entry.date} 健身房打卡已保存，已归档至「进度与康复」每日时间轴`
          : `${entry.date} gym session saved to Daily Timeline.`,
      );
    }
  };

  const handleSaveShooting = async (entry: Omit<ShootingLog, 'id' | 'ownerId'>) => {
    if (user) {
      const created = await addShootingLogCloud(user.uid, entry);
      const next = [created, ...shootingLogs];
      setShootingLogs(next);
      writeLocal(STORAGE_KEYS.shooting, next);
    } else {
      const localEntry: ShootingLog = {
        ...entry,
        id: `local_sh_${Date.now()}`,
        ownerId: 'local_athlete',
      };
      const next = [localEntry, ...shootingLogs];
      setShootingLogs(next);
      writeLocal(STORAGE_KEYS.shooting, next);
    }
    showToast(
      isZh
        ? `6 区投篮已保存（FG ${entry.fgPct}% · eFG ${entry.efgPct}%）`
        : `Shooting saved (${entry.fgPct}% FG · ${entry.efgPct}% eFG).`,
    );
  };

  const handleSaveMetric = async (entry: Omit<MetricLog, 'id' | 'ownerId'>) => {
    if (user) {
      const created = await addMetricLogCloud(user.uid, entry);
      const next = [created, ...metricLogs];
      setMetricLogs(next);
      writeLocal(STORAGE_KEYS.metrics, next);
    } else {
      const localEntry: MetricLog = {
        ...entry,
        id: `local_mt_${Date.now()}`,
        ownerId: 'local_athlete',
      };
      const next = [localEntry, ...metricLogs];
      setMetricLogs(next);
      writeLocal(STORAGE_KEYS.metrics, next);
    }
    await updateProfile({
      currentWeightKg: entry.bodyWeightKg,
      squat1RmKg: entry.squatEst1RmKg,
      bench5x5Kg: entry.bench5x5Kg,
      pullUpMaxReps: entry.pullUpReps,
    });
    showToast(
      isZh
        ? `测试已保存：摸高 ${entry.touchHeightCm} cm · 体重 ${entry.bodyWeightKg} kg`
        : `Test saved: ${entry.touchHeightCm} cm touch · ${entry.bodyWeightKg} kg.`,
    );
  };

  const handleSaveRecovery = async (
    entry: Omit<RecoveryLog, 'id' | 'ownerId'>,
    nextSprintCap: number,
  ) => {
    if (user) {
      const created = await addRecoveryLogCloud(user.uid, entry);
      const next = [created, ...recoveryLogs];
      setRecoveryLogs(next);
      writeLocal(STORAGE_KEYS.recovery, next);
    } else {
      const localEntry: RecoveryLog = {
        ...entry,
        id: `local_rc_${Date.now()}`,
        ownerId: 'local_athlete',
      };
      const next = [localEntry, ...recoveryLogs];
      setRecoveryLogs(next);
      writeLocal(STORAGE_KEYS.recovery, next);
    }
    await updateProfile({ sprintCapPct: nextSprintCap });
    showToast(
      isZh
        ? `恢复打卡已保存 · 当前冲刺上限更新为 ${nextSprintCap}%`
        : `Recovery logged · Sprint cap set to ${nextSprintCap}%.`,
    );
  };

  const handleDeleteLog = async (
    type: 'workoutLogs' | 'shootingLogs' | 'metricLogs' | 'recoveryLogs',
    id: string,
  ) => {
    if (user && !id.startsWith('local_') && !id.startsWith('baseline_')) {
      await deleteUserLogCloud(user.uid, type, id);
    }
    if (type === 'workoutLogs') {
      const next = workoutLogs.filter((i) => i.id !== id);
      setWorkoutLogs(next);
      writeLocal(STORAGE_KEYS.workouts, next);
    } else if (type === 'shootingLogs') {
      const next = shootingLogs.filter((i) => i.id !== id);
      setShootingLogs(next);
      writeLocal(STORAGE_KEYS.shooting, next);
    } else if (type === 'metricLogs') {
      const next = metricLogs.filter((i) => i.id !== id);
      setMetricLogs(next);
      writeLocal(STORAGE_KEYS.metrics, next);
    } else {
      const next = recoveryLogs.filter((i) => i.id !== id);
      setRecoveryLogs(next);
      writeLocal(STORAGE_KEYS.recovery, next);
    }
    showToast(isZh ? '已删除该条记录' : 'Record removed.');
  };

  const handleStartGymSession = (phase: PhaseNumber, day: GymDayKey, waveIndex?: number) => {
    setEditingWorkoutLog(null);
    setTargetLogDate(null);
    setSelectedPhase(phase);
    setSelectedGymDay(day);
    if (waveIndex !== undefined) setSelectedWaveIndex(waveIndex);
    setActiveTab('gymSession');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenGymPlan = (phase: PhaseNumber, day?: GymDayKey, waveIndex?: number) => {
    setSelectedPhase(phase);
    if (day) setSelectedGymDay(day);
    if (waveIndex !== undefined) setSelectedWaveIndex(waveIndex);
    setActiveTab('gymPlan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditWorkoutLog = (log: WorkoutLog) => {
    setEditingWorkoutLog(log);
    setTargetLogDate(log.date);
    const isCourt = log.source === 'court' || log.sessionTitle.includes('[球场自主]');
    if (isCourt) {
      setActiveTab('courtHub');
    } else {
      if (log.phaseNumber) {
        setSelectedPhase(log.phaseNumber);
      }
      const validGymDays: GymDayKey[] = ['mon', 'tue', 'thu', 'sat'];
      if (validGymDays.includes(log.dayKey as GymDayKey)) {
        setSelectedGymDay(log.dayKey as GymDayKey);
      } else if (log.sessionTitle.includes('深蹲') || log.sessionTitle.includes('下肢')) {
        setSelectedGymDay('tue');
      }
      if (log.waveIndex) {
        setSelectedWaveIndex(log.waveIndex);
      }
      setActiveTab('gymSession');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackfillGymDate = (isoDate: string) => {
    setEditingWorkoutLog(null);
    setTargetLogDate(isoDate);
    const weekday = getDayKeyFromIsoDate(isoDate);
    const validGymDays: GymDayKey[] = ['mon', 'tue', 'thu', 'sat'];
    if (validGymDays.includes(weekday as GymDayKey)) {
      setSelectedGymDay(weekday as GymDayKey);
    }
    setActiveTab('gymSession');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackfillCourtDate = (isoDate: string) => {
    setEditingWorkoutLog(null);
    setTargetLogDate(isoDate);
    setActiveTab('courtHub');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewInTimeline = (isoDate: string) => {
    setTimelineFocusDate(isoDate);
    setEditingWorkoutLog(null);
    setActiveTab('progress');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: { key: NavTab; zh: string; en: string; icon: typeof LayoutDashboard }[] = [
    { key: 'overview', zh: '总览', en: 'Overview', icon: LayoutDashboard },
    { key: 'gymPlan', zh: '健身房周期', en: 'Gym Plan', icon: CalendarRange },
    { key: 'gymSession', zh: '健身房打卡', en: 'Gym Log', icon: Dumbbell },
    { key: 'courtHub', zh: '篮球自主练', en: 'Court Hub', icon: Target },
    { key: 'progress', zh: '进度与康复', en: 'Progress', icon: Activity },
  ];

  const pageHeading = navItems.find((i) => i.key === activeTab)?.[profile.language] ?? 'Rimline';

  const handleSelectNavTab = (tab: NavTab) => {
    if (tab !== 'gymSession' && tab !== 'courtHub') {
      setEditingWorkoutLog(null);
      setTargetLogDate(null);
    }
    setActiveTab(tab);
    setProfilePopoverOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="relative min-h-screen lab-canvas text-zinc-50 flex flex-col overflow-x-clip">
      {/* Subtle Deep Tinted Spatial Glow Behind Smoked Obsidian Glass */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="spatial-ambient-a absolute -top-40 -left-24 w-[620px] h-[460px] rounded-full blur-[135px]"
          style={{
            background:
              'radial-gradient(circle, rgba(56,189,248,0.15) 0%, rgba(30,64,175,0.08) 44%, rgba(0,0,0,0) 74%)',
          }}
        />
        <div
          className="spatial-ambient-b absolute top-[24%] -right-28 w-[580px] h-[480px] rounded-full blur-[140px]"
          style={{
            background:
              'radial-gradient(circle, rgba(124,58,237,0.14) 0%, rgba(67,56,202,0.06) 46%, rgba(0,0,0,0) 76%)',
          }}
        />
        <div
          className="spatial-ambient-c absolute -bottom-32 left-[20%] w-[560px] h-[400px] rounded-full blur-[140px]"
          style={{
            background:
              'radial-gradient(circle, rgba(14,165,233,0.11) 0%, rgba(109,40,217,0.06) 45%, rgba(0,0,0,0) 76%)',
          }}
        />
      </div>

      {/* Spatial Foreground Workspace — Gently Recedes in 3D When Bottom Sheet Emerges */}
      <motion.div
        animate={{
          scale: quickDrawer.open ? 0.965 : 1,
          opacity: quickDrawer.open ? 0.76 : 1,
        }}
        transition={SPRING_SHEET}
        className="relative z-10 flex-1 flex flex-col origin-top"
      >
      {/* Minimal Sticky Liquid Glass Top Bar */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 liquid-glass-header">
        <div className="w-full max-w-6xl h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => handleSelectNavTab('overview')}
              className="font-display text-2xl font-bold tracking-tight text-white hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              Rimline
            </motion.button>
            <span className="hidden sm:inline text-xs font-mono text-white/20" aria-hidden="true">
              /
            </span>
            <span className="hidden sm:inline text-xs font-medium text-zinc-300 truncate">
              {pageHeading}
            </span>
            <span className="hidden md:inline text-xs font-mono text-white/20" aria-hidden="true">
              ·
            </span>
            <span className="hidden md:inline text-xs font-mono text-zinc-500 truncate tabular-nums">
              {isZh
                ? `阶段 ${selectedPhase} · ${profile.currentWeightKg.toFixed(1)}→${profile.targetWeightKg}kg · ${profile.targetTouchCm}cm`
                : `Phase ${selectedPhase} · ${profile.currentWeightKg.toFixed(1)}→${profile.targetWeightKg}kg · ${profile.targetTouchCm}cm`}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {/* Athlete Profile / Cloud Sync / Language Glass Popover Trigger */}
            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              aria-label={isZh ? '运动员档案与同步设置' : 'Athlete profile and sync'}
              aria-expanded={profilePopoverOpen}
              onClick={() => setProfilePopoverOpen((prev) => !prev)}
              className={`btn-glass inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 min-h-[40px] ${
                profilePopoverOpen ? 'border-white/35 bg-white/15 text-white' : ''
              }`}
            >
              <UserIcon className="w-3.5 h-3.5 text-zinc-200 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-mono tabular-nums text-zinc-200">
                {user
                  ? syncing
                    ? isZh
                      ? '同步中'
                      : 'Sync'
                    : isZh
                      ? '已云同步'
                      : 'Synced'
                  : isZh
                    ? '档案 · 云端'
                    : 'Profile'}
              </span>
            </motion.button>

            <motion.button
              type="button"
              {...TACTILE_BUTTON_MOTION}
              onClick={() => openQuickDrawer('squat')}
              className="btn-shimmer inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-full whitespace-nowrap shrink-0 min-h-[40px] shadow-[0_8px_24px_rgba(255,255,255,0.2)]"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              <span>{isZh ? '极速记录' : 'Quick Log'}</span>
            </motion.button>

            {/* Translucent Liquid Glass Profile & Sync Popover */}
            <AnimatePresence>
              {profilePopoverOpen && (
                <>
                  <button
                    type="button"
                    aria-label={isZh ? '关闭设置面板' : 'Close popover'}
                    onClick={() => setProfilePopoverOpen(false)}
                    className="fixed inset-0 z-40 cursor-default bg-black/35"
                  />
                  <motion.div
                    role="dialog"
                    aria-label={isZh ? '运动员档案与同步' : 'Athlete Profile & Sync'}
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="liquid-glass-popover fixed sm:absolute right-4 sm:right-0 top-16 sm:top-12 z-50 w-[calc(100vw-32px)] sm:w-[300px] rounded-2xl p-4 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-400">
                          {isZh ? '运动员基准档案' : 'Athlete Baseline'}
                        </p>
                        <p className="font-mono text-sm font-semibold text-white tabular-nums mt-0.5">
                          {profile.heightCm} cm · {profile.currentWeightKg.toFixed(1)} → {profile.targetWeightKg} kg
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProfilePopoverOpen(false)}
                        aria-label={isZh ? '关闭' : 'Close'}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="rounded-xl bg-black/45 border border-white/10 p-3 grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
                      <div>
                        <span className="text-zinc-500 block text-[10px]">
                          {isZh ? '目标摸高' : 'Target Touch'}
                        </span>
                        <span className="text-white font-semibold">{profile.targetTouchCm} cm</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[10px]">
                          {isZh ? '深蹲估算 1RM' : 'Squat 1RM'}
                        </span>
                        <span className="text-white font-semibold">{profile.squat1RmKg} kg</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[10px]">
                          {isZh ? '周期截止' : 'Target Date'}
                        </span>
                        <span className="text-zinc-200">2027.02.15</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[10px]">
                          {isZh ? '冲刺上限' : 'Sprint Cap'}
                        </span>
                        <span className="text-emerald-400 font-semibold">{profile.sprintCapPct}%</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={handleToggleLanguage}
                        className="btn-glass inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono font-medium rounded-xl whitespace-nowrap shrink-0 min-h-[40px]"
                      >
                        <Globe className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                        <span>{isZh ? 'EN' : '中文'}</span>
                      </motion.button>

                      {user ? (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => {
                            setProfilePopoverOpen(false);
                            void handleSignOut();
                          }}
                          className="btn-glass flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl whitespace-nowrap min-h-[40px]"
                        >
                          <LogOut className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                          <span>{syncing ? (isZh ? '同步中...' : 'Syncing') : isZh ? '退出云同步' : 'Sign Out'}</span>
                        </motion.button>
                      ) : (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => {
                            setProfilePopoverOpen(false);
                            void handleGoogleSignIn();
                          }}
                          className="btn-shimmer flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap min-h-[40px]"
                        >
                          <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isZh ? 'Google 云同步' : 'Cloud Sync'}</span>
                        </motion.button>
                      )}
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Main Workspace Canvas — Full-Width Centered OLED Layout */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28 sm:pb-32">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={SPRING_VIEW}
            style={{ willChange: 'transform, opacity' }}
          >
            {activeTab === 'overview' && (
              <OverviewView
                profile={profile}
                selectedPhase={selectedPhase}
                workoutLogs={workoutLogs}
                shootingLogs={shootingLogs}
                metricLogs={metricLogs}
                recoveryLogs={recoveryLogs}
                customGymPlans={customGymPlans}
                onStartGymSession={handleStartGymSession}
                onOpenGymPlan={handleOpenGymPlan}
                onOpenCourtHub={() => handleSelectNavTab('courtHub')}
                onOpenProgress={() => handleSelectNavTab('progress')}
                onOpenQuickDrawer={openQuickDrawer}
              />
            )}

            {activeTab === 'gymPlan' && (
              <GymPlanView
                profile={profile}
                selectedPhase={selectedPhase}
                selectedGymDay={selectedGymDay}
                selectedWaveIndex={selectedWaveIndex}
                workoutLogs={workoutLogs}
                customGymPlans={customGymPlans}
                onSelectPhase={setSelectedPhase}
                onSelectGymDay={setSelectedGymDay}
                onSelectWaveIndex={setSelectedWaveIndex}
                onStartGymSession={handleStartGymSession}
                onSaveCustomPlan={handleSaveCustomPlan}
                onResetCustomPlan={handleResetCustomPlan}
              />
            )}

            {activeTab === 'gymSession' && (
              <GymSessionView
                profile={profile}
                phaseNumber={selectedPhase}
                dayKey={selectedGymDay}
                waveIndex={selectedWaveIndex}
                customGymPlans={customGymPlans}
                targetDate={targetLogDate}
                editingLog={
                  editingWorkoutLog &&
                  editingWorkoutLog.source !== 'court' &&
                  !editingWorkoutLog.sessionTitle.includes('[球场自主]')
                    ? editingWorkoutLog
                    : null
                }
                onCancelEditing={() => {
                  setEditingWorkoutLog(null);
                  setTargetLogDate(null);
                }}
                onViewInTimeline={handleViewInTimeline}
                onChangeSelection={(phase, day, waveIdx) => {
                  setSelectedPhase(phase);
                  setSelectedGymDay(day);
                  if (waveIdx !== undefined) setSelectedWaveIndex(waveIdx);
                }}
                onSaveCustomPlan={handleSaveCustomPlan}
                onResetCustomPlan={handleResetCustomPlan}
                onSaveWorkout={handleSaveWorkout}
              />
            )}

            {activeTab === 'courtHub' && (
              <CourtHubView
                profile={profile}
                selectedPhase={selectedPhase}
                workoutLogs={workoutLogs}
                targetDate={targetLogDate}
                editingLog={
                  editingWorkoutLog &&
                  (editingWorkoutLog.source === 'court' ||
                    editingWorkoutLog.sessionTitle.includes('[球场自主]'))
                    ? editingWorkoutLog
                    : null
                }
                onCancelEditing={() => {
                  setEditingWorkoutLog(null);
                  setTargetLogDate(null);
                }}
                onSaveCourtWorkout={(log, editingId) =>
                  handleSaveWorkout(log, undefined, editingId)
                }
                onSaveShooting={handleSaveShooting}
              />
            )}

            {activeTab === 'progress' && (
              <ProgressRehabView
                profile={profile}
                selectedPhase={selectedPhase}
                workoutLogs={workoutLogs}
                shootingLogs={shootingLogs}
                metricLogs={metricLogs}
                recoveryLogs={recoveryLogs}
                customGymPlans={customGymPlans}
                initialSelectedDate={timelineFocusDate}
                onEditWorkout={handleEditWorkoutLog}
                onBackfillGym={handleBackfillGymDate}
                onBackfillCourt={handleBackfillCourtDate}
                onUpdateStandingReach={handleUpdateStandingReach}
                onSaveMetric={handleSaveMetric}
                onSaveRecovery={handleSaveRecovery}
                onDeleteLog={handleDeleteLog}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>
      </motion.div>

      {/* Unified Floating iOS 27 Liquid Glass Bottom Pill Dock (All Devices) */}
      <nav
        aria-label={isZh ? '底部液态玻璃导航栏' : 'Primary Liquid Glass Dock'}
        className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-20px)] max-w-[468px]"
      >
        <div className="liquid-glass-dock rounded-full p-1.5 grid grid-cols-5 items-center gap-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <motion.button
                key={item.key}
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.92 }}
                transition={SPRING_TACTILE}
                onClick={() => handleSelectNavTab(item.key)}
                className={`relative min-h-[50px] sm:min-h-[54px] px-1 flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
                  active
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="liquidGlassDockLens"
                    transition={SPRING_LENS}
                    className="liquid-glass-lens absolute inset-0 rounded-full"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`relative z-10 w-[18px] h-[18px] sm:w-[19px] sm:h-[19px] transition-all ${
                    active ? 'text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.48)]' : ''
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`relative z-10 text-[10px] sm:text-[11px] font-medium whitespace-nowrap leading-none tracking-tight ${
                    active ? 'text-white font-semibold' : ''
                  }`}
                >
                  {item[profile.language]}
                </span>
              </motion.button>
            );
          })}
        </div>
      </nav>

      {/* Zero-Friction Spatial Frosted Glass Bottom Drawer */}
      <SpatialQuickLogDrawer
        open={quickDrawer.open}
        initialMode={quickDrawer.mode}
        profile={profile}
        selectedPhase={selectedPhase}
        latestMetric={metricLogs[0]}
        latestRecovery={recoveryLogs[0]}
        onClose={() => setQuickDrawer((prev) => ({ ...prev, open: false }))}
        onSaveWorkout={(entry, feedback) => handleSaveWorkout(entry, feedback)}
        onSaveMetric={handleSaveMetric}
        onSaveRecovery={handleSaveRecovery}
      />

      {/* Spring-Animated Liquid Glass Status Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={SPRING_SHEET}
            className="liquid-glass-popover fixed bottom-24 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-50 text-zinc-50 text-xs font-medium px-4 py-3 rounded-2xl w-[calc(100%-32px)] sm:w-auto sm:max-w-sm flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed">{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <RimlineShell />
      </MotionConfig>
    </ErrorBoundary>
  );
}
