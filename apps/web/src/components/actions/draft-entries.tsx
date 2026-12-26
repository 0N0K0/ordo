import { unarchived } from '../../lib/archive';
import { CheckCircleIcon, NotePencilIcon } from '@phosphor-icons/react';
import { DRAFT_NAME } from '@ordo/shared';
import { capitalize } from '../../lib/format';
import { activeWord, draftActionLabel, draftedMessage, type DraftMutation } from '../../lib/drafts';
import type { DraftLeft } from '../../api/drafts';
import type { YesNoStates } from '../data-table/table/data-table';
import type { SelectionAction } from '../data-table/selection/SelectionBar';
import { switchRowsAction } from '../data-table/selection/selection-actions';
import type { RowAction } from './ActionsMenu';
import { onMutationError } from '../feedback/notify';

/**
 * States « Brouillon » / « Actif » of an element that may be a draft, on its state button (`DraftButton`) and in its
 * filter (`draftColumn`): a gray pencil for a draft (still to prepare), a blue check for an active one (neutral);
 * a click « Mettre en brouillon » or « Rendre actif ».
 * @param {boolean} [feminine] Named in the feminine (« Active », « Rendre active »). Optional. Default = false.
 * @returns {YesNoStates} States.
 */
export function draftStates(feminine = false): YesNoStates {
  return {
    labels: { yes: DRAFT_NAME, no: capitalize(activeWord(feminine)) },
    icons: { yes: { icon: NotePencilIcon, tone: 'neutral' }, no: 'check', check: 'info' },
    toggleLabels: { yes: draftActionLabel(true), no: draftActionLabel(false, feminine) },
  };
}

/** An element that may be a draft, as its change of state reads it. */
interface DraftRow {
  id: string;
  draft: boolean;
  /** Archived: read only, left out. Optional. */
  archived?: boolean | null;
  /** A draft along with its parent (a task, a routine), not on its own: an undo of its activation gives that back. Optional. */
  draftByCascade?: boolean | null;
}

/**
 * « Mettre en brouillon » / « Rendre actif » of elements of a kind (the rows checked, or one element: its state
 * button): makes them drafts unless all are, then makes them active; the archived ones left out (read only), only those
 * whose state changes are sent, those the API refuses left as they were (`leaveRefused`: a forecast pointed, a task
 * already an issue on GitHub, an active one under a draft…). Told « 3 tâches mises en brouillon. » (« 3 prévisions
 * mises en brouillon, 1 laissée : Prévision pointée : … » when some are left) with an « Annuler » that puts back those
 * changed as they were (made active, those that were drafts on their own are again, `ownDrafts`); all of them refused,
 * the refusal in an error toast.
 * @param {readonly DraftRow[]} checked Elements.
 * @param {DraftMutation} mutation Mutation of their kind (`useSetDraft(kind)`).
 * @param {object} options Options.
 * @param {string | ((count: number) => string)} options.label What is changed, for the message: one element (« Tâche « Bilan » »), or given the number changed (« 3 tâches »).
 * @param {boolean} [options.feminine] Named in the feminine (« rendues actives »). Optional. Default = false.
 * @param {() => void} [options.clear] Clears the selection once done. Optional.
 * @returns {SelectionAction} Action.
 */
export function draftRowsAction(
  checked: readonly DraftRow[],
  mutation: DraftMutation,
  { label, feminine = false, clear }: { label: string | ((count: number) => string); feminine?: boolean; clear?: () => void },
): SelectionAction {
  const rows = unarchived(checked);
  const allDrafts = rows.length > 0 && rows.every((row) => row.draft);
  /**
   * Elements whose state a change to `draft` changes.
   * @param {boolean} draft Made drafts (else active).
   * @returns {string[]} Ids.
   */
  const changing = (draft: boolean) => rows.filter((row) => row.draft !== draft).map((row) => row.id);
  /**
   * Those changed: those sent, but those left.
   * @param {boolean} draft Made drafts (else active).
   * @param {readonly DraftLeft[]} left Those left.
   * @returns {string[]} Ids.
   */
  const changed = (draft: boolean, left: readonly DraftLeft[]) => changing(draft).filter((id) => !left.some((item) => item.id === id));
  return {
    ...switchRowsAction({
      on: allDrafts,
      labels: [draftActionLabel(true), draftActionLabel(false, feminine)],
      icons: [<NotePencilIcon key="on" aria-hidden />, <CheckCircleIcon key="off" aria-hidden />],
      loading: mutation.isPending,
      apply: async (draft): Promise<readonly DraftLeft[]> => {
        const left = (await mutation.mutateAsync({ ids: changing(draft), draft, leaveRefused: true })) ?? [];
        // All of them refused: nothing changed, the refusal told.
        if (left.length && !changed(draft, left).length) throw new Error([...new Set(left.map((item) => item.message))].join(' '));
        return left;
      },
      done: (draft, left) => {
        const count = changed(draft, left).length;
        return draftedMessage(typeof label === 'string' ? label : label(count), draft, { feminine, count, left: { count: left.length, reasons: left.map((item) => item.message) } });
      },
      // The undo puts back only those it changed, as they were: those drafts on their own are again.
      undo: (draft, left) => {
        const ids = changed(draft, left);
        const ownDrafts = draft ? [] : rows.filter((row) => ids.includes(row.id) && !row.draftByCascade).map((row) => row.id);
        return () => void mutation.mutateAsync({ ids, draft: !draft, ownDrafts }).catch(onMutationError);
      },
      clear,
    }),
    disabled: rows.length === 0,
  };
}

/**
 * « Nouveau brouillon » entry of the menu of a « Nouveau … » button (`ActionButton` `menu`): the same form, the element
 * created as a draft. « Nouveau … » itself creates it active.
 * @param {() => void} onClick Opens the creation form, in draft.
 * @param {string} [label] Label, when the button creates several kinds (« Nouvelle prévision en brouillon »). Optional. Default = « Nouveau brouillon ».
 * @returns {RowAction} Menu entry.
 */
// eslint-disable-next-line no-restricted-syntax -- newDraftEntry itself.
export function newDraftEntry(onClick: () => void, label = 'Nouveau brouillon'): RowAction {
  return { label, icon: <NotePencilIcon aria-hidden />, onClick };
}
