import { CheckCircleIcon, CircleIcon } from '@phosphor-icons/react';
import { switchRowsAction } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { ON_ERROR, onMutationError } from '../../../components/feedback/notify';
import { useTreasuryMutations, type Pointing } from '../api';
import { pointedText } from '../lib/pointing';

/** An item that can be pointed (an actual entry, or a line of one), with its entry and its pointing. */
export interface PointableItem {
  /** The entry itself, or the entry of the line. */
  entryId: string;
  /** The line pointed; none: the entry itself. */
  lineId?: string;
  pointed: boolean;
}

/**
 * An entry as an item to point.
 * @param {{ id: string, pointed: boolean }} entry Entry.
 * @returns {PointableItem} Item.
 */
export const entryPointable = (entry: { id: string; pointed: boolean }): PointableItem => ({ entryId: entry.id, pointed: entry.pointed });

/**
 * Pointing of some items: the entries and lines, and the entries holding them.
 * @param {readonly PointableItem[]} items Items.
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {Pointing} Pointing.
 */
export const pointingOf = (items: readonly PointableItem[], pointed: boolean): Pointing => ({
  entryIds: items.filter((item) => !item.lineId).map((item) => item.entryId),
  lineIds: items.flatMap((item) => (item.lineId ? [item.lineId] : [])),
  holderIds: [...new Set(items.map((item) => item.entryId))],
  pointed,
});

/**
 * Pointing (« Pointer » / « Dépointer ») of actual entries and lines of them: one item at once from its state button
 * (or the bulk selection of its column), shown at once and saved alone; the rows checked from the selection bar.
 * @returns {{ save: (items: readonly PointableItem[], pointed: boolean) => void, action: (items: readonly PointableItem[], noun: 'mouvement' | 'ligne', clear?: () => void) => SelectionAction }} Pointing.
 */
export function usePointing() {
  const { point } = useTreasuryMutations();
  return {
    /**
     * Points items, or no longer, at once (shown before the answer, put back on an error): those whose pointing changes
     * only; none, nothing is sent.
     * @param {readonly PointableItem[]} items Items.
     * @param {boolean} pointed Pointed, or no longer.
     * @returns {void}
     */
    save: (items: readonly PointableItem[], pointed: boolean) => {
      // Only those whose pointing changes (undone one by one on an error); none (archived entries, lines of a
      // forecast, all as asked already): nothing sent.
      const changing = items.filter((item) => item.pointed !== pointed);
      if (changing.length) point.mutate(pointingOf(changing, pointed), ON_ERROR);
    },
    /**
     * « Pointer » the rows checked unless all are pointed, then « Dépointer »: only those whose pointing changes;
     * « Annuler » puts them back. Disabled without a row that can be pointed.
     * @param {readonly PointableItem[]} items Items of the rows checked that can be pointed.
     * @param {'mouvement' | 'ligne'} noun What they are (« 3 lignes pointées. »).
     * @param {() => void} [clear] Clears the selection once done. Optional.
     * @returns {SelectionAction} Action.
     */
    action: (items: readonly PointableItem[], noun: 'mouvement' | 'ligne', clear?: () => void): SelectionAction => {
      const changing = (pointed: boolean) => items.filter((item) => item.pointed !== pointed);
      return {
        ...switchRowsAction({
          on: items.length > 0 && items.every((item) => item.pointed),
          labels: ['Pointer', 'Dépointer'],
          icons: [<CheckCircleIcon key="on" aria-hidden />, <CircleIcon key="off" aria-hidden />],
          loading: point.isPending,
          apply: (pointed) => point.mutateAsync(pointingOf(changing(pointed), pointed)),
          done: (pointed) => pointedText(changing(pointed).length, noun, pointed),
          undo: (pointed) => () => void point.mutateAsync(pointingOf(changing(pointed), !pointed)).catch(onMutationError),
          clear,
        }),
        disabled: items.length === 0,
      };
    },
  };
}
