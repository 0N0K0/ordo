import type { ArchivableKind } from '../graphql/graphql';
import { agreed, ancestorsOf, type TreeItem } from '@ordo/shared';

export type { ArchivableKind };

/**
 * Runs a change the API may refuse while what it loses is not confirmed (CONFIRMATION_REQUIRED), asking first
 * (`withLossConfirmation` of the features: schedules, kinds and people archived).
 */
export type LossConfirmation = <T>(run: (confirm: boolean) => Promise<T>) => Promise<T>;

/** Message of the API refusing a change of an archived element (the same as `ARCHIVED_MESSAGE` of the API). */
export const ARCHIVED_MESSAGE = 'Élément archivé : restaurez-le pour le modifier.';


/** Element that may be archived (its `archived` field; none: never archived). */
export interface MaybeArchived {
  id: string;
  archived?: boolean | null;
}

/**
 * Ids kept whatever their state: the current value(s) of a field, still offered when archived.
 * @param {string | readonly (string | null | undefined)[] | null | undefined} keep Value or values. Optional.
 * @returns {Set<string>} Ids.
 */
const keptIds = (keep: string | readonly (string | null | undefined)[] | null | undefined): Set<string> =>
  new Set((typeof keep === 'string' ? [keep] : (keep ?? [])).filter((id): id is string => Boolean(id)));

/**
 * Elements not archived, as a picker offers them (a select, an autocomplete, a filter) or an action takes them: the
 * archived ones left out, except the current value(s).
 * @param {readonly T[]} items Elements, in their order.
 * @param {string | readonly (string | null | undefined)[] | null} [keep] Current value(s), kept when archived. Optional.
 * @param {(item: T) => string} [idOf] Id of an element, compared with `keep`. Optional. Default = its `id`.
 * @returns {T[]} Elements offered.
 */
export function unarchived<T extends { archived?: boolean | null }>(
  items: readonly T[],
  keep?: string | readonly (string | null | undefined)[] | null,
  idOf: (item: T) => string = (item) => (item as unknown as MaybeArchived).id,
): T[] {
  const kept = keptIds(keep);
  // eslint-disable-next-line no-restricted-syntax -- the archived filter itself.
  return items.filter((item) => !item.archived || kept.has(idOf(item)));
}

/** How the success of an archive or a restore is told. */
interface ArchivedMessageOptions {
  /** Named in the feminine (« archivée »). Optional. Default = false. */
  feminine?: boolean;
  /** Number of elements. Optional. Default = 1. */
  count?: number;
  /** What is archived along, told after an archive (« avec ses projets »). Optional. Default = none. */
  cascade?: string;
}

/**
 * Message of the success of an archive or a restore: « « Courses » archivée. », « 3 listes restaurées. ».
 * @param {string} label What is changed (« « Courses » », « 3 listes »).
 * @param {boolean} archived Archived (else restored).
 * @param {ArchivedMessageOptions} [options] Agreement and cascade. Optional. Default = masculine, one, no cascade.
 * @returns {string} Message.
 */
export function archivedMessage(label: string, archived: boolean, { feminine = false, count = 1, cascade }: ArchivedMessageOptions = {}): string {
  return `${label} ${agreed(archived ? 'archivé' : 'restauré', feminine, count)}${archived && cascade ? ` ${cascade}` : ''}.`;
}

/** Mutation archiving or restoring, as `useSetArchived` gives it (only its promise is used). */
export interface ArchiveMutation {
  mutateAsync: (variables: { ids: readonly string[]; archived: boolean }) => Promise<unknown>;
}

/**
 * Which nodes of a tree picker can be chosen (`categoryOptions(…, offered)`): those not archived, and the current
 * value(s) even when archived. An archived parent stays greyed out above what can be chosen under it.
 * @param {readonly MaybeArchived[]} items Every node.
 * @param {string | readonly (string | null | undefined)[] | null} [keep] Current value(s), kept when archived. Optional.
 * @returns {(id: string) => boolean} Whether a node can be chosen.
 */
export function unarchivedOffered(items: readonly MaybeArchived[], keep?: string | readonly (string | null | undefined)[] | null): (id: string) => boolean {
  const offered = new Set(unarchived(items, keep).map((item) => item.id));
  return (id) => offered.has(id);
}

/**
 * Ids of the archived items of a list.
 * @param {readonly MaybeArchived[] | null | undefined} items Items (none while loading).
 * @returns {Set<string>} Archived ids.
 */
export function archivedIds(items: readonly MaybeArchived[] | null | undefined): Set<string> {
  // eslint-disable-next-line no-restricted-syntax -- the archived set itself.
  return new Set((items ?? []).filter((item) => item.archived).map((item) => item.id));
}

/**
 * Label of an item in a choice, « (archivé) » or « (archivée) » after an archived one.
 * @param {{ label: string, archived?: boolean | null }} item Item.
 * @param {boolean} [feminine] Whether the item is feminine (« archivée »). Optional. Default = false.
 * @returns {string} Label.
 */
export function archivedLabel(item: { label: string; archived?: boolean | null }, feminine = false): string {
  return item.archived ? `${item.label} (${agreed('archivé', feminine)})` : item.label;
}

/**
 * Nearest parent not archived of an item of a tree (its parent, else the next one up; an archived ancestor is never
 * shown, as in the tables): its children go under it. A loop in the parents stops.
 * @param {ReadonlyMap<string, T>} byId Items of the tree, by id.
 * @param {string} id Item.
 * @returns {T | undefined} Parent; none: at the top.
 */
export function unarchivedParent<T extends TreeItem & { archived?: boolean | null }>(byId: ReadonlyMap<string, T>, id: string): T | undefined {
  return unarchived(ancestorsOf(byId, id))[0];
}

/**
 * Whether an item of a tree is read only by an archived ancestor (a draft under an archived parent stays a draft, read
 * only until the parent is restored). A loop in the parents stops.
 * @param {ReadonlyMap<string, T>} byId Items of the tree, by id.
 * @param {string} id Item.
 * @returns {boolean} An ancestor is archived.
 */
export function archivedAbove<T extends TreeItem & { archived?: boolean | null }>(byId: ReadonlyMap<string, T>, id: string): boolean {
  return ancestorsOf(byId, id).some((item) => item.archived);
}
