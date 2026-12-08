import { clipText, directionOf } from '@ordo/shared';
import type { AnyEntry } from './entry-env';
import type { EntryValues } from './entry-values';
import type { LineLink } from './lines';

/** What a new entry starts with besides its blank values: some fields, and the links shown already made. */
export interface EntryPrefill {
  values: Partial<EntryValues>;
  links: LineLink[];
}

/** Line of a split compensated: its id, label, signed amount and categories. */
export interface CompensatedLine {
  id: string;
  label: string | null;
  /** Signed amount (€). */
  amount: number;
  categoryIds: string[];
}

/**
 * A compensation of an entry, or of a line of its split: a forecast (it may be made actual) of the opposite amount,
 * « Compensation : <label> » (the line's, else the entry's), in the same account and categories, today, linked to the
 * entry (or the line); nothing else.
 * @param {AnyEntry} entry Entry compensated (or holding the line).
 * @param {CompensatedLine | null} line Line compensated; none: the whole entry.
 * @param {string} today Today.
 * @returns {EntryPrefill} Values and links of the new entry.
 */
export function compensationPrefill(entry: AnyEntry, line: CompensatedLine | null, today: string): EntryPrefill {
  const compensated = line?.amount ?? entry.amount;
  return {
    values: {
      status: 'FORECAST',
      accountId: entry.accountId,
      date: today,
      valueDate: today,
      label: clipText(`Compensation : ${line?.label ?? entry.label}`),
      direction: directionOf(-compensated),
      amount: Math.abs(compensated),
      categoryIds: line?.categoryIds ?? entry.categoryIds,
      linkedEntryIds: line ? [] : [entry.id],
      ...(line && { linkedLineIds: [line.id] }),
    },
    links: [{ kind: line ? 'line' : 'entry', id: line?.id ?? entry.id, entryLabel: entry.label, date: entry.date, label: line?.label ?? null, amount: compensated }],
  };
}
