import { Badge, Group, Stack, Text } from '@mantine/core';
import { byPosition, type ItemTarget, shoppingPurchaseSchema, SMALLEST_DECIMAL, DRAFT_SHOPPING_LIST_MESSAGE } from '@ordo/shared';
import { ArchiveIcon, ArrowCounterClockwiseIcon, ArrowUUpLeftIcon, CalendarPlusIcon, ClipboardTextIcon, EyeIcon, ListPlusIcon, PencilSimpleIcon, PencilSimpleLineIcon, PlusIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EditableNumber, EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { DataViewBar } from '../../../components/data-table/toolbar/DataViewBar';
import { conditionFilter, useDataView, type FirstTableView } from '../../../components/data-table/views/use-data-view';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ON_ERROR, onMutationError, toastCallbacks } from '../../../components/feedback/notify';
import { openFormPanel } from '../../../components/panels/panels';
import { unarchived } from '../../../lib/archive';
import * as fmt from '../../../lib/format';
import { StockPurchaseForm } from '../../stock/components/StockPurchaseForm';
import { useProductStock } from '../../stock/api';
import { useStockProposal } from '../../stock/hooks/use-stock-proposal';
import { useShoppingData, useShoppingMutations, type ShoppingItem, type ShoppingOrder } from '../api';
import { useOrderMutations, useReceptionMutations, type ShoppingDelivery } from '../api/orders';
import { BOUGHT_STATES, itemSourceLists, MISSING_FROM_DELIVERY_STATES, useShoppingItemColumns } from '../hooks/use-shopping-columns';
import { ListPicker } from '../../lists/components/ListPicker';
import { removalFrom, type ListRemoval } from '../../lists/lib/list-removal';
import { useListMutations } from '../../lists/api';
import { deliveryName } from '../lib/delivery-format';
import { regrouped } from '../lib/order-format';
import { blankInput, groupingOfColumn, listsAddedMessage, nothingToBuy, nothingToBuyHint, shoppingProgress, STOCK_LACK_NOTE, stockCovered, type ShoppingGrouping } from '../lib/shopping-format';
import { openShoppingForm } from './open-shopping-form';
import { ProductPicker } from './ProductPicker';
import { ReturnForm } from './ReturnForm';
import { ShoppingTable } from './ShoppingTable';

/** Views made the first time a table of items is shown, grouped by category: every item (opened first), what is left to buy. */
const ITEM_VIEWS: FirstTableView[] = [
  { label: 'Tout', config: { groupBy: 'category' } },
  { label: 'À acheter', config: { groupBy: 'category', filter: conditionFilter('bought', 'isFalse') } },
];

interface ShoppingItemsTableProps {
  /** Items shown (those of a list, or of an order). */
  items: readonly ShoppingItem[];
  /** Where products and items are added. */
  target: ItemTarget;
  /** For an order of a list, the items of the list out of it: their products offered, put in the order once added. Optional. Default = none. */
  elsewhere?: readonly ShoppingItem[];
  /** Key of its saved views. */
  tableKey: string;
  /** Name of the table (its exports) and of its rows (« Éléments de … »). */
  title: string;
  /** Nothing changed but bought (a closed list) or nothing at all (archived). */
  readOnly: boolean;
  /** Archived: nothing of it goes to the stock. */
  archived: boolean;
  /** A shopping list that is a draft: neither bought (its items not ticked nor put in the stock) nor ordered, the reason in their tooltips. Optional. Default = false. */
  draft?: boolean;
  /** Deliveries its items may come with (those of their orders). */
  deliveries: readonly ShoppingDelivery[];
  /** Orders its items may be in (a list: its orders), in their own column. Optional. Default = none (an order's page). */
  orders?: readonly ShoppingOrder[];
  /** Buttons of the bar after « Ajouter un produit ». Optional. */
  actions?: (grouping: ShoppingGrouping) => ReactNode;
  /** « Retirer » of some items (from the list, from the order), confirmed. */
  removeAction: (rows: readonly ShoppingItem[], clear?: () => void) => SelectionAction;
  /** Words of the empty table. */
  empty: string;
}

/**
 * Table of the items of a list or of an order, the same on both pages, with its bar: each field changed in place, ticked
 * as bought (their products follow; a product followed in stock is proposed for the stock), products, lists or other
 * items added (a list added to an order of a list goes on the list too, its lists taken out of the order only), the order and the delivery of each chosen in place (in bulk too), put in the stock, removed. Received item by
 * item: bought, its quantity received and the product received instead of its own (« Remplacé par ») changed in place;
 * in a delivery and not bought, « Manquant » (not brought: to buy again) a state button; sent back (« Renvoyer… », its
 * return changed, or its purchase restored: « Rétablir l’achat ») from its menu.
 * @param {ShoppingItemsTableProps} props Component props.
 * @returns {JSX.Element} Bar and table.
 */
export function ShoppingItemsTable({ items, target, elsewhere, tableKey, title, readOnly, archived, draft = false, deliveries, orders, actions, removeAction, empty }: ShoppingItemsTableProps) {
  const { data } = useShoppingData();
  const mutations = useShoppingMutations();
  const listMutations = useListMutations();
  const { updateOrder, updateDelivery } = useOrderMutations();
  const reception = useReceptionMutations();
  const inStock = useProductStock();
  const propose = useStockProposal();
  const sorted = [...items].sort(byPosition);
  const columns = useShoppingItemColumns({ items: sorted, deliveries, orders });
  const view = useDataView({ tableKey, getKey: (item) => item.id, columns, rows: sorted, title, first: ITEM_VIEWS, bulkColumns: [{ id: 'bought', label: 'Acheté' }] });
  const offered = unarchived(data?.shoppingProducts ?? []);
  const cellLabelOf = bulkCellLabels(view, (item: ShoppingItem) => item.label);
  /**
   * Saver of a cell putting items into a group (a delivery of their order, an order of the list) or out of any, alone or
   * with the bulk selection of its column: the groups they leave and the one they join saved with their items.
   * @param {string} column Column.
   * @param {readonly G[]} groups Groups.
   * @param {'deliveryId' | 'orderId'} key Field of an item naming its group.
   * @param {(group: G, itemIds: string[]) => void} save Saves the items of a group.
   * @returns {(item: ShoppingItem, groupId: string | null) => void} Saver.
   */
  const regroupSaver = <G extends { id: string }>(column: string, groups: readonly G[], key: 'deliveryId' | 'orderId', save: (group: G, itemIds: string[]) => void) => {
    const move = (moved: readonly ShoppingItem[], groupId: string | null) => regrouped(groups, (group) => items.filter((row) => row[key] === group.id), moved, groupId, save);
    return bulkSaver<ShoppingItem, string | null>(
      view,
      (item, groupId) => move([item], groupId),
      (moved, groupFor) => move(moved, groupFor(moved[0])),
    )(column);
  };
  const bulkDelivery = regroupSaver('delivery', deliveries, 'deliveryId', (delivery, itemIds) => updateDelivery.mutate({ id: delivery.id, input: { itemIds } }, ON_ERROR));
  const bulkOrder = regroupSaver('order', orders ?? [], 'orderId', (order, itemIds) => updateOrder.mutate({ id: order.id, input: { itemIds } }, ON_ERROR));
  /**
   * Opens the picker of the products.
   * @returns {void}
   */
  const pickProducts = () => openFormPanel('Ajouter des produits', (close) => <ProductPicker target={target} items={items} elsewhere={elsewhere} onDone={close} />);
  // Taken out of an order of a list, the share of a list goes back to the list; elsewhere it goes.
  const listRemoval: ListRemoval = !target.orderId
    ? removalFrom('la liste d’achats')
    : elsewhere
      ? { the: 'la commande', risk: (label) => `La part de « ${label} » quittera la commande : elle revient sur la liste d’achats, dans aucune commande.` }
      : removalFrom('la commande');
  /**
   * Opens the picker of the lists: added to the target, or taken out of it (those its items come from).
   * @returns {void}
   */
  const pickList = () =>
    openFormPanel('Ajouter une liste', (close) => (
      <ListPicker
        present={itemSourceLists(items)}
        onAdd={(listId, multiplier) => listMutations.addToShoppingList.mutateAsync({ target, listId, multiplier })}
        added={(result) => listsAddedMessage('Liste ajoutée', result)}
        note={STOCK_LACK_NOTE}
        onRemove={(listId) => listMutations.removeFromShoppingList.mutateAsync({ target, listId })}
        from={listRemoval}
        onDone={close}
      />
    ));

  return (
    // The bar and its table together: the bar stays stuck over the table only, not over what follows.
    <Stack gap="sm">
      <DataViewBar
        view={view}
        searchLabel="Rechercher un produit"
        manualText="Sans tri : l’ordre choisi à la main (glissez les éléments), sinon celui de la liste."
        actions={
          <Group gap="sm" ml="auto" wrap="wrap">
            {!readOnly && (
              <ActionButton
                priority="secondary"
                icon={<PlusIcon aria-hidden />}
                menu={[
                  { label: 'Depuis les produits…', icon: <ListPlusIcon aria-hidden />, disabled: offered.length === 0, onClick: pickProducts },
                  { label: 'Autre élément…', icon: <PencilSimpleLineIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'item', to: target }) },
                  { label: 'Depuis une liste…', icon: <ClipboardTextIcon aria-hidden />, onClick: pickList },
                ]}
              >
                Ajouter un produit
              </ActionButton>
            )}
            {actions?.(groupingOfColumn(view.groupColumn?.id) ?? 'category')}
          </Group>
        }
      />

      <ShoppingTable
        view={view}
        empty={<EmptyState icon={<ListPlusIcon aria-hidden />} message={empty} />}
        selectionLabel={(count) => selectedLabel(count, ['élément', 'éléments'], false)}
        selectionActions={(rows, clear) => [
          // Archived: nothing of it goes to the stock any more; an item sent back neither.
          ...(archived
            ? []
            : [
                {
                  label: 'Ajouter au stock…',
                  icon: <ArchiveIcon aria-hidden />,
                  // A draft is not bought.
                  disabled: draft || rows.every((row) => row.returnedAt),
                  hint: draft ? DRAFT_SHOPPING_LIST_MESSAGE : undefined,
                  onClick: () => openFormPanel('Ajouter au stock', (close) => <StockPurchaseForm items={rows.filter((row) => !row.returnedAt)} onDone={close} />),
                },
              ]),
          { ...removeAction(rows, clear), disabled: readOnly },
        ]}
        items={sorted}
        label={`Éléments de ${title}`}
        readOnly={readOnly}
        add={readOnly ? undefined : { label: 'Ajouter un autre élément', onCreate: (label, place) => mutations.addItem.mutateAsync({ target, input: blankInput(label, place) }), onPick: offered.length ? pickProducts : undefined }}
        onSave={(item, input) => mutations.updateItem.mutate({ id: item.id, input }, ON_ERROR)}
        extraCells={(item) => {
          // The deliveries of its order only.
          const own = deliveries.filter((delivery) => delivery.orderId === item.orderId);
          // Its purchase (the quantity received, the product received instead) changes once bought, until sent back.
          const purchaseLocked = archived || Boolean(item.returnedAt);
          return {
            // Bought: what was bought (received), changed in place.
            ...(item.purchasedAt && {
              quantity: (
                <EditableNumber
                  value={item.quantity ?? null}
                  label={cellLabelOf('quantity', item, 'Quantité achetée')}
                  min={SMALLEST_DECIMAL}
                  schema={shoppingPurchaseSchema.shape.quantity}
                  readOnly={purchaseLocked}
                  onSave={(quantity) => reception.updatePurchase.mutate({ id: item.id, input: { quantity } }, ON_ERROR)}
                />
              ),
            }),
            replacement: item.purchasedAt && (
              <EditableSelect
                value={item.replacementId ?? null}
                label={cellLabelOf('replacement', item, 'Remplacé par')}
                nullable
                placeholder="—"
                // Another product of its unit (the stock and what it claims are counted in it).
                data={unarchived(data?.shoppingProducts ?? [], item.replacementId)
                  .filter((product) => product.id !== item.productId && (product.unitId ?? null) === (item.unitId ?? null))
                  .map((product) => ({ value: product.id, label: product.label }))}
                readOnly={purchaseLocked}
                onSave={(replacementId) => reception.updatePurchase.mutate({ id: item.id, input: { replacementId } }, ON_ERROR)}
              />
            ),
            missingFromDelivery: item.deliveryId && (
              <StateButton
                {...MISSING_FROM_DELIVERY_STATES}
                value={item.missingFromDelivery}
                label={cellLabelOf('missingFromDelivery', item, 'Manquant')}
                // Bought (received): unticked first.
                readOnly={purchaseLocked || Boolean(item.purchasedAt)}
                hint={item.purchasedAt ? 'Décochez l’élément d’abord : il est acheté.' : undefined}
                loading={reception.setMissing.isPending && reception.setMissing.variables?.id === item.id}
                onChange={(missing) => reception.setMissing.mutate({ id: item.id, missing }, ON_ERROR)}
              />
            ),
            inStock: item.productId && inStock.has(item.productId) && (
              <Text span size="sm" c="dimmed" ff="monospace">
                {fmt.quantity({ quantity: inStock.get(item.productId) })}
              </Text>
            ),
            order: orders && orders.length > 0 && (
              <EditableSelect
                value={item.orderId ?? null}
                label={cellLabelOf('order', item, 'Commande')}
                nullable
                data={orders.map((order) => ({ value: order.id, label: order.label }))}
                // A draft is not ordered.
                readOnly={draft}
                onSave={(orderId) => bulkOrder(item, orderId)}
              />
            ),
            delivery: own.length > 0 && (
              <EditableSelect
                value={item.deliveryId ?? null}
                label={cellLabelOf('delivery', item, 'Livraison')}
                nullable
                data={own.map((delivery) => ({ value: delivery.id, label: deliveryName(delivery) }))}
                onSave={(deliveryId) => bulkDelivery(item, deliveryId)}
              />
            ),
          };
        }}
        done={(item) => Boolean(item.purchasedAt)}
        toggle={{
          id: 'bought',
          name: 'Acheté',
          value: (item) => Boolean(item.purchasedAt),
          states: BOUGHT_STATES,
          // A draft is not bought; nothing to buy: the stock has it all.
          locked: (item) => (draft ? DRAFT_SHOPPING_LIST_MESSAGE : nothingToBuyHint(item)),
          // Bought: the products followed in stock are proposed for the stock (unless they go there by themselves).
          onChange: (rows, purchased) => {
            const changed = rows.filter((item) => Boolean(item.purchasedAt) !== purchased && !nothingToBuy(item));
            Promise.all(changed.map((item) => mutations.setPurchased.mutateAsync({ id: item.id, purchased })))
              .then(() => purchased && changed.length > 0 && propose(changed))
              .catch(onMutationError);
          },
        }}
        muted={stockCovered}
        badge={(item) => {
          // A label of its own is never covered by a stock.
          const note = item.returnedAt ? 'renvoyé' : item.deliveryId && item.missingFromDelivery ? 'manquant' : !item.productId ? 'hors liste' : stockCovered(item) ? 'déjà en stock' : null;
          return (
            note && (
              <Badge size="xs" variant="outline" color="gray" style={{ flex: 'none' }}>
                {note}
              </Badge>
            )
          );
        }}
        summary={(rows) => {
          const { bought, total } = shoppingProgress(rows);
          return `${bought} / ${total}`;
        }}
        actions={(item) => (
          <RowActions
            name={item.label}
            primary={
              readOnly
                ? { label: 'Voir', icon: <EyeIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'item', to: target, item }, true) }
                : { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'item', to: target, item }) }
            }
            items={[
              !item.productId &&
                !readOnly && {
                  label: 'Ajouter aux produits',
                  icon: <ListPlusIcon aria-hidden />,
                  onClick: () => mutations.saveAsProduct.mutate({ id: item.id }, toastCallbacks('Ajouté aux produits.')),
                },
              item.perishable && {
                label: 'Ajouter avec une autre date',
                icon: <CalendarPlusIcon aria-hidden />,
                hint: 'Le même produit, acheté avec une autre date de péremption',
                disabled: readOnly,
                onClick: () => mutations.duplicateItem.mutate({ id: item.id }, toastCallbacks('Ligne ajoutée : indiquez sa date.')),
              },
              !archived && !item.returnedAt && { label: 'Ajouter au stock…', icon: <ArchiveIcon aria-hidden />, disabled: draft, hint: draft ? DRAFT_SHOPPING_LIST_MESSAGE : undefined, onClick: () => openFormPanel('Ajouter au stock', (close) => <StockPurchaseForm items={[item]} onDone={close} />) },
              // Bought: sent back to the store (it leaves the stock), its return changed or cancelled.
              item.purchasedAt &&
                !archived && {
                  label: item.returnedAt ? 'Modifier le retour' : 'Renvoyer…',
                  icon: <ArrowUUpLeftIcon aria-hidden />,
                  onClick: () => openFormPanel(item.returnedAt ? `Retour de « ${item.label} »` : `Renvoyer « ${item.label} »`, (close) => <ReturnForm item={item} onDone={close} />),
                },
              item.returnedAt &&
                !archived && {
                  label: 'Rétablir l’achat',
                  icon: <ArrowCounterClockwiseIcon aria-hidden />,
                  onClick: () =>
                    confirmDestructive({
                      title: 'Rétablir l’achat',
                      risks: `Le retour de « ${item.label} » sera effacé : ce qu’il avait sorti du stock y revient, sa quantité renvoyée et le lien à son remboursement sont oubliés (le mouvement de trésorerie reste).`,
                      confirmLabel: 'Rétablir l’achat',
                      confirmIcon: <ArrowCounterClockwiseIcon aria-hidden />,
                      run: () => reception.cancelReturn.mutateAsync({ id: item.id }),
                      done: 'Achat rétabli : le retour est effacé.',
                    }),
                },
              rowMenuEntry({ ...removeAction([item]), disabled: readOnly }),
            ]}
          />
        )}
      />
    </Stack>
  );
}
