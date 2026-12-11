import { formCallbacks } from '../../../components/feedback/form-feedback';
import { SegmentedControl, Select, Stack, Text } from '@mantine/core';
import { STOCK_MOVEMENT_LABELS, type StockMovementKind } from '@ordo/shared';
import { DateField } from '../../../components/inputs/DateField';
import { useState } from 'react';
import * as fmt from '../../../lib/format';
import { useStockMutations } from '../api';
import type { StockRow } from '../hooks/use-stock-rows';
import { FormActions } from '../../../components/dialogs/FormActions';
import { QuantityInput } from '../../../components/inputs/QuantityInput';
import { MarkdownEditor } from '../../../components/markdown/MarkdownEditor';
import { NO_SUGGESTIONS } from '../../../components/markdown/remark-references';

/** Kinds of movements made by hand (a count is an inventory; a return is made from an item sent back). */
type Kind = Exclude<StockMovementKind, 'COUNT' | 'RETURN'>;

/** Kinds offered by hand, with the names of the movements (a correction is made from a lot). */
const KINDS = (['CONSUMPTION', 'PURCHASE', 'LOSS'] as const).map((value) => ({ value, label: STOCK_MOVEMENT_LABELS[value] }));

/**
 * Quantity in or out of the stock of a product at a place: used up or lost (from a lot, or those that expire first),
 * added (to a new lot of its date, or to a lot).
 * @param {{ line: StockRow, kind?: Kind, onDone: () => void }} props Line (a product at a place), kind proposed, and what follows.
 * @returns {JSX.Element} Form.
 */
export function StockMoveForm({ line, kind: initial = 'CONSUMPTION', onDone }: { line: StockRow; kind?: Kind; onDone: () => void }) {
  const { move } = useStockMutations();
  const [kind, setKind] = useState<Kind>(initial);
  const [quantity, setQuantity] = useState<number>(1);
  const [lotId, setLotId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const adding = kind === 'PURCHASE';
  const lots = line.lots.map((lot) => ({ value: lot.id, label: `${fmt.quantity({ quantity: lot.quantity, unit: line.unit })}${lot.expiresAt ? ` · ${fmt.day(lot.expiresAt)}` : ''}` }));
  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        En stock : {fmt.quantity(line)}.
      </Text>
      <SegmentedControl data={KINDS} value={kind} onChange={(value) => setKind(value as Kind)} />
      <QuantityInput label="Quantité" min={0.001} value={quantity} onChange={(value) => setQuantity(typeof value === 'number' ? value : 0)} unit={line.unit} data-autofocus />
      {(lots.length > 1 || (adding && lots.length > 0)) && (
        <Select
          label="Lot"
          placeholder={adding ? (line.perishable ? 'Un nouveau lot' : 'Le lot de cet emplacement') : 'Ceux qui périment le plus tôt'}
          clearable
          data={lots}
          value={lotId}
          onChange={setLotId}
        />
      )}
      {adding && line.perishable && !lotId && <DateField label="Date de péremption" placeholder="Aucune" clearable value={expiresAt} onChange={(value) => setExpiresAt(value || null)} />}
      <MarkdownEditor label="Note" value={note} onChange={setNote} suggestions={NO_SUGGESTIONS} minRows={2} />
      <FormActions
        onCancel={onDone}
        disabled={quantity <= 0}
        loading={move.isPending}
        onSubmit={() =>
          move.mutate(
            { productId: line.productId, locationId: line.locationId, kind, quantity, lotId, expiresAt: adding ? expiresAt : null, note: note.trim() ? note : null },
            formCallbacks(null, adding ? 'Ajouté au stock.' : 'Retiré du stock.', onDone),
          )
        }
      />
    </Stack>
  );
}
