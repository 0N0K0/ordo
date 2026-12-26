import { CheckCircleIcon, CircleIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { bulkSaver, type BulkTable } from '../../../components/data-table/selection/bulk-edit';
import { switchRowsAction } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { ON_ERROR, onMutationError } from '../../../components/feedback/notify';
import { useTreasuryMutations, type Pointing } from '../api';
import { POINTED_STATES, pointedText, type PointableItem } from '../lib/pointing';

/**
 * Pointing of some items: the entries, lines, occurrences and parts of lines in them, and the entries holding them.
 * @param {readonly PointableItem[]} items Items.
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {Pointing} Pointing.
 */
export const pointingOf = (items: readonly PointableItem[], pointed: boolean): Pointing => ({
  entryIds: items.filter((item) => !item.lineId && !item.day).map((item) => item.entryId),
  lineIds: items.flatMap((item) => (item.lineId && !item.day ? [item.lineId] : [])),
  occurrences: items.flatMap((item) => (!item.lineId && item.day ? [{ entryId: item.entryId, day: item.day }] : [])),
  lineOccurrences: items.flatMap((item) => (item.lineId && item.day ? [{ lineId: item.lineId, day: item.day }] : [])),
  holderIds: [...new Set(items.map((item) => item.entryId))],
  pointed,
});

/**
 * Pointing (« Pointer » / « Dépointer ») of entries, occurrences of repeated forecasts and lines: one item at once from
 * its state button (or the bulk selection of its column), shown at once and saved alone; the rows checked from the
 * selection bar.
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
      // Only those whose pointing changes (undone one by one on an error); none (archived entries, lines not saved,
      // all as asked already): nothing sent.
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

/**
 * « Pointé » of the rows of a table: its state button in a row (a click points it alone, the bulk selection of its
 * column all of them in one save) and « Pointer » / « Dépointer » of the rows checked (`usePointing`). A row that cannot
 * be pointed (archived, a line not saved, a document due…) has no button and is left out; one refused (a draft) has its
 * button disabled with the reason in its tooltip, and is left out of the bulk changes.
 * @param {BulkTable<R>} view Table.
 * @param {(row: R) => PointableItem | null} pointableOf Item of a row; none: it cannot be pointed.
 * @param {(row: R) => string} labelOf Accessible name of the button of a row (`bulkCellLabels`).
 * @returns {{ cell: (row: R) => ReactNode, action: (rows: readonly R[], noun: 'mouvement' | 'ligne', clear?: () => void) => SelectionAction }} Cell and selection action.
 */
export function usePointedRows<R>(view: BulkTable<R>, pointableOf: (row: R) => PointableItem | null, labelOf: (row: R) => string) {
  const pointing = usePointing();
  /**
   * Items of rows that can be pointed now (those refused left out).
   * @param {readonly R[]} rows Rows.
   * @returns {PointableItem[]} Items.
   */
  const items = (rows: readonly R[]): PointableItem[] => rows.flatMap((row) => pointableOf(row) ?? []).filter((item) => !item.refusal);
  const pointedBulk = bulkSaver<R, boolean>(
    view,
    (row, pointed) => pointing.save(items([row]), pointed),
    (rows, changeFor) => pointing.save(items(rows), changeFor(rows[0])),
  );
  return {
    /**
     * State button « Pointé » of a row; none when it cannot be pointed; disabled with its reason when refused.
     * @param {R} row Row.
     * @returns {ReactNode} Cell.
     */
    cell: (row: R): ReactNode => {
      const item = pointableOf(row);
      return (
        item && <StateButton {...POINTED_STATES} value={item.pointed} label={labelOf(row)} readOnly={Boolean(item.refusal)} hint={item.refusal} onChange={(pointed) => pointedBulk('pointed')(row, pointed)} />
      );
    },
    /**
     * « Pointer » / « Dépointer » of the rows checked that can be pointed.
     * @param {readonly R[]} rows Rows checked.
     * @param {'mouvement' | 'ligne'} noun What they are.
     * @param {() => void} [clear] Clears the selection once done. Optional.
     * @returns {SelectionAction} Action.
     */
    action: (rows: readonly R[], noun: 'mouvement' | 'ligne', clear?: () => void): SelectionAction => pointing.action(items(rows), noun, clear),
  };
}
