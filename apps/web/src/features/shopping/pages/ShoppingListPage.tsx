import { DetailNotFound } from '../../../components/feedback/DetailNotFound';
import { PAGES, SHOPPING_LISTS_PATH } from '../../../app/pages';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';

import { unarchived } from '../../../lib/archive';
import { countOf, plural } from '../../../lib/text';
import { byPosition } from '@ordo/shared';
import { PageHeader } from '../../../components/page/PageHeader';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { Anchor, Badge, Group, Stack, Text } from '@mantine/core';

import {
  ArchiveIcon,
  BankIcon,
  CalendarPlusIcon,
  ListPlusIcon,
  PencilSimpleIcon,
  PencilSimpleLineIcon,
  ClipboardTextIcon,
  PlusIcon,
  ShoppingCartIcon,
  TruckIcon,
  EyeIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { DataViewBar } from '../../../components/data-table/toolbar/DataViewBar';
import { useDataView, type FirstTableView, conditionFilter } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { ON_ERROR, onMutationError, toastCallbacks } from '../../../components/feedback/notify';
import { TaskRef } from '../../tasks/components/task-ui';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useShoppingData, useShoppingLists, useShoppingMutations, type ShoppingList } from '../api';
import { shoppingTotal } from '../lib/export';
import { openShoppingForm } from '../components/open-shopping-form';
import { ListActionsMenu } from '../components/ListActions';
import { SheetPicker } from '../../sheets/components/SheetPicker';
import { useSheetMutations } from '../../sheets/api';
import { openFormPanel } from '../../../components/panels/panels';
import { ProductPicker } from '../components/ProductPicker';
import { blankInput, groupingOfColumn, listClosed, listTasks, sheetsAddedMessage, shoppingProgress, STOCK_LACK_NOTE, stockCovered } from '../lib/shopping-format';
import { ShoppingPageSettings } from '../components/ShoppingSettings';
import { ShoppingTable } from '../components/ShoppingTable';
import { StoreMode } from '../components/StoreMode';
import { OrderPanel } from '../components/OrderPanel';
import { deliveryLabel } from '../lib/delivery-format';
import { BOUGHT_STATES, listSheets, useShoppingItemColumns } from '../hooks/use-shopping-columns';
import { StockPurchaseForm } from '../../stock/components/StockPurchaseForm';
import { useStockProposal } from '../../stock/hooks/use-stock-proposal';
import { useProductStock, useStockMutations } from '../../stock/api';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableSelect } from '../../../components/data-table/cells/EditableCells';
import * as fmt from '../../../lib/format';
import { deleteRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { Comments } from '../../comments/components/Comments';
import { DetailHeader } from '../../../components/page/DetailHeader';

type ShoppingItem = ShoppingList['items'][number];

/** Views made the first time a list is shown, grouped by category: every item (opened first), what is left to buy. */
const LIST_VIEWS: FirstTableView[] = [
  { label: 'Tout', config: { groupBy: 'category' } },
  { label: 'À acheter', config: { groupBy: 'category', filter: conditionFilter('bought', 'isFalse') } },
];

/**
 * Page of a shopping list: its items (grouped by category at first, as its view says), ticked as bought (their products
 * follow), products or other items added, the estimated total; its task and the treasury entry
 * paying it; copy, export, store mode, closing, archive and deletion. Closed or archived, it is read only; archived,
 * nothing of it is added to the stock.
 * @returns {JSX.Element} Page.
 */
export function ShoppingListPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: lists, isPending } = useShoppingLists();
  const { data } = useShoppingData();
  const { context } = useTaskContext();
  const mutations = useShoppingMutations();
  const [storeMode, setStoreMode] = useState(false);
  const list = lists?.find((item) => item.id === id);
  const sheetMutations = useSheetMutations();
  const stockMutations = useStockMutations();
  const inStock = useProductStock();
  const propose = useStockProposal();
  const deliveries = list?.deliveries ?? [];
  const deliveryName = (id: string | null | undefined) => deliveryLabel(deliveries, id);
  const columns = useShoppingItemColumns(list);
  const view = useDataView({
    tableKey: 'shopping-list',
    getKey: (item) => item.id,
    columns,
    rows: [...(list?.items ?? [])].sort(byPosition),
    title: list?.label ?? 'Liste d’achats',
    first: LIST_VIEWS,
    bulkColumns: [{ id: 'bought', label: 'Acheté' }],
  });

  /**
   * Puts items in a delivery (or out of any): the deliveries they leave and the one they join are saved.
   * @param {ShoppingItem[]} moved Items.
   * @param {string | null} deliveryId Delivery (none: out of any).
   * @returns {void}
   */
  const assignDelivery = (moved: ShoppingItem[], deliveryId: string | null) => {
    const ids = new Set(moved.map((item) => item.id));
    for (const delivery of deliveries) {
      const own = (list?.items ?? []).filter((item) => item.deliveryId === delivery.id).map((item) => item.id);
      const next = delivery.id === deliveryId ? [...new Set([...own, ...ids])] : own.filter((id) => !ids.has(id));
      if (next.length !== own.length || next.some((id) => !own.includes(id))) stockMutations.updateDelivery.mutate({ id: delivery.id, input: { itemIds: next } }, ON_ERROR);
    }
  };
  const cellLabelOf = bulkCellLabels(view, (item: ShoppingItem) => item.label);
  const bulkDelivery = bulkSaver<ShoppingItem, string | null>(
    view,
    (item, deliveryId) => assignDelivery([item], deliveryId),
    (moved, deliveryFor) => assignDelivery(moved, deliveryFor(moved[0])),
  )('delivery');

  if (isPending) {
    return <TableSkeleton rows={4} />;
  }
  if (!list) {
    return <DetailNotFound what="Cette liste" feminine backTo={SHOPPING_LISTS_PATH} backLabel="Listes d’achats" />;
  }

  const tasks = listTasks(list, context);
  // Closed (by hand or with its tasks) or archived: read only.
  const closed = listClosed(list, context) || list.archived;
  const offered = unarchived(data?.shoppingProducts ?? []);
  const total = shoppingTotal(list.items);
  const spent = shoppingTotal(list.items.filter((item) => item.purchasedAt));
  // Its required items (the optional ones apart).
  const { bought, total: required } = shoppingProgress(list.items);

  /**
   * « Retirer de la liste » of items, on one row or a selection, confirmed: what is noted on them is lost, an item out
   *  is deleted for good (a product stays there, to be added again).
   * @param {readonly ShoppingItem[]} rows Items.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const removeItemsAction = (rows: readonly ShoppingItem[], clear: () => void = () => {}): SelectionAction => {
    const one = rows.length === 1;
    const noted = '(achat, prix, date de péremption, livraison, fiches d’où il vient)';
    return deleteRowsAction(rows, {
      label: 'Retirer de la liste',
      title: one ? 'Retirer l’élément' : 'Retirer les éléments',
      risks: one
        ? rows[0].productId
          ? `« ${rows[0].label} » sera retiré de la liste, avec ce qui y est noté ${noted} ; il reste parmi les produits.`
          : `« ${rows[0].label} » n’est pas un produit : il sera supprimé définitivement.`
        : `${countOf(rows.length, 'élément')} ${plural(rows.length, 'sera retiré', 'seront retirés')} de la liste, avec ce qui y est noté ${noted} ; ceux qui ne sont pas des produits seront supprimés définitivement.`,
      remove: (item) => mutations.deleteItem.mutateAsync({ id: item.id }),
      done: `${countOf(rows.length, 'élément')} ${plural(rows.length, 'retiré')}.`,
      clear,
    });
  };

  return (
    <Stack gap="lg">
      <ShoppingPageSettings />
      <DetailHeader
        back={{ to: SHOPPING_LISTS_PATH, label: 'Listes d’achats' }}
        page={<PageHeader title={PAGES.shopping.label} />}
        title={list.label}
        badges={
          list.archived ? (
            <ArchivedBadge feminine />
          ) : (
            closed && (
              <Badge variant="light" color="gray">
                Clôturée
              </Badge>
            )
          )
        }
        subtitle={
          <Group gap="md">
            {tasks.map((task) => (
              <TaskRef key={task.id} task={task} blocked={context?.isBlocked(task)} />
            ))}
            {list.entry && (
              <Group gap={4} wrap="nowrap">
                <BankIcon aria-hidden size={14} />
                <Anchor component={Link} to={PAGES.treasury.path} size="sm">
                  {list.entry.label} · {fmt.money(list.entry.amount)} · {fmt.day(list.entry.date)}
                </Anchor>
              </Group>
            )}
            <Text size="sm" c="dimmed">
              {bought} sur {required} {plural(bought, 'acheté')}
              {total > 0 && ` · ${fmt.money(spent)} sur ${fmt.money(total)} estimés`}
            </Text>
          </Group>
        }
      />

      {/* The bar and its table together: the bar stays stuck over the table only, not over what follows. */}
      <Stack gap="sm">
        <DataViewBar
          view={view}
          searchLabel="Rechercher un produit"
          manualText="Sans tri : l’ordre choisi à la main (glissez les éléments), sinon celui de la liste."
          actions={
            <Group gap="sm" ml="auto" wrap="wrap">
              {!closed && (
                <ActionButton
                  priority="secondary"
                  icon={<PlusIcon aria-hidden />}
                  menu={[
                    {
                      label: 'Depuis les produits…',
                      icon: <ListPlusIcon aria-hidden />,
                      disabled: offered.length === 0,
                      onClick: () => openFormPanel('Ajouter des produits', (close) => <ProductPicker list={list} onDone={close} />),
                    },
                    { label: 'Autre élément…', icon: <PencilSimpleLineIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'item', listId: list.id }) },
                    {
                      label: 'Depuis une fiche…',
                      icon: <ClipboardTextIcon aria-hidden />,
                      onClick: () =>
                        openFormPanel('Ajouter une fiche', (close) => (
                          <SheetPicker
                            present={listSheets(list.items)}
                            onAdd={(sheetId, multiplier) => sheetMutations.addToShoppingList.mutateAsync({ listId: list.id, sheetId, multiplier })}
                            added={(result) => sheetsAddedMessage('Fiche ajoutée', result)}
                            note={STOCK_LACK_NOTE}
                            onRemove={(sheetId) => sheetMutations.removeFromShoppingList.mutateAsync({ listId: list.id, sheetId })}
                            onDone={close}
                          />
                        )),
                    },
                  ]}
                >
                  Ajouter un produit
                </ActionButton>
              )}
              <ActionButton priority="secondary" icon={<TruckIcon aria-hidden />} disabled={list.archived} onClick={() => openFormPanel('Commande à distance', () => <OrderPanel listId={list.id} />)}>
                {list.remote ? `Commande · ${countOf(list.deliveries.filter((delivery) => !delivery.receivedAt).length, 'livraison')} en cours` : 'Commande à distance'}
              </ActionButton>
              <ActionButton priority="secondary" icon={<ShoppingCartIcon aria-hidden />} disabled={list.items.length === 0 || list.archived} onClick={() => setStoreMode(true)}>
                Mode collecte
              </ActionButton>
              <ListActionsMenu list={list} grouping={groupingOfColumn(view.groupColumn?.id) ?? 'category'} onDeleted={() => navigate(SHOPPING_LISTS_PATH)} header />
            </Group>
          }
        />

        {list.items.length === 0 ? (
          <EmptyState icon={<ListPlusIcon aria-hidden />} message="La liste est vide : ajoutez des produits ou d’autres éléments." />
        ) : (
          <ShoppingTable
            view={view}
            selectionLabel={(count) => selectedLabel(count, ['élément', 'éléments'], false)}
            selectionActions={(rows, clear) => [
              // Archived: nothing of it goes to the stock any more.
              ...(list.archived ? [] : [{ label: 'Ajouter au stock…', icon: <ArchiveIcon aria-hidden />, onClick: () => openFormPanel('Ajouter au stock', (close) => <StockPurchaseForm items={rows} onDone={close} />) }]),
              { ...removeItemsAction(rows, clear), disabled: closed },
            ]}
            items={[...list.items].sort(byPosition)}
            label={`Éléments de ${list.label}`}
            readOnly={closed}
            add={
              closed
                ? undefined
                : {
                    label: 'Ajouter un autre élément',
                    onCreate: (label, place) => mutations.addItem.mutateAsync({ listId: list.id, input: blankInput(label, place) }),
                    onPick: offered.length ? () => openFormPanel('Ajouter des produits', (close) => <ProductPicker list={list} onDone={close} />) : undefined,
                  }
            }
            onSave={(item, input) => mutations.updateItem.mutate({ id: item.id, input }, ON_ERROR)}
            extraCells={(item) => ({
              inStock: item.productId && inStock.has(item.productId) && (
                <Text span size="sm" c="dimmed" ff="monospace">
                  {fmt.quantity({ quantity: inStock.get(item.productId) })}
                </Text>
              ),
              delivery: list.remote && (
                <EditableSelect
                  value={item.deliveryId ?? null}
                  label={cellLabelOf('delivery', item, 'Livraison')}
                  nullable
                  data={deliveries.map((delivery) => ({ value: delivery.id, label: deliveryName(delivery.id) }))}
                  onSave={(deliveryId) => bulkDelivery(item, deliveryId)}
                />
              ),
            })}
            done={(item) => Boolean(item.purchasedAt)}
            toggle={{
              id: 'bought',
              name: 'Acheté',
              value: (item) => Boolean(item.purchasedAt),
              states: BOUGHT_STATES,
              // Nothing to buy: the stock has it all.
              locked: (item) => (stockCovered(item) ? 'Déjà en stock' : null),
              // Bought: the products followed in stock are proposed for the stock (unless they go there by themselves).
              onChange: (items, purchased) => {
                const changed = items.filter((item) => Boolean(item.purchasedAt) !== purchased && !stockCovered(item));
                Promise.all(changed.map((item) => mutations.setPurchased.mutateAsync({ id: item.id, purchased })))
                  .then(() => purchased && changed.length > 0 && propose(changed))
                  .catch(onMutationError);
              },
            }}
            muted={stockCovered}
            badge={(item) => {
              // A label of its own is never covered by a stock.
              const note = !item.productId ? 'hors liste' : stockCovered(item) ? 'déjà en stock' : null;
              return (
                note && (
                  <Badge size="xs" variant="outline" color="gray" style={{ flex: 'none' }}>
                    {note}
                  </Badge>
                )
              );
            }}
            summary={(items) => {
              const { bought, total } = shoppingProgress(items);
              return `${bought} / ${total}`;
            }}
            actions={(item) => (
              <RowActions
                name={item.label}
                primary={
                  closed
                    ? { label: 'Voir', icon: <EyeIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'item', listId: list.id, item }, true) }
                    : { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openShoppingForm({ kind: 'item', listId: list.id, item }) }
                }
                items={[
                  !item.productId &&
                    !closed && {
                      label: 'Ajouter aux produits',
                      icon: <ListPlusIcon aria-hidden />,
                      onClick: () => mutations.saveAsProduct.mutate({ id: item.id }, toastCallbacks('Ajouté aux produits.')),
                    },
                  item.perishable && {
                    label: 'Ajouter avec une autre date',
                    icon: <CalendarPlusIcon aria-hidden />,
                    hint: 'Le même produit, acheté avec une autre date de péremption',
                    disabled: closed,
                    onClick: () => mutations.duplicateItem.mutate({ id: item.id }, toastCallbacks('Ligne ajoutée : indiquez sa date.')),
                  },
                  !list.archived && { label: 'Ajouter au stock…', icon: <ArchiveIcon aria-hidden />, onClick: () => openFormPanel('Ajouter au stock', (close) => <StockPurchaseForm items={[item]} onDone={close} />) },
                  rowMenuEntry({ ...removeItemsAction([item]), disabled: closed }),
                ]}
              />
            )}
          />
        )}
      </Stack>
      {total > 0 && (
        <Group justify="flex-end">
          <Text size="sm" fw={600}>
            Total estimé : {fmt.money(total)}
          </Text>
        </Group>
      )}
      <Comments target="SHOPPING_LIST" id={list.id} readOnly={list.archived} />
      {storeMode && <StoreMode list={list} onClose={() => setStoreMode(false)} />}
    </Stack>
  );
}
