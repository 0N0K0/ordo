import { StateButton } from '../../../components/data-table/cells/StateButton';
import { locationSelectProps } from '../hooks/use-location-select';
import { Badge, Group, Text } from '@mantine/core';
import { rowPeopleKeys, rowPeopleOf } from '../../shopping/lib/shopping-format';
import { usePeople } from '../../shopping/hooks/use-people';
import { ArchiveIcon, MinusIcon, PlusIcon, WarningIcon, ClockCounterClockwiseIcon, ListChecksIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { applyDiff, bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableMultiSelect, EditableSelect, EditableText, EditableMarkdown } from '../../../components/data-table/cells/EditableCells';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { useDataView } from '../../../components/data-table/views/use-data-view';

import { EmptyState } from '../../../components/feedback/EmptyState';
import { openFormPanel } from '../../../components/panels/panels';

import { parisToday } from '../../../lib/dates';
import { addDays, type ShoppingProductInput } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import { countOf, plural } from '../../../lib/text';
import { ON_ERROR } from '../../../components/feedback/notify';
import { shoppingKey, useShoppingData, useShoppingMutations } from '../../shopping/api';
import { openShoppingForm } from '../../shopping/components/open-shopping-form';
import { stockKey, useStockLocations, useStockMutations } from '../api';
import { useStockRows, type StockRow } from '../hooks/use-stock-rows';
import { LotsTable } from './LotsTable';
import { PERISHABLE_STATES, useStockColumns } from '../hooks/use-stock-columns';
import { MovementsTable } from './MovementsTable';
import { StockCountForm } from './StockCountForm';
import { StockAddForm } from './StockAddForm';
import { StockMoveForm } from './StockMoveForm';
import { archiveItemsAction, deleteRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { nextExpiry } from '../lib/stock-format';
import { unarchived } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { CategoryCell, UnitCell } from '../../shopping/components/shopping-cells';
import { FoldHeading } from '../../../components/actions/FoldHeading';
import { moneyGroupSummary } from '../../../components/money/money-totals';

/** Change of a row: fields of its product, or its place (its stock moved there). */
type Change = Partial<ShoppingProductInput> & { locationId?: string | null };

/** Days before its date a lot is « soon » expired. */
const SOON = 3;

/**
 * Products of rows, each once, for their archive.
 * @param {readonly StockRow[]} rows Rows.
 * @returns {{ id: string, archived: boolean }[]} Products.
 */
const productsOf = (rows: readonly StockRow[]) => [...new Map(rows.map((row) => [row.productId, { id: row.productId, archived: row.archived }])).values()];

/**
 * The stock in a table like every other (grouped, filtered, sorted by any column; each field changed in place and in
 * bulk): a row per product at each place it is kept at (a product followed in stock without lots: at its place by
 * default), its quantity (that of its lots, unfolded under it), what is used up, added, lost by hand, its history. Its
 * place changed moves its lots there; its other fields are those of its product (changed for every place). An
 * inventory is made from it. The rows of archived products are hidden until « Afficher les archivés », read only.
 * @returns {JSX.Element} Table.
 */
export function StockTable() {
  const { rows: all } = useStockRows();
  const { data: locations } = useStockLocations();
  const { data: shopping } = useShoppingData();
  const people = usePeople();
  const mutations = useStockMutations();
  const { updateProduct } = useShoppingMutations();
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const setArchived = useSetArchived('SHOPPING_PRODUCT', [stockKey, shoppingKey]);
  const { shown: rows, toggle: archivedToggle } = useArchivedToggle(all);
  const today = parisToday();
  const soon = addDays(today, SOON);
  const categories = shopping?.shoppingCategories ?? [];
  const columns = useStockColumns();
  const view = useDataView({ tableKey: 'stock', getKey: (row) => row.id, columns, rows: [...rows], title: 'Inventaire' });
  // The rows of archived products are left as they are; the place moves the stock of the row, the rest is its product's.
  const cellLabelOf = bulkCellLabels(view, (row) => row.label);
  const bulk = bulkSaver<StockRow, Change>(view, (row, { locationId, ...change }) => {
    if (row.archived) return;
    if (locationId !== undefined && locationId !== row.locationId) mutations.relocate.mutate({ productId: row.productId, fromLocationId: row.locationId, toLocationId: locationId }, ON_ERROR);
    if (Object.keys(change).length > 0) updateProduct.mutate({ id: row.productId, input: change }, ON_ERROR);
  });
  const toggle = (id: string) =>
    setUnfolded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /**
   * « Retirer du stock » of rows (a product at a place), on a row as on a selection: their lots and history there
   * deleted, the product kept.
   * @param {StockRow[]} rows Rows.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const removeRows = (rows: StockRow[], clear?: () => void) =>
    deleteRowsAction(rows, {
      label: 'Retirer du stock',
      title: 'Retirer du stock',
      risks: `${rows.length === 1 ? `« ${rows[0].label} »` : countOf(rows.length, 'ligne')} ${plural(rows.length, 'sera retiré', 'seront retirés')} du stock à ${plural(rows.length, 'cet emplacement', 'leurs emplacements')}, avec ${plural(rows.length, 'ses', 'leurs')} lots et ${plural(rows.length, 'son', 'leur')} historique là, définitivement. Le produit reste ; sans stock ailleurs, il n’est plus suivi en stock.`,
      remove: (row) => mutations.deleteLine.mutateAsync({ productId: row.productId, locationId: row.locationId }),
      done: `${countOf(rows.length, 'ligne')} ${plural(rows.length, 'retirée')} du stock.`,
      clear: clear ?? (() => {}),
    });

  return (
    <DataTable
      framed
      view={view}
      groupSummary={moneyGroupSummary(view, ['value'])}
      selectionLabel={(count) => selectedLabel(count)}
      isArchived={(row) => row.archived}
      readOnly={(row) => row.archived}
      selectionActions={(rows, clear) => [archiveItemsAction(productsOf(rows), setArchived, { noun: 'produit', clear }), removeRows(rows, clear)]}
      verticalSpacing="xs"
      bar={{
        searchLabel: 'Rechercher (produit, description)',
        actions: (
          <Group gap="sm">
            <ShowArchivedSwitch {...archivedToggle} />
            <ActionButton
              priority="secondary"
              icon={<ListChecksIcon aria-hidden />}
              onClick={() => openFormPanel('Compter', (close) => <StockCountForm onDone={close} />, 'lg')}
              disabled={unarchived(rows).length === 0}
            >
              Compter
            </ActionButton>
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openFormPanel('Ajouter au stock', (close) => <StockAddForm onDone={close} />)}>
              Ajouter au stock
            </ActionButton>
          </Group>
        ),
      }}
      empty={
        <EmptyState
          icon={<ArchiveIcon aria-hidden />}
          message="Rien en stock : ajoutez-y des produits (le contenu du garage, du congélateur…), ou cochez « Suivi en stock » sur des produits : leurs achats y arrivent."
        />
      }
      getKey={(row) => row.id}
      details={(row) => (unfolded.has(row.id) ? <LotsTable line={row} readOnly={row.archived} /> : null)}
      cells={(row) => {
        const first = nextExpiry(row);
        const readOnly = row.archived;
        return {
          label: (
            <Group gap={4} wrap="nowrap">
              <EditableText value={row.label} label={cellLabelOf('label', row, 'Libellé')} strong readOnly={readOnly} onSave={(label) => label && bulk('label')(row, { label })} />
              {row.archived && <ArchivedBadge size="xs" />}
              {row.lots.length > 1 && (
                <FoldHeading inline expanded={unfolded.has(row.id)} onToggle={() => toggle(row.id)} count={row.lots.length} about={`les lots de « ${row.label} »`}>
                  lots
                </FoldHeading>
              )}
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
          category: (
            <CategoryCell
              value={row.categoryId ?? null}
              categories={categories}
              label={cellLabelOf('category', row, 'Catégorie')}
              readOnly={readOnly}
              onSave={(categoryId) => bulk('category')(row, { categoryId })}
            />
          ),
          quantity: (
            <Text span size="sm" ff="monospace" c={row.quantity <= 0 ? 'dimmed' : undefined}>
              {fmt.quantity({ quantity: row.quantity })}
            </Text>
          ),
          unit: <UnitCell value={row.unitId ?? null} label={cellLabelOf('unit', row, 'Unité')} readOnly={readOnly} onSave={(unitId) => bulk('unit')(row, { unitId })} />,
          expiry: first && (
            <Badge size="sm" variant="light" color={first < today ? 'red' : first <= soon ? 'orange' : 'gray'} leftSection={first <= soon ? <WarningIcon aria-hidden /> : undefined}>
              {fmt.day(first)}
            </Badge>
          ),
          lots: (
            <StackedValues>
              {row.lots.map((lot) => (
                <Text key={lot.id} size="sm">
                  {fmt.quantity({ quantity: lot.quantity })}
                  {lot.expiresAt && (
                    <Text span size="sm" c="dimmed">
                      {' '}
                      · {fmt.day(lot.expiresAt)}
                    </Text>
                  )}
                </Text>
              ))}
            </StackedValues>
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
            !row.archived && {
              label: 'Retirer 1',
              icon: <MinusIcon aria-hidden />,
              onClick: () => mutations.move.mutate({ productId: row.productId, locationId: row.locationId, kind: 'CONSUMPTION', quantity: 1, lotId: null, expiresAt: null, note: null }, ON_ERROR),
            }
          }
          items={[
            // Archived: read only.
            !row.archived && {
              label: 'Consommer, ajouter, perdre…',
              icon: <PlusIcon aria-hidden />,
              onClick: () => openFormPanel(row.label, (close) => <StockMoveForm line={row} onDone={close} />),
            },
            { label: 'Historique', icon: <ClockCounterClockwiseIcon aria-hidden />, onClick: () => openFormPanel(`Historique · ${row.label}`, () => <MovementsTable productId={row.productId} />, 'lg') },
            !row.archived && { label: 'Modifier le produit', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'product', product: row.product }) },
            archiveEntry({ archived: row.archived, type: 'Produit', label: row.label }, setArchived, row.productId),
            rowMenuEntry(removeRows([row])),
          ]}
        />
      )}
    />
  );
}
