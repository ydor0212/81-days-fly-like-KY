import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
} from 'motion/react';
import { triggerHaptic } from '../utils/haptics';

interface PrecisionScrubDialProps {
  min: number;
  max: number;
  step: number;
  majorStep: number;
  value: number;
  onChange: (next: number) => void;
  unit?: string;
  milestones?: number[];
  tickSpacingPx?: number;
  ariaLabel: string;
}

/**
 * Apple Watch Digital Crown-inspired Horizontal Inertial Precision Dial
 * - Drag horizontally with real physics inertia & automatic step-snap landing
 * - Fires subtle tactile + micro-acoustic ticks across every step, heavier snap on wave milestones
 * - Supports wheel scrolling and keyboard arrow stepping on desktop
 */
export function PrecisionScrubDial({
  min,
  max,
  step,
  majorStep,
  value,
  onChange,
  unit = '',
  milestones = [],
  tickSpacingPx = 14,
  ariaLabel,
}: PrecisionScrubDialProps) {
  const totalSteps = Math.round((max - min) / step);
  const trackWidth = totalSteps * tickSpacingPx;

  const valueToX = useCallback(
    (v: number) => {
      const clamped = Math.min(max, Math.max(min, v));
      const idx = (clamped - min) / step;
      return -idx * tickSpacingPx;
    },
    [min, max, step, tickSpacingPx],
  );

  const x = useMotionValue(valueToX(value));
  const isDraggingRef = useRef(false);
  const lastEmittedRef = useRef<number>(value);

  const milestoneSet = useMemo(
    () => new Set(milestones.map((m) => Number(m.toFixed(2)))),
    [milestones],
  );

  // Sync ruler position smoothly when external preset buttons or steppers change value
  useEffect(() => {
    lastEmittedRef.current = value;
    if (isDraggingRef.current) return;
    const targetX = valueToX(value);
    const controls = animate(x, targetX, {
      type: 'spring',
      stiffness: 420,
      damping: 36,
      mass: 0.72,
    });
    return () => controls.stop();
  }, [value, valueToX, x]);

  // Emit snapped step values & tactile detents in real time during drag & inertial coast
  useMotionValueEvent(x, 'change', (latestX) => {
    const rawStep = Math.round(-latestX / tickSpacingPx);
    const clampedStep = Math.min(totalSteps, Math.max(0, rawStep));
    const nextVal = Number((min + clampedStep * step).toFixed(2));

    if (nextVal !== lastEmittedRef.current) {
      lastEmittedRef.current = nextVal;
      const isMilestone = milestoneSet.has(nextVal);
      triggerHaptic(isMilestone ? 'heavy' : 'tick');
      onChange(nextVal);
    }
  });

  const ticks = useMemo(() => {
    const list: Array<{
      val: number;
      isMajor: boolean;
      isMilestone: boolean;
      offsetPx: number;
    }> = [];
    for (let i = 0; i <= totalSteps; i++) {
      const val = Number((min + i * step).toFixed(2));
      const isMajor =
        Math.abs((val - min) % majorStep) < 0.001 ||
        Math.abs(majorStep - ((val - min) % majorStep)) < 0.001;
      const isMilestone = milestoneSet.has(val);
      list.push({
        val,
        isMajor,
        isMilestone,
        offsetPx: i * tickSpacingPx,
      });
    }
    return list;
  }, [totalSteps, min, step, majorStep, milestoneSet, tickSpacingPx]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 4) return;
    e.preventDefault();
    const dir = delta > 0 ? 1 : -1;
    const next = Number(
      Math.min(max, Math.max(min, value + dir * step)).toFixed(2),
    );
    if (next !== value) {
      const isMilestone = milestoneSet.has(next);
      triggerHaptic(isMilestone ? 'heavy' : 'tick');
      onChange(next);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Number(Math.min(max, value + step).toFixed(2));
      if (next !== value) {
        triggerHaptic(milestoneSet.has(next) ? 'heavy' : 'tick');
        onChange(next);
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Number(Math.max(min, value - step).toFixed(2));
      if (next !== value) {
        triggerHaptic(milestoneSet.has(next) ? 'heavy' : 'tick');
        onChange(next);
      }
    }
  };

  const isOnMilestone = milestoneSet.has(Number(value.toFixed(2)));

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      className="relative h-[66px] w-full rounded-2xl bg-black/55 border border-white/[0.12] overflow-hidden select-none touch-pan-y cursor-grab active:cursor-grabbing focus:outline-none focus:border-white/35 shadow-[inset_0_2px_10px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Side edge fade masks for cylindrical 3D dial illusion */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-16 z-20 bg-gradient-to-r from-black/95 via-black/55 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-16 z-20 bg-gradient-to-l from-black/95 via-black/55 to-transparent"
      />

      {/* Central Fixed Platinum Hairline Needle */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1.5 bottom-1.5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center"
      >
        <div
          className={`w-2 h-1 rounded-full transition-colors duration-150 ${
            isOnMilestone
              ? 'bg-sky-300 shadow-[0_0_10px_rgba(125,211,252,0.9)]'
              : 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]'
          }`}
        />
        <div
          className={`w-[2px] flex-1 rounded-full transition-colors duration-150 ${
            isOnMilestone
              ? 'bg-gradient-to-b from-sky-300 via-white to-sky-300/30 shadow-[0_0_12px_rgba(56,189,248,0.65)]'
              : 'bg-gradient-to-b from-white via-white/80 to-white/15'
          }`}
        />
      </div>

      {/* Draggable Inertial Ruler Track */}
      <motion.div
        drag="x"
        dragConstraints={{ left: -trackWidth, right: 0 }}
        dragElastic={0.08}
        dragTransition={{
          power: 0.24,
          timeConstant: 170,
          modifyTarget: (target) => {
            const snappedIdx = Math.round(-target / tickSpacingPx);
            const clampedIdx = Math.min(totalSteps, Math.max(0, snappedIdx));
            return -clampedIdx * tickSpacingPx;
          },
        }}
        onDragStart={() => {
          isDraggingRef.current = true;
        }}
        onDragEnd={() => {
          window.setTimeout(() => {
            isDraggingRef.current = false;
          }, 280);
        }}
        style={{ x, left: '50%', willChange: 'transform' }}
        className="absolute inset-y-0 flex items-center"
      >
        <div
          style={{ width: `${trackWidth}px` }}
          className="relative h-full"
        >
          {ticks.map((tick) => (
            <div
              key={tick.val}
              style={{ left: `${tick.offsetPx}px` }}
              className="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center justify-end pb-2.5"
            >
              {tick.isMajor && (
                <span
                  className={`mb-1.5 text-[10px] font-mono tabular-nums leading-none ${
                    tick.isMilestone
                      ? 'text-sky-300 font-bold'
                      : 'text-zinc-500 font-medium'
                  }`}
                >
                  {tick.val}
                  {unit && tick.val === min ? '' : ''}
                </span>
              )}
              <div
                className={`rounded-full transition-colors ${
                  tick.isMilestone
                    ? 'w-[2px] h-6 bg-sky-300/85 shadow-[0_0_8px_rgba(56,189,248,0.5)]'
                    : tick.isMajor
                      ? 'w-[1.5px] h-5 bg-white/55'
                      : 'w-px h-3 bg-white/20'
                }`}
              />
            </div>
          ))}
        </div>
      </motion.div>

      {/* Subtle Bottom Scrub Hint */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1.5 right-3 z-30 text-[9px] font-mono uppercase tracking-[0.12em] text-zinc-500"
      >
        {unit ? `${step}${unit}` : `±${step}`}
      </div>
    </div>
  );
}
