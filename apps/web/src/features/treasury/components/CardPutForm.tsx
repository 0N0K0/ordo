import { Stack, Text } from '@mantine/core';
import { CreditCardIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { forEachRow } from '../../../components/data-table/selection/selection-actions';
import { unarchived } from '../../../lib/archive';
import { monthOfDay } from '../../../lib/dates';
import { useTreasuryMutations, type TreasuryCard } from '../api';
import { cardChange, putOnCardText, shiftedDebitMonth } from '../lib/cards';
import type { AnyEntry } from '../lib/entry-env';
import { entryPatch } from '../lib/entry-patch';
import { entryValues } from '../lib/entry-values';
import { CardDebitFields, DebitShiftSelect } from './CardDebitFields';

interface CardPutFormProps {
  /** Movements put on the card (not archived). */
  entries: readonly AnyEntry[];
  /** Cards (those not archived offered). */
  cards: readonly TreasuryCard[];
  /** Closes the panel; put: the movements are on the card. */
  onDone: (put: boolean) => void;
}

/**
 * « Mettre sur une carte », in the side panel: the card and the month of debit (by default the month of the latest
 * movement, never before it: `CardDebitFields`); the repeated forecasts of the selection, « Prélevée le mois même » /
 * « le mois suivant » (`DebitShiftSelect`). Each movement then takes the card, its account and payment method and its
 * month (`cardChange`), saved one after the other (its changed fields only); toast « 3 mouvements mis sur la carte
 * « Visa ». ».
 * @param {CardPutFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function CardPutForm({ entries, cards, onDone }: CardPutFormProps) {
  const { updateEntry } = useTreasuryMutations();
  const once = entries.filter((entry) => entry.recurrence == null);
  const repeated = entries.filter((entry) => entry.recurrence != null);
  // The month of debit never before the month of any movement: from that of the latest.
  const latest = once.reduce((max, entry) => (entry.date > max ? entry.date : max), '');
  const [cardId, setCardId] = useState<string | null>(null);
  const [debitMonth, setDebitMonth] = useState<string | null>(latest ? monthOfDay(latest) : null);
  const [shift, setShift] = useState(0);
  const card = cards.find((item) => item.id === cardId);
  const ready = Boolean(card && (!once.length || debitMonth));
  const [pending, setPending] = useState(false);

  /**
   * Puts each movement on the card, one after the other, then the toast.
   * @returns {Promise<void>}
   */
  const submit = async () => {
    if (!card) return;
    setPending(true);
    const put = await forEachRow(
      entries,
      (entry) => {
        const values = entryValues(entry, { status: entry.status, copy: false, accountId: entry.accountId });
        const month = entry.recurrence != null ? shiftedDebitMonth(entry.date, shift) : debitMonth;
        return updateEntry.mutateAsync({ id: entry.id, input: entryPatch(cardChange(card, { date: entry.date, debitMonth: month }), values) });
      },
      putOnCardText(entries, card.label),
    );
    setPending(false);
    if (put) onDone(true);
  };

  return (
    <Stack gap="md">
      <Text size="sm">Leur compte et leur moyen de paiement deviennent ceux de la carte ; ils comptent dans son prélèvement du mois choisi, plus dans le solde du compte un à un.</Text>
      <CardDebitFields
        cards={unarchived(cards)}
        values={{ cardId, debitMonth: once.length ? debitMonth : null, date: latest }}
        onCard={(change) => setCardId(change.cardId ?? null)}
        onDebitMonth={setDebitMonth}
        hideMonth={!once.length}
      />
      {card && repeated.length > 0 && (
        <DebitShiftSelect label={once.length ? 'Prévisions répétées' : 'Mois de prélèvement'} shift={shift} onChange={setShift} />
      )}
      <FormActions submitLabel="Mettre sur la carte" submitIcon={<CreditCardIcon aria-hidden />} disabled={!ready} loading={pending} onSubmit={() => void submit()} onCancel={() => onDone(false)} />
    </Stack>
  );
}
