import { StateButton } from '../../../components/data-table/cells/StateButton';
import { categoryOptions } from '../../../components/tree/category-tree';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { Group, Stack, Text } from '@mantine/core';

import { BasketIcon, ListPlusIcon, PencilSimpleIcon, PlusIcon, TrashIcon, SquareIcon } from '@phosphor-icons/react';

import { unarchived, unarchivedOffered } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DataViewBar } from '../../../components/data-table/toolbar/DataViewBar';
import { useDataView, type FirstTableView, conditionFilter } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { ON_ERROR, toastCallbacks } from '../../../components/feedback/notify';
import { shoppingKey, useShoppingData, useShoppingMutations, type ShoppingProduct } from '../api';
import { stockKey } from '../../../api/query-keys';
import { openNewShoppingList } from './open-new-shopping-list';
import { openShoppingForm } from './open-shopping-form';
import { blankInput } from '../lib/shopping-format';
import { ShoppingTable, type ShoppingToggle } from './ShoppingTable';
import { AUTO_STOCK_STATES, MISSING_STATES, RENEWAL_STATES, STOCK_TRACKED_STATES, useProductColumns } from '../hooks/use-shopping-columns';
import { CONSUMABLE_STATES } from '../lib/product-columns';
import * as fmt from '../../../lib/format';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableNumber, EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { ChipChoiceCell } from '../../../components/data-table/cells/ChipChoiceCell';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { missingByStock, shoppingProductSchema, type ProductStockInput, type ShoppingProductInput, type ShoppingRenewal } from '@ordo/shared';
import { useProductStockState, useStockLocations, useStockMutations } from '../../stock/api';
import { openDeleteProducts } from './open-delete-products';
import { archiveItemsAction, forEachRow } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { collator, countOf, plural } from '../../../lib/text';

/** Views made the first time the products are shown, grouped by category: every product, the missing ones. */
const PRODUCT_VIEWS: FirstTableView[] = [
  { label: 'Tous', config: { groupBy: 'category' } },
  { label: 'Manquants', config: { groupBy: 'category', filter: conditionFilter('missing', 'isTrue') } },
];

/** Why « Manque » of a product missing by its stock is not changed by hand. */
const MISSING_BY_STOCK_HINT = 'Manque selon son stock (sous son seuil) : il ne manque plus une fois réapprovisionné.';

/**
 * « Manque » toggle of the products, every one (renewed regularly or occasional): a blue cart when the product is
 * missing (on the next list of the missing products), ticked by hand; a product renewed regularly, followed in stock
 * and missing by its stock is shown missing, its button locked (left out of a bulk change).
 * @param {(ids: string[], missing: boolean) => void} save Marks products missing or not.
 * @param {(product: ShoppingProduct) => boolean} byStock Whether a product is missing by its stock.
 * @returns {ShoppingToggle<ShoppingProduct>} Toggle.
 */
const MISSING_TOGGLE = (save: (ids: string[], missing: boolean) => void, byStock: (product: ShoppingProduct) => boolean): ShoppingToggle<ShoppingProduct> => ({
  id: 'missing',
  name: 'Manque',
  value: (product) => product.missing,
  states: MISSING_STATES,
  locked: (product) => (byStock(product) ? MISSING_BY_STOCK_HINT : null),
  onChange: (products, missing) =>
    save(
      products.filter((product) => !byStock(product)).map((product) => product.id),
      missing,
    ),
});

/**
 * The products of the workspace (grouped as the tree of their categories at first, as its view says):
 * each product renewed regularly or occasional, with its stock threshold, marked missing or not (any product; one
 * followed in stock is also missing by its stock), changed in place, moved to another category by drag and drop; the missing ones make a new list. The archived
 * products are hidden until « Afficher les archivés », read only, left out of the lists made.
 * @returns {JSX.Element} Products.
 */
export function ShoppingProducts() {
  const { data, isPending } = useShoppingData();
  const mutations = useShoppingMutations();
  const { data: locations } = useStockLocations();
  const stockMutations = useStockMutations();
  const { quantities: inStock, isPending: stockPending } = useProductStockState();
  /**
   * Whether a product is missing by its stock (renewed regularly, followed in stock, under its threshold); never while
   * the stock is loading (its quantity not known yet).
   * @param {ShoppingProduct} product Product.
   * @returns {boolean} Missing by its stock.
   */
  const byStock = (product: ShoppingProduct) => !stockPending && missingByStock(product, inStock.get(product.id) ?? 0);
  // Its lots too (« Bientôt périmés » leaves out those of an archived product).
  const setArchived = useSetArchived('SHOPPING_PRODUCT', [shoppingKey, stockKey]);
  const all = [...(data?.shoppingProducts ?? [])].sort((a, b) => collator.compare(a.label, b.label));
  const { shown: products, toggle: archivedToggle } = useArchivedToggle(all);
  // The archived products are not on the lists made.
  const missing = unarchived(products).filter((product) => product.missing);
  const columns = useProductColumns(products);
  const view = useDataView({
    tableKey: 'shopping-products',
    getKey: (item) => item.id,
    columns,
    rows: products,
    title: 'Produits',
    first: PRODUCT_VIEWS,
    bulkColumns: [{ id: 'missing', label: 'Manque' }],
  });
  // Stock settings of the products, changed in place (and in bulk); their renewal and threshold too.
  const cellLabelOf = bulkCellLabels(view, (product: ShoppingProduct) => product.label);
  const stockBulk = bulkSaver<ShoppingProduct, Partial<ProductStockInput>>(view, (product, change) =>
    stockMutations.setProductStock.mutate({ id: product.id, input: change }, ON_ERROR),
  );
  const productBulk = bulkSaver<ShoppingProduct, Partial<ShoppingProductInput>>(view, (product, change) => mutations.updateProduct.mutate({ id: product.id, input: change }, ON_ERROR));

  return (
    <Stack gap="md">
      {/* The bar and its table together: the bar stays stuck over the table only, not over what follows. */}
      <Stack gap="sm">
        <DataViewBar
          view={view}
          searchLabel="Rechercher un produit"
          manualText="Sans tri : l’ordre choisi à la main (glissez les produits), sinon par libellé."
          actions={
            <Group gap="sm" wrap="nowrap">
              <ShowArchivedSwitch {...archivedToggle} />
              <ActionButton priority="secondary" icon={<PlusIcon aria-hidden />} onClick={() => openShoppingForm({ kind: 'product' })}>
                Nouveau produit
              </ActionButton>
              <ActionButton icon={<ListPlusIcon aria-hidden />} disabled={missing.length === 0} onClick={() => openNewShoppingList({ missing: true })}>
                Générer une liste ({missing.length})
              </ActionButton>
            </Group>
          }
        />

        {isPending ? (
          <TableSkeleton rows={4} />
        ) : (
          <ShoppingTable
            view={view}
            empty={
              <EmptyState
                icon={<BasketIcon aria-hidden />}
                message={all.length ? 'Aucun produit affiché : les produits archivés sont masqués.' : 'Aucun produit : ajoutez ce que vous achetez, rangé par catégorie.'}
              />
            }
            items={products}
            selectionLabel={(count) => selectedLabel(count, ['produit', 'produits'], false)}
            rowReadOnly={(product) => product.archived}
            selectionActions={(rows, clear) => [
              {
                // Its own dialog: what goes with the products, once their stock is read.
                label: 'Supprimer',
                icon: <TrashIcon aria-hidden />,
                danger: true,
                onClick: () =>
                  openDeleteProducts(rows, () =>
                    void forEachRow(rows, (product) => mutations.deleteProduct.mutateAsync({ id: product.id }), `${countOf(rows.length, 'produit')} ${plural(rows.length, 'supprimé')}.`).then((all) => all && clear()),
                  ),
              },
              archiveItemsAction(rows, setArchived, { noun: 'produit', clear }),
            ]}
            add={{
              label: 'Ajouter un produit',
              // A product added is usually missing.
              onCreate: (label, place) => mutations.createProduct.mutateAsync({ ...blankInput(label, place), missing: true }),
            }}
            label="Produits"
            onSave={(product, input) => !product.archived && mutations.updateProduct.mutate({ id: product.id, input }, ON_ERROR)}
            toggle={MISSING_TOGGLE((ids, missing) => {
              const open = ids.filter((id) => !all.find((product) => product.id === id)?.archived);
              if (open.length) mutations.setMissing.mutate({ ids: open, missing }, ON_ERROR);
            }, byStock)}
            badge={(product) => product.archived && <ArchivedBadge size="xs" />}
            summary={(items) => {
              const missing = items.filter((product) => product.missing).length;
              return `${missing} ${plural(missing, 'manquant')} sur ${items.length}`;
            }}
            extraCells={(product) => ({
              renewal: (
                <ChipChoiceCell
                  value={product.renewal}
                  items={RENEWAL_STATES}
                  label={cellLabelOf('renewal', product, 'Renouvellement')}
                  readOnly={product.archived}
                  onChoose={(renewal) => renewal && productBulk('renewal')(product, { renewal: renewal as ShoppingRenewal })}
                />
              ),
              stockThreshold: (
                <EditableNumber
                  value={product.stockThreshold ?? null}
                  label={cellLabelOf('stockThreshold', product, 'Seuil de stock')}
                  decimals={3}
                  min={0}
                  schema={shoppingProductSchema.shape.stockThreshold}
                  readOnly={product.archived}
                  onSave={(stockThreshold) => productBulk('stockThreshold')(product, { stockThreshold })}
                />
              ),
              stockTracked: (
                <StateButton
                  {...STOCK_TRACKED_STATES}
                  value={product.stockTracked}
                  label={cellLabelOf('stockTracked', product, 'Suivi en stock')}
                  readOnly={product.archived}
                  onChange={(stockTracked) => stockBulk('stockTracked')(product, { stockTracked })}
                />
              ),
              consumable: (
                <StateButton
                  {...CONSUMABLE_STATES}
                  value={product.consumable}
                  label={cellLabelOf('consumable', product, 'Consommable')}
                  readOnly={product.archived}
                  onChange={(consumable) => stockBulk('consumable')(product, { consumable })}
                />
              ),
              autoStock: (
                <StateButton
                  {...AUTO_STOCK_STATES}
                  value={product.autoStock}
                  label={cellLabelOf('autoStock', product, 'Ajouté au stock une fois acheté')}
                  readOnly={product.archived || !product.stockTracked}
                  onChange={(autoStock) => stockBulk('autoStock')(product, (target) => (target.stockTracked ? { autoStock } : {}))}
                />
              ),
              stockLocation: (
                <EditableSelect
                  value={product.stockLocationId ?? null}
                  label={cellLabelOf('stockLocation', product, 'Emplacement en stock')}
                  nullable
                  readOnly={product.archived}
                  {...treeSelectProps(categoryOptions(locations ?? [], undefined, unarchivedOffered(locations ?? [], product.stockLocationId)))}
                  onSave={(stockLocationId) => stockBulk('stockLocation')(product, { stockLocationId })}
                />
              ),
            })}
            extra={{
              title: 'Dernier achat',
              render: (product: ShoppingProduct) =>
                product.lastPurchasedAt && (
                  <Text size="xs" c="dimmed" title={product.lastPrice !== null ? `${fmt.money(product.lastPrice)} l’unité` : undefined}>
                    {fmt.day(product.lastPurchasedAt)}
                    {product.lastPrice !== null && ` · ${fmt.money(product.lastPrice)}`}
                  </Text>
                ),
            }}
            actions={(product) => (
              <RowActions
                name={product.label}
                primary={!product.archived && { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'product', product }) }}
                items={[
                  archiveEntry({ archived: product.archived, type: 'Produit', label: product.label }, setArchived, product.id),
                  {
                    label: 'Supprimer',
                    icon: <TrashIcon aria-hidden />,
                    danger: true,
                    onClick: () => openDeleteProducts([product], () => mutations.deleteProduct.mutate({ id: product.id }, toastCallbacks('Produit supprimé.'))),
                  },
                ]}
              />
            )}
          />
        )}
      </Stack>
      {missing.length > 0 && (
        <Group gap="xs">
          <Text size="xs" c="dimmed">
            Cocher un produit comme acheté sur une liste le retire des manquants.
          </Text>
          <ActionButton priority="tertiary" icon={<SquareIcon aria-hidden />} onClick={() => mutations.setMissing.mutate({ ids: missing.map((product) => product.id), missing: false }, ON_ERROR)}>
            Tout décocher
          </ActionButton>
        </Group>
      )}
    </Stack>
  );
}
