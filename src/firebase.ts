import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  type AthleteProfile,
  type CustomGymPlanMap,
  type CustomGymPlanOverride,
  type LoggedDrillItem,
  type PhaseNumber,
  type WorkoutLog,
  type ShootingLog,
  type MetricLog,
  type RecoveryLog,
  clampNumber,
  sanitizeString,
} from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export type GoogleSignInResult =
  | { status: 'signed_in'; user: User }
  | { status: 'cancelled' }
  | { status: 'popup_blocked' }
  | { status: 'error'; code: string; message: string };

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return { status: 'signed_in', user: result.user };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { status: 'cancelled' };
    }
    if (code === 'auth/popup-blocked') {
      return { status: 'popup_blocked' };
    }
    const message = err instanceof Error ? err.message : String(err);
    console.warn('Google sign-in failed:', code || message);
    return { status: 'error', code, message };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function buildSanitizedProfile(uid: string, profile: AthleteProfile) {
  return {
    ownerId: uid,
    heightCm: clampNumber(Number(profile.heightCm), 120, 240),
    currentWeightKg: clampNumber(Number(profile.currentWeightKg), 40, 160),
    targetWeightKg: clampNumber(Number(profile.targetWeightKg), 40, 160),
    standingReachCm: clampNumber(Number(profile.standingReachCm), 150, 300),
    priorPeakTouchCm: clampNumber(Number(profile.priorPeakTouchCm), 240, 380),
    targetTouchCm: clampNumber(Number(profile.targetTouchCm), 250, 380),
    squat1RmKg: clampNumber(Number(profile.squat1RmKg), 40, 300),
    bench5x5Kg: clampNumber(Number(profile.bench5x5Kg), 20, 200),
    pullUpMaxReps: clampNumber(Math.round(Number(profile.pullUpMaxReps)), 0, 60),
    injurySite: profile.injurySite,
    language: profile.language,
    sprintCapPct: clampNumber(Math.round(Number(profile.sprintCapPct)), 50, 100),
  };
}

export async function ensureAndLoadProfile(
  uid: string,
  fallbackProfile: AthleteProfile,
): Promise<AthleteProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerId: uid,
        heightCm: Number(data.heightCm ?? fallbackProfile.heightCm),
        currentWeightKg: Number(data.currentWeightKg ?? fallbackProfile.currentWeightKg),
        targetWeightKg: Number(data.targetWeightKg ?? fallbackProfile.targetWeightKg),
        standingReachCm: Number(data.standingReachCm ?? fallbackProfile.standingReachCm),
        priorPeakTouchCm: Number(data.priorPeakTouchCm ?? fallbackProfile.priorPeakTouchCm),
        targetTouchCm: Number(data.targetTouchCm ?? fallbackProfile.targetTouchCm),
        squat1RmKg: Number(data.squat1RmKg ?? fallbackProfile.squat1RmKg),
        bench5x5Kg: Number(data.bench5x5Kg ?? fallbackProfile.bench5x5Kg),
        pullUpMaxReps: Number(data.pullUpMaxReps ?? fallbackProfile.pullUpMaxReps),
        injurySite: data.injurySite ?? fallbackProfile.injurySite,
        language: data.language ?? fallbackProfile.language,
        sprintCapPct: Number(data.sprintCapPct ?? fallbackProfile.sprintCapPct),
      };
    }
    const clean = buildSanitizedProfile(uid, fallbackProfile);
    await setDoc(ref, {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProfileCloud(uid: string, profile: AthleteProfile): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const clean = buildSanitizedProfile(uid, profile);
  try {
    const { ownerId: _ignored, ...updatable } = clean;
    void _ignored;
    await updateDoc(ref, {
      ...updatable,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadAllUserLogs(uid: string): Promise<{
  workoutLogs: WorkoutLog[];
  shootingLogs: ShootingLog[];
  metricLogs: MetricLog[];
  recoveryLogs: RecoveryLog[];
  customGymPlans: CustomGymPlanMap;
}> {
  const workoutPath = `users/${uid}/workoutLogs`;
  const shootingPath = `users/${uid}/shootingLogs`;
  const metricPath = `users/${uid}/metricLogs`;
  const recoveryPath = `users/${uid}/recoveryLogs`;
  const customPlansPath = `users/${uid}/customGymPlans`;

  try {
    const [wSnap, sSnap, mSnap, rSnap, cSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, workoutPath),
          where('ownerId', '==', uid),
          orderBy('date', 'desc'),
          limit(120),
        ),
      ),
      getDocs(
        query(
          collection(db, shootingPath),
          where('ownerId', '==', uid),
          orderBy('date', 'desc'),
          limit(120),
        ),
      ),
      getDocs(
        query(
          collection(db, metricPath),
          where('ownerId', '==', uid),
          orderBy('date', 'desc'),
          limit(120),
        ),
      ),
      getDocs(
        query(
          collection(db, recoveryPath),
          where('ownerId', '==', uid),
          orderBy('date', 'desc'),
          limit(120),
        ),
      ),
      getDocs(
        query(
          collection(db, customPlansPath),
          where('ownerId', '==', uid),
          limit(24),
        ),
      ),
    ]);

    const customGymPlans: CustomGymPlanMap = {};
    cSnap.docs.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data.overrideJson === 'string') {
        try {
          const parsed = JSON.parse(data.overrideJson) as CustomGymPlanOverride;
          if (parsed && typeof parsed.planKey === 'string') {
            customGymPlans[parsed.planKey] = parsed;
          }
        } catch {
          // Skip malformed override JSON
        }
      }
    });

    return {
      workoutLogs: wSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkoutLog, 'id'>) })),
      shootingLogs: sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShootingLog, 'id'>) })),
      metricLogs: mSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MetricLog, 'id'>) })),
      recoveryLogs: rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RecoveryLog, 'id'>) })),
      customGymPlans,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/*`);
  }
}

export function sanitizeLoggedDrills(drills?: LoggedDrillItem[]): LoggedDrillItem[] | undefined {
  if (!Array.isArray(drills)) return undefined;
  return drills.slice(0, 25).map((item, idx) => {
    const rawTotal = clampNumber(Math.round(Number(item.totalSets || 1)), 1, 20);
    const rawStates = Array.isArray(item.setStates) ? item.setStates.slice(0, rawTotal) : [];
    const setStates: boolean[] = Array.from({ length: rawTotal }, (_, i) => Boolean(rawStates[i]));
    const completedSets = clampNumber(
      setStates.filter(Boolean).length,
      0,
      rawTotal,
    );
    return {
      drillId: sanitizeString(item.drillId || `drill_${idx + 1}`, 80) || `drill_${idx + 1}`,
      name: sanitizeString(item.name || 'Exercise', 120) || 'Exercise',
      sectionLabel: sanitizeString(item.sectionLabel || '', 60),
      reps: sanitizeString(item.reps || '', 32),
      loadKg: clampNumber(Number(item.loadKg || 0), 0, 300),
      completedSets,
      totalSets: rawTotal,
      setStates,
    };
  });
}

function buildSanitizedWorkoutFields(entry: Omit<WorkoutLog, 'id' | 'ownerId'>) {
  const totalSets = clampNumber(Math.round(entry.totalSets), 1, 100);
  const completedSets = clampNumber(Math.round(entry.completedSets), 0, totalSets);
  const cleanDrills = sanitizeLoggedDrills(entry.drills);

  const fields: Omit<WorkoutLog, 'id' | 'ownerId'> = {
    date: entry.date.slice(0, 10),
    weekNumber: clampNumber(Math.round(entry.weekNumber), 1, 10),
    dayKey: entry.dayKey,
    sessionTitle: sanitizeString(entry.sessionTitle || 'Training Session', 120) || 'Training Session',
    completedSets,
    totalSets,
    durationMin: clampNumber(Math.round(entry.durationMin), 1, 240),
    rpe: clampNumber(Number(entry.rpe), 1, 10),
    painScore: clampNumber(Number(entry.painScore), 0, 10),
    topLoadKg: clampNumber(Number(entry.topLoadKg), 0, 300),
    notes: sanitizeString(entry.notes || '', 500),
  };

  if (entry.source === 'gym' || entry.source === 'court') {
    fields.source = entry.source;
  }
  if (typeof entry.phaseNumber === 'number') {
    fields.phaseNumber = clampNumber(Math.round(entry.phaseNumber), 1, 3) as PhaseNumber;
  }
  if (typeof entry.waveIndex === 'number') {
    fields.waveIndex = clampNumber(Math.round(entry.waveIndex), 1, 10);
  }
  if (typeof entry.moduleId === 'string' && entry.moduleId.trim().length > 0) {
    fields.moduleId = sanitizeString(entry.moduleId, 64);
  }
  if (typeof entry.rirEstimate === 'number') {
    fields.rirEstimate = clampNumber(Number(entry.rirEstimate), 0, 5);
  }
  if (cleanDrills !== undefined) {
    fields.drills = cleanDrills;
  }

  return fields;
}

export async function addWorkoutLogCloud(
  uid: string,
  entry: Omit<WorkoutLog, 'id' | 'ownerId'>,
): Promise<WorkoutLog> {
  const id = makeDocId('wk');
  const path = `users/${uid}/workoutLogs/${id}`;
  const fields = buildSanitizedWorkoutFields(entry);
  const payload = {
    ownerId: uid,
    ...fields,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'workoutLogs', id), payload);
    return { id, ownerId: uid, ...fields };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkoutLogCloud(
  uid: string,
  logId: string,
  entry: Omit<WorkoutLog, 'id' | 'ownerId'>,
): Promise<WorkoutLog> {
  const path = `users/${uid}/workoutLogs/${logId}`;
  const fields = buildSanitizedWorkoutFields(entry);
  try {
    await updateDoc(doc(db, 'users', uid, 'workoutLogs', logId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
    return { id: logId, ownerId: uid, ...fields };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addShootingLogCloud(
  uid: string,
  entry: Omit<ShootingLog, 'id' | 'ownerId'>,
): Promise<ShootingLog> {
  const id = makeDocId('sh');
  const path = `users/${uid}/shootingLogs/${id}`;
  const clampPair = (made: number, att: number) => {
    const a = clampNumber(Math.round(att), 0, 500);
    const m = clampNumber(Math.round(made), 0, a);
    return [m, a] as const;
  };
  const [lcM, lcA] = clampPair(entry.leftCornerMade, entry.leftCornerAtt);
  const [lwM, lwA] = clampPair(entry.leftWingMade, entry.leftWingAtt);
  const [tkM, tkA] = clampPair(entry.topKeyMade, entry.topKeyAtt);
  const [rwM, rwA] = clampPair(entry.rightWingMade, entry.rightWingAtt);
  const [rcM, rcA] = clampPair(entry.rightCornerMade, entry.rightCornerAtt);
  const [pcM, pcA] = clampPair(entry.paintContactMade, entry.paintContactAtt);

  const totalAtt = Math.max(1, lcA + lwA + tkA + rwA + rcA + pcA);
  const totalMade = Math.min(totalAtt, lcM + lwM + tkM + rwM + rcM + pcM);
  const threeMade = lcM + lwM + tkM + rwM + rcM;
  const fgPct = Number(((totalMade / totalAtt) * 100).toFixed(1));
  const efgPct = Number((((totalMade + 0.5 * threeMade) / totalAtt) * 100).toFixed(1));

  const payload = {
    ownerId: uid,
    date: entry.date.slice(0, 10),
    drillName: sanitizeString(entry.drillName || '6-Zone Court Session', 100),
    leftCornerMade: lcM,
    leftCornerAtt: lcA,
    leftWingMade: lwM,
    leftWingAtt: lwA,
    topKeyMade: tkM,
    topKeyAtt: tkA,
    rightWingMade: rwM,
    rightWingAtt: rwA,
    rightCornerMade: rcM,
    rightCornerAtt: rcA,
    paintContactMade: pcM,
    paintContactAtt: pcA,
    totalMade,
    totalAtt,
    fgPct,
    efgPct,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'shootingLogs', id), payload);
    const { createdAt: _ts, ...rest } = payload;
    void _ts;
    return { id, ...rest };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addMetricLogCloud(
  uid: string,
  entry: Omit<MetricLog, 'id' | 'ownerId'>,
): Promise<MetricLog> {
  const id = makeDocId('mt');
  const path = `users/${uid}/metricLogs/${id}`;
  const payload = {
    ownerId: uid,
    date: entry.date.slice(0, 10),
    bodyWeightKg: clampNumber(Number(entry.bodyWeightKg), 40, 160),
    touchHeightCm: clampNumber(Number(entry.touchHeightCm), 240, 380),
    takeoffType: entry.takeoffType,
    squatEst1RmKg: clampNumber(Number(entry.squatEst1RmKg), 40, 300),
    bench5x5Kg: clampNumber(Number(entry.bench5x5Kg), 20, 200),
    pullUpReps: clampNumber(Math.round(Number(entry.pullUpReps)), 0, 60),
    notes: sanitizeString(entry.notes || '', 300),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'metricLogs', id), payload);
    const { createdAt: _ts, ...rest } = payload;
    void _ts;
    return { id, ...rest };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addRecoveryLogCloud(
  uid: string,
  entry: Omit<RecoveryLog, 'id' | 'ownerId'>,
): Promise<RecoveryLog> {
  const id = makeDocId('rc');
  const path = `users/${uid}/recoveryLogs/${id}`;
  const payload = {
    ownerId: uid,
    date: entry.date.slice(0, 10),
    injuryPain: clampNumber(Number(entry.injuryPain), 0, 10),
    morningStiffness: clampNumber(Number(entry.morningStiffness), 0, 10),
    patellarSoreness: clampNumber(Math.round(Number(entry.patellarSoreness)), 1, 5),
    achillesSoreness: clampNumber(Math.round(Number(entry.achillesSoreness)), 1, 5),
    sleepHours: clampNumber(Number(entry.sleepHours), 0, 16),
    proteinGrams: clampNumber(Math.round(Number(entry.proteinGrams)), 0, 400),
    rehabCompletedCount: clampNumber(Math.round(Number(entry.rehabCompletedCount)), 0, 10),
    readinessStatus: entry.readinessStatus,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'recoveryLogs', id), payload);
    const { createdAt: _ts, ...rest } = payload;
    void _ts;
    return { id, ...rest };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserLogCloud(
  uid: string,
  collectionName: 'workoutLogs' | 'shootingLogs' | 'metricLogs' | 'recoveryLogs',
  docId: string,
): Promise<void> {
  const path = `users/${uid}/${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCustomGymPlanCloud(
  uid: string,
  override: CustomGymPlanOverride,
): Promise<void> {
  const path = `users/${uid}/customGymPlans/${override.planKey}`;
  const overrideJson = JSON.stringify(override).slice(0, 7900);
  try {
    await setDoc(doc(db, 'users', uid, 'customGymPlans', override.planKey), {
      ownerId: uid,
      planKey: override.planKey,
      phaseNumber: clampNumber(override.phaseNumber, 1, 3),
      dayKey: override.dayKey,
      overrideJson,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomGymPlanCloud(
  uid: string,
  planKey: string,
): Promise<void> {
  const path = `users/${uid}/customGymPlans/${planKey}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customGymPlans', planKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
