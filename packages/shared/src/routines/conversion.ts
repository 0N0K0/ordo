/**
 * What a task turned into a routine, or a routine into a task, loses: the API counts each kind in the
 * extension `lost` of its CONFIRMATION_REQUIRED, the web lists them in the confirmation.
 */
export const CONVERSION_LOSSES = [
  // Task → routine.
  'number',
  'status',
  'milestone',
  'sprints',
  'github',
  'githubDraft',
  'effort',
  'dates',
  'taskLinks',
  'shoppingLists',
  'alarms',
  'events',
  'hours',
  // Both ways (the categories: those not usable for what it becomes).
  'parent',
  'categories',
  // Routine → task.
  'repetition',
  'checks',
  'beforeReminders',
  'routineLinks',
  'travel',
  'comments',
  'checklists',
] as const;

/** Kind of thing a conversion loses. */
export type ConversionLossKind = (typeof CONVERSION_LOSSES)[number];

/** What a conversion loses, by kind (a count; 1 for a single value); a kind left out loses nothing. */
export type ConversionLoss = Partial<Record<ConversionLossKind, number>>;

/**
 * Loss without its empty kinds.
 * @param {Record<ConversionLossKind, number>} counts Counts of some kinds (zero: nothing lost).
 * @returns {ConversionLoss} Loss.
 */
export function conversionLoss(counts: Partial<Record<ConversionLossKind, number>>): ConversionLoss {
  return Object.fromEntries(Object.entries(counts).filter(([, count]) => (count ?? 0) > 0)) as ConversionLoss;
}

/**
 * Moments of a routine made from a task: none (any time) without « Durée »; with one, a single moment any time with that
 * « Durée ».
 * @param {number | null} duration « Durée » of the task, in minutes.
 * @returns {{ fromTime: null, dueTime: null, duration: number, optional: false }[]} Moments.
 */
export function momentsOfTaskDuration(duration: number | null): { fromTime: null; dueTime: null; duration: number; optional: false }[] {
  return duration ? [{ fromTime: null, dueTime: null, duration, optional: false }] : [];
}

/**
 * « Durée » of a task made from a routine: that of its moment when it has only one (all its cases counted); with
 * several, none (lost with its repetition).
 * @param {readonly { duration?: number | null }[]} moments Moments of the routine (of its rule, or of all its cases).
 * @returns {number | null} « Durée », in minutes.
 */
export function taskDurationOfMoments(moments: readonly { duration?: number | null }[]): number | null {
  return moments.length === 1 ? (moments[0].duration ?? null) : null;
}
