import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Pause, Play, RotateCcw, Timer } from 'lucide-react';

interface RestTimerCardProps {
  isZh: boolean;
  isFrenchContrast: boolean;
  timerPreset: number;
  timerLeft: number;
  timerRunning: boolean;
  onSelectPreset: (seconds: number) => void;
  onToggleRunning: () => void;
  onReset: () => void;
}

const TIMER_PRESETS = [
  { sec: 15, zh: '15s 反差', en: '15s Intra' },
  { sec: 60, zh: '60s', en: '60s' },
  { sec: 120, zh: '2m', en: '2m' },
  { sec: 180, zh: '3m 深蹲', en: '3m Squat' },
  { sec: 270, zh: '4.5m PAP', en: '4.5m PAP' },
];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RestTimerCard({
  isZh,
  isFrenchContrast,
  timerPreset,
  timerLeft,
  timerRunning,
  onSelectPreset,
  onToggleRunning,
  onReset,
}: RestTimerCardProps) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const ratio = timerPreset > 0 ? Math.max(0, Math.min(1, timerLeft / timerPreset)) : 0;
  const dashOffset = circumference * (1 - ratio);
  const isFinished = timerLeft === 0;

  return (
    <div className="card-spotlight relative rounded-2xl p-6 text-white overflow-hidden space-y-5">
      {/* Subtle Ambient Top Edge Glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 -right-20 w-56 h-56 rounded-full blur-3xl transition-opacity duration-500 ${
          timerRunning
            ? 'bg-white/15 opacity-100'
            : isFinished
              ? 'bg-emerald-400/20 opacity-95'
              : 'bg-white/8 opacity-50'
        }`}
      />

      {/* Header */}
      <div className="relative flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
            <Timer className="w-3.5 h-3.5 shrink-0 text-white" aria-hidden="true" />
            <span>
              {isFrenchContrast
                ? isZh
                  ? '15s 动作间 / 4.5m PAP 组间'
                  : '15s Intra / 4.5m PAP Inter'
                : isZh
                  ? '勾选组数自动启动倒计时'
                  : 'Auto-Starts On Set Check'}
            </span>
          </div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            {isZh ? '双模式组间休息计时器' : 'Dual-Mode Rest Timer'}
          </h2>
        </div>

        <span className="text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0 pt-1">
          {isFinished ? (
            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {isZh ? '恢复就绪' : 'Ready'}
            </span>
          ) : timerRunning ? (
            <span className="text-white font-semibold">
              {isZh ? '计时运行中' : 'Running'}
            </span>
          ) : (
            <span>{isZh ? '已暂停' : 'Paused'}</span>
          )}
        </span>
      </div>

      {/* Main SVG Progress Ring + Controls */}
      <div className="relative flex flex-col sm:flex-row items-center gap-6">
        <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
          {/* Breathing Silver-White Halo strictly active while counting down */}
          {timerRunning && !isFinished && (
            <div
              aria-hidden="true"
              className="timer-halo-active absolute inset-1.5 rounded-full bg-white/15 blur-xl pointer-events-none"
            />
          )}

          <svg className="relative w-32 h-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <linearGradient id="rimlineTimerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#A1A1AA" />
              </linearGradient>
            </defs>
            {/* Outer Precision Track */}
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="rgba(255, 255, 255, 0.12)"
              strokeWidth="7"
            />
            {/* Smooth Animated Progress Stroke */}
            <motion.circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={isFinished ? '#34D399' : 'url(#rimlineTimerGrad)'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              animate={{ strokeDashoffset: dashOffset }}
              transition={{ type: 'spring', stiffness: 120, damping: 22 }}
              style={{
                filter: timerRunning
                  ? 'drop-shadow(0 0 8px rgba(255, 255, 255, 0.45))'
                  : 'none',
              }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <motion.span
              key={isFinished ? 'done' : timerPreset}
              initial={{ scale: 0.92, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 24 }}
              className={`font-mono text-2xl font-bold tabular-nums tracking-tight ${
                isFinished ? 'text-emerald-400' : 'text-white'
              }`}
            >
              {formatTimer(timerLeft)}
            </motion.span>
            <span className="text-[10px] font-mono text-zinc-400 tabular-nums mt-0.5">
              / {formatTimer(timerPreset)}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-4">
          {/* Segmented Preset Buttons with Spring Layout Highlight */}
          <div className="flex flex-wrap gap-1.5">
            {TIMER_PRESETS.map((item) => {
              const active = timerPreset === item.sec;
              return (
                <motion.button
                  key={item.sec}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 26 }}
                  onClick={() => onSelectPreset(item.sec)}
                  className={`relative px-2.5 py-2 text-xs font-mono rounded-xl transition-colors min-h-[38px] whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-black font-semibold'
                      : 'bg-white/[0.06] text-zinc-300 border border-white/10 hover:bg-white/[0.12] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeRestPreset"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white shadow-[0_6px_18px_-6px_rgba(255,255,255,0.5)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{isZh ? item.zh : item.en}</span>
                </motion.button>
              );
            })}
          </div>

          {/* Primary Start/Pause & Reset Controls */}
          <div className="flex items-center gap-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 460, damping: 25 }}
              onClick={onToggleRunning}
              className="btn-shimmer flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl min-h-[44px] whitespace-nowrap"
            >
              <AnimatePresence mode="wait" initial={false}>
                {timerRunning ? (
                  <motion.span
                    key="pause"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isZh ? '暂停计时' : 'Pause'}</span>
                  </motion.span>
                ) : (
                  <motion.span
                    key="play"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>{isFinished ? (isZh ? '再来一轮' : 'Restart') : isZh ? '开始倒计时' : 'Start'}</span>
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.93 }}
              transition={{ type: 'spring', stiffness: 460, damping: 25 }}
              onClick={onReset}
              className="btn-glass inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl min-h-[44px] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isZh ? '重置' : 'Reset'}</span>
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  );
}
