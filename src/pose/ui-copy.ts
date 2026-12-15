/**
 * Bilingual presentation copy for the Rimline pose tracker.
 *
 * Kept separate from the synced engine: engine rules own `cue_zh` / `cue_en`, while this
 * module owns only UI labels, explainers and error presentation.
 */

const ZH = {
  lang: "zh",
  speechLang: "zh-CN",
  title: "姿态追踪",
  closeTracking: "关闭追踪",
  close: "关闭",
  more: "更多",
  calibrate: "校准",
  sourceGlobal: "全局默认",
  sourcePersonal: "个人校准 · {samples} 样本",
  phaseDescending: "下蹲离心",
  phaseParallel: "平行锁定 ✓",
  phaseRising: "起身向心",
  phaseGated: "门限拦截",
  phaseDetecting: "检测中",
  genericCue: "注意动作标准",
  passLocked: "动作标准 · 深度锁定 β {value}°",
  passPlain: "动作标准",
  calibratingBadge: "校准中：请做标准动作（已采样 {samples}/{target} · 至少 4 次）",
  privacyBadge: "纯端侧实时计算 · 不录制 · 不上传",
  idleGuide: "侧身 45°–90°、距机 2 米、全身入镜",
  activeThresholds: "当前阈值来源：{source}",
  iosNote: "iPhone 需在 App 内或 https 页面打开；首次会请求“相机”权限，允许后请稍候模型加载。",
  startTracking: "开始姿态追踪",
  loadingModel: "正在加载本地模型与相机…",
  startFailed: "无法启动追踪：{error}",
  cameraSettingsHint: "请确认已在系统设置中允许 Rimline 使用相机，并保证在 https 或 App 内打开。",
  disclaimer: "AI 计数仅作训练辅助，请保持动作标准并量力而行；如有疼痛请立即停止。",
  finishSet: "完成本组",
  stop: "停止",
  resetCount: "重置计数",
  switchCamera: "切换镜头（当前：{facing}）",
  facingFront: "前置",
  facingBack: "后置",
  restoreDefaults: "恢复全局默认",
  thresholdSource: "阈值来源：{source}",
  countingSummary: "计数：minRep {minRep}ms · prominence {minProminence}–{maxProminence}° · 谷底 ≤ {valley}°",
  formSummary: "质量：θ≤{theta}° · β≤{beta}° · 兜底膝角 115°（锁定全局）",
  calibrationTitle: "校准自洽确认",
  recalibrate: "重新校准",
  keepCurrent: "保持当前参数",
  metric: "参数",
  globalDefault: "全局默认",
  personalCalibration: "个人校准",
  metricP1: "P1 躯干前倾",
  metricP2: "P2 大腿平行",
  metricP3: "P3 下放节奏",
  metricP4: "P4 兜底膝角",
  notCalibrated: "未校准",
  lockedGlobal: "115°（锁定全局）",
  angleLimits: "角度下/上限 {down}° / {up}° · 样本 {samples}",
  applyStart: "应用并开始追踪",
  noCalibration: "暂无校准结果",
  summaryTitle: "本组复盘",
  summaryMeta: "目标 {target} 次 · 姿态达标 {passed} / {total} 次 · 永不阻断回填",
  repPassed: "#{rep} 达标（无规则触发）",
  measured: "实测 {value}{unit}",
  limit: "限 {value}{unit}",
  topAdvice: "本组最值得改进：{advice}",
  qualityPrefix: "质量提示：{summary}",
  confirmFill: "确认回填 [AI:squat]",
  fillUnavailable: "该动作暂仅提供计数与姿态参考",
  cancel: "取消",
  calNeedFour: "至少完成 4 次标准动作（需要 3 个完整周期）",
  calReplayMismatch: "校准未通过自洽校验（复现 {replayed} 次 ≠ 采样 {sampled} 次），已保留原参数",
  calApplied: "校准完成，参数已生效",
  calResetDone: "已恢复默认阈值",
  calEngineNeedAtLeast: "至少需要 {min} 次有效重复，当前为 {got} 次",
  calEngineLowDetection: "有效检测率 {rate} 低于 {min}",
  calEngineLowSpan: "动作幅度 {span}° 低于 {min}°",
  liveRepProgress: "已计数 {count} 次（目标 {target} 次）",
} as const;

export type PoseCopy = { [K in keyof typeof ZH]: string };

const EN: PoseCopy = {
  lang: "en",
  speechLang: "en-US",
  title: "Pose tracking",
  closeTracking: "Close pose tracking",
  close: "Close",
  more: "More",
  calibrate: "Calibrate",
  sourceGlobal: "Global defaults",
  sourcePersonal: "Personal calibration · {samples} samples",
  phaseDescending: "Lowering",
  phaseParallel: "Parallel ✓",
  phaseRising: "Rising",
  phaseGated: "Gated",
  phaseDetecting: "Detecting",
  genericCue: "Watch your form",
  passLocked: "Good form · depth locked at β {value}°",
  passPlain: "Good form",
  calibratingBadge: "Calibrating: perform standard reps ({samples}/{target} sampled · at least 4 reps)",
  privacyBadge: "Real-time on-device processing · No recording · No upload",
  idleGuide: "Side-on at 45°–90°, 2 m away, full body in frame",
  activeThresholds: "Active thresholds: {source}",
  iosNote: "On iPhone, open the app or an HTTPS page. Camera access is requested on first use; allow it and wait for the model to load.",
  startTracking: "Start pose tracking",
  loadingModel: "Loading the on-device model and camera…",
  startFailed: "Couldn't start tracking: {error}",
  cameraSettingsHint: "Allow Rimline to use the camera in system settings, and make sure you're using HTTPS or the app.",
  disclaimer: "AI counts are a training aid only. Keep good form, work within your ability, and stop immediately if you feel pain.",
  finishSet: "Finish set",
  stop: "Stop",
  resetCount: "Reset count",
  switchCamera: "Switch camera (current: {facing})",
  facingFront: "Front",
  facingBack: "Rear",
  restoreDefaults: "Restore global defaults",
  thresholdSource: "Threshold source: {source}",
  countingSummary: "Counting: minRep {minRep}ms · prominence {minProminence}–{maxProminence}° · valley ≤ {valley}°",
  formSummary: "Form: θ≤{theta}° · β≤{beta}° · fallback knee angle 115° (global lock)",
  calibrationTitle: "Calibration check",
  recalibrate: "Recalibrate",
  keepCurrent: "Keep current settings",
  metric: "Metric",
  globalDefault: "Global default",
  personalCalibration: "Personal calibration",
  metricP1: "P1 Torso lean",
  metricP2: "P2 Thigh parallel",
  metricP3: "P3 Lowering tempo",
  metricP4: "P4 Fallback knee angle",
  notCalibrated: "Not calibrated",
  lockedGlobal: "115° (global lock)",
  angleLimits: "Lower / upper angle: {down}° / {up}° · {samples} samples",
  applyStart: "Apply and start tracking",
  noCalibration: "No calibration result yet",
  summaryTitle: "Set review",
  summaryMeta: "Target {target} reps · Form passed {passed} / {total} · Set fill is never blocked",
  repPassed: "#{rep} Passed — no rule triggered",
  measured: "Measured {value}{unit}",
  limit: "Limit {value}{unit}",
  topAdvice: "Top form focus for this set: {advice}",
  qualityPrefix: "Form notes: {summary}",
  confirmFill: "Confirm fill [AI:squat]",
  fillUnavailable: "This exercise currently offers count and form reference only",
  cancel: "Cancel",
  calNeedFour: "Complete at least 4 standard reps (at least 3 full cycles)",
  calReplayMismatch: "Calibration failed the self-consistency check (replayed {replayed} reps ≠ sampled {sampled}); current settings were kept",
  calApplied: "Calibration applied",
  calResetDone: "Global thresholds restored",
  calEngineNeedAtLeast: "At least {min} valid reps are required; got {got}",
  calEngineLowDetection: "Detection rate {rate} is below {min}",
  calEngineLowSpan: "Movement range {span}° is below {min}°",
  liveRepProgress: "{count} reps counted, target {target}",
};

export function getPoseCopy(isZh: boolean): PoseCopy {
  return isZh ? ZH : EN;
}

export function formatPoseCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key: string) =>
    values[key] === undefined ? "" : String(values[key]),
  );
}

export function localizedRuleCue(
  rule: { cue_zh: string; cue_en?: string } | undefined,
  isZh: boolean,
  fallback: string,
): string {
  if (!rule) {
    return fallback;
  }
  if (isZh) {
    return rule.cue_zh || fallback;
  }
  return rule.cue_en || rule.cue_zh || fallback;
}

/** Engine errors are English-only by contract; present the known ones in the active language. */
export function localizeCalibrationError(error: unknown, copy: PoseCopy): string {
  const message = error instanceof Error ? error.message : String(error);
  if (copy.lang === "en") {
    return message;
  }
  const need = message.match(/^need at least (\d+) reps, got (\d+)$/);
  if (need) {
    return formatPoseCopy(copy.calEngineNeedAtLeast, { min: need[1], got: need[2] });
  }
  const detection = message.match(/^detection rate ([\d.]+) below ([\d.]+)$/);
  if (detection) {
    return formatPoseCopy(copy.calEngineLowDetection, { rate: detection[1], min: detection[2] });
  }
  const span = message.match(/^movement span ([\d.]+)° below ([\d.]+)°$/);
  if (span) {
    return formatPoseCopy(copy.calEngineLowSpan, { span: span[1], min: span[2] });
  }
  return message;
}
