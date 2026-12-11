import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';

interface RollingNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}

/**
 * Smooth rolling numeric counter (Anime.js / React Bits inspired) using Motion's
 * GPU-friendly easing driver. Starts slightly below target on initial mount for
 * tactile sports-lab polish, and smoothly interpolates on every subsequent update.
 */
export function RollingNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 0.65,
  className = '',
}: RollingNumberProps) {
  const prefersReduced = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const initialFrom = prefersReduced
    ? safeValue
    : safeValue > 20
      ? Number((safeValue * 0.86).toFixed(decimals))
      : 0;

  const [display, setDisplay] = useState<number>(initialFrom);
  const prevValueRef = useRef<number>(initialFrom);

  useEffect(() => {
    if (prefersReduced) {
      prevValueRef.current = safeValue;
      setDisplay(safeValue);
      return;
    }

    const from = prevValueRef.current;
    if (from === safeValue) return;

    const controls = animate(from, safeValue, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        setDisplay(latest);
      },
      onComplete: () => {
        prevValueRef.current = safeValue;
        setDisplay(safeValue);
      },
    });

    return () => {
      prevValueRef.current = safeValue;
      controls.stop();
    };
  }, [safeValue, duration, prefersReduced]);

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : String(Math.round(display));

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
