/** An element that may be a draft (a task, a routine…). */
interface MaybeDraft {
  draft?: boolean | null;
}

/**
 * Elements that count: the drafts left out. A draft is shown in its table, but counts nowhere (progress, totals,
 * charts, the agenda, « Ma journée »…).
 * @param {readonly T[]} items Elements, in their order.
 * @returns {T[]} Those that are not drafts, in their order.
 */
export function withoutDrafts<T extends MaybeDraft>(items: readonly T[]): T[] {
  // eslint-disable-next-line no-restricted-syntax -- withoutDrafts itself.
  return items.filter((item) => !item.draft);
}
