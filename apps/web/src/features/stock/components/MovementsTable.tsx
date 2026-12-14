import { Anchor } from '@mantine/core';
import { Link } from 'react-router';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { EmptyState } from '../../../components/feedback/EmptyState';
import * as fmt from '../../../lib/format';
import { useStockMovements } from '../api';
import { useMovementColumns } from '../hooks/use-stock-columns';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { listPath, shoppingListPath } from '../../../app/pages';

/**
 * Movements of the stock (all, or those of a product at every place), latest first, in a table like every other.
 * @param {{ productId?: string | null }} props Product (none: every movement). Optional.
 * @returns {JSX.Element} Table.
 */
export function MovementsTable({ productId = null }: { productId?: string | null }) {
  const { data: movements } = useStockMovements(productId);
  const columns = useMovementColumns();
  const view = useDataView({ tableKey: productId ? 'stock-item-movements' : 'stock-movements', getKey: (movement) => movement.id, columns, rows: movements ?? [], title: 'Mouvements du stock' });
  return (
    <DataTable
      framed
      view={view}
      verticalSpacing="xs"
      empty={<EmptyState compact message="Aucun mouvement." />}
      getKey={(movement) => movement.id}
      cells={(movement) => ({
        quantity: <SignedAmount value={movement.quantity} format={(quantity) => fmt.quantity({ quantity, unit: movement.unit })} />,
        source:
          movement.shoppingListId || movement.listId ? (
            <Anchor component={Link} to={movement.shoppingListId ? shoppingListPath(movement.shoppingListId) : listPath(movement.listId ?? '')} size="sm">
              {movement.source}
            </Anchor>
          ) : (
            movement.source
          ),
      })}
    />
  );
}
