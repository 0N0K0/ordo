import { StateButton } from '../../../components/data-table/cells/StateButton';
import { locationSelectProps } from '../hooks/use-location-select';
import { Group } from '@mantine/core';
import { rowPeopleKeys, rowPeopleOf } from '../../shopping/lib/shopping-format';
import { usePeople } from '../../shopping/hooks/use-people';
import { ArchiveIcon, MinusIcon, PlusIcon, ClockCounterClockwiseIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { applyDiff, bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableDate, EditableMultiSelect, EditableNumber, EditableSelect, EditableText, EditableMarkdown } from '../../../components/data-table/cells/EditableCells';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { openFormPanel } from '../../../components/panels/panels';
import type { ShoppingProductInput } from '@ordo/shared';
import { countOf, plural } from '../../../lib/text';
import { ON_ERROR } from '../../../components/feedback/notify';
import { shoppingKey, useShoppingData, useShoppingMutations } from '../../shopping/api';
import { openShoppingForm } from '../../shopping/components/open-shopping-form';
import { stockKey, useStockLocations, useStockMutations } from '../api';
import { useStockRows, type StockRow } from '../hooks/use-stock-rows';
import { PERISHABLE_STATES, useStockColumns } from '../hooks/use-stock-columns';
import { MovementsTable } from './MovementsTable';
import { STOCK_ADD_FIELD, StockAddRow } from './StockAddRow';
import { StockMoveForm } from './StockMoveForm';
import { archiveItemsAction, deleteRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { CategoryCell } from '../../shopping/components/shopping-cells';
import { STOCK_START_FOOTER } from '../lib/start-footers';

/** Change of a row: fields of its product, or of its lot (its place, its quantity, its date). */
type Change = Partial<ShoppingProductInput> & { locationId?: string | null; quantity?: number; expiresAt?: string | null };

/**
 * Products of rows, each once, for their archive.
 * @param {readonly StockRow[]} rows Rows.
 * @returns {{ id: string, archived: boolean }[]} Products.
 */
const productsOf = (rows: readonly StockRow[]) => [...new Map(rows.map((row) => [row.productId, { id: row.productId, archived: row.archived }])).values()];

/**
 * Whether a row can be taken out of the stock: a lot (even of an archived product), or a product followed in stock
 * without lot that is not archived (it is no longer followed; an archived one is read only).
 * @param {StockRow} row Row.
 * @returns {boolean} Removable.
 */
const removable = (row: StockRow): boolean => Boolean(row.lot) || !row.archived;

/**
 * Focuses the product field of the add row (« Ajouter au stock » of the bar); the browser scrolls it into view.
 * @returns {void | undefined}
 */
const focusAddRow = () => document.getElementById(STOCK_ADD_FIELD)?.focus();

/**
 * The stock in a table like every other (grouped, filtered, sorted by any column; each field changed in place and in
 * bulk): a row per lot, its product, its place, its quantity with its unit and its date, all changed in place (a
 * quantity changed is a correction); a product followed in stock without lot, a row at 0 at its place by default. A
 * lot is entered on the add row at its end (a product of the workspace or a new one, its place, its quantity, its
 * date). The other fields are those of its product (changed for all its lots). The rows of archived products are
 * hidden until « Afficher les archivés », read only.
 * @returns {JSX.Element} Table.
 */
export function StockTable() {
  const { rows: all } = useStockRows();
  const { data: locations } = useStockLocations();
  const { data: shopping } = useShoppingData();
  const people = usePeople();
  const mutations = useStockMutations();
  const { updateProduct } = useShoppingMutations();
  const setArchived = useSetArchived('SHOPPING_PRODUCT', [stockKey, shoppingKey]);
  const { shown: rows, toggle: archivedToggle } = useArchivedToggle(all);
  const categories = shopping?.shoppingCategories ?? [];
  const columns = useStockColumns();
  const view = useDataView({ tableKey: 'stock', getKey: (row) => row.id, columns, rows: [...rows], title: 'Inventaire', startFooter: STOCK_START_FOOTER });
  // The rows of archived products are left as they are; the place, the quantity and the date are the lot's, the rest is its product's.
  const cellLabelOf = bulkCellLabels(view, (row) => row.label);
  const bulk = bulkSaver<StockRow, Change>(view, (row, { locationId, quantity, expiresAt, ...change }) => {
    if (row.archived) return;
    if (locationId !== undefined && locationId !== row.locationId) {
      // A lot moves; a product without lot has its place by default changed.
      if (row.lot) mutations.updateLot.mutate({ id: row.lot.id, input: { locationId } }, ON_ERROR);
      else mutations.setProductStock.mutate({ id: row.productId, input: { stockLocationId: locationId } }, ON_ERROR);
    }
    // A quantity changed by hand is a correction, counted by the server from the lot as it is (without lot: a new lot).
    if (quantity !== undefined && quantity !== row.quantity) {
      if (row.lot) mutations.setLotQuantity.mutate({ id: row.lot.id, quantity }, ON_ERROR);
      else if (quantity > 0) mutations.move.mutate({ productId: row.productId, locationId: row.locationId, kind: 'CORRECTION', quantity, lotId: null, expiresAt: null, note: null }, ON_ERROR);
    }
    if (expiresAt !== undefined && row.lot) mutations.updateLot.mutate({ id: row.lot.id, input: { expiresAt } }, ON_ERROR);
    if (Object.keys(change).length > 0) updateProduct.mutate({ id: row.productId, input: change }, ON_ERROR);
  });

  /**
   * « Retirer du stock » of rows, on a row as on a selection: a lot deleted with its history; a product without lot no
   * longer followed in stock. The product stays.
   * @param {StockRow[]} rows Rows.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const removeRows = (rows: StockRow[], clear?: () => void) =>
    deleteRowsAction(rows, {
      label: 'Retirer du stock',
      title: 'Retirer du stock',
      risks: `${rows.length === 1 ? `Ce lot de « ${rows[0].label} »` : countOf(rows.length, 'lot')} ${plural(rows.length, 'sera retiré', 'seront retirés')} du stock, avec ${plural(rows.length, 'son', 'leur')} historique, définitivement. Le produit reste ; sans lot, il n’est plus suivi en stock.`,
      remove: (row) => (row.lot ? mutations.deleteLot.mutateAsync(row.lot.id) : mutations.setProductStock.mutateAsync({ id: row.productId, input: { stockTracked: false } })),
      done: `${countOf(rows.length, 'lot')} ${plural(rows.length, 'retiré')} du stock.`,
      clear: clear ?? (() => {}),
    });

  return (
    <DataTable
      framed
      view={view}
      selectionLabel={(count) => selectedLabel(count, ['lot', 'lots'])}
      isArchived={(row) => row.archived}
      readOnly={(row) => row.archived}
      selectionActions={(rows, clear) => {
        // Archived without lot: nothing to take out (its product is read only).
        const out = rows.filter(removable);
        return [archiveItemsAction(productsOf(rows), setArchived, { noun: 'produit', clear }), ...(out.length ? [removeRows(out, clear)] : [])];
      }}
      verticalSpacing="xs"
      bar={{
        searchLabel: 'Rechercher (produit, description)',
        actions: (
          <Group gap="sm">
            <ShowArchivedSwitch {...archivedToggle} />
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={focusAddRow}>
              Ajouter au stock
            </ActionButton>
          </Group>
        ),
      }}
      empty={
        <EmptyState
          icon={<ArchiveIcon aria-hidden />}
          message="Rien en stock : ajoutez-y des lots sur la ligne ci-dessous (le lait du frigo, le contenu du congélateur…), ou cochez « Suivi en stock » sur des produits : leurs achats y arrivent."
        />
      }
      // At the end of the table, or of each group (grouped by place: in that place).
      addRow={(group) => <StockAddRow key={group?.key ?? ''} locationId={view.groupColumn?.id === 'location' ? (group?.rows[0]?.locationId ?? null) : null} />}
      getKey={(row) => row.id}
      cells={(row) => {
        const readOnly = row.archived;
        return {
          label: (
            <Group gap={4} wrap="nowrap">
              <EditableText value={row.label} label={cellLabelOf('label', row, 'Libellé')} strong readOnly={readOnly} onSave={(label) => label && bulk('label')(row, { label })} />
              {row.archived && <ArchivedBadge size="xs" />}
            </Group>
          ),
          location: (
            <EditableSelect
              value={row.locationId ?? null}
              label={cellLabelOf('location', row, 'Emplacement')}
              nullable
              readOnly={readOnly}
              {...locationSelectProps(locations ?? [], row.locationId)}
              onSave={(locationId) => bulk('location')(row, { locationId })}
            />
          ),
          quantity: (
            <EditableNumber
              value={row.quantity}
              label={cellLabelOf('quantity', row, 'Quantité')}
              decimals={3}
              min={0}
              suffix={row.unit ?? undefined}
              readOnly={readOnly}
              onSave={(quantity) => quantity !== null && bulk('quantity')(row, { quantity })}
            />
          ),
          expiresAt: (
            <EditableDate
              value={row.expiresAt}
              label={cellLabelOf('expiresAt', row, 'Date de péremption')}
              nullable
              // Without lot: no date (its quantity typed makes a lot).
              readOnly={readOnly || !row.lot}
              onSave={(expiresAt) => bulk('expiresAt')(row, { expiresAt })}
            />
          ),
          category: (
            <CategoryCell
              value={row.categoryId ?? null}
              categories={categories}
              label={cellLabelOf('category', row, 'Catégorie')}
              readOnly={readOnly}
              onSave={(categoryId) => bulk('category')(row, { categoryId })}
            />
          ),
          people: (
            <EditableMultiSelect
              value={rowPeopleKeys(row)}
              label={cellLabelOf('people', row, 'Bénéficiaires')}
              data={people.optionsFor(row.relationIds)}
              readOnly={readOnly}
              onSave={(keys) =>
                bulk('people')(row, (target) => {
                  const before = rowPeopleKeys(row);
                  const mine = rowPeopleKeys(target);
                  const next = applyDiff(mine, before, keys);
                  return rowPeopleOf(next);
                })
              }
            />
          ),
          perishable: (
            <StateButton {...PERISHABLE_STATES} value={row.perishable} label={cellLabelOf('perishable', row, 'Périssable')} readOnly={readOnly} onChange={(perishable) => bulk('perishable')(row, { perishable })} />
          ),
          note: <EditableMarkdown value={row.note ?? null} label={cellLabelOf('note', row, 'Description')} readOnly={readOnly} onSave={(note) => bulk('note')(row, { note })} />,
        };
      }}
      actions={(row) => (
        <RowActions
          name={row.label}
          primary={
            !row.archived &&
            row.lot && {
              label: 'Retirer 1',
              icon: <MinusIcon aria-hidden />,
              onClick: () => mutations.move.mutate({ productId: row.productId, locationId: row.locationId, kind: 'CONSUMPTION', quantity: 1, lotId: row.lot?.id ?? null, expiresAt: null, note: null }, ON_ERROR),
            }
          }
          items={[
            // Archived: read only.
            !row.archived &&
              row.lot && {
                label: 'Consommer, ajouter, perdre…',
                icon: <PlusIcon aria-hidden />,
                onClick: () => openFormPanel(row.label, (close) => <StockMoveForm row={row} onDone={close} />),
              },
            { label: 'Historique', icon: <ClockCounterClockwiseIcon aria-hidden />, onClick: () => openFormPanel(`Historique · ${row.label}`, () => <MovementsTable productId={row.productId} />, 'lg') },
            !row.archived && { label: 'Modifier le produit', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'product', product: row.product }) },
            archiveEntry({ archived: row.archived, type: 'Produit', label: row.label }, setArchived, row.productId),
            removable(row) && rowMenuEntry(removeRows([row])),
          ]}
        />
      )}
    />
  );
}
