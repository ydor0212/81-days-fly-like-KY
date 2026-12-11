import type { Transition } from 'motion/react';

/**
 * iOS 27.0 Spatial Physics Spring Presets (Framer Motion / motion/react)
 * Zero linear or ease-in-out curves for interactive motion.
 */
export const SPRING_TACTILE: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 28,
  mass: 0.75,
};

export const SPRING_CARD: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 30,
  mass: 0.85,
};

export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.9,
};

export const SPRING_VIEW: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 34,
  mass: 0.82,
};

export const SPRING_LENS: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 32,
  mass: 0.78,
};

export const TACTILE_BUTTON_MOTION = {
  whileHover: { scale: 1.02 },
  whileTap: { scale: 0.93 },
  transition: SPRING_TACTILE,
};

export const TACTILE_CARD_MOTION = {
  whileHover: { scale: 1.02, y: -2 },
  whileTap: { scale: 0.95 },
  transition: SPRING_CARD,
};
