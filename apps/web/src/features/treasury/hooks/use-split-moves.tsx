import { ArrowsInIcon, ArrowsMergeIcon } from '@phosphor-icons/react';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { openModal } from '../../../components/panels/open-modal';
import type { TreasuryAccount } from '../api';
import { GroupEntriesDialog, MoveIntoSplitDialog } from '../components/SplitMoveDialogs';
import type { MovedEntry } from '../lib/split-moves';

/**
 * Actions putting entries into a split, on a row and on a selection: « Mettre dans une répartition… » (into an entry
 * chosen: an actual one; copied, or simple forecasts only, a forecast not repeated too) and « Grouper » (into a new entry, two entries at least); each asks in its own dialog, as a deletion
 * (the entries are deleted once lines).
 * @param {readonly TreasuryAccount[]} accounts Accounts (of a new entry of a group).
 * @param {(id: string) => void} [onGrouped] What follows a group: given the new entry (its split unfolded). Optional.
 * @returns {{ moveInto: (rows: MovedEntry[], clear?: () => void) => SelectionAction, group: (rows: MovedEntry[], clear?: () => void) => SelectionAction }} Actions.
 */
export function useSplitMoves(accounts: readonly TreasuryAccount[], onGrouped?: (id: string) => void) {
  return {
    moveInto: (rows: MovedEntry[], clear?: () => void): SelectionAction => ({
      label: 'Mettre dans une répartition…',
      icon: <ArrowsInIcon aria-hidden />,
      danger: true,
      disabled: rows.length === 0,
      onClick: () =>
        openModal('Mettre dans une répartition', (close) => (
          <MoveIntoSplitDialog
            entries={rows}
            onDone={(success) => {
              close();
              if (success) clear?.();
            }}
          />
        )),
    }),
    group: (rows: MovedEntry[], clear?: () => void): SelectionAction => ({
      label: 'Grouper',
      icon: <ArrowsMergeIcon aria-hidden />,
      danger: true,
      disabled: rows.length < 2,
      onClick: () =>
        openModal('Grouper les mouvements', (close) => (
          <GroupEntriesDialog
            entries={rows}
            accounts={accounts}
            onDone={(created) => {
              close();
              if (!created) return;
              clear?.();
              onGrouped?.(created.id);
            }}
          />
        )),
    }),
  };
}
