import { storedRepetition } from '@ordo/shared';
import type { BulkChange } from '../../../components/data-table/selection/bulk-edit';
import { describeRecurrence } from '../../../components/recurrence/describe-recurrence';
import { type ForecastEntry, type TreasuryEntry } from '../api';
import type { EntryValues } from './entry-values';
import { linkedEntryLink, linkedEntryName, type LineLink } from './lines';

/** Entry of a treasury table: actual or forecast. */
export type AnyEntry = TreasuryEntry | ForecastEntry;

/** Saves fields of an entry changed in a cell: the same change for each entry of the bulk selection, or made for each. */
export type EntrySave = (entry: AnyEntry, change: BulkChange<AnyEntry, Partial<EntryValues>>) => void;

/**
 * Saves the entries of rows of a table, each once (a repeated forecast shows on several rows): rows without entry,
 * archived entries (read only) and changes that do not fit (empty) left out.
 * @param {readonly R[]} rows Rows.
 * @param {(row: R) => AnyEntry | undefined} entryOf Entry of a row (none: a document due, the debit of a card…).
 * @param {(row: R) => Partial<EntryValues>} changeFor Change of each.
 * @param {(entry: AnyEntry, change: Partial<EntryValues>) => void} save Saves the change of an entry.
 * @returns {void}
 */
export function saveEntriesOnce<R>(rows: readonly R[], entryOf: (row: R) => AnyEntry | undefined, changeFor: (row: R) => Partial<EntryValues>, save: (entry: AnyEntry, change: Partial<EntryValues>) => void): void {
  const seen = new Set<string>();
  for (const row of rows) {
    const entry = entryOf(row);
    if (!entry || entry.archived || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const change = changeFor(row);
    if (Object.keys(change).length) save(entry, change);
  }
}

/** Supporting document of an entry or a line. */
export type EntryDocument = TreasuryEntry['documents'][number];

/** Option of a select. */
export interface Choice {
  value: string;
  label: string;
  /** Archived (column filters offer it only while in them). Optional. */
  archived?: boolean;
}

/**
 * Links of an entry, as the links cell shows them: whole entries, and lines of other entries linked to it.
 * @param {AnyEntry} entry Entry.
 * @returns {LineLink[]} Links.
 */
export const entryLinks = (entry: AnyEntry): LineLink[] => [
  ...entry.linkedEntries.map(linkedEntryLink),
  ...entry.linkedByLines.map((line) => ({ kind: 'line' as const, id: line.id, entryLabel: line.entryLabel, date: line.date, label: line.label ?? null, amount: line.amount })),
];

/**
 * Labels of the movements the lines of an entry are linked to (« Courses › Non réparti » for what the lines of a split
 * one leave).
 * @param {AnyEntry} entry Entry.
 * @returns {string[]} Labels.
 */
export const lineLinkLabels = (entry: AnyEntry): string[] => entry.lines.flatMap((line) => [...line.linkedEntries.map(linkedEntryName), ...line.linkedLines.map((linked) => linked.entryLabel)]);

/**
 * Lines of other entries linked to what the lines of a split entry leave (none when not split).
 * @param {AnyEntry} entry Entry.
 * @returns {LineLink[]} Links.
 */
export const remainderLinks = (entry: AnyEntry): LineLink[] => (entry.lines.length ? entryLinks(entry).filter((link) => link.kind === 'line') : []);

/**
 * Labels of the movements whose lines are linked to what the lines of a split entry leave (none when not split).
 * @param {AnyEntry} entry Entry.
 * @returns {string[]} Labels.
 */
export const remainderLinkLabels = (entry: AnyEntry): string[] => remainderLinks(entry).map((link) => link.entryLabel);

/**
 * Labels of the movements an entry is linked to: its own links (whole entries; split, the lines linked to what its lines
 * leave) and those of its lines.
 * @param {AnyEntry} entry Entry.
 * @returns {string[]} Labels.
 */
export const linkedLabels = (entry: AnyEntry): string[] => [...entry.linkedEntries.map((linked) => linked.label), ...remainderLinkLabels(entry), ...lineLinkLabels(entry)];

/**
 * Rule of a repeating forecast, told in words.
 * @param {AnyEntry} entry Entry.
 * @returns {string} Rule, empty when it does not repeat.
 */
export function recurrenceText(entry: AnyEntry): string {
  if (entry.recurrence == null) return '';
  const rule = storedRepetition(entry.recurrence, entry.exceptions);
  return rule ? describeRecurrence(rule, entry.date) : '';
}

/**
 * Whether a line of a split is shown by other movements, which a change of it reloads (`lineTouchedKeys`): linked to
 * other movements (or what the lines of its entry leave, linked), realizing an occurrence of a forecast, or a part of a
 * forecast realized by an actual entry; a line added or removed (`added`, or `removed`): also when its entry realizes
 * a forecast or has occurrences realized (what its lines leave changes the parts expected).
 * @param {AnyEntry} entry Its entry.
 * @param {{ id: string | null, links: readonly unknown[] } | null} line Line (none: a line added).
 * @param {boolean} [splitChanged] A line added or removed. Optional. Default = false.
 * @returns {boolean} Shown elsewhere.
 */
export function lineLinked(entry: AnyEntry, line: { id: string | null; links: readonly unknown[] } | null, splitChanged = false): boolean {
  if (remainderLinks(entry).length) return true;
  if (splitChanged && (entry.realizedForecast || entry.realizations.length)) return true;
  if (!line) return false;
  const cached = line.id ? entry.lines.find((item) => item.id === line.id) : undefined;
  return line.links.length > 0 || Boolean(cached?.realizedForecast) || entry.realizations.some((realization) => line.id !== null && realization.partLineId === line.id);
}
