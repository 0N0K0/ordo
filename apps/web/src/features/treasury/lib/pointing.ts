import type { YesNoStates } from '../../../components/data-table/table/data-table';
import { agreed } from '@ordo/shared';
import { countOf } from '../../../lib/text';

/**
 * States of « Pointé » of an actual entry or a line of one (ticked off against a statement), in its column and on its
 * state buttons: a green check once pointed, an empty gray round while not.
 */
export const POINTED_STATES: YesNoStates = {
  labels: { yes: 'Pointé', no: 'Non pointé' },
  toggleLabels: { yes: 'Pointer', no: 'Dépointer' },
};

/** An entry as its pointing is read: its own and those of its lines. */
export interface PointedEntry {
  id: string;
  status: string;
  label: string;
  pointed: boolean;
  lines: readonly { id: string; label?: string | null; pointed: boolean }[];
}

/** Entries and lines of entries pointed, or no longer, together. */
export interface PointedItems {
  entryIds: string[];
  lineIds: string[];
}

/**
 * An entry with the pointing of some of its items changed (itself, its lines): what is shown at once, before the
 * answer of the save.
 * @param {E} entry Entry.
 * @param {PointedItems} items Items changed (of this entry or not).
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {E} Entry, itself when none of its items changes.
 */
export function withPointing<E extends Pick<PointedEntry, 'id' | 'pointed' | 'lines'>>(entry: E, items: PointedItems, pointed: boolean): E {
  const own = items.entryIds.includes(entry.id);
  const lines = entry.lines.some((line) => items.lineIds.includes(line.id));
  if (!own && !lines) return entry;
  return {
    ...entry,
    pointed: own ? pointed : entry.pointed,
    lines: entry.lines.map((line) => (items.lineIds.includes(line.id) ? { ...line, pointed } : line)),
  };
}

/** What changes of entries unpointed: the items, the entries holding them, the names of each (to tell it). */
export interface Unpointed extends PointedItems {
  holderIds: string[];
  names: string[];
}

/** Nothing unpointed. */
export const NOTHING_UNPOINTED: Unpointed = { entryIds: [], lineIds: [], holderIds: [], names: [] };

/**
 * What several saves unpointed, together (one toast for a change of a bulk selection).
 * @param {Unpointed} first What the first ones unpointed.
 * @param {Unpointed} next What the next one unpointed.
 * @returns {Unpointed} Both.
 */
export const mergedUnpointed = (first: Unpointed, next: Unpointed): Unpointed => ({
  entryIds: [...first.entryIds, ...next.entryIds],
  lineIds: [...first.lineIds, ...next.lineIds],
  holderIds: [...new Set([...first.holderIds, ...next.holderIds])],
  names: [...first.names, ...next.names],
});

/**
 * What a save of an entry unpointed (its amount, day or account changed; a line, its amount or day): the entry and its
 * lines pointed before and no longer after, an actual entry still (a forecast is never pointed again). A line is named
 * by its label, else by that of its entry.
 * @param {Pick<PointedEntry, 'pointed' | 'lines'> | undefined} before Entry as it was (none: unknown).
 * @param {PointedEntry} after Entry as saved.
 * @returns {Unpointed} Items unpointed (none: empty).
 */
export function unpointedItems(before: Pick<PointedEntry, 'pointed' | 'lines'> | undefined, after: PointedEntry): Unpointed {
  if (!before || after.status !== 'ACTUAL') return NOTHING_UNPOINTED;
  const wasPointed = new Set(before.lines.filter((line) => line.pointed).map((line) => line.id));
  const lines = after.lines.filter((line) => wasPointed.has(line.id) && !line.pointed);
  const entry = before.pointed && !after.pointed;
  return {
    entryIds: entry ? [after.id] : [],
    lineIds: lines.map((line) => line.id),
    holderIds: entry || lines.length ? [after.id] : [],
    names: [...(entry ? [after.label] : []), ...lines.map((line) => line.label ?? after.label)],
  };
}

/**
 * Toast of what changes unpointed: by their names up to three (« « Pain » n’est plus pointé. », « « Pain » et
 * « Glace » ne sont plus pointés. »), else counted (« 20 mouvements ne sont plus pointés. », « 4 lignes ne sont plus
 * pointées. », « 2 mouvements et 3 lignes ne sont plus pointés. »).
 * @param {Unpointed} unpointed Items unpointed (one at least).
 * @returns {string} Message.
 */
export function unpointedText({ entryIds, lineIds, names }: Unpointed): string {
  const quoted = names.map((name) => `« ${name} »`);
  if (quoted.length === 1) return `${quoted[0]} n’est plus pointé.`;
  if (quoted.length <= 3) return `${quoted.slice(0, -1).join(', ')} et ${quoted[quoted.length - 1]} ne sont plus pointés.`;
  if (!lineIds.length) return `${countOf(entryIds.length, 'mouvement')} ne sont plus pointés.`;
  if (!entryIds.length) return `${countOf(lineIds.length, 'ligne')} ne sont plus pointées.`;
  return `${countOf(entryIds.length, 'mouvement')} et ${countOf(lineIds.length, 'ligne')} ne sont plus pointés.`;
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
