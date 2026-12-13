import { Checkbox, SegmentedControl, SimpleGrid, Stack, Text } from '@mantine/core';
import { fromCents, sumOf, MONEY_DECIMALS } from '@ordo/shared';
import { useState } from 'react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { DateField } from '../../../components/inputs/DateField';
import { signedText } from '../../../components/money/signed-text';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import * as fmt from '../../../lib/format';
import { useTreasuryMutations, type ForecastEntry, type ProjectionItem } from '../api';
import type { LinkCandidate } from '../lib/lines';
import { expectedParts, REST_PART } from '../lib/realizations';
import { SplitTargetField } from './entry-links';

/** What a forecast realized becomes: a new actual entry, or lines of an actual entry. */
const REALIZE_INTO_OPTIONS = [
  { value: 'new', label: 'Nouveau mouvement' },
  { value: 'line', label: 'Ligne d’un mouvement' },
];

/**
 * « Réaliser la prévision »: actual date and amount; a new actual entry, or lines of an actual entry chosen by a search
 * (a purchase paid by a deferred debit card, in the split of the monthly withdrawal). A split forecast lists its parts
 * still expected for that occurrence, all checked: only those checked are realized, the amount following their sum.
 * @param {{ item: ProjectionItem, forecast?: ForecastEntry, onDone: () => void }} props Component props: the expected movement, its forecast.
 * @returns {JSX.Element} Form.
 */
export function RealizeForm({ item, forecast, onDone }: { item: ProjectionItem; forecast?: ForecastEntry; onDone: () => void }) {
  const { realize } = useTreasuryMutations();
  const parts = expectedParts(forecast, item.occurrenceDate ?? item.dueDate);
  const [checked, setChecked] = useState<Set<string>>(() => new Set(parts.map((part) => part.key)));
  const [date, setDate] = useState<string | null>(item.date);
  const [amount, setAmount] = useState<number>(Math.abs(item.amount));
  const [into, setInto] = useState('new');
  const [target, setTarget] = useState<LinkCandidate | null>(null);
  const asLine = into === 'line';
  // The parts still expected only (one realized elsewhere since is left out).
  const kept = new Set(parts.filter((part) => checked.has(part.key)).map((part) => part.key));
  const all = parts.every((part) => kept.has(part.key));

  /**
   * Checks or unchecks a part; the amount becomes the sum of those checked.
   * @param {string} key Part.
   * @param {boolean} on Checked.
   * @returns {void}
   */
  const toggle = (key: string, on: boolean) => {
    const next = new Set(kept);
    if (on) next.add(key);
    else next.delete(key);
    setChecked(next);
    setAmount(Math.abs(fromCents(sumOf(parts.filter((part) => next.has(part.key)), (part) => part.cents))));
  };
  return (
    <Stack gap="sm">
      <Text size="sm">
        « {item.label} », prévu le {fmt.day(item.dueDate)}, devient {asLine ? 'une ligne de la répartition d’un mouvement réel' : 'un mouvement réel'}.
      </Text>
      {parts.length > 0 && (
        <Stack gap={4}>
          <Text size="sm">Parts réalisées :</Text>
          {parts.map((part) => (
            <Checkbox key={part.key} label={`${part.label} · ${signedText(fromCents(part.cents))}`} checked={kept.has(part.key)} onChange={(event) => toggle(part.key, event.currentTarget.checked)} />
          ))}
        </Stack>
      )}
      <SegmentedControl aria-label="Devient" data={REALIZE_INTO_OPTIONS} value={into} onChange={setInto} />
      {asLine && item.entryId && <SplitTargetField label="Mouvement réel" value={target} onChange={setTarget} exclude={[item.entryId]} />}
      <SimpleGrid cols={2} spacing="sm">
        <DateField label="Date réelle" required value={date} onChange={setDate} />
        <AmountInput decimals={MONEY_DECIMALS} label={item.amount < 0 ? 'Montant sorti' : 'Montant entré'} min={0} value={amount} onChange={(value) => setAmount(typeof value === 'number' ? value : 0)} />
      </SimpleGrid>
      <FormActions
        onCancel={onDone}
        loading={realize.isPending}
        disabled={!date || amount <= 0 || (asLine && !target) || (parts.length > 0 && kept.size === 0)}
        onSubmit={() =>
          date &&
          item.entryId &&
          realize.mutate(
            {
              id: item.entryId,
              occurrence: item.occurrenceDate!,
              date,
              amount: item.amount < 0 ? -amount : amount,
              intoEntryId: asLine ? target?.id : null,
              // Every part still expected: none named.
              ...(!all && { partLineIds: [...kept].filter((key) => key !== REST_PART), partRest: kept.has(REST_PART) }),
            },
            formCallbacks(null, asLine && target ? `Ligne ajoutée à « ${target.entryLabel} ».` : 'Mouvement enregistré.', onDone),
          )
        }
      />
    </Stack>
  );
}
