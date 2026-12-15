import {
  type CourtModule,
  type GymDayKey,
  type GymDaySession,
  type GymDrillItem,
  type GymPhaseSummary,
  type PhaseNumber,
  type WaveSquatStep,
} from '../types';

export const MACROCYCLE_START = '2026-12-10';
export const NO_DOUBLE_SESSION_UNTIL = '2027-01-20';
export const MACROCYCLE_END = '2027-02-15';

export const RED_LINES = {
  velocityAndPain: {
    zh: '速度与痛感红线：所有力量组绝不做力竭（每组保留 1–3 次余力），一旦起立速度明显变慢立即停止加组；腘绳肌允许训练后酸胀，但只要出现点状刺痛或拉扯感，立刻停止当天跳跃与负重。',
    en: 'Velocity & Pain Red Line: Never train to failure (keep 1–3 RIR). Stop adding sets if bar speed noticeably slows. Post-session hamstring soreness is fine, but any sharp pinpoint pain or pulling sensation stops jumping/loading immediately.',
  },
  nutrition80kg: {
    zh: '80 kg 营养硬指标：每日在原有饮食基础上增加 300–400 kcal 热量盈余，蛋白质保证 160–180 g/天，控制每周体重稳步增长约 0.3 kg，确保新增体重转化为对抗肌肉而非起跳负担。',
    en: '80 kg Lean Mass Standard: +300–400 kcal/day surplus, 160–180 g protein/day, pacing +0.3 kg/week so added mass becomes court strength rather than vertical deadweight.',
  },
  separationRule: {
    zh: '场地分离原则（1 月 20 日前不一天两练）：健身房（周一/周二/周四/周六）100% 为纯健身房训练，不含任何篮球场项目；篮球训练安排在独立的「篮球自主练」模块，周三/周五/周日或任意有空时自行打卡。',
    en: 'Venue Separation Rule (No Two-a-Days Before Jan 20): Gym days (Mon/Tue/Thu/Sat) are 100% pure gym sessions. Basketball training lives in the standalone Court Hub—train and log whenever you have free time without fixed weekday lock-in.',
  },
};

// Strictly mirrors IMG_6581 wave-loaded Tuesday squat sequence + Phase 2 & Phase 3 continuation
export const TUESDAY_WAVE_SQUATS: WaveSquatStep[] = [
  {
    sessionIndex: 1,
    dateLabel: '12.10 (已测基准)',
    phaseNumber: 1,
    prescription: '110 kg 3×3',
    loadKg: 110,
    sets: 3,
    reps: '3',
    rirNote: {
      zh: '初始基准已完成，对应推算 1RM ≈ 120 kg（保留动作质量，切忌直接冲 115 kg 3×2 偏激进负荷）。',
      en: 'Baseline completed (~120 kg est. 1RM). Avoid jumping straight to 115 kg 3×2 (~96% 1RM).',
    },
    isBaseline: true,
  },
  {
    sessionIndex: 2,
    dateLabel: '下周二 12.15',
    phaseNumber: 1,
    prescription: '105 kg 4×4',
    loadKg: 105,
    sets: 4,
    reps: '4',
    rirNote: {
      zh: '【下周二直接执行】下放 2 秒控制，底部不弹震，全力爆发起身，保留 1–3 次余力，组休 3 分钟。',
      en: 'Next Tuesday target: 2s controlled eccentric, zero bottom bounce, max bar-speed rise, 1–3 RIR, 3 min rest.',
    },
  },
  {
    sessionIndex: 3,
    dateLabel: '周二 12.22',
    phaseNumber: 1,
    prescription: '110 kg 4×3',
    loadKg: 110,
    sets: 4,
    reps: '3',
    rirNote: {
      zh: '在保持高速起立前提下将 110 kg 容量从 3×3 扩至 4×3，巩固力量与神经募集。',
      en: 'Expands 110 kg volume from 3×3 to 4×3 while keeping crisp bar speed and 1–3 RIR.',
    },
  },
  {
    sessionIndex: 4,
    dateLabel: '周二 12.29',
    phaseNumber: 1,
    prescription: '112.5 kg 3×2',
    loadKg: 112.5,
    sets: 3,
    reps: '2',
    rirNote: {
      zh: '阶段一波峰小突破（比盲目冲 115 kg 更科学稳健），起立速度一旦变慢立即停止加组。',
      en: 'Smart Phase 1 intensity peak (safer than jumping straight to 115 kg); stop if bar velocity drops.',
    },
  },
  {
    sessionIndex: 5,
    dateLabel: '周二 01.05 (波谷缓冲)',
    phaseNumber: 2,
    prescription: '100 kg 3×4',
    loadKg: 100,
    sets: 3,
    reps: '4',
    rirNote: {
      zh: 'IMG_6581 第 5 次波浪减载缓冲：消除累积疲劳、让肌腱与神经超量恢复，为阶段二 110–130 kg+ 蓄力。',
      en: 'IMG_6581 Session 5 deload trough: clears fatigue for Phase 2 wave surges.',
    },
    isDeload: true,
  },
  {
    sessionIndex: 6,
    dateLabel: '周二 01.12 (阶段二波浪)',
    phaseNumber: 2,
    prescription: '115 kg 4×3',
    loadKg: 115,
    sets: 4,
    reps: '3',
    rirNote: {
      zh: '阶段二第二轮波浪上扬，此时推算 1RM 应已上移至 128–132 kg，115 kg 可高速高质量完成。',
      en: 'Phase 2 wave ascent as est. 1RM climbs toward 128–132 kg; crisp velocity.',
    },
  },
  {
    sessionIndex: 7,
    dateLabel: '周二 01.19 (阶段二冲击)',
    phaseNumber: 2,
    prescription: '122.5–130 kg 3×2',
    loadKg: 125,
    sets: 3,
    reps: '2',
    rirNote: {
      zh: '根据当日起立速度在 122.5–130 kg 间浮动（留 1–2 次余力），冲击下肢最大肌力峰。',
      en: 'Autoregulate between 122.5–130 kg based on bar speed (keep 1–2 RIR) to hit max strength peak.',
    },
  },
  {
    sessionIndex: 8,
    dateLabel: '周二 01.26 (阶段三高速)',
    phaseNumber: 3,
    prescription: '110 kg 3×2 (低量高速)',
    loadKg: 110,
    sets: 3,
    reps: '2',
    rirNote: {
      zh: '阶段三切入“低量高速维持最大力”，大幅减少疲劳积累，全力配合周四法国反差 PAP 转化。',
      en: 'Phase 3 low-volume, high-velocity strength maintenance to keep legs fresh for Thu French Contrast.',
    },
  },
  {
    sessionIndex: 9,
    dateLabel: '周二 02.02 (神经保持)',
    phaseNumber: 3,
    prescription: '112.5 kg 3×2 (极速起)',
    loadKg: 112.5,
    sets: 3,
    reps: '2',
    rirNote: {
      zh: '维持高门槛运动单位募集，每一下追求最快向心加速，绝不拖泥带水。',
      en: 'Maintains high-threshold motor unit recruitment with maximal concentric acceleration.',
    },
  },
  {
    sessionIndex: 10,
    dateLabel: '周二 02.09 (2.15 赛前激活)',
    phaseNumber: 3,
    prescription: '100 kg 2×2 (赛前减量)',
    loadKg: 100,
    sets: 2,
    reps: '2',
    rirNote: {
      zh: '2 月 15 日 325 cm 摸高与扣篮验收前最后一次轻快神经激活，零疲劳出房！',
      en: 'Final crisp neural primer ahead of the Feb 15 325 cm touch & dunk test—leave feeling springy.',
    },
    isDeload: true,
  },
];

// Strictly mirrors IMG_6590 & IMG_6591 3-Phase × 4-Day Gym Matrix
export const GYM_PHASES: GymPhaseSummary[] = [
  {
    phaseNumber: 1,
    dateRange: '2026.12.10 – 12.31',
    weekSpan: [1, 2, 3],
    title: {
      zh: '阶段一：波浪深蹲筑基 + 腘绳肌离心重塑',
      en: 'Phase 1: Wave Squat Base & Hamstring Eccentric Remodeling',
    },
    goal: {
      zh: '在纯健身房内建立每周四练节律：周一 60kg 5×5 卧推/引体筑基，周二按 IMG_6581 执行波浪深蹲（105kg 4×4 起）配 5 秒慢离心辅助，周四高箱跳+倒退跑无痛激活爆发，周六 Askling 离心解除腘绳肌限制。',
      en: 'Lock in the pure 4-day gym split: Mon bench/pull-ups, Tue IMG_6581 wave squats + 5s eccentric accessories, Thu box jumps + backward jog, Sat Askling eccentric rehab + upper accessories.',
    },
    sprintCapRange: '75% → 85%',
    targetWeightRange: '77.0 → 78.2 kg',
    slots: {
      mon: {
        shortTitle: { zh: '卧推 5×5 · 引体 4×8', en: 'Bench 5×5 · Pull-Ups 4×8' },
        shortDetail: { zh: '坐姿推举 3×10 + 核心抗旋', en: 'Seated DB Press + Anti-Rotation' },
        pillarLabel: { zh: '上肢对抗', en: 'Upper Contact' },
      },
      tue: {
        shortTitle: { zh: '波浪深蹲 105kg 4×4 起', en: 'Wave Squat 105 kg 4×4+' },
        shortDetail: { zh: 'IMG_6581 序列 + 5s离心辅助', en: 'IMG_6581 Wave + 5s Eccentric' },
        pillarLabel: { zh: '下肢最大肌力', en: 'Lower Max Strength' },
      },
      thu: {
        shortTitle: { zh: '高箱跳 4×5 · 倒退跑', en: 'High Box Jump 4×5 · Retro Run' },
        shortDetail: { zh: '纯健身房无痛增强式爆发', en: 'Gym-only low-shear plyos' },
        pillarLabel: { zh: '增强式爆发', en: 'Plyo Power' },
      },
      sat: {
        shortTitle: { zh: 'Askling 离心 · 上肢小肌群', en: 'Askling Eccentric · Upper Small' },
        shortDetail: { zh: '本周六 12.12 直接执行', en: 'Run directly this Sat Dec 12' },
        pillarLabel: { zh: '腘绳肌离心康复', en: 'Hamstring Rehab' },
      },
    },
  },
  {
    phaseNumber: 2,
    dateRange: '2027.01.01 – 01.24',
    weekSpan: [4, 5, 6, 7],
    title: {
      zh: '阶段二：波浪冲击 110–130 kg+ · 30 cm 深跳 · 北欧弯举冲刺',
      en: 'Phase 2: Wave Surge 110–130 kg+ · 30 cm Depth Jump · Nordic & Sprints',
    },
    goal: {
      zh: '1.05 波谷减载后开启第二轮波浪冲击（110–130 kg+），周四升级 30 cm 深跳极速反弹提升短触地弹性（RSI），周六升级北欧弯举与渐进冲刺，1 月 20 日后可逐步增加球场训练频次。',
      en: 'Post-deload wave surge (110–130 kg+), Thu 30 cm depth jumps for short-contact RSI, Sat Nordic curls + graded sprint exposure toward 92–95%.',
    },
    sprintCapRange: '85% → 95%',
    targetWeightRange: '78.2 → 79.6 kg',
    slots: {
      mon: {
        shortTitle: { zh: '大重量推拉 · 核心抗旋', en: 'Heavy Push/Pull · Anti-Rotation' },
        shortDetail: { zh: '卧推 67.5–72.5kg · 负重引体', en: 'Bench 67.5–72.5 kg · Weighted Pull' },
        pillarLabel: { zh: '上肢对抗', en: 'Upper Contact' },
      },
      tue: {
        shortTitle: { zh: '波浪冲击 110–130 kg+', en: 'Wave Surge 110–130 kg+' },
        shortDetail: { zh: '先 100kg 3×4 缓冲再冲峰', en: '100 kg 3×4 trough then peak' },
        pillarLabel: { zh: '下肢最大肌力', en: 'Lower Max Strength' },
      },
      thu: {
        shortTitle: { zh: '30 cm 深跳 · 极速反弹', en: '30 cm Depth Jump · Fast Rebound' },
        shortDetail: { zh: '触地 <200 ms + 哑铃跳蹲', en: '<200 ms contact + DB Jump Squat' },
        pillarLabel: { zh: '增强式爆发', en: 'Plyo Power' },
      },
      sat: {
        shortTitle: { zh: '北欧弯举 · 渐进冲刺', en: 'Nordic Curl · Graded Sprints' },
        shortDetail: { zh: '高张力离心 + 跑步机/直道冲刺', en: 'High-tension eccentric + sprint ramp' },
        pillarLabel: { zh: '腘绳肌离心康复', en: 'Hamstring Rehab' },
      },
    },
  },
  {
    phaseNumber: 3,
    dateRange: '2027.01.25 – 02.15',
    weekSpan: [8, 9, 10],
    title: {
      zh: '阶段三：法国反差 4 组 PAP 转化 · 80 kg 稳定 · 325 cm 扣篮巅峰',
      en: 'Phase 3: French Contrast 4-Set PAP · 80 kg Lock · 325 cm Peak',
    },
    goal: {
      zh: '周二切入低量高速维持最大力，周四完整执行 IMG_6593 法国反差 4 组 PAP 循环（15 秒动作间切换 + 4–5 分钟满休），将积累的最大肌力彻底转化为垂直起跳高度；周六（已过 1.20）结合球场神经激活与 325 cm 实战扣篮验收！',
      en: 'Low-volume high-velocity Tue maintenance, Thu full IMG_6593 4-set French Contrast PAP (15s intra / 4–5 min inter), and Sat neural activation + 325 cm court dunk peak.',
    },
    sprintCapRange: '95% → 100%',
    targetWeightRange: '79.6 → 80.0 kg',
    slots: {
      mon: {
        shortTitle: { zh: '爆发推举 · 对抗核心', en: 'Explosive Press · Contact Core' },
        shortDetail: { zh: '高速推举 + 药球旋转核心', en: 'Speed Press + Rotational Med-Ball' },
        pillarLabel: { zh: '上肢对抗', en: 'Upper Contact' },
      },
      tue: {
        shortTitle: { zh: '低量高速 · 维持最大力', en: 'Low-Vol High-Speed Strength' },
        shortDetail: { zh: '100–112.5kg 极速起清疲劳', en: '100–112.5 kg crisp speed primer' },
        pillarLabel: { zh: '下肢最大肌力', en: 'Lower Max Strength' },
      },
      thu: {
        shortTitle: { zh: '法国反差 · 4 组 PAP 循环', en: 'French Contrast · 4-Set PAP' },
        shortDetail: { zh: '半蹲→垂直跳→10kg跳蹲→助力跳', en: 'Half Squat→Vert→10kg JS→Assisted' },
        pillarLabel: { zh: '增强式爆发', en: 'Plyo Power' },
      },
      sat: {
        shortTitle: { zh: '神经激活 · 实战扣篮', en: 'Neural Primer · Live Dunks' },
        shortDetail: { zh: '1.20 后可在球场验收 325 cm', en: 'Post-Jan 20 court 325 cm test' },
        pillarLabel: { zh: '腘绳肌康复与验收', en: 'Rehab & Peak Dunk' },
      },
    },
  },
];

export interface PhasePlainGoalCard {
  phaseNumber: PhaseNumber;
  dateRange: string;
  headlineZh: string;
  headlineEn: string;
  targetsZh: string[];
  targetsEn: string[];
  redLineZh: string;
  redLineEn: string;
}

export const PHASE_PLAIN_GOALS: PhasePlainGoalCard[] = [
  {
    phaseNumber: 1,
    dateRange: '12.10 – 12.31',
    headlineZh: '先打牢深蹲底子 + 养好大腿后侧，不急着冲极限',
    headlineEn: 'Build squat base & heal hamstring first—no ego maxing.',
    targetsZh: [
      '力量：深蹲稳步跑完 105→112.5 kg，卧推稳住 60 kg 5×5',
      '康复：大腿后侧（腘绳肌）做到零刺痛，安全冲刺提到 85%',
      '体重：每天多吃 300–400 大卡，体重稳升至 78.2 kg',
    ],
    targetsEn: [
      'Strength: Complete 105→112.5 kg wave squats & 60 kg 5×5 bench',
      'Rehab: Zero pinpoint hamstring pain, lift sprint cap to 85%',
      'Mass: +300–400 kcal/day surplus toward 78.2 kg',
    ],
    redLineZh: '1 月 20 日前严禁一天两练，每组留 1–3 次余力',
    redLineEn: 'No two-a-days before Jan 20; always keep 1–3 RIR',
  },
  {
    phaseNumber: 2,
    dateRange: '01.01 – 01.24',
    headlineZh: '冲高下肢最大力量 + 练出落地就弹的爆发弹性',
    headlineEn: 'Surge lower-body max strength & fast-rebound plyo elasticity.',
    targetsZh: [
      '力量：减载后深蹲冲击 115–130 kg，卧推推到 67.5–72.5 kg',
      '弹跳：加入 30 cm 深跳，练短触地瞬间反弹（不蹲太深）',
      '冲刺与体重：冲刺恢复到 95%，体重推进至 79.6 kg',
    ],
    targetsEn: [
      'Strength: Post-deload squat surge 115–130 kg; bench 67.5–72.5 kg',
      'Elasticity: Add 30 cm depth jumps (<200 ms ground contact)',
      'Speed & Mass: Clear 95% sprinting; reach 79.6 kg',
    ],
    redLineZh: '起立速度一变慢立刻停组，疼痛 ≥2 分停止深跳',
    redLineEn: 'Stop sets when bar speed slows; halt depth jumps if pain ≥2',
  },
  {
    phaseNumber: 3,
    dateRange: '01.25 – 02.15',
    headlineZh: '把深蹲力量彻底变成弹跳高度，80 kg 稳扣 325 cm',
    headlineEn: 'Convert strength into vertical height—dunk 325 cm at 80 kg.',
    targetsZh: [
      '力量减量提速：周二改低量极速深蹲，清空疲劳保弹性',
      '爆发转化：周四完整跑「法国反差」4 组循环拉爆起跳速度',
      '巅峰验收：100% 冲刺解锁，80 kg 体重实测 325 cm 摸高扣篮',
    ],
    targetsEn: [
      'Taper: Low-volume high-speed Tuesday squats to clear fatigue',
      'Peak PAP: Full 4-set Thursday French Contrast for takeoff speed',
      'Peak Test: 100% sprint cleared—hit 325 cm touch & live dunks at 80 kg',
    ],
    redLineZh: '赛前两周重质量轻疲劳，每次起跳都要 100% 专注',
    redLineEn: 'Prioritize freshness & maximal intent over total volume',
  },
];

export const FIXED_WEEKLY_SCHEDULE: Array<{
  dayKey: GymDayKey;
  split: 'upper' | 'lower';
  dayZh: string;
  dayEn: string;
  splitLabelZh: string;
  splitLabelEn: string;
  focusZh: string;
  focusEn: string;
  pillarsZh: string[];
}> = [
  {
    dayKey: 'mon',
    split: 'upper',
    dayZh: '周一',
    dayEn: 'Mon',
    splitLabelZh: '上肢日',
    splitLabelEn: 'Upper Day',
    focusZh: '卧推 + 引体 + 推举 + 抗旋核心',
    focusEn: 'Bench + Pull-Ups + Press + Core',
    pillarsZh: ['上肢/辅助', '核心'],
  },
  {
    dayKey: 'tue',
    split: 'lower',
    dayZh: '周二',
    dayEn: 'Tue',
    splitLabelZh: '下肢日',
    splitLabelEn: 'Lower Day',
    focusZh: '波浪深蹲 + 保加利亚蹲 + RDL',
    focusEn: 'Wave Squat + Split Squat + RDL',
    pillarsZh: ['下肢力量'],
  },
  {
    dayKey: 'thu',
    split: 'lower',
    dayZh: '周四',
    dayEn: 'Thu',
    splitLabelZh: '下肢日',
    splitLabelEn: 'Lower Day',
    focusZh: '增强式跳箱/深跳/反差 + 提踵核心',
    focusEn: 'Plyo Box/Depth/PAP + Calf & Core',
    pillarsZh: ['增强式', '下肢力量', '核心'],
  },
  {
    dayKey: 'sat',
    split: 'lower',
    dayZh: '周六',
    dayEn: 'Sat',
    splitLabelZh: '下肢日（含上肢辅助）',
    splitLabelEn: 'Lower Rehab + Upper Acc',
    focusZh: '腘绳肌离心康复 + 上肢小肌群',
    focusEn: 'Hamstring Eccentric + Upper Small',
    pillarsZh: ['下肢力量', '上肢/辅助'],
  },
];

export function getGymSession(
  phaseNumber: PhaseNumber,
  dayKey: GymDayKey,
  waveSessionIndex = 2,
): GymDaySession {
  const waveStep =
    TUESDAY_WAVE_SQUATS.find((w) => w.sessionIndex === waveSessionIndex) ??
    TUESDAY_WAVE_SQUATS[1];

  if (dayKey === 'mon') {
    const benchKg = phaseNumber === 1 ? 60 : phaseNumber === 2 ? 70 : 72.5;
    const pullAdd = phaseNumber === 1 ? 5 : phaseNumber === 2 ? 10 : 12.5;
    const drills: GymDrillItem[] = [
      {
        id: `gym_mon_warm_p${phaseNumber}`,
        section: 'warmup',
        sectionLabel: { zh: '上肢热身', en: 'Upper Warm-Up' },
        name: { zh: '弹力带肩袖外旋 + 胸椎伸展 + 空杆卧推激活', en: 'Band External Rotation + Thoracic Open + Empty Bar Press' },
        sets: 2,
        reps: '12 次',
        loadSpec: { zh: '8 分钟充分润滑肩胛与胸椎', en: '8 min scapular & thoracic prep' },
        restSeconds: 45,
        cue: {
          zh: '大重量卧推与引体前确保肩胛下沉顺畅，避免圆肩影响后续投篮手感。',
          en: 'Lubricate shoulders cleanly before heavy pressing so shooting fluidity stays sharp.',
        },
      },
      {
        id: `gym_mon_bench_p${phaseNumber}`,
        section: 'main',
        sectionLabel: { zh: '对抗主项', en: 'Primary Push' },
        name: {
          zh: phaseNumber === 3 ? '爆发加速平板卧推（高速推起）' : '平板卧推 5×5（稳步加重）',
          en: phaseNumber === 3 ? 'Explosive Barbell Bench Press' : 'Barbell Bench Press 5×5',
        },
        sets: phaseNumber === 3 ? 4 : 5,
        reps: phaseNumber === 3 ? '4' : '5',
        loadSpec: {
          zh:
            phaseNumber === 1
              ? '60 kg 起步稳步加重（留 1–3 次余力）'
              : phaseNumber === 2
              ? '67.5–72.5 kg 大重量推拉（留 1–2 次余力）'
              : '70–75 kg 极速推起（爆发推举）',
          en: `${benchKg} kg (1–3 RIR, crisp concentric drive)`,
        },
        defaultLoadKg: benchKg,
        restSeconds: 150,
        tempo: '2-1-X',
        cue: {
          zh: '全脚掌踩稳地面，胸口轻触停顿后全力加速推起；速度明显变慢立即停止加组。',
          en: 'Drive feet into floor, brief chest pause, accelerate bar upward; never grind to failure.',
        },
      },
      {
        id: `gym_mon_pull_p${phaseNumber}`,
        section: 'main',
        sectionLabel: { zh: '对抗拉项', en: 'Primary Pull' },
        name: { zh: '负重引体向上（4×8）', en: 'Weighted Strict Pull-Up (4×8)' },
        sets: 4,
        reps: phaseNumber === 2 ? '6–8' : '8',
        loadSpec: {
          zh: phaseNumber === 1 ? '自重或 +2.5–5 kg（你有 11–12 次底子）' : `自重 + ${pullAdd} kg 标准完成`,
          en: `BW + ${pullAdd} kg strict`,
        },
        defaultLoadKg: pullAdd,
        restSeconds: 120,
        cue: {
          zh: '全幅度下放、不借腿部惯性摆动，强化空中身体对抗稳定与抓板控球力。',
          en: 'Full ROM without kipping—fortifies airborne physicality and arm-swing drive.',
        },
      },
      {
        id: `gym_mon_ohp_p${phaseNumber}`,
        section: 'accessory',
        sectionLabel: { zh: '肩部强化', en: 'Shoulder Armor' },
        name: {
          zh: phaseNumber === 3 ? '地雷管单臂爆发推举' : '哑铃坐姿推举 3×10',
          en: phaseNumber === 3 ? 'Explosive Landmine Single-Arm Press' : 'Seated DB Shoulder Press 3×10',
        },
        sets: 3,
        reps: phaseNumber === 3 ? '6 次/侧' : '10',
        loadSpec: { zh: '中等偏重，打造球场卡位肩膀厚度', en: 'Moderate-heavy for court shoulder armor' },
        defaultLoadKg: 17.5,
        restSeconds: 90,
        cue: {
          zh: '核心收紧不反弓腰椎，稳步增加上肢瘦体重，服务 77→80 kg 对抗目标。',
          en: 'Ribs down, zero lumbar arch—builds lean upper-body mass toward 80 kg.',
        },
      },
      {
        id: `gym_mon_core_p${phaseNumber}`,
        section: 'accessory',
        sectionLabel: { zh: '抗旋核心', en: 'Anti-Rotation Core' },
        name: { zh: '绳索或弹力带抗旋推拉（Pallof Press）3×12/侧', en: 'Cable / Band Anti-Rotation Pallof Press 3×12/side' },
        sets: 3,
        reps: '12 次/侧',
        loadSpec: { zh: '双膝微屈、骨盆与胸廓锁死不偏移', en: 'Athletic stance, zero trunk rotation' },
        restSeconds: 60,
        cue: {
          zh: '对应 IMG_6592 固定组合：将上肢力量与下肢蹬地串联，突破受撞时躯干不散架。',
          en: 'Exact IMG_6592 core staple: locks torso under contact so drives stay balanced.',
        },
      },
    ];

    return {
      phaseNumber,
      dayKey: 'mon',
      dayLabel: { zh: '周一 · 健身房', en: 'Mon · Gym' },
      title: {
        zh:
          phaseNumber === 1
            ? '上肢对抗基础（卧推 5×5 + 负重引体 4×8）'
            : phaseNumber === 2
            ? '大重量推拉 + 核心抗旋（向 80 kg 推进）'
            : '爆发推举 + 对抗核心（赛前峰值保持）',
        en:
          phaseNumber === 1
            ? 'Upper Contact Base (Bench 5×5 + Pull-Ups 4×8)'
            : phaseNumber === 2
            ? 'Heavy Push/Pull + Core Anti-Rotation'
            : 'Explosive Press + Contact Core',
      },
      subtitle: {
        zh: '100% 纯健身房 · 不消耗下肢神经 · 为周二波浪深蹲蓄力',
        en: '100% Pure Gym · Spares Lower-Body CNS for Tuesday Wave Squats',
      },
      durationMin: 60,
      coachingNote: {
        zh: '完全按 IMG_6592 上肢与核心固定组合执行；练完若不疲劳无需加练球场，严格守住 1 月 20 日前不一天两练原则。',
        en: 'Follows your exact IMG_6592 upper/core stack—no court drills mixed in.',
      },
      drills,
    };
  }

  if (dayKey === 'tue') {
    const isPhase3 = phaseNumber === 3;
    const drills: GymDrillItem[] = [
      {
        id: `gym_tue_warm_p${phaseNumber}`,
        section: 'warmup',
        sectionLabel: { zh: '1. 热身激活 (15分钟)', en: '1. Activation (15 min)' },
        name: {
          zh: '泡沫轴放松下肢 → 仰卧抓腿踢直 (Askling Extender) 10 次/腿 → 单腿臀桥 3×10 → 连续踝跳 3×10',
          en: 'Foam Roll → Askling Extender 10/leg → Single-Leg Glute Bridge 3×10 → Pogo Hops 3×10',
        },
        sets: 1,
        reps: '15 分钟完整流程',
        loadSpec: { zh: 'IMG_6592 周二进房标准热身，不可省略', en: 'IMG_6592 mandatory 15-min prep' },
        restSeconds: 45,
        cue: {
          zh: '仰卧抓腿踢直缓慢伸展腘绳肌至轻微牵拉感即可（零刺痛），单腿臀桥激活臀大肌、踝跳唤醒跟腱弹性。',
          en: 'Askling Extender lengthens hamstrings safely; glute bridges & pogo hops prime takeoff stiffness.',
        },
      },
      {
        id: `gym_tue_ramp_p${phaseNumber}`,
        section: 'ramp',
        sectionLabel: { zh: '2. 递增热身', en: '2. Ramp-Up Sets' },
        name: {
          zh: '空杆 20kg×10 → 60kg×6 → 80kg×3 → 95kg×1',
          en: 'Bar 20kg×10 → 60kg×6 → 80kg×3 → 95kg×1',
        },
        sets: 4,
        reps: '10 / 6 / 3 / 1',
        loadSpec: { zh: '感受重量不消耗体力，每组间休 60–90 秒', en: 'Feel the bar without fatigue (60–90s rest)' },
        defaultLoadKg: 95,
        restSeconds: 90,
        cue: {
          zh: '95 kg 只蹲 1 次唤醒高门槛运动单位（PAP 预热），保留全部体能给正式波浪主项！',
          en: 'Single rep at 95 kg primes the nervous system without draining glycogen before main sets.',
        },
      },
      {
        id: `gym_tue_main_w${waveStep.sessionIndex}`,
        section: 'main',
        sectionLabel: { zh: '3. 正式主项 (IMG_6581 波浪)', en: '3. Primary Wave Squat' },
        name: {
          zh: `杠铃波浪深蹲（第 ${waveStep.sessionIndex} 次：${waveStep.prescription}）`,
          en: `Wave Back Squat (#${waveStep.sessionIndex}: ${waveStep.prescription})`,
        },
        sets: waveStep.sets,
        reps: waveStep.reps,
        loadSpec: {
          zh: `${waveStep.loadKg} kg · 下放 2 秒控制，底部不弹震，全力爆发起身，保留 1–3 次余力`,
          en: `${waveStep.loadKg} kg · 2s controlled down, no bounce, explode up, 1–3 RIR`,
        },
        defaultLoadKg: waveStep.loadKg,
        restSeconds: 180,
        tempo: '2-0-X',
        cue: {
          zh: waveStep.rirNote.zh,
          en: waveStep.rirNote.en,
        },
      },
      {
        id: `gym_tue_bss_p${phaseNumber}`,
        section: 'accessory',
        sectionLabel: { zh: '4. 三阶段离心辅助', en: '4. Triphasic Eccentric' },
        name: {
          zh: isPhase3 ? '爆发保加利亚单腿蹲（轻重快速）' : '保加利亚单腿蹲 3×5/腿（5 秒极慢下放 + 1 秒底停 + 极速起立）',
          en: isPhase3 ? 'Explosive Bulgarian Split Squat' : 'Bulgarian Split Squat 3×5/leg (5s Ecc + 1s Pause + Fast Up)',
        },
        sets: isPhase3 ? 2 : 3,
        reps: '5 次/腿',
        loadSpec: {
          zh: isPhase3 ? '轻中负重追求起立速度' : '手提哑铃 16–32 kg 总重，严格读秒 5-1-X',
          en: isPhase3 ? 'Light-moderate, max velocity' : '16–32 kg total, strict 5-1-X tempo',
        },
        defaultLoadKg: isPhase3 ? 20 : 24,
        restSeconds: 120,
        tempo: isPhase3 ? '2-0-X' : '5-1-X',
        cue: {
          zh: '对应 IMG_6592 原版三阶段辅助：5 秒极慢下放强化单脚起跳制动能力，1 秒停顿消除底部能量泄漏！',
          en: 'Exact IMG_6592 Triphasic accessory: 5s eccentric builds single-leg braking; 1s pause kills energy leaks.',
        },
      },
      {
        id: `gym_tue_rdl_p${phaseNumber}`,
        section: 'accessory',
        sectionLabel: { zh: '4. 后链离心辅助', en: '4. Posterior Eccentric' },
        name: {
          zh: '罗马尼亚硬拉（RDL）3×8（下放 3–4 秒）',
          en: 'Romanian Deadlift (RDL) 3×8 (3–4s Eccentric)',
        },
        sets: isPhase3 ? 2 : 3,
        reps: isPhase3 ? '6' : '8',
        loadSpec: {
          zh: phaseNumber === 1 ? '60 kg 起步（下放 3–4 秒，护腘绳肌）' : `${60 + (phaseNumber - 1) * 10} kg（3–4 秒慢离心）`,
          en: `${60 + (phaseNumber - 1) * 10} kg (3–4s eccentric)`,
        },
        defaultLoadKg: 60 + (phaseNumber - 1) * 10,
        restSeconds: 120,
        tempo: '4-0-1',
        cue: {
          zh: '臀部后推、微屈膝、杠铃贴大腿滑下；若腘绳肌出现点状刺痛立刻减重或停止。',
          en: 'Hinge hips back cleanly with bar close to thighs; stop immediately if pinpoint hamstring pain occurs.',
        },
      },
    ];

    return {
      phaseNumber,
      dayKey: 'tue',
      dayLabel: { zh: '周二 · 健身房', en: 'Tue · Gym' },
      title: {
        zh: `下肢最大肌力日（IMG_6581 波浪第 ${waveStep.sessionIndex} 次：${waveStep.prescription}）`,
        en: `Lower Max Strength (IMG_6581 Wave #${waveStep.sessionIndex}: ${waveStep.prescription})`,
      },
      subtitle: {
        zh: '100% 纯健身房 · IMG_6592 标准四步实操流程 · 留 1–3 次余力',
        en: '100% Pure Gym · IMG_6592 4-Step Protocol · Keep 1–3 RIR',
      },
      durationMin: 75,
      coachingNote: {
        zh: '周二深蹲严格按 IMG_6581 波浪序列走，每次练完后关注起立速度与次日腘绳肌体感，绝不为了填满表格而强行做到力竭！',
        en: 'Follow IMG_6581 wave loading strictly—track bar velocity and next-day hamstring feel, never force failure reps.',
      },
      drills,
    };
  }

  if (dayKey === 'thu') {
    if (phaseNumber === 3) {
      // Exact IMG_6592 & IMG_6593 French Contrast 4-Set PAP Circuit
      const drills: GymDrillItem[] = [
        {
          id: 'gym_thu_fc_warm',
          section: 'warmup',
          sectionLabel: { zh: '神经唤醒', en: 'CNS Warm-Up' },
          name: { zh: '下肢动态热身 + Askling 踢直 10 次/腿 + 轻跳激活', en: 'Dynamic Prep + Askling Extender 10/leg + Submax Jumps' },
          sets: 1,
          reps: '12 分钟',
          loadSpec: { zh: '体温升高、踝关节充满弹性即可', en: 'Elevated pulse & crisp ankle pop' },
          restSeconds: 60,
          cue: {
            zh: '法国反差负荷极高，热身必须把半蹲递增至 70% 1RM×2 唤醒神经后再进正式 4 组循环。',
            en: 'Ramp half-squats to 70% 1RM×2 before starting the 4 French Contrast rounds.',
          },
        },
        {
          id: 'gym_thu_fc_a1',
          section: 'contrast',
          sectionLabel: { zh: '法国反差 ①', en: 'French Contrast ①' },
          name: { zh: '大重量半蹲（80–85% 1RM）× 3', en: 'Heavy Half Squat (80–85% 1RM) × 3' },
          sets: 4,
          reps: '3',
          loadSpec: { zh: '约 105–120 kg（膝角近起跳角，全速蹬起，休 15 秒接 ②）', en: '~105–120 kg (jump-angle depth, 15s rest → ②)' },
          defaultLoadKg: 115,
          restSeconds: 15,
          cue: {
            zh: 'IMG_6593 原版第一步：激发最高阶 PAP 运动单位募集，放杆后仅休 15 秒立即进入 ②！',
            en: 'IMG_6593 Step 1: High-threshold PAP recruitment; rack bar, rest 15s, immediately hit Step ②.',
          },
        },
        {
          id: 'gym_thu_fc_a2',
          section: 'contrast',
          sectionLabel: { zh: '法国反差 ②', en: 'French Contrast ②' },
          name: { zh: '无助跑极限垂直跳 × 4', en: 'Max-Effort Standing Vertical Jump × 4' },
          sets: 4,
          reps: '4',
          loadSpec: { zh: '徒手 100% 冲顶，动作间仅休 15 秒接 ③', en: '100% max vertical intent, 15s rest → ③' },
          restSeconds: 15,
          cue: {
            zh: '双臂猛甩、瞬间爆发蹬地，每跳之间短暂重置站稳，做完 4 次休 15 秒接 ③！',
            en: 'Aggressive arm swing and triple extension; brief reset each rep, 15s rest → ③.',
          },
        },
        {
          id: 'gym_thu_fc_a3',
          section: 'contrast',
          sectionLabel: { zh: '法国反差 ③', en: 'French Contrast ③' },
          name: { zh: '持 10 kg 哑铃深蹲跳 × 4', en: '10 kg DB Jump Squat × 4' },
          sets: 4,
          reps: '4',
          loadSpec: { zh: '共持 10 kg 哑铃（或每手 5 kg），休 15 秒接 ④', en: '10 kg DB load, 15s rest → ④' },
          defaultLoadKg: 10,
          restSeconds: 15,
          cue: {
            zh: '轻负重峰值功率区加速离地，落地屈膝柔和吸震，做完休 15 秒进入最后超速跳！',
            en: 'Peak power zone takeoff, soft knee-absorbing landing, 15s rest → ④.',
          },
        },
        {
          id: 'gym_thu_fc_a4',
          section: 'contrast',
          sectionLabel: { zh: '法国反差 ④', en: 'French Contrast ④' },
          name: { zh: '弹力带向上助力超速跳 × 4（完成 1 大组，满休 4–5 分钟）', en: 'Band-Assisted Overspeed Jump × 4 (Rest 4–5 min)' },
          sets: 4,
          reps: '4（大组间休 4–5 分钟）',
          loadSpec: { zh: '弹力带挂深蹲架顶向上减重，超速离地，大组休 240–300 秒', en: 'Overhead band assist for overspeed takeoff; 240–300s full rest' },
          restSeconds: 270,
          cue: {
            zh: 'IMG_6593 关键收尾：利用弹力带向上减重打破神经起跳速度天花板！4 动作做完为 1 大组，必须休足 4–5 分钟再进下一组，共做 4 组。',
            en: 'IMG_6593 overspeed finisher: overhead band breaks velocity ceiling. Full 4–5 min recovery between all 4 rounds.',
          },
        },
      ];

      return {
        phaseNumber,
        dayKey: 'thu',
        dayLabel: { zh: '周四 · 健身房', en: 'Thu · Gym' },
        title: {
          zh: '增强式爆发：阶段三「法国反差」4 组 PAP 循环（IMG_6593 原版）',
          en: 'Plyometric Power: Phase 3 French Contrast 4-Set PAP',
        },
        subtitle: {
          zh: '100% 纯健身房 · 4 动作间仅休 15 秒 · 大组间满休 4–5 分钟',
          en: '100% Pure Gym · 15s Intra-Set / 4–5 min Inter-Set Recovery',
        },
        durationMin: 65,
        isFrenchContrast: true,
        coachingNote: {
          zh: '打卡页已配备专属 15 秒短休与 4–5 分钟长休一键倒计时；若任意一跳高度明显下降或腘绳肌出现拉扯感，立刻停止剩余组数。',
          en: 'Use the built-in 15s / 270s dual timer; stop early if jump height drops or hamstring feels pulled.',
        },
        drills,
      };
    }

    const isPhase2 = phaseNumber === 2;
    const drills: GymDrillItem[] = [
      {
        id: `gym_thu_warm_p${phaseNumber}`,
        section: 'warmup',
        sectionLabel: { zh: '爆发热身', en: 'Plyo Prep' },
        name: { zh: '踝关节刚度跳 3×12 + 仰卧抓腿踢直 10 次/腿 + 臀肌激活', en: 'Ankle Pogo Hops 3×12 + Askling Extender 10/leg + Glute Prep' },
        sets: 3,
        reps: '10–12 次',
        loadSpec: { zh: '10 分钟充分唤醒弹性肌腱', en: '10 min elastic tendon prep' },
        restSeconds: 45,
        cue: {
          zh: '把跟腱和小腿调整到干脆回弹状态再上跳箱，确保每一次触地都短促有力。',
          en: 'Prime Achilles stiffness before stepping onto plyo boxes.',
        },
      },
      {
        id: `gym_thu_main_p${phaseNumber}`,
        section: 'main',
        sectionLabel: { zh: '增强式主项', en: 'Primary Plyo' },
        name: {
          zh: isPhase2 ? '30 cm 深跳极速反弹（Depth Jump）' : '高箱跳 4×5（最大重心高度）',
          en: isPhase2 ? '30 cm Depth Jump Fast Rebound' : 'High Box Jump 4×5 (Max COM Height)',
        },
        sets: 4,
        reps: isPhase2 ? '4' : '5',
        loadSpec: {
          zh: isPhase2 ? '30 cm 高度，触地 <200 ms 闪电反弹，组休 3 分钟' : '全神贯注冲高度，走下跳箱不直接往下蹦，组休 2.5 分钟',
          en: isPhase2 ? '30 cm box, <200 ms rebound, 3 min rest' : 'Max height, step down gently, 2.5 min rest',
        },
        restSeconds: isPhase2 ? 180 : 150,
        cue: {
          zh: isPhase2
            ? '双脚像刚性弹簧一样触地瞬间弹起，不深蹲泄力，专注缩短地面接触时间（RSI）。'
            : '高箱跳大幅降低落地冲击，保护恢复中的腘绳肌与膝盖，同时高效训练向心爆发力！',
          en: isPhase2
            ? 'Snap off the floor like stiff springs (<200 ms contact) without sinking deep.'
            : 'Landing on a high box spares joints and healing hamstrings while training pure concentric lift.',
        },
      },
      {
        id: `gym_thu_sec_p${phaseNumber}`,
        section: 'main',
        sectionLabel: { zh: isPhase2 ? '速度转化' : '膝踝护甲', en: isPhase2 ? 'Ballistic Power' : 'Knee & Quad Armor' },
        name: {
          zh: isPhase2 ? '轻负重哑铃深蹲跳（10–16 kg）' : '倒退跑（Backward Jog / 阻力倒退走）',
          en: isPhase2 ? 'Light DB Jump Squat (10–16 kg)' : 'Backward Jog / Resistance Retro Walk',
        },
        sets: 4,
        reps: isPhase2 ? '4' : '45 秒 / 30 米',
        loadSpec: {
          zh: isPhase2 ? '10–16 kg，全力跳最高，组休 2.5 分钟' : '跑步机熄火推带或空地轻快倒退跑（膝关节超级护甲）',
          en: isPhase2 ? '10–16 kg max height, 2.5 min rest' : 'Deadmill retro push or gym turf backward jog',
        },
        defaultLoadKg: isPhase2 ? 12 : undefined,
        restSeconds: isPhase2 ? 150 : 60,
        cue: {
          zh: isPhase2
            ? '在力量-速度曲线中段加速起跳，把周二波浪深蹲力量转化为起跳初速度。'
            : 'IMG_6591 阶段一专属：倒退跑无拉扯腘绳肌风险，同时泵血滋养髌腱与股四头肌内侧头（VMO）！',
          en: isPhase2
            ? 'Converts Tuesday wave strength into mid-curve ballistic takeoff speed.'
            : 'Exact IMG_6591 Phase 1 staple: zero hamstring tear shear while pumping blood into patellar tendon & VMO.',
        },
      },
      {
        id: `gym_thu_calf_p${phaseNumber}`,
        section: 'accessory',
        sectionLabel: { zh: '踝刚度与核心', en: 'Ankle Stiffness & Core' },
        name: { zh: '单腿负重提踵 3×10/腿 + 悬垂举腿 3×10', en: 'Single-Leg Weighted Calf Raise 3×10 + Hanging Leg Raise 3×10' },
        sets: 3,
        reps: '10 次',
        loadSpec: { zh: '底部停顿 1 秒爆发顶起；核心不借力甩腿', en: '1s bottom pause explosive rise; strict hanging raises' },
        restSeconds: 75,
        cue: {
          zh: '强健的小腿三头肌与核心确保起跳蹬伸最后 10 毫秒不塌陷。',
          en: 'Fortifies distal ankle stiffness and pelvic control at final toe-off.',
        },
      },
    ];

    return {
      phaseNumber,
      dayKey: 'thu',
      dayLabel: { zh: '周四 · 健身房', en: 'Thu · Gym' },
      title: {
        zh: isPhase2 ? '增强式爆发：30 cm 深跳 + 极速反弹 + 轻负重跳蹲' : '增强式爆发：高箱跳 4×5 + 倒退跑（护腘绳肌爆发日）',
        en: isPhase2 ? 'Plyo Power: 30 cm Depth Jump + Fast Rebound' : 'Plyo Power: High Box Jump 4×5 + Backward Jog',
      },
      subtitle: {
        zh: '100% 纯健身房 · 与周二大重量深蹲间隔 48 小时 · 零球场依赖',
        en: '100% Pure Gym · 48h After Tuesday Squats · Zero Court Required',
      },
      durationMin: 55,
      coachingNote: {
        zh: '增强式训练核心在于“少次高质、满休出速度”；每跳之间停顿重置，保证每一次起跳都是 100% 神经意图。',
        en: 'Plyometrics reward quality over fatigue—reset cleanly between reps and take full rest.',
      },
      drills,
    };
  }

  // SATURDAY: Hamstring Eccentric Rehab + Upper Small Muscles (Phase 1) -> Nordic + Graded Sprint (Phase 2) -> Neural Activation + Live Dunk (Phase 3 after Jan 20!)
  if (phaseNumber === 1) {
    return {
      phaseNumber: 1,
      dayKey: 'sat',
      dayLabel: { zh: '周六 · 健身房', en: 'Sat · Gym' },
      title: {
        zh: '腘绳肌 Askling 离心康复 + 上肢小肌群（本周六 12.12 直接执行）',
        en: 'Hamstring Askling Eccentric Rehab + Upper Small Muscles (Sat Dec 12)',
      },
      subtitle: {
        zh: '100% 纯健身房 · IMG_6591 阶段一周六方案 · 解除腘绳肌限制',
        en: '100% Pure Gym · IMG_6591 Phase 1 Saturday · Unlock Hamstring Capacity',
      },
      durationMin: 50,
      coachingNote: {
        zh: '对应 IMG_6593 底部叮嘱：“本周六先按阶段一完成上肢小肌群与离心拉伸，下周二练完 105 kg 4×4 后观察起立速度和腘绳肌体感！”全程严守痛感红线。',
        en: 'Matches IMG_6593 directly: complete Phase 1 upper small muscles & eccentric rehab this Saturday before Tuesday’s 105 kg 4×4.',
      },
      drills: [
        {
          id: 'gym_sat_p1_ext',
          section: 'rehab',
          sectionLabel: { zh: 'Askling 离心 ①', en: 'Askling Rehab ①' },
          name: { zh: '仰卧抓腿踢直（Askling Extender）', en: 'Askling Extender (Controlled Lengthening)' },
          sets: 3,
          reps: '12 次/腿',
          loadSpec: { zh: '自重缓慢伸膝至轻度牵拉（零刺痛）', en: 'Slow knee extension to gentle stretch, zero sharp pain' },
          restSeconds: 45,
          cue: {
            zh: '双手抱稳大腿保持髋屈 90°，缓慢踢直小腿，温柔恢复拉伤肌纤维的伸展长度。',
            en: 'Hold thigh at 90° hip flexion and extend knee smoothly without snapping.',
          },
        },
        {
          id: 'gym_sat_p1_diver',
          section: 'rehab',
          sectionLabel: { zh: 'Askling 离心 ②', en: 'Askling Rehab ②' },
          name: { zh: '单腿俯冲平衡（Askling Diver）', en: 'Askling Diver (Single-Leg Eccentric Control)' },
          sets: 3,
          reps: '6 次/腿',
          loadSpec: { zh: '支撑腿微屈 15°，慢速前倾控稳骨盆', en: '15° knee bend, slow controlled forward hinge' },
          restSeconds: 60,
          cue: {
            zh: '缓慢前倾同时后腿向后伸展、双臂前伸模拟跳水姿态，强化伤腿离心稳定。',
            en: 'Hinge slowly like a diver while keeping hips level to build eccentric control.',
          },
        },
        {
          id: 'gym_sat_p1_glider',
          section: 'rehab',
          sectionLabel: { zh: 'Askling 离心 ③', en: 'Askling Rehab ③' },
          name: { zh: '单腿脚跟向后滑行（Askling Glider）', en: 'Askling Glider (Pure Eccentric Load)' },
          sets: 3,
          reps: '6 次/腿',
          loadSpec: { zh: '滑出纯伤腿离心受力，收回用手撑扶辅助', en: 'Eccentric slide only; assist return with arms' },
          restSeconds: 75,
          cue: {
            zh: 'BJSM 2013 核心动作：脚穿袜子/踩滑盘，重心压在伤腿脚跟慢慢向后滑出至轻拉感停止，双手撑稳拉回，绝不忍刺痛！',
            en: 'Key BJSM 2013 drill: load heel on slide-out, use arms to return; zero sharp pain.',
          },
        },
        {
          id: 'gym_sat_p1_upper',
          section: 'accessory',
          sectionLabel: { zh: '上肢小肌群', en: 'Upper Small Muscles' },
          name: { zh: '绳索面拉 3×15 + 哑铃侧平举 3×12 + 二/三头超级组 3×12', en: 'Face Pull 3×15 + Lateral Raise 3×12 + Arms Superset 3×12' },
          sets: 3,
          reps: '12–15 次',
          loadSpec: { zh: '泵感为主、护肩关节并助力 80 kg 上肢线条', en: 'Controlled pump for shoulder health & 80 kg frame' },
          restSeconds: 60,
          cue: {
            zh: '补齐肩袖外旋与三角肌后束（预防卧推增多导致的肩前扣），同时不增加任何中枢与下肢疲劳。',
            en: 'Balances heavy bench volume with rear-delt/rotator-cuff health at zero CNS cost.',
          },
        },
      ],
    };
  }

  if (phaseNumber === 2) {
    return {
      phaseNumber: 2,
      dayKey: 'sat',
      dayLabel: { zh: '周六 · 健身房/直道', en: 'Sat · Gym / Track' },
      title: {
        zh: '北欧弯举（Nordic Curl）+ 分级渐进冲刺',
        en: 'Nordic Hamstring Curl + Graded Sprint Progression',
      },
      subtitle: {
        zh: 'IMG_6591 阶段二周六 · 突破高张力离心与 85–95% 冲刺信心',
        en: 'IMG_6591 Phase 2 Saturday · High-Tension Eccentric & 85–95% Sprint Trust',
      },
      durationMin: 55,
      coachingNote: {
        zh: '北欧弯举是预防冲刺再拉伤的黄金标准；渐进冲刺可在跑步机或 30 米直道完成，仅当疼痛 ≤ 1/10 时每周上调 5% 速度。',
        en: 'Nordic curls bulletproof biceps femoris; advance sprint speed +5%/week only when pain ≤ 1/10.',
      },
      drills: [
        {
          id: 'gym_sat_p2_nordic',
          section: 'rehab',
          sectionLabel: { zh: '高张力离心', en: 'Eccentric Shield' },
          name: { zh: '北欧腘绳肌慢离心弯举（Nordic Hamstring Curl）', en: 'Nordic Hamstring Eccentric Curl' },
          sets: 3,
          reps: '5 次（4 秒极慢倒下）',
          loadSpec: { zh: '脚踝固定，保持髋部伸直缓慢前倒，双手撑地推回', en: 'Hips extended, 4s slow fall, push back up with hands' },
          restSeconds: 120,
          tempo: '4-0-1',
          cue: {
            zh: '真正拉长股二头肌长头肌束，彻底消除高速摆腿末端拉扯恐惧；有刺痛立刻停！',
            en: 'Lengthens biceps femoris fascicles to restore full-speed sprinting confidence.',
          },
        },
        {
          id: 'gym_sat_p2_sprint',
          section: 'main',
          sectionLabel: { zh: '渐进冲刺', en: 'Graded Sprints' },
          name: { zh: '25–30 米渐进加速跑（85% → 92% → 95%）', en: '25–30 m Progressive Build-Up Sprints (85% → 95%)' },
          sets: 6,
          reps: '25–30 米（每趟休 2.5 分钟）',
          loadSpec: { zh: '前 10 米平缓加速，中段达到当日速度上限，严禁急刹', en: 'Smooth build-up to target cap, gradual coast-down' },
          restSeconds: 150,
          cue: {
            zh: '重建大脑对“全速奔跑”的神经安全信任；减速时自然滑行 15 米，不猛刹。',
            en: 'Rebuilds neural confidence for full-speed running; coast smoothly to decelerate.',
          },
        },
        {
          id: 'gym_sat_p2_iso',
          section: 'rehab',
          sectionLabel: { zh: '肌腱与上肢小肌群', en: 'Tendon & Small Muscles' },
          name: { zh: '45° 靠墙静蹲 3×40s + 面拉与肩袖维护 3×15', en: '45° Patellar Wall Sit 3×40s + Face Pulls 3×15' },
          sets: 3,
          reps: '40 秒 / 15 次',
          loadSpec: { zh: '保护髌腱适应深跳负荷', en: 'Protects patellar tendon during depth jump block' },
          restSeconds: 60,
          cue: {
            zh: '阶段二周四加入 30 cm 深跳后，周六用等长静蹲给膝盖上好保险。',
            en: 'Keeps knees fresh alongside Thursday 30 cm depth jumps.',
          },
        },
      ],
    };
  }

  // Phase 3 Saturday (after Jan 20 -> Neural Activation + Live Dunk Verification!)
  return {
    phaseNumber: 3,
    dayKey: 'sat',
    dayLabel: { zh: '周六 · 球场/验收', en: 'Sat · Court Peak' },
    title: {
      zh: '神经激活 + 实战扣篮验收（1 月 20 日后冲刺 325 cm！）',
      en: 'Neural Activation + Live Dunk Peak (Post-Jan 20 → 325 cm)',
    },
    subtitle: {
      zh: 'IMG_6591 阶段三周六 · 已过 1.20 可安排在球场完成摸高与扣篮',
      en: 'IMG_6591 Phase 3 Saturday · Court-Based 325 cm & Dunk Verification',
    },
    durationMin: 60,
    isCourtOptionalAfterJan20: true,
    coachingNote: {
      zh: '此时已过 1 月 20 日且腘绳肌解锁 100% 冲刺，本节可直接前往篮球场：极简神经激活后进行 12–18 次 100% 意图助跑扣篮与 325 cm 摸高测试！',
      en: 'Now past Jan 20 with 100% sprint clearance—head to the court for brief neural priming and 12–18 peak dunk/325 cm touch attempts.',
    },
    drills: [
      {
        id: 'gym_sat_p3_prime',
        section: 'warmup',
        sectionLabel: { zh: '神经激活', en: 'Neural Priming' },
        name: { zh: '动态热身 + 连续弹性踝跳 3×10 + 3 次 85% 助跑摸板', en: 'Dynamic Warm-Up + Pogo Hops 3×10 + 3×85% Approach Touches' },
        sets: 3,
        reps: '10 次 / 3 跳',
        loadSpec: { zh: '零疲劳唤醒神经，绝不把体能消耗在热身里', en: 'Zero-fatigue CNS wake-up' },
        restSeconds: 90,
        cue: {
          zh: '感觉双腿轻盈有弹簧感后即刻切入最高质量实战扣篮。',
          en: 'Transition straight to peak jumps as soon as legs feel bouncy.',
        },
      },
      {
        id: 'gym_sat_p3_dunk',
        section: 'main',
        sectionLabel: { zh: '实战扣篮验收', en: 'Live Dunk Peak' },
        name: { zh: '100% 助跑单/双手实战扣篮 + 325 cm 摸高测试', en: '100% Approach 1- & 2-Hand Dunks + 325 cm Touch Test' },
        sets: 1,
        reps: '12–16 次极限高质量起跳',
        loadSpec: { zh: '每跳满休 2.5–3.5 分钟，80 kg 体重冲击 325 cm', en: '2.5–3.5 min full rest per attempt at 80 kg' },
        restSeconds: 180,
        cue: {
          zh: '倒数第二步拉长压重心、起跳脚干脆制动，把 10 周深蹲与法国反差的峰值功率全部炸出来！',
          en: 'Long penultimate stride into crisp block—express all 10 weeks of strength & French Contrast power!',
        },
      },
      {
        id: 'gym_sat_p3_cool',
        section: 'rehab',
        sectionLabel: { zh: '赛后护养', en: 'Post-Dunk Flush' },
        name: { zh: '髌腱 60° 靠墙等长 3×35s + 温和腘绳肌放松', en: 'Patellar 60° Isometric 3×35s + Gentle Hamstring Flush' },
        sets: 3,
        reps: '35 秒',
        loadSpec: { zh: '镇痛护膝，巩固下周巅峰状态', en: 'Tendon analgesia & recovery' },
        restSeconds: 60,
        cue: {
          zh: '极限扣篮日后务必做等长止痛与补足 160–180 g 蛋白，并在「进度与康复」页记录最新摸高！',
          en: 'Lock in tendon recovery and log your new touch height in the Progress tab!',
        },
      },
    ],
  };
}

// Track 2: Standalone On-Demand Basketball Court Modules (NO fixed weekday lock-in!)
export const COURT_MODULES: CourtModule[] = [
  {
    id: 'court_shooting_eff',
    code: '模块 A',
    impactLevel: 'low',
    impactLabel: { zh: '低冲击 · 深蹲次日首选', en: 'Low Impact · Ideal Day After Squats' },
    bestWhen: {
      zh: '周三 / 周五 / 周日任意空闲去球场时（尤其适合周二波浪深蹲后的次日，完全不消耗下肢恢复）',
      en: 'Any open court day (especially Wed after Tue squats—zero CNS interference)',
    },
    title: { zh: '比赛节奏投篮效率专项（接球投 + 急停干拔 + 罚球）', en: 'Game-Speed Shooting Efficiency (Catch, Pull-Up & FTs)' },
    subtitle: { zh: '直接联动下方 6 区半场命中率记录仪 · 目标 eFG% ≥ 58%', en: 'Pairs directly with 6-Zone Half-Court Tracker · Target eFG% ≥ 58%' },
    durationMin: 50,
    recommendedShotDrill: '5 点接球跳投 + 急停干拔效率课',
    stageProgressionNote: {
      zh: '全程三个阶段均可放心执行；1 月 20 日前不安排与健身房同天，选空闲日单练即可。',
      en: 'Safe across all 3 phases; schedule on non-gym days before Jan 20.',
    },
    drills: [
      {
        id: 'cm_a_1',
        name: { zh: '近距离单手拨球定型（三步篮下弧度校准）', en: 'Close-Range 1-Hand Form Shooting' },
        volume: { zh: '连续空心 15 球', en: '15 clean swishes' },
        cue: { zh: '手腕压腕充分、弧度饱满，唤醒手感而不费体能。', en: 'High arc, crisp gooseneck follow-through.' },
      },
      {
        id: 'cm_a_2',
        name: { zh: '5 点比赛节奏接球跳投（左底角/左翼/弧顶/右翼/右底角）', en: '5-Spot Game-Speed Catch & Shoot' },
        volume: { zh: '5 点 × 10 球（共 50 球 · 目标 ≥ 65%）', en: '5 spots × 10 shots (50 total · ≥65%)' },
        cue: { zh: '自抛回旋模拟传球，垫步/1-2 步提前沉髋，接球瞬间零停顿起跳出手。', en: 'Spin-toss catch, pre-load hips, zero-dip fluid rise.' },
        useShotTracker: true,
      },
      {
        id: 'cm_a_3',
        name: { zh: '一运 / 二运急停干拔中远投（左右手各半）', en: '1- & 2-Dribble Hard-Brake Pull-Up Jumper' },
        volume: { zh: '4 组 × 10 球（共 40 球）', en: '4 × 10 shots (40 total)' },
        cue: { zh: '内侧脚果断刹车把水平冲势转为直上直下起跳，杜绝漂移打铁。', en: 'Crisp inside-foot brake into straight vertical lift.' },
        useShotTracker: true,
      },
      {
        id: 'cm_a_4',
        name: { zh: '疲劳态连中压力罚球', en: 'Fatigued Pressure Free Throws' },
        volume: { zh: '连进 10 球过关', en: '10 consecutive makes' },
        cue: { zh: '固定 2 次运球呼吸节奏，稳步拉升实战每回合得分效率。', en: 'Identical 2-dribble breath routine.' },
      },
    ],
  },
  {
    id: 'court_contact_finish',
    code: '模块 B',
    impactLevel: 'moderate',
    impactLabel: { zh: '中负荷 · 适配 80 kg 球场对抗', en: 'Moderate Load · 80 kg Court Physicality' },
    bestWhen: {
      zh: '双腿轻盈、无明显深蹲酸痛的空闲球场日（如周五或周日）',
      en: 'Open court days when legs feel fresh (e.g., Fri or Sun)',
    },
    title: { zh: '篮下对抗终结与造空间步法（Bump-and-Create）', en: 'Contact Rim Finishing & Space-Creation Footwork' },
    subtitle: { zh: '把周一/周二健身房练出的 80 kg 对抗力量转化到突破得分效率', en: 'Transfers 80 kg gym strength into high-FG% paint finishing' },
    durationMin: 45,
    recommendedShotDrill: '篮下对抗终结与中距离急停',
    stageProgressionNote: {
      zh: '阶段一严格控制急停冲刺 ≤ 80%；阶段二至阶段三可逐步提高突破速率与身体碰撞强度。',
      en: 'Cap drive velocity ≤80% in Phase 1; ramp intensity cleanly in Phases 2–3.',
    },
    drills: [
      {
        id: 'cm_b_1',
        name: { zh: '三威胁第一步爆发 + 两步稳停平衡控制', en: 'Triple-Threat First Step + 2-Step Deceleration' },
        volume: { zh: '左右侧各 8 次', en: '8 reps per side' },
        cue: { zh: '压低重心抢占身位，两步内稳稳刹住保护腘绳肌不硬拉。', en: 'Low shin angle burst into balanced 2-step stop.' },
      },
      {
        id: 'cm_b_2',
        name: { zh: '迎撞造空间垫步强起（Pro-Hop Bump Finish）', en: 'Bump-and-Create Pro-Hop Rim Finish' },
        volume: { zh: '左右侧各 12 球（记入篮下对抗区）', en: '12/side (log in Paint/Contact zone)' },
        cue: { zh: '双脚垫步前主动用肩髋挤开防守重心，核心锁紧后柔和打板终结。', en: 'Initiate shoulder/hip contact first, stay rigid midair, finish off glass.' },
        useShotTracker: true,
      },
      {
        id: 'cm_b_3',
        name: { zh: '欧洲步护球变向 + 延迟拉杆上篮', en: 'Euro-Step Ball Shield + Delayed Finish' },
        volume: { zh: '左右侧各 10 球', en: '10 reps per side' },
        cue: { zh: '大幅横向跨步躲开协防，起跳后在空中多等半拍避开封盖。', en: 'Wide lateral gather and controlled midair hang.' },
        useShotTracker: true,
      },
      {
        id: 'cm_b_4',
        name: { zh: '背身/侧身顶开后翻身跳投或勾手', en: 'Shoulder-Bump Turnaround Jumper / Hook' },
        volume: { zh: '两侧各 10 球', en: '10 per side' },
        cue: { zh: '用 80 kg 体重优势压迫小个后卫，轻松创造高命中率近筐出手。', en: 'Leverage your 80 kg frame against smaller guards for easy paint looks.' },
      },
    ],
  },
  {
    id: 'court_dunk_approach',
    code: '模块 C',
    impactLevel: 'high',
    impactLabel: { zh: '高冲击 · 需距深蹲/深跳 ≥ 48h', en: 'High Impact · Keep ≥48h From Heavy Legs' },
    bestWhen: {
      zh: '腘绳肌痛感 ≤ 1/10 且双腿饱满有弹性时（建议距周二深蹲、周四深跳/法国反差至少间隔 48 小时；1 月 20 日后可在阶段三周六直接执行）',
      en: 'Only when hamstring pain ≤1/10 & legs feel bouncy (≥48h after Tue squats / Thu plyos; ideal Sat in Phase 3 after Jan 20)',
    },
    title: { zh: '助跑起跳技术与扣篮专项（随三阶段逐步解锁 325 cm）', en: 'Approach Mechanics & Dunk Progression (Unlocking 325 cm)' },
    subtitle: { zh: '少次高质（12–16 跳 · 满休 3 分钟）· 把健身房力量炸到篮筐之上', en: 'Low volume, max intent (12–16 jumps · 3 min rest)' },
    durationMin: 40,
    stageProgressionNote: {
      zh: '阶段一：75–85% 助跑单/双脚受控抓框（严禁硬冲）；阶段二：90–95% 助跑网球/小篮扣篮；阶段三（1.20 后）：100% 助跑实战单/双手扣篮冲击 325 cm！',
      en: 'Phase 1: 75–85% controlled rim grabs · Phase 2: 90–95% tennis/small-ball dunks · Phase 3: 100% regulation dunks to 325 cm.',
    },
    drills: [
      {
        id: 'cm_c_1',
        name: { zh: '倒数第二步长-短节奏空步练习（Penultimate Step）', en: 'Penultimate-Step Long-Short Rhythm Drills' },
        volume: { zh: '6 趟 × 3 步', en: '6 reps × 3-step approach' },
        cue: { zh: '倒数第二步拉长压低重心并后摆双臂，起跳脚快速前插“刹住”水平冲速转垂直！', en: 'Long penultimate stride drops COM & cocks arms; aggressive block foot redirects speed upward.' },
      },
      {
        id: 'cm_c_2',
        name: { zh: '单脚 / 双脚渐进助跑摸板摸框热身', en: 'Submax 1- & 2-Foot Rim Touch Build-Up' },
        volume: { zh: '4–5 跳（75% → 85% 意图）', en: '4–5 progressive touches' },
        cue: { zh: '先找起跳点距离（避免起跳太近撞板或太远够不到），全程确认腘绳肌零拉扯感。', en: 'Dial in takeoff distance cleanly with zero hamstring pull.' },
      },
      {
        id: 'cm_c_3',
        name: { zh: '当日阶段扣篮主项（抓框 / 网球扣 / 实战标准球扣篮）', en: 'Phase-Matched Dunk Attempts (Grab / Tennis / Live Ball)' },
        volume: { zh: '8–12 次巅峰起跳（每跳满休 2.5–3 分钟）', en: '8–12 max-intent attempts (2.5–3 min rest)' },
        cue: { zh: '高度一旦出现肉眼下降或腘绳肌有丝毫发紧，立刻结束本模块，绝不靠疲劳堆次数！', en: 'Stop immediately if height drops or hamstring tightens—never grind tired jumps.' },
      },
    ],
  },
  {
    id: 'court_light_touch',
    code: '模块 D',
    impactLevel: 'zero',
    impactLabel: { zh: '零冲击 · 任意空闲日随时保手感', en: 'Zero Impact · Any Day Touch Maintenance' },
    bestWhen: {
      zh: '腿部有酸胀但又想摸球放松时（心率 < 120 bpm，促进血液循环加速恢复）',
      en: 'Whenever legs feel sore yet you want to shoot & stay sharp (HR <120 bpm)',
    },
    title: { zh: '球场轻度手感与主动恢复（罚球 + 手活）', en: 'Zero-Impact Court Touch & Active Recovery' },
    subtitle: { zh: '无起跳冲击 · 保持每天对篮球的熟悉度而不影响周二/周四力量课', en: 'Zero jump impact · Keeps ball feel sharp without taxing gym recovery' },
    durationMin: 30,
    recommendedShotDrill: '50 记无对抗节奏罚球',
    stageProgressionNote: {
      zh: '任何阶段、甚至腿部疲劳日都可安全执行。',
      en: 'Safe in every phase, even on heavy leg-soreness days.',
    },
    drills: [
      {
        id: 'cm_d_1',
        name: { zh: '50 记无对抗节奏罚球', en: '50 Rhythm Free Throws' },
        volume: { zh: '5 组 × 10 球', en: '5 × 10 shots' },
        cue: { zh: '不跳跃、纯靠顺畅伸膝与手腕发力，校准投篮中轴线。', en: 'Smooth knee extension and aligned shooting pocket.' },
        useShotTracker: true,
      },
      {
        id: 'cm_d_2',
        name: { zh: '原地高频运球手活 + 柔和三威胁脚步', en: 'Stationary Ball-Handling + Smooth Footwork' },
        volume: { zh: '12 分钟低心率流', en: '12 min low-HR flow' },
        cue: { zh: '体前变向、背后运球、胯下节奏控制，保持球性而不消耗体能。', en: 'Crisp fingertips and rhythm changes without leg fatigue.' },
      },
    ],
  },
];

export function getDaysUntilTarget(fromIso = '2026-12-10'): number {
  const start = new Date(`${fromIso}T00:00:00Z`).getTime();
  const end = new Date(`${MACROCYCLE_END}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
}
