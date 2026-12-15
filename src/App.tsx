import { useEffect, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  AnimatePresence,
  LayoutGroup,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import {
  Activity,
  CalendarRange,
  CheckCircle2,
  Cloud,
  Download,
  Dumbbell,
  Globe,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Target,
  Upload,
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
import { triggerHaptic } from './utils/haptics';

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
  const [signingIn, setSigningIn] = useState(false);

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
    originCardId: string | null;
  }>({ open: false, mode: 'squat', originCardId: null });

  const openQuickDrawer = (
    mode: SpatialSheetMode = 'squat',
    originCardId: string | null = null,
  ) => {
    setProfilePopoverOpen(false);
    setQuickDrawer({ open: true, mode, originCardId });
  };

  // 1:1 Gesture-linked background spatial depth (zero React re-renders during drag)
  const sheetDragY = useMotionValue(0);
  const sheetOpenProgress = useMotionValue(0);
  useEffect(() => {
    const controls = animate(sheetOpenProgress, quickDrawer.open ? 1 : 0, SPRING_SHEET);
    return () => controls.stop();
  }, [quickDrawer.open, sheetOpenProgress]);

  const effectiveDepth = useTransform(
    [sheetOpenProgress, sheetDragY],
    ([openVal, dragY]: number[]) => {
      const dragProgress = Math.max(0, Math.min(1, dragY / 340));
      return Math.max(0, Math.min(1, openVal * (1 - dragProgress)));
    },
  );
  const workspaceScale = useTransform(effectiveDepth, [0, 1], [1, 0.955]);
  const workspaceOpacity = useTransform(effectiveDepth, [0, 1], [1, 0.72]);
  const workspaceRadius = useTransform(effectiveDepth, [0, 1], [0, 22]);

  // Continuous press-and-scrub liquid glass bottom dock with velocity-driven lens stretch
  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const isDockScrubbingRef = useRef(false);
  const lastScrubTabRef = useRef<NavTab>('overview');
  const [dockScrubbing, setDockScrubbing] = useState(false);
  const dockPointerX = useMotionValue(0);
  const dockPointerVelocity = useVelocity(dockPointerX);
  const dockLensScaleXRaw = useTransform(
    dockPointerVelocity,
    [-1200, 0, 1200],
    [1.14, 1, 1.14],
  );
  const dockLensScaleYRaw = useTransform(
    dockPointerVelocity,
    [-1200, 0, 1200],
    [0.92, 1, 0.92],
  );
  const dockLensScaleX = useSpring(dockLensScaleXRaw, {
    stiffness: 420,
    damping: 28,
    mass: 0.65,
  });
  const dockLensScaleY = useSpring(dockLensScaleYRaw, {
    stiffness: 420,
    damping: 28,
    mass: 0.65,
  });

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

  const ensuredProfileUidRef = useRef<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  const sortByDateDesc = <T extends { date: string }>(list: T[]): T[] =>
    [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const ensureCloudProfileReady = async (uid: string) => {
    if (ensuredProfileUidRef.current === uid) return;
    await ensureAndLoadProfile(uid, readLocal<AthleteProfile>(STORAGE_KEYS.profile, profile));
    ensuredProfileUidRef.current = uid;
  };

  const syncBidirectionalCloud = async (activeUser: User, showFeedbackToast = false) => {
    setSyncing(true);
    try {
      const localProfile = readLocal<AthleteProfile>(STORAGE_KEYS.profile, profile);
      const cloudProfile = await ensureAndLoadProfile(activeUser.uid, localProfile);
      ensuredProfileUidRef.current = activeUser.uid;
      setProfile(cloudProfile);
      writeLocal(STORAGE_KEYS.profile, cloudProfile);

      const cloudLogs = await loadAllUserLogs(activeUser.uid);

      // Merge & auto-push local-only workout logs without EVER overwriting local history
      const localWorkouts = readLocal<WorkoutLog[]>(STORAGE_KEYS.workouts, []);
      const cloudWorkoutSigs = new Set(
        cloudLogs.workoutLogs.map(
          (w) => `${w.date}|${w.sessionTitle}|${w.topLoadKg}|${w.completedSets}`,
        ),
      );
      const pendingWorkouts = localWorkouts.filter(
        (w) =>
          w.id.startsWith('local_') &&
          !cloudWorkoutSigs.has(
            `${w.date}|${w.sessionTitle}|${w.topLoadKg}|${w.completedSets}`,
          ),
      );
      const pushedWorkouts: WorkoutLog[] = [];
      const failedLocalWorkouts: WorkoutLog[] = [];
      for (const localItem of pendingWorkouts) {
        try {
          const { id: _id, ownerId: _owner, ...entry } = localItem;
          void _id;
          void _owner;
          const uploaded = await addWorkoutLogCloud(activeUser.uid, entry);
          pushedWorkouts.push(uploaded);
        } catch (err) {
          console.error('Pending workout push failed, preserving locally:', err);
          failedLocalWorkouts.push(localItem);
        }
      }
      const mergedWorkouts = sortByDateDesc([
        ...pushedWorkouts,
        ...cloudLogs.workoutLogs,
        ...failedLocalWorkouts,
      ]);
      const finalWorkouts =
        mergedWorkouts.length > 0
          ? mergedWorkouts
          : localWorkouts.length > 0
            ? localWorkouts
            : SEED_WORKOUTS;
      setWorkoutLogs(finalWorkouts);
      writeLocal(STORAGE_KEYS.workouts, finalWorkouts);

      // Merge & auto-push local-only shooting logs
      const localShooting = readLocal<ShootingLog[]>(STORAGE_KEYS.shooting, []);
      const cloudShootingSigs = new Set(
        cloudLogs.shootingLogs.map((s) => `${s.date}|${s.drillName}|${s.totalMade}|${s.totalAtt}`),
      );
      const pendingShooting = localShooting.filter(
        (s) =>
          s.id.startsWith('local_') &&
          !cloudShootingSigs.has(`${s.date}|${s.drillName}|${s.totalMade}|${s.totalAtt}`),
      );
      const pushedShooting: ShootingLog[] = [];
      const failedShooting: ShootingLog[] = [];
      for (const item of pendingShooting) {
        try {
          const { id: _id, ownerId: _owner, ...entry } = item;
          void _id;
          void _owner;
          pushedShooting.push(await addShootingLogCloud(activeUser.uid, entry));
        } catch {
          failedShooting.push(item);
        }
      }
      const finalShooting = sortByDateDesc([
        ...pushedShooting,
        ...cloudLogs.shootingLogs,
        ...failedShooting,
      ]);
      setShootingLogs(finalShooting);
      writeLocal(STORAGE_KEYS.shooting, finalShooting);

      // Merge & auto-push local-only metric logs
      const localMetrics = readLocal<MetricLog[]>(STORAGE_KEYS.metrics, []);
      const cloudMetricSigs = new Set(
        cloudLogs.metricLogs.map(
          (m) => `${m.date}|${m.touchHeightCm}|${m.bodyWeightKg}|${m.squatEst1RmKg}`,
        ),
      );
      const pendingMetrics = localMetrics.filter(
        (m) =>
          m.id.startsWith('local_') &&
          !cloudMetricSigs.has(
            `${m.date}|${m.touchHeightCm}|${m.bodyWeightKg}|${m.squatEst1RmKg}`,
          ),
      );
      const pushedMetrics: MetricLog[] = [];
      const failedMetrics: MetricLog[] = [];
      for (const item of pendingMetrics) {
        try {
          const { id: _id, ownerId: _owner, ...entry } = item;
          void _id;
          void _owner;
          pushedMetrics.push(await addMetricLogCloud(activeUser.uid, entry));
        } catch {
          failedMetrics.push(item);
        }
      }
      const mergedMetrics = sortByDateDesc([
        ...pushedMetrics,
        ...cloudLogs.metricLogs,
        ...failedMetrics,
      ]);
      const finalMetrics =
        mergedMetrics.length > 0
          ? mergedMetrics
          : localMetrics.length > 0
            ? localMetrics
            : SEED_METRICS;
      setMetricLogs(finalMetrics);
      writeLocal(STORAGE_KEYS.metrics, finalMetrics);

      // Merge & auto-push local-only recovery logs
      const localRecovery = readLocal<RecoveryLog[]>(STORAGE_KEYS.recovery, []);
      const cloudRecoverySigs = new Set(
        cloudLogs.recoveryLogs.map(
          (r) => `${r.date}|${r.injuryPain}|${r.sleepHours}|${r.proteinGrams}`,
        ),
      );
      const pendingRecovery = localRecovery.filter(
        (r) =>
          r.id.startsWith('local_') &&
          !cloudRecoverySigs.has(
            `${r.date}|${r.injuryPain}|${r.sleepHours}|${r.proteinGrams}`,
          ),
      );
      const pushedRecovery: RecoveryLog[] = [];
      const failedRecovery: RecoveryLog[] = [];
      for (const item of pendingRecovery) {
        try {
          const { id: _id, ownerId: _owner, ...entry } = item;
          void _id;
          void _owner;
          pushedRecovery.push(await addRecoveryLogCloud(activeUser.uid, entry));
        } catch {
          failedRecovery.push(item);
        }
      }
      const finalRecovery = sortByDateDesc([
        ...pushedRecovery,
        ...cloudLogs.recoveryLogs,
        ...failedRecovery,
      ]);
      setRecoveryLogs(finalRecovery);
      writeLocal(STORAGE_KEYS.recovery, finalRecovery);

      // Merge custom gym plans (keep local overrides alongside cloud overrides)
      const localCustomPlans = readLocal<CustomGymPlanMap>(STORAGE_KEYS.customGymPlans, {});
      const mergedCustomPlans: CustomGymPlanMap = {
        ...localCustomPlans,
        ...cloudLogs.customGymPlans,
      };
      if (Object.keys(mergedCustomPlans).length > 0) {
        setCustomGymPlans(mergedCustomPlans);
        writeLocal(STORAGE_KEYS.customGymPlans, mergedCustomPlans);
      }

      const pushedTotal =
        pushedWorkouts.length +
        pushedShooting.length +
        pushedMetrics.length +
        pushedRecovery.length;
      if (showFeedbackToast) {
        showToast(
          cloudProfile.language === 'zh'
            ? pushedTotal > 0
              ? `云端双向同步完成：已上传 ${pushedTotal} 条本机记录，共 ${finalWorkouts.length} 次训练档案`
              : `云端双向同步完成：当前共安全存档 ${finalWorkouts.length} 次训练档案`
            : `Cloud sync complete: ${pushedTotal} pushed, ${finalWorkouts.length} workouts archived.`,
        );
      } else if (pushedTotal > 0) {
        showToast(
          cloudProfile.language === 'zh'
            ? `已自动将本机 ${pushedTotal} 条训练记录备份到云端`
            : `Auto-synced ${pushedTotal} local records to cloud.`,
        );
      }
    } catch (err) {
      console.error(err);
      showToast(
        profile.language === 'zh'
          ? '云端同步暂不可用，所有本机训练记录均已安全保留'
          : 'Cloud sync unavailable; all local records safely preserved.',
      );
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (!authReady || !user) {
      ensuredProfileUidRef.current = null;
      return;
    }
    void syncBidirectionalCloud(user, false);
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

  const handleApplyProfilePatch = async (patch: Partial<AthleteProfile>, toastMsg?: string) => {
    await updateProfile(patch);
    if (toastMsg) {
      showToast(toastMsg);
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
    if (signingIn) return;
    setSigningIn(true);
    try {
      const outcome = await signInWithGoogle();
      if (outcome.status === 'signed_in') {
        showToast(
          isZh
            ? '已登录 Google，正在同步云端档案与自定义课表'
            : 'Signed in with Google; syncing cloud logs.',
        );
      } else if (outcome.status === 'cancelled') {
        showToast(
          isZh
            ? '已取消 Google 登录，本机训练记录将继续安全保存'
            : 'Sign-in window closed; local mode remains active.',
        );
      } else if (outcome.status === 'popup_blocked') {
        showToast(
          isZh
            ? '浏览器拦截了登录弹窗，请允许本页弹窗后重试'
            : 'Pop-up was blocked by your browser. Please allow pop-ups and try again.',
        );
      } else {
        showToast(
          isZh
            ? 'Google 登录暂时不可用，您仍可继续本地记录并导出备份'
            : 'Google sign-in unavailable right now; local mode active.',
        );
      }
    } finally {
      setSigningIn(false);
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
    let cloudSynced = false;

    if (editingId) {
      const existingItem = workoutLogs.find((item) => item.id === editingId);
      const localUpdated: WorkoutLog = {
        ...entry,
        id: editingId,
        ownerId: existingItem?.ownerId ?? (user ? user.uid : 'local_athlete'),
      };
      // 1. Local-first guaranteed persistence immediately
      const optimistic = sortByDateDesc(
        workoutLogs.map((item) => (item.id === editingId ? localUpdated : item)),
      );
      setWorkoutLogs(optimistic);
      writeLocal(STORAGE_KEYS.workouts, optimistic);
      setEditingWorkoutLog(null);
      setTargetLogDate(null);
      setTimelineFocusDate(entry.date);

      // 2. Resilient cloud update / promotion
      if (user) {
        try {
          await ensureCloudProfileReady(user.uid);
          const isCloudRecord =
            !editingId.startsWith('local_') && !editingId.startsWith('baseline_');
          const synced = isCloudRecord
            ? await updateWorkoutLogCloud(user.uid, editingId, entry)
            : await addWorkoutLogCloud(user.uid, entry);
          cloudSynced = true;
          setWorkoutLogs((prev) => {
            const next = sortByDateDesc(
              prev.map((item) => (item.id === editingId ? synced : item)),
            );
            writeLocal(STORAGE_KEYS.workouts, next);
            return next;
          });
        } catch (err) {
          console.error('Cloud workout update failed, local copy preserved:', err);
        }
      }
    } else {
      const tempLocalId = `local_wk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const localEntry: WorkoutLog = {
        ...entry,
        id: tempLocalId,
        ownerId: user ? user.uid : 'local_athlete',
      };
      // 1. Local-first guaranteed persistence immediately (NEVER lose a save!)
      const optimistic = sortByDateDesc([localEntry, ...workoutLogs]);
      setWorkoutLogs(optimistic);
      writeLocal(STORAGE_KEYS.workouts, optimistic);
      setTargetLogDate(null);
      setTimelineFocusDate(entry.date);

      // 2. Resilient cloud backup
      if (user) {
        try {
          await ensureCloudProfileReady(user.uid);
          const created = await addWorkoutLogCloud(user.uid, entry);
          cloudSynced = true;
          setWorkoutLogs((prev) => {
            const next = sortByDateDesc(
              prev.map((item) => (item.id === tempLocalId ? created : item)),
            );
            writeLocal(STORAGE_KEYS.workouts, next);
            return next;
          });
        } catch (err) {
          console.error('Cloud workout write failed, local copy preserved:', err);
        }
      }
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

    const syncSuffix = user
      ? cloudSynced
        ? isZh
          ? '（已双存本机+云端）'
          : ' (Local + Cloud)'
        : isZh
          ? '（已存本机，待云端自动补传）'
          : ' (Saved locally; queued for cloud)'
      : isZh
        ? '（已存本机，登录 Google 可跨设备云备份）'
        : ' (Saved locally)';

    const isCourt = entry.source === 'court' || entry.sessionTitle.includes('[球场自主]');
    if (editingId) {
      showToast(
        isZh
          ? `已更新 ${entry.date} 训练档案${syncSuffix}`
          : `Updated ${entry.date} archive${syncSuffix}`,
      );
    } else if (isCourt) {
      showToast(
        isZh
          ? `${entry.date} 球场训练已存档${syncSuffix}`
          : `${entry.date} court session archived${syncSuffix}`,
      );
    } else if (feedback?.est1RmKg) {
      showToast(
        isZh
          ? `${entry.date} 打卡已存档！推算 1RM ≈ ${feedback.est1RmKg} kg${syncSuffix}`
          : `Saved ${entry.date}! Est. 1RM ≈ ${feedback.est1RmKg} kg${syncSuffix}`,
      );
    } else {
      showToast(
        isZh
          ? `${entry.date} 训练记录已存档${syncSuffix}`
          : `${entry.date} workout archived${syncSuffix}`,
      );
    }
  };

  const handleSaveShooting = async (entry: Omit<ShootingLog, 'id' | 'ownerId'>) => {
    const tempId = `local_sh_${Date.now()}`;
    const localEntry: ShootingLog = {
      ...entry,
      id: tempId,
      ownerId: user ? user.uid : 'local_athlete',
    };
    const optimistic = sortByDateDesc([localEntry, ...shootingLogs]);
    setShootingLogs(optimistic);
    writeLocal(STORAGE_KEYS.shooting, optimistic);

    if (user) {
      try {
        await ensureCloudProfileReady(user.uid);
        const created = await addShootingLogCloud(user.uid, entry);
        setShootingLogs((prev) => {
          const next = sortByDateDesc(prev.map((i) => (i.id === tempId ? created : i)));
          writeLocal(STORAGE_KEYS.shooting, next);
          return next;
        });
      } catch (err) {
        console.error('Cloud shooting write failed, local preserved:', err);
      }
    }
    showToast(
      isZh
        ? `6 区投篮已保存（FG ${entry.fgPct}% · eFG ${entry.efgPct}%）`
        : `Shooting saved (${entry.fgPct}% FG · ${entry.efgPct}% eFG).`,
    );
  };

  const handleSaveMetric = async (entry: Omit<MetricLog, 'id' | 'ownerId'>) => {
    const tempId = `local_mt_${Date.now()}`;
    const localEntry: MetricLog = {
      ...entry,
      id: tempId,
      ownerId: user ? user.uid : 'local_athlete',
    };
    const optimistic = sortByDateDesc([localEntry, ...metricLogs]);
    setMetricLogs(optimistic);
    writeLocal(STORAGE_KEYS.metrics, optimistic);

    if (user) {
      try {
        await ensureCloudProfileReady(user.uid);
        const created = await addMetricLogCloud(user.uid, entry);
        setMetricLogs((prev) => {
          const next = sortByDateDesc(prev.map((i) => (i.id === tempId ? created : i)));
          writeLocal(STORAGE_KEYS.metrics, next);
          return next;
        });
      } catch (err) {
        console.error('Cloud metric write failed, local preserved:', err);
      }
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
    const tempId = `local_rc_${Date.now()}`;
    const localEntry: RecoveryLog = {
      ...entry,
      id: tempId,
      ownerId: user ? user.uid : 'local_athlete',
    };
    const optimistic = sortByDateDesc([localEntry, ...recoveryLogs]);
    setRecoveryLogs(optimistic);
    writeLocal(STORAGE_KEYS.recovery, optimistic);

    if (user) {
      try {
        await ensureCloudProfileReady(user.uid);
        const created = await addRecoveryLogCloud(user.uid, entry);
        setRecoveryLogs((prev) => {
          const next = sortByDateDesc(prev.map((i) => (i.id === tempId ? created : i)));
          writeLocal(STORAGE_KEYS.recovery, next);
          return next;
        });
      } catch (err) {
        console.error('Cloud recovery write failed, local preserved:', err);
      }
    }
    await updateProfile({ sprintCapPct: nextSprintCap });
    showToast(
      isZh
        ? `恢复打卡已保存 · 当前冲刺上限更新为 ${nextSprintCap}%`
        : `Recovery logged · Sprint cap set to ${nextSprintCap}%.`,
    );
  };

  const handleExportArchiveJson = () => {
    const payload = {
      app: 'Rimline',
      version: 1,
      exportedAt: new Date().toISOString(),
      profile,
      workoutLogs,
      shootingLogs,
      metricLogs,
      recoveryLogs,
      customGymPlans,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rimline-training-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      isZh
        ? `已导出完整训练备份（共 ${workoutLogs.length} 次训练记录）`
        : `Exported backup (${workoutLogs.length} workouts).`,
    );
  };

  const handleImportArchiveJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        workoutLogs?: WorkoutLog[];
        shootingLogs?: ShootingLog[];
        metricLogs?: MetricLog[];
        recoveryLogs?: RecoveryLog[];
      };
      if (Array.isArray(parsed.workoutLogs)) {
        const existingIds = new Set(workoutLogs.map((w) => w.id));
        const incoming = parsed.workoutLogs
          .filter((w) => w && w.date && w.sessionTitle && !existingIds.has(w.id))
          .map((w) => ({
            ...w,
            id: w.id.startsWith('local_') ? w.id : `local_imp_${w.id}`,
          }));
        const next = sortByDateDesc([...incoming, ...workoutLogs]);
        setWorkoutLogs(next);
        writeLocal(STORAGE_KEYS.workouts, next);
      }
      if (Array.isArray(parsed.metricLogs)) {
        const existingIds = new Set(metricLogs.map((m) => m.id));
        const incoming = parsed.metricLogs
          .filter((m) => m && m.date && !existingIds.has(m.id))
          .map((m) => ({
            ...m,
            id: m.id.startsWith('local_') ? m.id : `local_imp_${m.id}`,
          }));
        const next = sortByDateDesc([...incoming, ...metricLogs]);
        setMetricLogs(next);
        writeLocal(STORAGE_KEYS.metrics, next);
      }
      if (Array.isArray(parsed.recoveryLogs)) {
        const existingIds = new Set(recoveryLogs.map((r) => r.id));
        const incoming = parsed.recoveryLogs
          .filter((r) => r && r.date && !existingIds.has(r.id))
          .map((r) => ({
            ...r,
            id: r.id.startsWith('local_') ? r.id : `local_imp_${r.id}`,
          }));
        const next = sortByDateDesc([...incoming, ...recoveryLogs]);
        setRecoveryLogs(next);
        writeLocal(STORAGE_KEYS.recovery, next);
      }
      if (Array.isArray(parsed.shootingLogs)) {
        const existingIds = new Set(shootingLogs.map((s) => s.id));
        const incoming = parsed.shootingLogs
          .filter((s) => s && s.date && !existingIds.has(s.id))
          .map((s) => ({
            ...s,
            id: s.id.startsWith('local_') ? s.id : `local_imp_${s.id}`,
          }));
        const next = sortByDateDesc([...incoming, ...shootingLogs]);
        setShootingLogs(next);
        writeLocal(STORAGE_KEYS.shooting, next);
      }
      if (user) {
        await syncBidirectionalCloud(user, true);
      } else {
        showToast(isZh ? '已恢复备份记录至本机档案' : 'Backup imported to local archive.');
      }
    } catch (err) {
      console.error(err);
      showToast(isZh ? '备份文件格式无效，请检查 JSON 文件' : 'Invalid backup JSON file.');
    }
  };

  const pendingLocalSyncCount =
    workoutLogs.filter((w) => w.id.startsWith('local_')).length +
    shootingLogs.filter((s) => s.id.startsWith('local_')).length +
    metricLogs.filter((m) => m.id.startsWith('local_')).length +
    recoveryLogs.filter((r) => r.id.startsWith('local_')).length;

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

  const handleBackfillSplitDay = (dayKey: GymDayKey, isoDate?: string) => {
    setEditingWorkoutLog(null);
    setTargetLogDate(isoDate ?? null);
    setSelectedGymDay(dayKey);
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

      {/* Spatial Foreground Workspace — 1:1 Gesture-Linked 3D Depth */}
      <motion.div
        style={{
          scale: workspaceScale,
          opacity: workspaceOpacity,
          borderRadius: workspaceRadius,
          willChange: 'transform, opacity',
        }}
        className="relative z-10 flex-1 flex flex-col origin-top overflow-x-clip"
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

                    <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="text-zinc-400">
                          {isZh ? '已归档训练记录' : 'Archived Workouts'}
                        </span>
                        <span className="text-white font-semibold">
                          {workoutLogs.length} {isZh ? '次' : 'logs'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="text-zinc-400">
                          {isZh ? '云端持久化状态' : 'Cloud Persistence'}
                        </span>
                        <span
                          className={
                            user && pendingLocalSyncCount === 0
                              ? 'text-emerald-400 font-semibold'
                              : 'text-amber-300 font-semibold'
                          }
                        >
                          {user
                            ? pendingLocalSyncCount === 0
                              ? isZh
                                ? '已全量云同步'
                                : 'All Synced'
                              : isZh
                                ? `待上传 ${pendingLocalSyncCount} 条`
                                : `${pendingLocalSyncCount} Pending`
                            : isZh
                              ? '仅存本机（建议登录云备份）'
                              : 'Local Only'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <motion.button
                        type="button"
                        {...TACTILE_BUTTON_MOTION}
                        onClick={handleToggleLanguage}
                        className="btn-glass inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono font-medium rounded-xl whitespace-nowrap shrink-0 min-h-[40px]"
                      >
                        <Globe className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                        <span>{isZh ? 'EN' : '中文'}</span>
                      </motion.button>

                      {user ? (
                        <>
                          <motion.button
                            type="button"
                            {...TACTILE_BUTTON_MOTION}
                            disabled={syncing}
                            onClick={() => void syncBidirectionalCloud(user, true)}
                            className="btn-shimmer flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap min-h-[40px] disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>{syncing ? (isZh ? '同步中...' : 'Syncing') : isZh ? '立即同步' : 'Sync Now'}</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            {...TACTILE_BUTTON_MOTION}
                            onClick={() => {
                              setProfilePopoverOpen(false);
                              void handleSignOut();
                            }}
                            aria-label={isZh ? '退出云同步' : 'Sign Out'}
                            className="btn-glass inline-flex items-center justify-center px-2.5 py-2 text-xs font-medium rounded-xl min-h-[40px]"
                          >
                            <LogOut className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
                          </motion.button>
                        </>
                      ) : (
                        <motion.button
                          type="button"
                          disabled={signingIn}
                          {...TACTILE_BUTTON_MOTION}
                          onClick={() => {
                            setProfilePopoverOpen(false);
                            void handleGoogleSignIn();
                          }}
                          className="btn-shimmer flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl whitespace-nowrap min-h-[40px] disabled:opacity-60"
                        >
                          <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {signingIn
                              ? isZh
                                ? '登录中...'
                                : 'Signing in...'
                              : isZh
                                ? 'Google 云同步'
                                : 'Cloud Sync'}
                          </span>
                        </motion.button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2">
                      <motion.button
                        type="button"
                        {...TACTILE_BUTTON_MOTION}
                        onClick={handleExportArchiveJson}
                        className="btn-glass inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-medium rounded-xl min-h-[38px]"
                      >
                        <Download className="w-3.5 h-3.5 text-zinc-300 shrink-0" aria-hidden="true" />
                        <span>{isZh ? '导出备份' : 'Export JSON'}</span>
                      </motion.button>
                      <motion.button
                        type="button"
                        {...TACTILE_BUTTON_MOTION}
                        onClick={() => importFileInputRef.current?.click()}
                        className="btn-glass inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-medium rounded-xl min-h-[38px]"
                      >
                        <Upload className="w-3.5 h-3.5 text-zinc-300 shrink-0" aria-hidden="true" />
                        <span>{isZh ? '导入恢复' : 'Import JSON'}</span>
                      </motion.button>
                      <input
                        ref={importFileInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={(e) => void handleImportArchiveJson(e)}
                        className="hidden"
                      />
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
                activeMorphCardId={quickDrawer.open ? quickDrawer.originCardId : null}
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
                onBackfillSplitDay={handleBackfillSplitDay}
                onBackfillCourt={handleBackfillCourtDate}
                onSaveCustomPlan={handleSaveCustomPlan}
                onApplyProfilePatch={handleApplyProfilePatch}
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

      {/* Unified Floating iOS 27 Liquid Glass Bottom Pill Dock — Continuous Press & Scrub */}
      <nav
        aria-label={isZh ? '底部液态玻璃导航栏' : 'Primary Liquid Glass Dock'}
        className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-20px)] max-w-[468px]"
      >
        <div
          ref={dockContainerRef}
          onPointerDown={(e) => {
            const el = dockContainerRef.current;
            if (!el) return;
            try {
              el.setPointerCapture(e.pointerId);
            } catch {
              // Ignore synthetic pointer events
            }
            isDockScrubbingRef.current = true;
            setDockScrubbing(true);
            dockPointerX.set(e.clientX);
            const rect = el.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
            const idx = Math.floor(ratio * navItems.length);
            const targetItem = navItems[idx];
            if (targetItem) {
              lastScrubTabRef.current = targetItem.key;
              if (targetItem.key !== activeTab) {
                triggerHaptic('tick');
                handleSelectNavTab(targetItem.key);
              }
            }
          }}
          onPointerMove={(e) => {
            if (!isDockScrubbingRef.current) return;
            const el = dockContainerRef.current;
            if (!el) return;
            dockPointerX.set(e.clientX);
            const rect = el.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
            const idx = Math.floor(ratio * navItems.length);
            const targetItem = navItems[idx];
            if (targetItem && targetItem.key !== lastScrubTabRef.current) {
              lastScrubTabRef.current = targetItem.key;
              triggerHaptic('tick');
              handleSelectNavTab(targetItem.key);
            }
          }}
          onPointerUp={(e) => {
            const el = dockContainerRef.current;
            if (el) {
              try {
                el.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
            }
            isDockScrubbingRef.current = false;
            setDockScrubbing(false);
          }}
          onPointerCancel={() => {
            isDockScrubbingRef.current = false;
            setDockScrubbing(false);
          }}
          className={`liquid-glass-dock rounded-full p-1.5 grid grid-cols-5 items-center gap-0.5 touch-none select-none transition-transform duration-150 ${
            dockScrubbing ? 'scale-[1.015]' : ''
          }`}
        >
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
                onClick={() => {
                  if (item.key !== activeTab) {
                    triggerHaptic('tick');
                    handleSelectNavTab(item.key);
                  }
                }}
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
                    style={{
                      scaleX: dockScrubbing ? dockLensScaleX : 1,
                      scaleY: dockScrubbing ? dockLensScaleY : 1,
                    }}
                    className={`liquid-glass-lens absolute inset-0 rounded-full ${
                      dockScrubbing ? 'border-white/35 shadow-[inset_0_1px_2px_rgba(255,255,255,0.42),0_10px_22px_-6px_rgba(0,0,0,0.95)]' : ''
                    }`}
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
        originCardId={quickDrawer.originCardId}
        sheetDragY={sheetDragY}
        profile={profile}
        selectedPhase={selectedPhase}
        latestMetric={metricLogs[0]}
        latestRecovery={recoveryLogs[0]}
        onClose={() =>
          setQuickDrawer((prev) => ({ ...prev, open: false }))
        }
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
        <LayoutGroup>
          <RimlineShell />
        </LayoutGroup>
      </MotionConfig>
    </ErrorBoundary>
  );
}
