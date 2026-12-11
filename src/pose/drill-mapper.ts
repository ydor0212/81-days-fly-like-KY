/**
 * Rimline drill name -> whitelisted exercise id.
 *
 * Only exercises whose thresholds passed the offline blind test are mapped; anything not
 * mapped hides the AI entry (never fall back to `squat`, which would count the wrong motion).
 */

export type ExerciseId = "squat";

const SQUAT_HINTS = [
  "深蹲",
  "半蹲",
  "箱式蹲",
  "squat",
  "goblet",
  "front squat",
  "back squat",
  "hack squat",
];

const NEGATIVE_HINTS = ["跳", "jump", "蹲跳", "保加利亚", "split squat", "腿举", "leg press"];

export function mapDrillToExercise(name: string | { zh?: string; en?: string }): ExerciseId | null {
  const text = (typeof name === "string" ? name : `${name.zh ?? ""} ${name.en ?? ""}`).toLowerCase();
  if (!text.trim()) {
    return null;
  }
  if (NEGATIVE_HINTS.some((hint) => text.includes(hint.toLowerCase()))) {
    return null;
  }
  if (SQUAT_HINTS.some((hint) => text.includes(hint.toLowerCase()))) {
    return "squat";
  }
  return null;
}

export function isFillBackAllowed(exerciseId: ExerciseId | null): boolean {
  return exerciseId === "squat";
}
