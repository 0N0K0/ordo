import { formCallbacks } from '../../../components/feedback/form-feedback';
import { SegmentedControl, Stack, Text } from '@mantine/core';
import { SMALLEST_DECIMAL, STOCK_MOVEMENT_LABELS, type StockMovementKind } from '@ordo/shared';
import { useState } from 'react';
import * as fmt from '../../../lib/format';
import { useStockMutations } from '../api';
import type { StockRow } from '../hooks/use-stock-rows';
import { FormActions } from '../../../components/dialogs/FormActions';
import { QuantityInput } from '../../../components/inputs/QuantityInput';
import { MarkdownEditor } from '../../../components/markdown/MarkdownEditor';
import { NO_SUGGESTIONS } from '../../../components/markdown/remark-references';

/** Kinds of movements made by hand on a lot (a correction is its quantity changed in place; a return is made from an item sent back). */
type Kind = Exclude<StockMovementKind, 'CORRECTION' | 'RETURN'>;

/** Kinds offered by hand, with the names of the movements. */
const KINDS = (['CONSUMPTION', 'PURCHASE', 'LOSS'] as const).map((value) => ({ value, label: STOCK_MOVEMENT_LABELS[value] }));

/**
 * Quantity in or out of a lot of the stock: used up or lost (out of it), bought (into it), with a note.
 * @param {{ row: StockRow, kind?: Kind, onDone: () => void }} props Row of the lot, kind proposed, and what follows.
 * @returns {JSX.Element} Form.
 */
export function StockMoveForm({ row, kind: initial = 'CONSUMPTION', onDone }: { row: StockRow; kind?: Kind; onDone: () => void }) {
  const { move } = useStockMutations();
  const [kind, setKind] = useState<Kind>(initial);
  const [quantity, setQuantity] = useState<number>(1);
  const [note, setNote] = useState('');
  const adding = kind === 'PURCHASE';
  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        Dans ce lot : {fmt.quantity({ quantity: row.quantity, unit: row.unit })}
        {row.expiresAt && `, à consommer avant le ${fmt.day(row.expiresAt)}`}.
      </Text>
      <SegmentedControl data={KINDS} value={kind} onChange={(value) => setKind(value as Kind)} />
      <QuantityInput label="Quantité" min={SMALLEST_DECIMAL} value={quantity} onChange={(value) => setQuantity(typeof value === 'number' ? value : 0)} unit={row.unit} data-autofocus />
      <MarkdownEditor label="Note" value={note} onChange={setNote} suggestions={NO_SUGGESTIONS} minRows={2} />
      <FormActions
        onCancel={onDone}
        disabled={quantity <= 0}
        loading={move.isPending}
        onSubmit={() =>
          move.mutate(
            { productId: row.productId, locationId: row.locationId, kind, quantity, lotId: row.lot?.id ?? null, expiresAt: null, note: note.trim() ? note : null },
            formCallbacks(null, adding ? 'Ajouté au stock.' : 'Retiré du stock.', onDone),
          )
        }
      />
    </Stack>
  );
}
