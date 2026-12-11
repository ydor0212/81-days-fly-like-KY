import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCheck, Info, Save, Target, Undo2, X } from 'lucide-react';
import {
  type AthleteProfile,
  type LoggedDrillItem,
  type PhaseNumber,
  type ShootingLog,
  type WorkoutLog,
  formatIsoDate,
  getDayKeyFromIsoDate,
} from '../types';
import { COURT_MODULES } from '../data/programData';

interface CourtHubViewProps {
  profile: AthleteProfile;
  selectedPhase: PhaseNumber;
  workoutLogs: WorkoutLog[];
  targetDate?: string | null;
  editingLog?: WorkoutLog | null;
  onCancelEditing?: () => void;
  onSaveCourtWorkout: (
    log: Omit<WorkoutLog, 'id' | 'ownerId'>,
    editingId?: string,
  ) => Promise<void>;
  onSaveShooting: (log: Omit<ShootingLog, 'id' | 'ownerId'>) => Promise<void>;
}

function getRelativeCourtIso(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return formatIsoDate(d);
}

type ZoneKey =
  | 'leftCorner'
  | 'leftWing'
  | 'topKey'
  | 'rightWing'
  | 'rightCorner'
  | 'paintContact';

interface ZoneStats {
  made: number;
  att: number;
}

const INITIAL_ZONES: Record<ZoneKey, ZoneStats> = {
  leftCorner: { made: 0, att: 0 },
  leftWing: { made: 0, att: 0 },
  topKey: { made: 0, att: 0 },
  rightWing: { made: 0, att: 0 },
  rightCorner: { made: 0, att: 0 },
  paintContact: { made: 0, att: 0 },
};

const ZONE_META: { key: ZoneKey; zh: string; en: string; x: number; y: number }[] = [
  { key: 'leftCorner', zh: '左底角三分', en: 'Left Corner 3', x: 46, y: 210 },
  { key: 'leftWing', zh: '左翼 45°', en: 'Left Wing 3', x: 78, y: 112 },
  { key: 'topKey', zh: '弧顶三分', en: 'Top of Key 3', x: 180, y: 66 },
  { key: 'rightWing', zh: '右翼 45°', en: 'Right Wing 3', x: 282, y: 112 },
  { key: 'rightCorner', zh: '右底角三分', en: 'Right Corner 3', x: 314, y: 210 },
  { key: 'paintContact', zh: '篮下对抗终结', en: 'Paint / Contact', x: 180, y: 186 },
];

export function CourtHubView({
  profile,
  selectedPhase,
  workoutLogs,
  targetDate,
  editingLog,
  onCancelEditing,
  onSaveCourtWorkout,
  onSaveShooting,
}: CourtHubViewProps) {
  const isZh = profile.language === 'zh';
  const initialModuleId =
    editingLog?.moduleId && COURT_MODULES.some((m) => m.id === editingLog.moduleId)
      ? editingLog.moduleId
      : COURT_MODULES[0].id;
  const [activeModuleId, setActiveModuleId] = useState<string>(initialModuleId);
  const activeModule = COURT_MODULES.find((m) => m.id === activeModuleId) ?? COURT_MODULES[0];

  const [checkedDrills, setCheckedDrills] = useState<Record<string, boolean>>({});
  const [courtDate, setCourtDate] = useState<string>(
    editingLog?.date ?? targetDate ?? formatIsoDate(new Date()),
  );
  const [durationMin, setDurationMin] = useState<number>(
    editingLog?.durationMin ?? activeModule.durationMin,
  );
  const [rpe, setRpe] = useState<number>(editingLog?.rpe ?? 7);
  const [painScore, setPainScore] = useState<number>(editingLog?.painScore ?? 0);
  const [notes, setNotes] = useState<string>(editingLog?.notes ?? '');
  const [savingCourt, setSavingCourt] = useState(false);

  // 6-Zone Half-Court SVG Shot Efficiency Logger
  const [activeZone, setActiveZone] = useState<ZoneKey>('topKey');
  const [zones, setZones] = useState<Record<ZoneKey, ZoneStats>>(INITIAL_ZONES);
  const [shotHistory, setShotHistory] = useState<{ zone: ZoneKey; made: boolean }[]>([]);
  const [drillName, setDrillName] = useState<string>(
    activeModule.recommendedShotDrill ?? '球场 6 区投篮与篮下对抗',
  );
  const [savingShots, setSavingShots] = useState(false);

  useEffect(() => {
    if (editingLog) {
      setCourtDate(editingLog.date);
      setDurationMin(editingLog.durationMin);
      setRpe(editingLog.rpe);
      setPainScore(editingLog.painScore);
      setNotes(editingLog.notes);
      if (editingLog.moduleId && COURT_MODULES.some((m) => m.id === editingLog.moduleId)) {
        setActiveModuleId(editingLog.moduleId);
      }
      if (editingLog.drills) {
        const nextChecks: Record<string, boolean> = {};
        editingLog.drills.forEach((d) => {
          nextChecks[d.drillId] = d.completedSets > 0 || Boolean(d.setStates[0]);
        });
        setCheckedDrills(nextChecks);
      }
    } else if (targetDate) {
      setCourtDate(targetDate);
    }
  }, [editingLog?.id, targetDate]);

  const handleSelectModule = (modId: string) => {
    const mod = COURT_MODULES.find((m) => m.id === modId) ?? COURT_MODULES[0];
    setActiveModuleId(mod.id);
    setDurationMin(mod.durationMin);
    if (mod.recommendedShotDrill) {
      setDrillName(mod.recommendedShotDrill);
    }
  };

  // Smart fatigue advisory based on latest gym workout
  const latestGymLog = workoutLogs.find((w) => !w.sessionTitle.includes('[球场自主]'));
  const latestWasHeavyLegs =
    latestGymLog &&
    (latestGymLog.dayKey === 'tue' ||
      latestGymLog.dayKey === 'thu' ||
      latestGymLog.sessionTitle.includes('深蹲') ||
      latestGymLog.sessionTitle.includes('深跳') ||
      latestGymLog.sessionTitle.includes('法国反差'));

  const completedCount = activeModule.drills.filter((d) => checkedDrills[d.id]).length;

  const handleToggleAllCourtDrills = () => {
    const shouldCheckAll = completedCount < activeModule.drills.length;
    setCheckedDrills((prev) => {
      const next = { ...prev };
      activeModule.drills.forEach((d) => {
        next[d.id] = shouldCheckAll;
      });
      return next;
    });
  };

  const handleSaveCourtSession = async () => {
    setSavingCourt(true);
    try {
      const phaseWeek = selectedPhase === 1 ? 2 : selectedPhase === 2 ? 5 : 9;
      const drillsSnapshot: LoggedDrillItem[] = activeModule.drills.map((d) => {
        const done = Boolean(checkedDrills[d.id]);
        return {
          drillId: d.id,
          name: d.name[profile.language],
          sectionLabel: activeModule.code,
          reps: d.volume[profile.language].slice(0, 32),
          loadKg: 0,
          completedSets: done ? 1 : 0,
          totalSets: 1,
          setStates: [done],
        };
      });

      await onSaveCourtWorkout(
        {
          date: courtDate,
          weekNumber: phaseWeek,
          dayKey: getDayKeyFromIsoDate(courtDate),
          sessionTitle: `[球场自主] ${activeModule.code} · ${activeModule.title[profile.language]}`,
          completedSets: completedCount,
          totalSets: activeModule.drills.length,
          durationMin,
          rpe,
          painScore,
          topLoadKg: 0,
          notes: notes.trim() || (isZh ? '球场自主打卡完成' : 'Standalone court session logged'),
          source: 'court',
          moduleId: activeModule.id,
          drills: drillsSnapshot,
        },
        editingLog?.id,
      );
      if (!editingLog) {
        setNotes('');
      }
    } finally {
      setSavingCourt(false);
    }
  };

  const recordShot = (made: boolean) => {
    setZones((prev) => ({
      ...prev,
      [activeZone]: {
        made: prev[activeZone].made + (made ? 1 : 0),
        att: prev[activeZone].att + 1,
      },
    }));
    setShotHistory((prev) => [...prev, { zone: activeZone, made }]);
  };

  const undoShot = () => {
    const last = shotHistory[shotHistory.length - 1];
    if (!last) return;
    setZones((prev) => ({
      ...prev,
      [last.zone]: {
        made: Math.max(0, prev[last.zone].made - (last.made ? 1 : 0)),
        att: Math.max(0, prev[last.zone].att - 1),
      },
    }));
    setShotHistory((prev) => prev.slice(0, -1));
  };

  const totalAtt = Object.values(zones).reduce((s, z) => s + z.att, 0);
  const totalMade = Object.values(zones).reduce((s, z) => s + z.made, 0);
  const threeMade =
    zones.leftCorner.made +
    zones.leftWing.made +
    zones.topKey.made +
    zones.rightWing.made +
    zones.rightCorner.made;
  const fgPct = totalAtt > 0 ? Number(((totalMade / totalAtt) * 100).toFixed(1)) : 0;
  const efgPct =
    totalAtt > 0 ? Number((((totalMade + 0.5 * threeMade) / totalAtt) * 100).toFixed(1)) : 0;

  const handleSaveShooting = async () => {
    if (totalAtt === 0) return;
    setSavingShots(true);
    try {
      await onSaveShooting({
        date: courtDate,
        drillName: drillName.trim() || (isZh ? '球场 6 区投篮记录' : '6-Zone Court Session'),
        leftCornerMade: zones.leftCorner.made,
        leftCornerAtt: zones.leftCorner.att,
        leftWingMade: zones.leftWing.made,
        leftWingAtt: zones.leftWing.att,
        topKeyMade: zones.topKey.made,
        topKeyAtt: zones.topKey.att,
        rightWingMade: zones.rightWing.made,
        rightWingAtt: zones.rightWing.att,
        rightCornerMade: zones.rightCorner.made,
        rightCornerAtt: zones.rightCorner.att,
        paintContactMade: zones.paintContact.made,
        paintContactAtt: zones.paintContact.att,
        totalMade,
        totalAtt,
        fgPct,
        efgPct,
      });
      setZones(INITIAL_ZONES);
      setShotHistory([]);
    } finally {
      setSavingShots(false);
    }
  };

  const impactColor = (lvl: 'zero' | 'low' | 'moderate' | 'high') => {
    if (lvl === 'high') return 'text-amber-400';
    if (lvl === 'moderate') return 'text-zinc-300';
    return 'text-emerald-400';
  };

  return (
    <div className="space-y-8">
      <AnimatePresence initial={false}>
        {editingLog && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="card-spotlight text-white rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5 text-xs">
              <div className="font-mono text-sky-400 font-semibold">
                {isZh ? `正在修改球场训练日 · ${editingLog.date}` : `Editing Court Day · ${editingLog.date}`}
              </div>
              <div className="text-zinc-300">
                {isZh
                  ? '补充或修改当天练过的球场科目与备注后点击保存，将直接覆盖更新该日记录。'
                  : 'Update the completed drills or notes and save to update this court day in place.'}
              </div>
            </div>
            {onCancelEditing && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={onCancelEditing}
                className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:text-white rounded-xl whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isZh ? '退出编辑' : 'Cancel Edit'}</span>
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header + Non-Fixed Schedule Explanation */}
      <section className="space-y-4">
        <div className="space-y-1.5">
          <div className="text-xs font-mono text-sky-400 font-semibold">
            {isZh
              ? '独立球场训练区 · 不绑定固定周几 · 1 月 20 日前不与健身房一天两练'
              : 'Standalone Court Hub · Flexible Schedule · No Two-a-Days Before Jan 20'}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            {isZh ? '篮球球场自主训练与 6 区效率打卡' : 'On-Demand Basketball Court Hub & 6-Zone Logger'}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
            {isZh
              ? '周三、周五、周日或任意有空去球场的日子，按当天腿部疲劳状态从下方 4 套独立模块中任选 1 套开练并打卡，完全不与健身房四练（周一/二/四/六）冲突。'
              : 'Whenever you have free time to hit the court (Wed/Fri/Sun or any open slot), pick one of the 4 standalone modules below based on leg freshness and log your session.'}
          </p>
        </div>

        {/* Smart Fatigue Pairing Advisory */}
        <div className="card-lab rounded-2xl p-4 sm:p-5 flex items-start gap-3">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-zinc-300 leading-relaxed space-y-1">
            <div className="font-semibold text-white">
              {isZh ? '结合你最近一次健身房记录的选课建议' : 'Fatigue-Aware Court Pairing Tip'}
            </div>
            <p className="text-zinc-400">
              {latestWasHeavyLegs
                ? isZh
                  ? `你最近一次健身房打卡为「${latestGymLog.sessionTitle}」（${latestGymLog.date}）。若刚练完深蹲/深跳未满 48 小时，去球场强烈推荐先选【模块 A · 比赛投篮效率】或【模块 D · 零冲击手感恢复】，把【模块 C · 助跑扣篮】留到双腿弹性饱满时再练。`
                  : `Your last gym session was "${latestGymLog.sessionTitle}" (${latestGymLog.date}). If within 48h of heavy legs, stick to Module A (Shooting) or Module D (Zero-Impact Touch).`
                : isZh
                ? `当前阶段冲刺上限 ≤ ${profile.sprintCapPct}%（腘绳肌痛感红线 ≤ 1/10）。任意空闲日均可选【模块 A 投篮】或【模块 B 对抗终结】；【模块 C 助跑扣篮】请确保与周二深蹲、周四爆发间隔 ≥ 48 小时。`
                : `Current sprint cap ≤ ${profile.sprintCapPct}%. Modules A & B fit any open day; keep Module C (Dunk Approach) ≥48h away from heavy gym legs.`}
            </p>
          </div>
        </div>
      </section>

      {/* 4 Standalone Court Modules Selector */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {COURT_MODULES.map((mod) => {
          const active = mod.id === activeModule.id;
          return (
            <motion.button
              key={mod.id}
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              onClick={() => handleSelectModule(mod.id)}
              className={`text-left p-4 rounded-2xl transition-all duration-150 flex flex-col justify-between gap-2.5 min-h-[132px] ${
                active
                  ? 'card-spotlight text-white border border-white/40 ring-1 ring-white/25'
                  : 'card-lab card-lab-hover text-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-mono">
                <span className={active ? 'text-white font-semibold' : 'text-zinc-400'}>
                  {mod.code} · {mod.durationMin} min
                </span>
                <span className={active ? 'text-sky-400 font-semibold' : impactColor(mod.impactLevel)}>
                  {mod.impactLabel[profile.language].split('·')[0].trim()}
                </span>
              </div>
              <div className="text-sm font-semibold leading-snug text-white">
                {mod.title[profile.language]}
              </div>
              <div className={`text-xs leading-snug ${active ? 'text-zinc-300' : 'text-zinc-400'}`}>
                {mod.impactLabel[profile.language]}
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* Active Court Module Drills + Independent Check-In Form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 card-lab rounded-2xl overflow-hidden">
          <div className="p-6 border-b border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                <span className="text-sky-400 font-semibold">{activeModule.code}</span>
                <span aria-hidden="true">·</span>
                <span>{activeModule.impactLabel[profile.language]}</span>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={handleToggleAllCourtDrills}
                className="btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:text-white rounded-xl whitespace-nowrap min-h-[34px]"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>
                  {completedCount >= activeModule.drills.length
                    ? isZh
                      ? '清空勾选'
                      : 'Clear'
                    : isZh
                    ? '一键全选'
                    : 'Check All'}
                </span>
              </motion.button>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {activeModule.title[profile.language]}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              <span className="font-semibold text-zinc-200">
                {isZh ? '最佳安排时机：' : 'Best Timing: '}
              </span>
              {activeModule.bestWhen[profile.language]}
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed">
              <span className="font-semibold text-zinc-200">
                {isZh ? '阶段解锁提示：' : 'Phase Guidance: '}
              </span>
              {activeModule.stageProgressionNote[profile.language]}
            </p>
          </div>

          <div className="divide-y divide-white/8">
            {activeModule.drills.map((drill, idx) => {
              const checked = Boolean(checkedDrills[drill.id]);
              return (
                <div
                  key={drill.id}
                  className={`p-5 flex items-start justify-between gap-4 transition-colors ${
                    checked ? 'bg-emerald-500/[0.05]' : ''
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                      <span className="text-zinc-200 font-semibold">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span>{drill.volume[profile.language]}</span>
                      {drill.useShotTracker && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-400 font-semibold">
                            {isZh ? '下方 6 区图计数' : 'Track in 6-Zone Map below'}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-semibold text-white">
                      {drill.name[profile.language]}
                    </h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {drill.cue[profile.language]}
                    </p>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                    onClick={() =>
                      setCheckedDrills((prev) => ({ ...prev, [drill.id]: !prev[drill.id] }))
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono rounded-xl border transition-all duration-150 min-h-[44px] whitespace-nowrap shrink-0 ${
                      checked
                        ? 'bg-white text-black border-white font-semibold shadow-[0_0_16px_rgba(255,255,255,0.22)]'
                        : 'btn-glass text-zinc-200 hover:text-white'
                    }`}
                  >
                    <AnimatePresence mode="popLayout" initial={false}>
                      {checked && (
                        <motion.span
                          key="chk"
                          initial={{ scale: 0.3, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.3, opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[2.6]" aria-hidden="true" />
                        </motion.span>
                      )}
                    </AnimatePresence>
                    <span>{checked ? (isZh ? '已练' : 'Done') : isZh ? '打卡' : 'Check'}</span>
                  </motion.button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Save Standalone Court Session */}
        <div className="lg:col-span-5 card-lab rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-white">
              {isZh ? '球场自主打卡（自选日期）' : 'Log Standalone Court Session'}
            </h2>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {completedCount}/{activeModule.drills.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { offset: 0, zh: '今天', en: 'Today' },
                { offset: -1, zh: '昨天', en: 'Yesterday' },
                { offset: -2, zh: '前天', en: '2d Ago' },
              ] as const
            ).map((chip) => {
              const targetIso = getRelativeCourtIso(chip.offset);
              const active = courtDate === targetIso;
              return (
                <motion.button
                  key={chip.offset}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setCourtDate(targetIso)}
                  className={`px-3 py-1 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    active
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-white/[0.06] text-zinc-300 border-white/10 hover:bg-white/[0.12] hover:text-white'
                  }`}
                >
                  {chip[profile.language]}
                </motion.button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '练球日期' : 'Court Date'}</span>
              <input
                type="date"
                value={courtDate}
                onChange={(e) => setCourtDate(e.target.value)}
                className="input-glass w-full px-3 py-2 font-mono rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '球场时长 (分)' : 'Minutes'}</span>
              <input
                type="number"
                min={10}
                max={240}
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">RPE (1–10)</span>
              <input
                type="number"
                min={1}
                max={10}
                value={rpe}
                onChange={(e) => setRpe(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isZh ? '腘绳肌痛感 (0–10)' : 'Hamstring Pain'}</span>
              <input
                type="number"
                min={0}
                max={10}
                value={painScore}
                onChange={(e) => setPainScore(Number(e.target.value))}
                className="input-glass w-full px-3 py-2 font-mono tabular-nums rounded-xl"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-xs">
            <span className="text-zinc-400">{isZh ? '球场手感 / 对抗 / 扣篮体感备注' : 'Court Notes'}</span>
            <textarea
              rows={2}
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isZh
                  ? '例如：弧顶接球三分连中 7 球 / 80% 助跑单脚抓筐很稳，无拉扯感'
                  : 'e.g., Smooth catch-and-shoot rhythm, zero hamstring tightness...'
              }
              className="input-glass w-full px-3 py-2 text-sm rounded-xl"
            />
          </label>

          <motion.button
            type="button"
            disabled={savingCourt}
            whileTap={{ scale: 0.98 }}
            onClick={handleSaveCourtSession}
            className="btn-shimmer w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-black bg-white hover:bg-zinc-200 disabled:opacity-50 rounded-xl min-h-[48px] transition-colors"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>
              {savingCourt
                ? isZh
                  ? '正在保存球场打卡...'
                  : 'Saving Court Session...'
                : editingLog
                ? isZh
                  ? `保存修改并更新 ${courtDate} 球场档案`
                  : `Update Court Day (${courtDate})`
                : isZh
                ? `保存 ${courtDate} 球场训练（${activeModule.code}）`
                : `Save ${courtDate} Court Session (${activeModule.code})`}
            </span>
          </motion.button>
        </div>
      </section>

      {/* Interactive 6-Zone Half-Court Shooting Efficiency Tracker */}
      <section className="card-lab rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-sky-400 font-semibold">
              <Target className="w-4 h-4" aria-hidden="true" />
              <span>{isZh ? '球场得分效率实时记录仪' : 'Courtside Scoring Efficiency Logger'}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              {isZh ? '6 区半场投篮命中率与有效命中率（eFG%）' : '6-Zone Half-Court FG% & eFG% Tracker'}
            </h2>
          </div>

          <div className="flex items-center gap-6 font-mono tabular-nums">
            <div>
              <div className="text-xs text-zinc-400">{isZh ? '总命中' : 'Made/Att'}</div>
              <div className="text-lg font-bold text-white">
                {totalMade}/{totalAtt}
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">FG%</div>
              <div className="text-lg font-bold text-zinc-200">{fgPct.toFixed(1)}%</div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">eFG%</div>
              <div className="text-lg font-bold text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.28)]">
                {efgPct.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 bg-black/60 border border-white/12 rounded-2xl p-4">
            <svg
              viewBox="0 0 360 250"
              className="w-full h-auto max-h-[300px] select-none"
              role="img"
              aria-label={isZh ? '半场 6 区投篮点位图' : 'Interactive 6-zone basketball half court'}
            >
              <rect
                x="16"
                y="16"
                width="328"
                height="222"
                rx="6"
                fill="#090A0E"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1.8"
              />
              <path
                d="M 46 238 L 46 176 A 134 134 0 0 1 314 176 L 314 238"
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1.8"
              />
              <rect
                x="128"
                y="132"
                width="104"
                height="106"
                fill="rgba(255,255,255,0.03)"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1.8"
              />
              <circle
                cx="180"
                cy="132"
                r="36"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <line x1="154" y1="224" x2="206" y2="224" stroke="#FFFFFF" strokeWidth="3" />
              <circle cx="180" cy="214" r="7" fill="none" stroke="#38BDF8" strokeWidth="2.5" />

              {ZONE_META.map((z) => {
                const stat = zones[z.key];
                const isSelected = activeZone === z.key;
                const pct = stat.att > 0 ? Math.round((stat.made / stat.att) * 100) : null;
                return (
                  <g key={z.key} onClick={() => setActiveZone(z.key)} className="cursor-pointer">
                    <circle
                      cx={z.x}
                      cy={z.y}
                      r={isSelected ? 27 : 23}
                      fill={isSelected ? '#FFFFFF' : stat.att > 0 ? '#27272A' : '#111216'}
                      stroke={
                        isSelected
                          ? '#E4E4E7'
                          : stat.att > 0
                          ? 'rgba(255,255,255,0.45)'
                          : 'rgba(255,255,255,0.18)'
                      }
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      x={z.x}
                      y={z.y - 2}
                      textAnchor="middle"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                      fill={isSelected ? '#000000' : stat.att > 0 ? '#FFFFFF' : '#E4E4E7'}
                    >
                      {pct !== null ? `${pct}%` : '—'}
                    </text>
                    <text
                      x={z.x}
                      y={z.y + 11}
                      textAnchor="middle"
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                      fill={isSelected ? '#52525B' : stat.att > 0 ? '#A1A1AA' : '#71717A'}
                    >
                      {stat.made}/{stat.att}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="text-center text-xs text-zinc-400 mt-2">
              {isZh
                ? '点击半场任意点位切换区域，点右侧“命中 / 打铁”实时记录得分效率'
                : 'Tap any zone on the court diagram, then tally Makes or Misses'}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <label className="block space-y-1.5 text-xs">
              <span className="text-zinc-400">{isZh ? '本次投篮科目名称' : 'Shooting Drill Name'}</span>
              <input
                type="text"
                maxLength={100}
                value={drillName}
                onChange={(e) => setDrillName(e.target.value)}
                className="input-glass w-full px-3 py-2 text-sm rounded-xl"
              />
            </label>

            <div className="p-4 bg-black/45 border border-white/10 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">
                  {ZONE_META.find((z) => z.key === activeZone)?.[profile.language]}
                </span>
                <span className="font-mono text-xs text-zinc-400 tabular-nums">
                  {zones[activeZone].made} / {zones[activeZone].att}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  onClick={() => recordShot(true)}
                  className="py-3 px-4 text-sm font-semibold text-black bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-colors min-h-[48px] whitespace-nowrap"
                >
                  + {isZh ? '命中 (Make)' : 'Make'}
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  onClick={() => recordShot(false)}
                  className="btn-glass py-3 px-4 text-sm font-semibold text-zinc-100 hover:text-white rounded-xl transition-colors min-h-[48px] whitespace-nowrap"
                >
                  + {isZh ? '打铁 (Miss)' : 'Miss'}
                </motion.button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  disabled={shotHistory.length === 0}
                  onClick={undoShot}
                  className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white disabled:opacity-35 transition-colors"
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isZh ? '撤销上一球' : 'Undo Last'}</span>
                </button>
                <button
                  type="button"
                  disabled={totalAtt === 0}
                  onClick={() => {
                    setZones(INITIAL_ZONES);
                    setShotHistory([]);
                  }}
                  className="text-xs text-zinc-400 hover:text-white disabled:opacity-35 transition-colors"
                >
                  {isZh ? '清空计数' : 'Reset'}
                </button>
              </div>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              disabled={totalAtt === 0 || savingShots}
              onClick={handleSaveShooting}
              className="btn-shimmer w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-black bg-white hover:bg-zinc-200 disabled:opacity-40 rounded-xl transition-colors min-h-[48px]"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>
                {savingShots
                  ? isZh
                    ? '正在保存投篮数据...'
                    : 'Saving Shots...'
                  : isZh
                  ? `保存本次 6 区投篮（${totalMade}/${totalAtt}）`
                  : `Save 6-Zone Shots (${totalMade}/${totalAtt})`}
              </span>
            </motion.button>
          </div>
        </div>
      </section>
    </div>
  );
}
