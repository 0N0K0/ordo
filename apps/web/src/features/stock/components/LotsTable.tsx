import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableNumber } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import * as fmt from '../../../lib/format';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useStockMutations, type StockLine, type StockLot } from '../api';
import { LOT_COLUMNS } from '../hooks/use-stock-columns';

/**
 * Lots of a product at a place, unfolded under its row, in a table like every other: their quantity corrected and
 * their date changed in place, one or several at once (bulk selection).
 * @param {{ line: StockLine & { label: string }, readOnly?: boolean }} props Line (its product's label), and whether nothing can be changed (an archived product).
 * @returns {JSX.Element} Table.
 */
export function LotsTable({ line, readOnly = false }: { line: StockLine & { label: string }; readOnly?: boolean }) {
  const { move, setLotExpiry } = useStockMutations();
  const view = useDataView({ tableKey: 'stock-lots', getKey: (lot) => lot.id, columns: LOT_COLUMNS, rows: line.lots, title: `Lots de ${line.label}` });
  // A change saves its lot, or every lot of the bulk selection of its column.
  const cellLabelOf = bulkCellLabels(view, (lot: StockLot) => `lot du ${fmt.day(lot.expiresAt ?? lot.createdAt)}`);
  const bulk = bulkSaver<StockLot, { quantity?: number; expiresAt?: string | null }>(view, (lot, change) => {
    // A quantity changed by hand is a correction.
    if (change.quantity !== undefined && change.quantity !== lot.quantity)
      move.mutate({ productId: line.productId, locationId: line.locationId, kind: 'CORRECTION', quantity: change.quantity - lot.quantity, lotId: lot.id, expiresAt: null, note: null }, ON_ERROR);
    if (change.expiresAt !== undefined) setLotExpiry.mutate({ id: lot.id, expiresAt: change.expiresAt }, ON_ERROR);
  });
  return (
    <DataTable
      view={view}
      verticalSpacing={4}
      getKey={(lot) => lot.id}
      cells={(lot) => ({
        quantity: (
          <EditableNumber
            value={lot.quantity}
            label={cellLabelOf('quantity', lot, 'Quantité')}
            decimals={3}
            readOnly={readOnly}
            onSave={(quantity) => quantity !== null && bulk('quantity')(lot, { quantity })}
          />
        ),
        expiresAt: (
          <EditableDate
            value={lot.expiresAt || null}
            label={cellLabelOf('expiresAt', lot, 'Date de péremption')}
            nullable
            readOnly={readOnly}
            onSave={(expiresAt) => bulk('expiresAt')(lot, { expiresAt })}
          />
        ),
      })}
    />
  );
}
