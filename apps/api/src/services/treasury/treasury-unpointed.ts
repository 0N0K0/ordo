import { changedAmountOn, expectedOccurrences, fromCents, lineCents, storedRepetition, toCents, type Recurrence, type TreasuryLineMode } from '@ordo/shared';

/** A line as its pointing is followed: its unit, value and own day (none: that of its entry). */
interface PointedLine {
  id?: string | null;
  mode: TreasuryLineMode;
  value: number;
  date?: string | null;
}

/** An entry as its pointing is followed: what is on a statement (its account, day, amount, its occurrences) and its lines. */
interface PointedEntry {
  status: 'ACTUAL' | 'FORECAST';
  accountId: string;
  /** Execution day (a repeated forecast: its first day). */
  date: string;
  /** Signed amount (€; a repeated forecast: that of its occurrences without an amount of their own). */
  amount: number;
  /** Forecast: its repetition (none: a simple forecast) and its exceptions. */
  recurrence?: unknown;
  exceptions?: unknown;
  lines: readonly PointedLine[];
}

/** An entry as stored: with its pointing and those of its lines, as a whole and occurrence by occurrence. */
export interface StoredPointing extends PointedEntry {
  pointed: boolean;
  /** Repeated forecast: days of the rule of its occurrences pointed. */
  pointedDays: readonly string[];
  lines: readonly (PointedLine & { id: string; pointed: boolean; pointedDays: readonly string[] })[];
}

/** A line of a repeated forecast pointed in one of its occurrences: the line and the day of the rule. */
export interface PointedLineDay {
  lineId: string;
  day: string;
}

/** What a change of an entry unpoints. */
export interface Unpointed {
  /** The entry (an actual entry, a simple forecast). */
  entry: boolean;
  /** Its lines (of an actual entry, of a simple forecast). */
  lineIds: string[];
  /** Repeated forecast: its occurrences (days of the rule). */
  days: string[];
  /** Repeated forecast: the part of its lines in its occurrences. */
  lineDays: PointedLineDay[];
}

/**
 * Day of a line: its own, else that of its entry.
 * @param {PointedLine} line Line.
 * @param {PointedEntry} entry Its entry.
 * @returns {string} Day.
 */
const dayOf = (line: PointedLine, entry: PointedEntry): string => line.date ?? entry.date;

/**
 * Rule of a repeated forecast read with its exceptions; none for an actual entry or a simple forecast.
 * @param {PointedEntry} entry Entry.
 * @returns {Recurrence | null} Rule.
 */
export const repeatedRule = (entry: Pick<PointedEntry, 'status' | 'recurrence' | 'exceptions'>): Recurrence | null =>
  entry.status === 'FORECAST' ? storedRepetition(entry.recurrence ?? null, entry.exceptions ?? []) : null;

/**
 * Amount of an occurrence of a repeated forecast in cents, as a statement shows it; null when the day is no occurrence
 * taking place (not a day of its rule, « supprimée », « annulée »): its exception « modifiée », else the forecast's.
 * @param {PointedEntry} entry Repeated forecast.
 * @param {Recurrence | null} rule Its rule (`repeatedRule`; none: no occurrence).
 * @param {string} day Day of the rule.
 * @returns {number | null} Cents.
 */
const occurrenceCents = (entry: PointedEntry, rule: Recurrence | null, day: string): number | null =>
  rule && expectedOccurrences(rule, entry.date, day, day, []).length ? toCents(changedAmountOn(rule, day) ?? entry.amount) : null;

/**
 * What a change of an entry unpoints: no longer what was ticked off on a statement. An actual entry or a simple
 * forecast, when its account, day or amount changes, or once it repeats; a line kept, when its amount (a percentage
 * follows the amount of its entry) or its day (its own, else that of its entry) changes, or once its entry repeats. A
 * repeated forecast, occurrence by occurrence: an occurrence when its account changes, when its day is no longer an
 * occurrence taking place, or when its amount changes (the forecast's, or that of its exception « modifiée »); the part
 * of a line in an occurrence when that day is no longer an occurrence or the amount of the line in it changes; all of
 * them once it no longer repeats.
 * @param {StoredPointing} before Entry as stored.
 * @param {PointedEntry} after Entry as changed (its lines kept by their ids).
 * @returns {Unpointed} What is unpointed.
 */
export function unpointedBy(before: StoredPointing, after: PointedEntry): Unpointed {
  const rule = repeatedRule(after);
  const kept = new Map(after.lines.filter((line) => line.id).map((line) => [line.id, line]));
  const entry = before.pointed && (rule !== null || before.accountId !== after.accountId || before.date !== after.date || toCents(before.amount) !== toCents(after.amount));
  const lineIds = before.lines
    .filter((line) => {
      const next = kept.get(line.id);
      if (!line.pointed || !next) return false;
      return rule !== null || lineCents(before.amount, line) !== lineCents(after.amount, next) || dayOf(line, before) !== dayOf(next, after);
    })
    .map((line) => line.id);
  const beforeRule = repeatedRule(before);
  const days = before.pointedDays.filter((day) => {
    const now = occurrenceCents(after, rule, day);
    return now === null || before.accountId !== after.accountId || now !== occurrenceCents(before, beforeRule, day);
  });
  const lineDays = before.lines.flatMap((line) => {
    const next = kept.get(line.id);
    // A line removed: its occurrences go with it.
    if (!next) return [];
    return line.pointedDays
      .filter((day) => {
        const now = occurrenceCents(after, rule, day);
        const then = occurrenceCents(before, beforeRule, day);
        return now === null || then === null || lineCents(fromCents(now), next) !== lineCents(fromCents(then), line);
      })
      .map((day) => ({ lineId: line.id, day }));
  });
  return { entry, lineIds, days, lineDays };
}
