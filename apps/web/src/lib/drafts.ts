import { agreed, countOf, plural } from '@ordo/shared';
import type { DraftableKind } from '../graphql/graphql';

export type { DraftableKind };

/** An element that may be a draft (a task, a routine…). */
interface MaybeDraft {
  id?: string;
  draft?: boolean | null;
}

/**
 * Elements that count: the drafts left out. A draft is shown in its table, but counts nowhere (progress, totals,
 * charts, the agenda, « Ma journée »…), and is not offered in a choice (a list to add), except the current value(s).
 * @param {readonly T[]} items Elements, in their order.
 * @param {readonly string[]} [keep] Current value(s) of a choice, kept when drafts. Optional. Default = none.
 * @returns {T[]} Those that are not drafts, in their order.
 */
export function withoutDrafts<T extends MaybeDraft>(items: readonly T[], keep: readonly string[] = []): T[] {
  // eslint-disable-next-line no-restricted-syntax -- withoutDrafts itself.
  return items.filter((item) => !item.draft || (item.id !== undefined && keep.includes(item.id)));
}

/**
 * « actif » agreed: « active », « actifs », « actives ».
 * @param {boolean} [feminine] Named in the feminine. Optional. Default = false.
 * @param {number} [count] Number of elements. Optional. Default = 1.
 * @returns {string} Word.
 */
export const activeWord = (feminine = false, count = 1): string => plural(count, feminine ? 'active' : 'actif');

/**
 * What a click makes of an element: « Mettre en brouillon » an active one, « Rendre actif » (« Rendre active ») a draft.
 * @param {boolean} draft Made a draft (else active).
 * @param {boolean} [feminine] Named in the feminine. Optional. Default = false.
 * @returns {string} Action.
 */
// eslint-disable-next-line no-restricted-syntax -- draftActionLabel itself.
export const draftActionLabel = (draft: boolean, feminine = false): string => (draft ? 'Mettre en brouillon' : `Rendre ${activeWord(feminine)}`);

/** How the success of a change of state is told. */
interface DraftedMessageOptions {
  /** Named in the feminine (« rendue active »). Optional. Default = false. */
  feminine?: boolean;
  /** Number of elements. Optional. Default = 1. */
  count?: number;
  /** Elements of a selection left as they were (refused), with the messages of their refusals. Optional. Default = none. */
  left?: { count: number; reasons: readonly string[] };
}

/**
 * Message of an element made a draft or active: « Tâche « Bilan » mise en brouillon. », « 3 routines rendues actives. »;
 * those of a selection left as they were told after, with why: « 3 prévisions mises en brouillon, 1 laissée : Prévision
 * pointée : … ».
 * @param {string} label What is changed (« Tâche « Bilan » », « 3 routines »).
 * @param {boolean} draft Made a draft (else active).
 * @param {DraftedMessageOptions} [options] Agreement, those left. Optional. Default = masculine, one, none left.
 * @returns {string} Message.
 */
export function draftedMessage(label: string, draft: boolean, { feminine = false, count = 1, left }: DraftedMessageOptions = {}): string {
  const changed = `${label} ${draft ? `${feminine ? plural(count, 'mise') : 'mis'} en brouillon` : `${agreed('rendu', feminine, count)} ${activeWord(feminine, count)}`}`;
  if (!left?.count) return `${changed}.`;
  return `${changed}, ${countOf(left.count, agreed('laissé', feminine))} : ${[...new Set(left.reasons)].join(' ')}`;
}

/**
 * Why « Archiver » is not offered on a draft (a draft is never archived): « Rendez-le actif pour l’archiver. ».
 * @param {boolean} [feminine] Named in the feminine (« Rendez-la active… »). Optional. Default = false.
 * @param {number} [count] Number of elements (« Rendez-les actifs pour les archiver. »). Optional. Default = 1.
 * @returns {string} Hint.
 */
export function draftArchiveHint(feminine = false, count = 1): string {
  const them = plural(count, feminine ? 'la' : 'le', 'les');
  return `Rendez-${them} ${activeWord(feminine, count)} pour ${plural(count, 'l’archiver', 'les archiver')}.`;
}

/** Mutation making drafts or active, as `useSetDraft` gives it (only its promise is used): the elements left, with why. */
export interface DraftMutation {
  mutateAsync: (variables: { ids: readonly string[]; draft: boolean; ownDrafts?: readonly string[]; leaveRefused?: boolean }) => Promise<readonly { id: string; message: string }[] | void>;
  isPending?: boolean;
}

/**
 * Title of the panel of a new element: « Nouvelle tâche », « Nouvelle tâche en brouillon » when created as a draft.
 * @param {string} title Title of the panel creating it active.
 * @param {boolean} [draft] Created as a draft. Optional. Default = false.
 * @returns {string} Title.
 */
export const draftTitle = (title: string, draft = false): string => (draft ? `${title} en brouillon` : title);
