import { CreditCardIcon } from '@phosphor-icons/react';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { openFormPanel } from '../../../components/panels/panels';
import { unarchived } from '../../../lib/archive';
import type { TreasuryCard } from '../api';
import type { AnyEntry } from '../lib/entry-env';
import { CardPutForm } from './CardPutForm';

/**
 * « Mettre sur une carte » of the movements selected (archived ones left out, read only): `CardPutForm` in the side
 * panel (closed when the selection changes); none offered without a card.
 * @param {readonly AnyEntry[]} rows Movements selected.
 * @param {readonly TreasuryCard[]} cards Cards.
 * @param {() => void} [clear] Clears the selection once done. Optional.
 * @returns {SelectionAction[]} The action, none without cards not archived.
 */
export function putOnCardActions(rows: readonly AnyEntry[], cards: readonly TreasuryCard[], clear?: () => void): SelectionAction[] {
  if (!unarchived(cards).length) return [];
  const entries = unarchived(rows);
  return [
    {
      label: 'Mettre sur une carte',
      icon: <CreditCardIcon aria-hidden />,
      closeOnChange: true,
      disabled: entries.length === 0,
      onClick: () =>
        openFormPanel('Mettre sur une carte', (close) => (
          <CardPutForm
            entries={entries}
            cards={cards}
            onDone={(put) => {
              close();
              if (put) clear?.();
            }}
          />
        )),
    },
  ];
}
