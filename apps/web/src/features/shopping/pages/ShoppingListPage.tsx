import { DetailNotFound } from '../../../components/feedback/DetailNotFound';
import { SHOPPING_LISTS_PATH } from '../../../app/pages';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { countOf, plural } from '../../../lib/text';
import { ActionButton } from '../../../components/actions/ActionButton';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { Badge, Group, Text } from '@mantine/core';
import { ClipboardTextIcon, ShoppingCartIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { TaskRef } from '../../tasks/components/task-ui';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useShoppingLists, useShoppingMutations, type ShoppingItem } from '../api';
import { useShoppingOrders } from '../api/orders';
import { shoppingTotal } from '../lib/export';
import { ListActionsMenu } from '../components/ListActions';
import { SheetPicker } from '../../sheets/components/SheetPicker';
import { useSheetMutations } from '../../sheets/api';
import { openFormPanel } from '../../../components/panels/panels';
import { listClosed, listTasks, sheetsAddedMessage, shoppingProgress, STOCK_LACK_NOTE } from '../lib/shopping-format';
import { ShoppingDetail } from '../components/ShoppingDetail';
import { ShoppingItemsTable } from '../components/ShoppingItemsTable';
import { StoreMode } from '../components/StoreMode';
import { OrdersTable } from '../components/OrdersTable';
import { listSheets } from '../hooks/use-shopping-columns';
import * as fmt from '../../../lib/format';
import { removeItemsAction } from '../lib/remove-items';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { Comments } from '../../comments/components/Comments';
import { SubSection } from '../../../components/page/SubSection';

/**
 * Page of a shopping list: its items (grouped by category at first, as its view says), ticked as bought (their products
 * follow), products, sheets or other items added, each put in one of its orders and in a delivery of it, the estimated
 * total; its tasks; its orders (each with its store, its deliveries and the treasury entry paying it); copy, export,
 * store mode, closing, archive and deletion. Closed or archived, its items are read only; archived, nothing of it is
 * added to the stock, its orders are read only too.
 * @returns {JSX.Element} Page.
 */
export function ShoppingListPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: lists, isPending } = useShoppingLists();
  const { data: allOrders } = useShoppingOrders();
  const { context } = useTaskContext();
  const mutations = useShoppingMutations();
  const sheetMutations = useSheetMutations();
  const [storeMode, setStoreMode] = useState(false);
  const list = lists?.find((item) => item.id === id);

  if (isPending) {
    return <TableSkeleton rows={4} />;
  }
  if (!list) {
    return <DetailNotFound what="Cette liste" feminine backTo={SHOPPING_LISTS_PATH} backLabel="Listes d’achats" />;
  }

  const tasks = listTasks(list, context);
  // Closed (by hand or with its tasks) or archived: read only.
  const closed = listClosed(list, context) || list.archived;
  const orders = (allOrders ?? []).filter((order) => order.listId === list.id);
  const deliveries = orders.flatMap((order) => order.deliveries);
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
  const removeFromList = (rows: readonly ShoppingItem[], clear?: () => void): SelectionAction => {
    const noted = '(achat, prix, date de péremption, commande, livraison, fiches d’où il vient)';
    const risks =
      rows.length === 1
        ? rows[0].productId
          ? `« ${rows[0].label} » sera retiré de la liste, avec ce qui y est noté ${noted} ; il reste parmi les produits.`
          : `« ${rows[0].label} » n’est pas un produit : il sera supprimé définitivement.`
        : `${countOf(rows.length, 'élément')} ${plural(rows.length, 'sera retiré', 'seront retirés')} de la liste, avec ce qui y est noté ${noted} ; ceux qui ne sont pas des produits seront supprimés définitivement.`;
    return removeItemsAction(rows, { label: 'Retirer de la liste', risks, remove: (item) => mutations.deleteItem.mutateAsync({ id: item.id }) }, clear);
  };

  return (
    <ShoppingDetail
      back={{ to: SHOPPING_LISTS_PATH, label: 'Listes d’achats' }}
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
          <Text size="sm" c="dimmed">
            {bought} sur {required} {plural(bought, 'acheté')}
            {total > 0 && ` · ${fmt.money(spent)} sur ${fmt.money(total)} estimés`}
          </Text>
        </Group>
      }
    >

      <ShoppingItemsTable
        items={list.items}
        target={{ listId: list.id }}
        tableKey="shopping-list"
        title={list.label}
        readOnly={closed}
        archived={list.archived}
        deliveries={deliveries}
        orders={orders}
        removeAction={removeFromList}
        empty="La liste est vide : ajoutez des produits ou d’autres éléments."
        addMenu={[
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
        actions={(grouping) => (
          <>
            <ActionButton priority="secondary" icon={<ShoppingCartIcon aria-hidden />} disabled={list.items.length === 0 || list.archived} onClick={() => setStoreMode(true)}>
              Mode collecte
            </ActionButton>
            <ListActionsMenu list={list} grouping={grouping} onDeleted={() => navigate(SHOPPING_LISTS_PATH)} header />
          </>
        )}
      />
      {total > 0 && (
        <Group justify="flex-end">
          <Text size="sm" fw={600}>
            Total estimé : {fmt.money(total)}
          </Text>
        </Group>
      )}
      <SubSection title="Commandes" gap="sm">
        <OrdersTable listId={list.id} readOnly={list.archived} />
      </SubSection>
      <Comments target="SHOPPING_LIST" id={list.id} readOnly={list.archived} />
      {storeMode && <StoreMode list={list} deliveries={deliveries} onClose={() => setStoreMode(false)} />}
    </ShoppingDetail>
  );
}
