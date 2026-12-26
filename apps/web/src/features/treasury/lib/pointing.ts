import type { YesNoStates } from '../../../components/data-table/table/data-table';
import { agreed, DRAFT_POINTED_MESSAGE } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import { countOf } from '../../../lib/text';

/**
 * States of « Pointé » of an entry, an occurrence of a repeated forecast or a line (ticked off against a statement), in
 * its column and on its state buttons: a green check once pointed, an empty gray round while not.
 */
export const POINTED_STATES: YesNoStates = {
  labels: { yes: 'Pointé', no: 'Non pointé' },
  toggleLabels: { yes: 'Pointer', no: 'Dépointer' },
};

/**
 * An entry as its pointing is read: its own and those of its lines; a repeated forecast, occurrence by occurrence (the
 * days of the rule of those pointed, and of those in which the part of each line is).
 */
export interface PointedEntry {
  id: string;
  status: string;
  label: string;
  /** Forecast: its repetition (none: a simple forecast). */
  recurrence?: unknown;
  pointed: boolean;
  pointedOccurrences: readonly string[];
  lines: readonly { id: string; label?: string | null; pointed: boolean; pointedOccurrences: readonly string[] }[];
}

/**
 * An item that can be pointed, with its entry and its pointing: an actual entry or a simple forecast, a line of one; an
 * occurrence of a repeated forecast, or the part of one of its lines in it (`day`).
 */
export interface PointableItem {
  /** The entry itself, or the entry of the line. */
  entryId: string;
  /** The line pointed; none: the entry itself. */
  lineId?: string;
  /** Repeated forecast: day of the rule of the occurrence; none: the entry (or the line) as a whole. */
  day?: string;
  pointed: boolean;
  /** Why it cannot be pointed now (a forecast that is a draft): its button disabled with it, left out of the bulk changes. Optional. */
  refusal?: string;
}

/** An entry as its pointing may be refused: a forecast that is a draft. */
type MaybeDraftEntry = { draft: boolean };

/**
 * Refusal of pointing an item of an entry: a forecast that is a draft is not pointed (`DRAFT_POINTED_MESSAGE`); one
 * pointed may still be unpointed.
 * @param {MaybeDraftEntry} entry Entry.
 * @param {boolean} pointed Pointing of the item.
 * @returns {{ refusal?: string }} The refusal, if any.
 */
const pointingDraftRefusal = (entry: MaybeDraftEntry, pointed: boolean): { refusal?: string } => (entry.draft && !pointed ? { refusal: DRAFT_POINTED_MESSAGE } : {});

/**
 * An entry as an item to point: an actual entry or a simple forecast as a whole; a repeated forecast, its occurrence
 * of a day (none: it cannot be pointed); of a draft, refused unless pointed.
 * @param {{ id: string, pointed: boolean, recurrence?: unknown, pointedOccurrences: readonly string[], draft: boolean }} entry Entry.
 * @param {string | null} [day] Day of the rule of the occurrence shown (a repeated forecast). Optional. Default = none.
 * @returns {PointableItem | null} Item; none: a repeated forecast without an occurrence.
 */
export function entryPointable(entry: { id: string; pointed: boolean; recurrence?: unknown; pointedOccurrences: readonly string[] } & MaybeDraftEntry, day: string | null = null): PointableItem | null {
  if (entry.recurrence == null) return { entryId: entry.id, pointed: entry.pointed, ...pointingDraftRefusal(entry, entry.pointed) };
  return day ? { entryId: entry.id, day, pointed: entry.pointedOccurrences.includes(day), ...pointingDraftRefusal(entry, entry.pointedOccurrences.includes(day)) } : null;
}

/**
 * A line of a split as an item to point: of a repeated forecast, its part in the occurrence shown; of a draft, refused unless pointed.
 * @param {{ id: string, recurrence?: unknown, draft: boolean }} entry Its entry.
 * @param {string | null | undefined} lineId Line (none: not saved yet).
 * @param {boolean | null} pointed Its pointing as shown (`pointedLine`; null: it cannot be pointed).
 * @param {string | null} occurrence Day of the rule of the occurrence shown (a repeated forecast).
 * @returns {PointableItem | null} Item; none when it cannot be pointed.
 */
export const linePointable = (entry: { id: string; recurrence?: unknown } & MaybeDraftEntry, lineId: string | null | undefined, pointed: boolean | null, occurrence: string | null): PointableItem | null =>
  lineId && pointed !== null ? { entryId: entry.id, lineId, ...(entry.recurrence != null && occurrence ? { day: occurrence } : {}), pointed, ...pointingDraftRefusal(entry, pointed) } : null;

/**
 * Pointing of a line as a row of its split shows it: its own (of an actual entry, of a simple forecast); of a repeated
 * forecast, that of its part in the occurrence shown.
 * @param {{ recurrence?: unknown }} entry Its entry.
 * @param {{ pointed: boolean, pointedOccurrences: readonly string[] } | undefined} line Line as saved (none: not saved yet).
 * @param {string | null} occurrence Day of the rule of the occurrence shown (a repeated forecast).
 * @returns {boolean | null} Pointed; null: it cannot be pointed (not saved yet, a repeated forecast without an occurrence).
 */
export function pointedLine(entry: { recurrence?: unknown }, line: { pointed: boolean; pointedOccurrences: readonly string[] } | undefined, occurrence: string | null): boolean | null {
  if (!line) return null;
  if (entry.recurrence == null) return line.pointed;
  return occurrence ? line.pointedOccurrences.includes(occurrence) : null;
}

/** An occurrence of a repeated forecast pointed, or the part of one of its lines in it: the item and the day of the rule. */
export interface PointedOccurrence {
  entryId: string;
  day: string;
}

/** The part of a line of a repeated forecast in one of its occurrences: the line and the day of the rule. */
export interface PointedLineOccurrence {
  lineId: string;
  day: string;
}

/** Entries, lines, occurrences of repeated forecasts and parts of their lines pointed, or no longer, together. */
export interface PointedItems {
  entryIds: string[];
  lineIds: string[];
  occurrences: PointedOccurrence[];
  lineOccurrences: PointedLineOccurrence[];
}

/**
 * Days of the rule pointed once some of them change.
 * @param {readonly string[]} days Days pointed.
 * @param {readonly string[]} changed Days whose pointing changes.
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {string[]} Days pointed.
 */
const withDays = (days: readonly string[], changed: readonly string[], pointed: boolean): string[] =>
  pointed ? [...new Set([...days, ...changed])].sort() : days.filter((day) => !changed.includes(day));

/**
 * An entry with the pointing of some of its items changed (itself, its occurrences, its lines and their parts in its
 * occurrences): what is shown at once, before the answer of the save.
 * @param {E} entry Entry.
 * @param {PointedItems} items Items changed (of this entry or not).
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {E} Entry, itself when none of its items changes.
 */
export function withPointing<E extends Pick<PointedEntry, 'id' | 'pointed' | 'pointedOccurrences' | 'lines'>>(entry: E, items: PointedItems, pointed: boolean): E {
  const own = items.entryIds.includes(entry.id);
  const days = items.occurrences.filter((item) => item.entryId === entry.id).map((item) => item.day);
  /**
   * Days of the occurrences in which the part of a line changes.
   * @param {string} lineId Line.
   * @returns {string[]} Days of the rule.
   */
  const lineDays = (lineId: string) => items.lineOccurrences.filter((item) => item.lineId === lineId).map((item) => item.day);
  const lines = entry.lines.some((line) => items.lineIds.includes(line.id) || lineDays(line.id).length > 0);
  if (!own && !days.length && !lines) return entry;
  return {
    ...entry,
    pointed: own ? pointed : entry.pointed,
    pointedOccurrences: withDays(entry.pointedOccurrences, days, pointed),
    lines: entry.lines.map((line) =>
      items.lineIds.includes(line.id) || lineDays(line.id).length
        ? { ...line, pointed: items.lineIds.includes(line.id) ? pointed : line.pointed, pointedOccurrences: withDays(line.pointedOccurrences, lineDays(line.id), pointed) }
        : line,
    ),
  };
}

/**
 * A name as a toast quotes it.
 * @param {string} name Name.
 * @returns {string} « Name ».
 */
const quoted = (name: string): string => `« ${name} »`;

/** What changes of entries unpointed: the items, the entries holding them, the names of each as told (« « Pain » », « « Loyer » du 5 déc. 2026 »). */
export interface Unpointed extends PointedItems {
  holderIds: string[];
  names: string[];
}

/** Nothing unpointed. */
export const NOTHING_UNPOINTED: Unpointed = { entryIds: [], lineIds: [], occurrences: [], lineOccurrences: [], holderIds: [], names: [] };

/**
 * What several saves unpointed, together (one toast for a change of a bulk selection).
 * @param {Unpointed} first What the first ones unpointed.
 * @param {Unpointed} next What the next one unpointed.
 * @returns {Unpointed} Both.
 */
export const mergedUnpointed = (first: Unpointed, next: Unpointed): Unpointed => ({
  entryIds: [...first.entryIds, ...next.entryIds],
  lineIds: [...first.lineIds, ...next.lineIds],
  occurrences: [...first.occurrences, ...next.occurrences],
  lineOccurrences: [...first.lineOccurrences, ...next.lineOccurrences],
  holderIds: [...new Set([...first.holderIds, ...next.holderIds])],
  names: [...first.names, ...next.names],
});

/**
 * What a save of an entry unpointed (its amount, day or account changed; a line, its amount or day; once repeated, its
 * own pointing; an occurrence of a repeated forecast, its amount, or its day no longer an occurrence): the entry, its
 * occurrences, its lines and their parts in its occurrences pointed before and no longer after, all named (a line by
 * its label, else by that of its entry; an occurrence by the label and its day); among the items, only those that can
 * be pointed again as they are now (a repeated forecast: its occurrences; else: the entry and its lines).
 * @param {Pick<PointedEntry, 'pointed' | 'pointedOccurrences' | 'lines'> | undefined} before Entry as it was (none: unknown).
 * @param {PointedEntry} after Entry as saved.
 * @returns {Unpointed} Items unpointed (none: empty).
 */
export function unpointedItems(before: Pick<PointedEntry, 'pointed' | 'pointedOccurrences' | 'lines'> | undefined, after: PointedEntry): Unpointed {
  if (!before) return NOTHING_UNPOINTED;
  const wasPointed = new Set(before.lines.filter((line) => line.pointed).map((line) => line.id));
  const lines = after.lines.filter((line) => wasPointed.has(line.id) && !line.pointed);
  const entry = before.pointed && !after.pointed;
  /**
   * Days pointed before and no longer.
   * @param {readonly string[]} was Days pointed before.
   * @param {readonly string[]} now Days pointed now.
   * @returns {string[]} Days.
   */
  const gone = (was: readonly string[], now: readonly string[]) => was.filter((day) => !now.includes(day));
  // Pointed again as it is now: a repeated forecast occurrence by occurrence, anything else as a whole.
  const repeated = after.status === 'FORECAST' && after.recurrence != null;
  const days = gone(before.pointedOccurrences, after.pointedOccurrences);
  const lineOccurrences = after.lines.flatMap((line) => gone(before.lines.find((old) => old.id === line.id)?.pointedOccurrences ?? [], line.pointedOccurrences).map((day) => ({ lineId: line.id, day, label: line.label ?? after.label })));
  const changed = entry || lines.length > 0 || days.length > 0 || lineOccurrences.length > 0;
  const again = {
    entryIds: entry && !repeated ? [after.id] : [],
    lineIds: repeated ? [] : lines.map((line) => line.id),
    occurrences: repeated ? days.map((day) => ({ entryId: after.id, day })) : [],
    lineOccurrences: repeated ? lineOccurrences.map(({ lineId, day }) => ({ lineId, day })) : [],
  };
  return {
    ...again,
    holderIds: changed && Object.values(again).some((items) => items.length > 0) ? [after.id] : [],
    names: [
      ...(entry ? [quoted(after.label)] : []),
      ...lines.map((line) => quoted(line.label ?? after.label)),
      ...days.map((day) => `${quoted(after.label)} du ${fmt.day(day)}`),
      ...lineOccurrences.map((item) => `${quoted(item.label)} du ${fmt.day(item.day)}`),
    ],
  };
}

/**
 * Toast of what changes unpointed: by their names up to three (« « Pain » n’est plus pointé. », « « Pain » et
 * « Glace » ne sont plus pointés. »), else counted (« 20 mouvements ne sont plus pointés. », « 4 lignes ne sont plus
 * pointées. », « 2 mouvements et 3 lignes ne sont plus pointés. »).
 * @param {Unpointed} unpointed Items unpointed (one at least).
 * @returns {string} Message.
 */
export function unpointedText({ entryIds, lineIds, occurrences, lineOccurrences, names }: Unpointed): string {
  if (names.length === 1) return `${names[0]} n’est plus pointé.`;
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]} ne sont plus pointés.`;
  // An occurrence counts as an entry, the part of a line in it as a line.
  const entries = entryIds.length + occurrences.length;
  const lines = lineIds.length + lineOccurrences.length;
  // Only what can be pointed again is counted apart: else, all of them as entries.
  if (entries + lines < names.length) return `${countOf(names.length, 'mouvement')} ne sont plus pointés.`;
  if (!lines) return `${countOf(entries, 'mouvement')} ne sont plus pointés.`;
  if (!entries) return `${countOf(lines, 'ligne')} ne sont plus pointées.`;
  return `${countOf(entries, 'mouvement')} et ${countOf(lines, 'ligne')} ne sont plus pointés.`;
}

/**
 * Toast of a pointing of the rows checked: « 3 mouvements pointés. », « 1 ligne dépointée. ».
 * @param {number} count Rows.
 * @param {'mouvement' | 'ligne'} noun What they are.
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {string} Message.
 */
export function pointedText(count: number, noun: 'mouvement' | 'ligne', pointed: boolean): string {
  return `${countOf(count, noun)} ${agreed(pointed ? 'pointé' : 'dépointé', noun === 'ligne', count)}.`;
}
