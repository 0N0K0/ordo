import { sourcesFilter } from '../../lists/lib/list-sources';
import { useMemo } from 'react';
import { SHOPPING_LIST_PAYMENT_LABELS, type ShoppingListPayment, SHOPPING_RENEWAL_LABELS, type ShoppingRenewal } from '@ordo/shared';
import { ShoppingCartIcon } from '@phosphor-icons/react';
import { booleanColumn } from '../../../components/data-table/table/boolean-column';
import { stateColumn, type ColumnState } from '../../../components/data-table/table/state-column';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';
import { BADGE_COLUMN, multiValues, WARNING_YES_NEUTRAL_NO_ICONS, withArchived, type DataColumn, type YesNoStates } from '../../../components/data-table/table/data-table';
import { categoryOptions, categoryPaths } from '../../../components/tree/category-tree';
import { itemChoices } from '../../../components/items/item-look';
import { parisDay } from '../../../lib/dates';
import * as fmt from '../../../lib/format';
import { plural } from '../../../lib/text';
import { useCommentCounts } from '../../comments/api';
import { commentColumn } from '../../comments/components/comment-column';
import { useProductStock, useStockLocations } from '../../stock/api';
import { type TaskContext, taskNumbered, useTaskContext } from '../../tasks/hooks/use-task-context';
import { useShoppingData, type ShoppingCategory, type ShoppingList, type ShoppingOrder, type ShoppingProduct, type ShoppingStore } from '../api';
import type { ShoppingDelivery } from '../api/orders';
import { paidAmountColumn } from '../lib/order-format';
import { deliveryLabel } from '../lib/delivery-format';
import { shoppingTotal } from '../lib/export';
import { consumableColumn, quantityColumn } from '../lib/product-columns';
import { itemColumns, optionalColumn } from '../lib/shopping-columns';
import { leftToBuy, shoppingListClosed, shoppingListTasks, shoppingProgress } from '../lib/shopping-format';
import { usePeople } from './use-people';

type ShoppingItem = ShoppingList['items'][number];


/** States of « Manque » of a product, in its column and on its state buttons: a blue cart (to buy), an empty one. */
export const MISSING_STATES: YesNoStates = {
  labels: { yes: 'Manque', no: 'Pourvu' },
  icons: { yes: { icon: ShoppingCartIcon, tone: 'info', badge: true }, no: 'empty' },
  toggleLabels: { yes: 'Marquer comme manquant (sur la prochaine liste des produits en manque)', no: 'Marquer comme pourvu' },
};

/** How a product is renewed, in its column and its cell: regularly in blue, occasional in gray. */
export const RENEWAL_STATES: ColumnState<ShoppingRenewal>[] = [
  { id: 'REGULAR', label: SHOPPING_RENEWAL_LABELS.REGULAR, color: FEEDBACK_COLORS.info },
  { id: 'OCCASIONAL', label: SHOPPING_RENEWAL_LABELS.OCCASIONAL, color: 'gray' },
];

/** States of a shopping list: open blue (under way), closed gray. */
const LIST_STATES: ColumnState<'OPEN' | 'CLOSED'>[] = [
  { id: 'OPEN', label: 'En cours', color: FEEDBACK_COLORS.info },
  { id: 'CLOSED', label: 'Clôturée', color: 'gray' },
];

/** Payment of a list (`payment`, read by the API: `shoppingListPayment`): paid green, partly paid orange, to pay gray. */
export const PAYMENT_STATES: ColumnState<ShoppingListPayment | 'NONE'>[] = [
  { id: 'PAID', label: SHOPPING_LIST_PAYMENT_LABELS.PAID, color: FEEDBACK_COLORS.success },
  { id: 'PARTIAL', label: SHOPPING_LIST_PAYMENT_LABELS.PARTIAL, color: FEEDBACK_COLORS.warning },
  { id: 'NONE', label: SHOPPING_LIST_PAYMENT_LABELS.NONE, color: 'gray' },
];

/**
 * Payment of a list as its state: paid, partly paid, or to pay.
 * @param {{ payment?: ShoppingListPayment | null }} list List.
 * @returns {ShoppingListPayment | 'NONE'} State.
 */
export const paymentOf = (list: { payment?: ShoppingListPayment | null }): ShoppingListPayment | 'NONE' => list.payment ?? 'NONE';

/** States of « Acheté » of an item of a list, on its state buttons. */
export const BOUGHT_STATES: YesNoStates = {
  labels: { yes: 'Acheté', no: 'À acheter' },
  toggleLabels: { yes: 'Marquer comme acheté', no: 'Marquer comme à acheter' },
};

/**
 * States of « Manquant » of an item of a delivery, in its column and on its state buttons: an orange triangle (its
 * delivery did not bring it: to buy again), a blue check (neutral: brought, or still expected).
 */
export const MISSING_FROM_DELIVERY_STATES: YesNoStates = {
  labels: { yes: 'Manquant', no: 'Pas manquant' },
  icons: WARNING_YES_NEUTRAL_NO_ICONS,
  toggleLabels: { yes: 'Marquer comme manquant (pas livré : à racheter)', no: 'Marquer comme pas manquant' },
};

/** States of « Suivi en stock » of a product, on its state buttons. */
export const STOCK_TRACKED_STATES: YesNoStates = {
  labels: { yes: 'Suivi en stock', no: 'Non suivi en stock' },
  toggleLabels: { yes: 'Suivre en stock', no: 'Ne plus suivre en stock' },
};

/** States of « Ajout auto au stock » of a product, on its state buttons. */
export const AUTO_STOCK_STATES: YesNoStates = {
  labels: { yes: 'Ajouté au stock une fois acheté', no: 'Pas ajouté au stock' },
  toggleLabels: { yes: 'Ajouter au stock une fois acheté', no: 'Ne plus ajouter au stock une fois acheté' },
};
/** What the columns of the lists need: the tasks, the categories and the stores. */
interface ListEnv {
  context: TaskContext | null;
  categories: ShoppingCategory[];
  stores: ShoppingStore[];
}

/**
 * Projects of the tasks of a list.
 * @param {ShoppingList} list List.
 * @param {TaskContext | null} context Task context.
 * @returns {string[]} Project ids.
 */
const projectsOf = (list: ShoppingList, context: TaskContext | null) => [...new Set(shoppingListTasks(list, context).flatMap((task) => (task.projectId ? [task.projectId] : [])))];

/**
 * Columns of the lists: shown, sorted, filtered, grouped, exported as on every table.
 * @param {ListEnv} env Tasks, categories and stores.
 * @returns {DataColumn<ShoppingList>[]} Columns.
 */
export function listColumns(env: ListEnv): DataColumn<ShoppingList>[] {
  const { context } = env;
  const categoryPath = categoryPaths(env.categories);
  const taskLabel = (id: string) => {
    const task = context?.taskById.get(id);
    return task ? (context?.taskLabel(task) ?? taskNumbered(task)) : '';
  };
  const projectNames = (list: ShoppingList) => projectsOf(list, context).map((id) => context?.projectLabel(id) ?? '');
  const categoryNames = (list: ShoppingList) => [...new Set(list.items.flatMap((item) => (item.categoryId ? [categoryPath.get(item.categoryId) ?? ''] : [])))];
  const storeNames = (list: ShoppingList) => [...new Set(list.items.flatMap((item) => (item.storeId ? [env.stores.find((store) => store.id === item.storeId)?.label ?? ''] : [])))];
  const listState = (list: ShoppingList) => (shoppingListClosed(list, context) ? 'CLOSED' : 'OPEN');
  return [
    { id: 'label', required: true, label: 'Liste d’achats', size: 260, locked: true, bulk: true, sortValue: (list) => list.label, text: (list) => list.label },
    {
      id: 'tasks',
      label: 'Tâches',
      size: 260,
      bulk: true,
      sortValue: (list) => list.taskIds.map(taskLabel).sort()[0] ?? null,
      text: (list) => list.taskIds.map(taskLabel).filter(Boolean).join(', '),
      filter: { kind: 'choices', value: (list) => list.taskIds, options: context ? context.taskOptions(context.tasks) : [] },
    },
    {
      id: 'project',
      label: 'Projet',
      size: 180,
      hiddenByDefault: true,
      sortValue: (list) =>
        projectsOf(list, context)
          .map((id) => context?.projectLabel(id) ?? '')
          .sort()[0] ?? null,
      ...multiValues(projectNames),
      filter: {
        kind: 'choices',
        value: (list) => projectsOf(list, context),
        options: context ? context.projectOptions(context.projects) : [],
      },
    },
    stateColumn({ id: 'state', required: true, label: 'État', size: 110, hiddenByDefault: true, states: LIST_STATES, value: listState }),
    {
      id: 'progress',
      label: 'Achats',
      size: 100,
      ...BADGE_COLUMN,
      groupable: false,
      sortValue: (list) => (shoppingProgress(list.items).total ? shoppingProgress(list.items).bought / shoppingProgress(list.items).total : null),
      text: (list) => `${shoppingProgress(list.items).bought} / ${shoppingProgress(list.items).total}`,
      filter: false,
    },
    {
      id: 'remaining',
      required: true,
      label: 'Restant',
      size: 90,
      numeric: true,
      hiddenByDefault: true,
      sortValue: (list) => leftToBuy(list.items).length,
      text: (list) => fmt.count(leftToBuy(list.items).length),
      filter: { kind: 'number', value: (list) => leftToBuy(list.items).length },
    },
    {
      id: 'itemCount',
      required: true,
      label: 'Produits',
      size: 90,
      numeric: true,
      hiddenByDefault: true,
      sortValue: (list) => list.items.length,
      text: (list) => fmt.count(list.items.length),
      filter: { kind: 'number', value: (list) => list.items.length },
    },
    {
      id: 'total',
      label: 'Total estimé',
      size: 120,
      numeric: true,
      sortValue: (list) => shoppingTotal(list.items) || null,
      text: (list) => fmt.money(shoppingTotal(list.items)),
      formatTotal: fmt.money,
    },
    {
      id: 'createdAt',
      required: true,
      label: 'Créée le',
      size: 110,
      sortValue: (list) => list.createdAt,
      text: (list) => fmt.day(list.createdAt),
      filter: { kind: 'date', value: (list) => parisDay(list.createdAt) },
    },
    {
      id: 'closedAt',
      label: 'Clôturée le',
      size: 110,
      hiddenByDefault: true,
      sortValue: (list) => list.closedAt || null,
      text: (list) => (list.closedAt ? fmt.day(list.closedAt) : ''),
      filter: { kind: 'date', value: (list) => (list.closedAt ? parisDay(list.closedAt) : null) },
    },
    stateColumn<ShoppingList, ShoppingListPayment | 'NONE'>({ id: 'payment', label: 'Paiement', size: 160, hiddenByDefault: true, groupable: true, states: PAYMENT_STATES, value: paymentOf }),
    // The entry paying its items in no order (those of its orders: in their table).
    paidAmountColumn<ShoppingList>({ hiddenByDefault: true }),
    {
      id: 'categories',
      label: 'Catégories',
      size: 180,
      hiddenByDefault: true,
      ...multiValues(categoryNames),
      filter: {
        kind: 'choices',
        value: (list) => [...new Set(list.items.flatMap((item) => (item.categoryId ? [item.categoryId] : [])))],
        options: withArchived(categoryOptions(env.categories), env.categories),
      },
    },
    {
      id: 'stores',
      label: 'Magasins',
      size: 180,
      hiddenByDefault: true,
      ...multiValues(storeNames),
      filter: {
        kind: 'choices',
        value: (list) => [...new Set(list.items.flatMap((item) => (item.storeId ? [item.storeId] : [])))],
        options: itemChoices(env.stores),
      },
    },
    {
      id: 'itemNames',
      label: 'Libellés des produits',
      size: 220,
      hiddenByDefault: true,
      groupable: false,
      ...multiValues((list) => list.items.map((item) => item.label)),
    },
  ];
}

/**
 * Columns of the table of the shopping lists, with the comments of the lists: on its page and in the settings (no list).
 * @param {readonly ShoppingList[] | undefined} lists Lists shown (their comments counted).
 * @returns {DataColumn<ShoppingList>[]} Columns.
 */
export function useShoppingListColumns(lists: readonly ShoppingList[] | undefined): DataColumn<ShoppingList>[] {
  const { data: shopping } = useShoppingData();
  const { context } = useTaskContext();
  const listComments = useCommentCounts(
    'SHOPPING_LIST',
    (lists ?? []).map((list) => list.id),
  );
  return useMemo(
    () => [...listColumns({ context, categories: shopping?.shoppingCategories ?? [], stores: shopping?.shoppingStores ?? [] }), commentColumn<ShoppingList>(listComments, (list) => list.id)],
    [context, shopping, listComments],
  );
}

/**
 * Lists the items of a list come from, each once (those deleted since left out: they cannot be taken out).
 * @param {ShoppingItem[]} items Items.
 * @returns {{ listId: string, label: string }[]} Lists.
 */
export const itemSourceLists = (items: readonly ShoppingItem[]) => [
  ...new Map(items.flatMap((item) => item.listSources.flatMap((source) => (source.listId ? [[source.listId, { listId: source.listId, label: source.label }] as const] : [])))).values(),
];

/**
 * « Quantité voulue » of the items of a list: the quantity typed (by hand), edited in place and in bulk, next to « À
 * acheter » (the quantity to buy, read: what is wanted in all, the needs of the lists added, less the stock).
 */
const WANTED_COLUMN: DataColumn<ShoppingItem> = {
  ...quantityColumn<ShoppingItem>({ size: 120 }),
  id: 'wanted',
  label: 'Quantité voulue',
  sortValue: (item) => item.wanted ?? null,
  text: (item) => fmt.quantity({ quantity: item.wanted }),
  filter: { kind: 'number', value: (item) => item.wanted ?? null },
};

/**
 * What was sent back of an item: « 2 kg renvoyés le 12 déc. 2026 » (« Tout renvoyé » without quantity), and its refund;
 * nothing when it was not.
 * @param {ShoppingItem} item Item.
 * @returns {string} Text.
 */
export function returnText(item: ShoppingItem): string {
  if (!item.returnedAt) return '';
  const what = item.returnedQuantity === null ? 'Tout renvoyé' : `${fmt.quantity({ quantity: item.returnedQuantity, unit: item.unit })} ${plural(item.returnedQuantity, 'renvoyé')}`;
  return `${what} le ${fmt.day(item.returnedAt)}${item.refundEntry ? ` · remboursé : ${item.refundEntry.label}` : ''}`;
}

/** Items shown by a table of items, with the deliveries and the orders they may be in. */
interface ItemsSource {
  items: readonly ShoppingItem[];
  deliveries: readonly ShoppingDelivery[];
  /** Orders of the list (none: the page of an order). Optional. */
  orders?: readonly ShoppingOrder[];
}

/**
 * Columns of the table of the items of a shopping list or of an order: on their pages, and in the settings (no items:
 * their orders, deliveries, lists and comments left out).
 * @param {ItemsSource | undefined} source Items, their deliveries and orders.
 * @returns {DataColumn<ShoppingItem>[]} Columns.
 */
export function useShoppingItemColumns(source: ItemsSource | undefined): DataColumn<ShoppingItem>[] {
  const { data } = useShoppingData();
  // Projects of the list, through its tasks: their contributors are the members offered.
  const people = usePeople();
  const inStock = useProductStock();
  const deliveries = source?.deliveries ?? [];
  const orders = source?.orders ?? [];
  const deliveryName = (id: string | null | undefined) => deliveryLabel(deliveries, id);
  const orderName = (id: string | null | undefined) => orders.find((order) => order.id === id)?.label ?? '';
  const productName = (id: string | null | undefined) => (id ? (data?.shoppingProducts.find((product) => product.id === id)?.label ?? '') : '');
  const returned = (source?.items ?? []).some((item) => item.returnedAt);
  const itemComments = useCommentCounts(
    'SHOPPING_ITEM',
    (source?.items ?? []).map((item) => item.id),
  );
  return itemColumns<ShoppingItem>(
    {
      categories: data?.shoppingCategories ?? [],
      stores: data?.shoppingStores ?? [],
      storages: data?.shoppingStorages ?? [],
      units: data?.shoppingUnits ?? [],
      members: people.members,
      relations: people.relations,
      archivedPeople: people.archived,
    },
    [
      optionalColumn<ShoppingItem>(),
      booleanColumn<ShoppingItem>({ id: 'bought', label: 'Acheté', size: 100, hiddenByDefault: true, states: BOUGHT_STATES, value: (item) => Boolean(item.purchasedAt) }),
      {
        id: 'inStock',
        label: 'En stock',
        size: 100,
        numeric: true,
        sortValue: (item) => (item.productId && inStock.has(item.productId) ? inStock.get(item.productId)! : null),
        text: (item) => (item.productId && inStock.has(item.productId) ? fmt.quantity({ quantity: inStock.get(item.productId) }) : ''),
        filter: { kind: 'number', value: (item) => (item.productId ? (inStock.get(item.productId) ?? null) : null) },
      },
      {
        id: 'order',
        label: 'Commande',
        size: 190,
        bulk: true,
        hiddenByDefault: orders.length === 0,
        sortValue: (item) => orderName(item.orderId) || null,
        text: (item) => orderName(item.orderId),
        filter: { kind: 'choice', value: (item) => item.orderId ?? null, options: orders.map((order) => ({ value: order.id, label: order.label })) },
        groupable: true,
      },
      {
        id: 'delivery',
        label: 'Livraison',
        size: 170,
        bulk: true,
        hiddenByDefault: deliveries.length === 0,
        sortValue: (item) => deliveryName(item.deliveryId) || null,
        text: (item) => deliveryName(item.deliveryId),
        filter: { kind: 'choice', value: (item) => item.deliveryId ?? null, options: deliveries.map((delivery) => ({ value: delivery.id, label: deliveryName(delivery.id) })) },
        groupable: true,
      },
      booleanColumn<ShoppingItem>({
        id: 'missingFromDelivery',
        label: 'Manquant',
        size: 100,
        hiddenByDefault: deliveries.length === 0,
        states: MISSING_FROM_DELIVERY_STATES,
        groupLabels: { yes: 'Manquants', no: 'Pas manquants' },
        // Only for an item of a delivery.
        value: (item) => (item.deliveryId ? item.missingFromDelivery : null),
      }),
      {
        id: 'replacement',
        label: 'Remplacé par',
        size: 180,
        hiddenByDefault: deliveries.length === 0,
        sortValue: (item) => productName(item.replacementId) || null,
        text: (item) => productName(item.replacementId),
        filter: { kind: 'choice', value: (item) => item.replacementId ?? null, options: (data?.shoppingProducts ?? []).map((product) => ({ value: product.id, label: product.label })) },
      },
      {
        id: 'returned',
        label: 'Retour',
        size: 200,
        hiddenByDefault: !returned,
        sortValue: (item) => item.returnedAt ?? null,
        text: returnText,
        filter: { kind: 'date', value: (item) => (item.returnedAt ? parisDay(item.returnedAt) : null) },
      },
      {
        id: 'lists',
        label: 'Listes',
        size: 180,
        sortValue: (item) => item.listSources.map((source) => source.label).join(', ') || null,
        text: (item) => item.listSources.map((source) => source.label).join(', '),
        filter: sourcesFilter(source?.items ?? [], (item) => item.listSources),
      },
      commentColumn<ShoppingItem>(
        itemComments,
        (item) => item.id,
        (item) => item.note,
      ),
    ],
    { items: true },
  ).flatMap((column) => (column.id === 'quantity' ? [{ ...column, label: 'À acheter', bulk: false }, WANTED_COLUMN] : [column]));
}

/**
 * Columns of the table of the products: on the page of the products, and in the settings.
 * @param {readonly ShoppingProduct[]} products Products shown (their comments counted).
 * @returns {DataColumn<ShoppingProduct>[]} Columns.
 */
export function useProductColumns(products: readonly ShoppingProduct[]): DataColumn<ShoppingProduct>[] {
  const { data } = useShoppingData();
  const people = usePeople();
  const { data: locations } = useStockLocations();
  const places = categoryPaths(locations ?? []);
  const categories = data?.shoppingCategories ?? [];
  const productComments = useCommentCounts(
    'SHOPPING_PRODUCT',
    products.map((product) => product.id),
  );
  return itemColumns<ShoppingProduct>(
    { categories, stores: data?.shoppingStores ?? [], storages: data?.shoppingStorages ?? [], units: data?.shoppingUnits ?? [], members: people.members, relations: people.relations, archivedPeople: people.archived },
    [
      commentColumn<ShoppingProduct>(
        productComments,
        (product) => product.id,
        (product) => product.note,
      ),
      {
        id: 'extra',
        label: 'Dernier achat',
        size: 120,
        sortValue: (product) => product.lastPurchasedAt ?? null,
        text: (product) => (product.lastPurchasedAt ? `${fmt.day(product.lastPurchasedAt)}${product.lastPrice !== null ? ` · ${fmt.money(product.lastPrice)}` : ''}` : ''),
        filter: { kind: 'date', value: (product) => (product.lastPurchasedAt ? parisDay(product.lastPurchasedAt) : null) },
      },
      stateColumn<ShoppingProduct, ShoppingRenewal>({ id: 'renewal', label: 'Renouvellement', size: 190, bulk: true, groupable: true, states: RENEWAL_STATES, value: (product) => product.renewal }),
      {
        id: 'stockThreshold',
        label: 'Seuil de stock',
        size: 120,
        numeric: true,
        hiddenByDefault: true,
        sortValue: (product) => product.stockThreshold ?? null,
        text: (product) => (product.stockThreshold === null ? '' : fmt.quantity({ quantity: product.stockThreshold, unit: product.unit })),
        filter: { kind: 'number', value: (product) => product.stockThreshold ?? null },
      },
      booleanColumn<ShoppingProduct>({ id: 'missing', label: 'Manque', size: 90, hiddenByDefault: true, states: MISSING_STATES, groupLabels: { yes: 'Manquants', no: 'Pourvus' }, value: (product) => product.missing }),
      booleanColumn<ShoppingProduct>({ id: 'stockTracked', label: 'Suivi en stock', size: 130, bulk: true, hiddenByDefault: true, groupable: true, states: STOCK_TRACKED_STATES, groupLabels: { yes: 'Suivis en stock', no: 'Non suivis en stock' }, value: (product) => product.stockTracked }),
      consumableColumn<ShoppingProduct>({ hiddenByDefault: true }),
      booleanColumn<ShoppingProduct>({ id: 'autoStock', label: 'Ajout auto au stock', size: 150, bulk: true, hiddenByDefault: true, groupable: true, states: AUTO_STOCK_STATES, groupLabels: { yes: 'Ajoutés automatiquement au stock', no: 'Non ajoutés automatiquement au stock' }, value: (product) => product.autoStock }),
      {
        id: 'stockLocation',
        label: 'Emplacement en stock',
        size: 170,
        bulk: true,
        hiddenByDefault: true,
        sortValue: (product) => (product.stockLocationId ? (places.get(product.stockLocationId) ?? '') : null),
        text: (product) => (product.stockLocationId ? (places.get(product.stockLocationId) ?? '') : ''),
        filter: {
          kind: 'choice',
          value: (product) => product.stockLocationId ?? null,
          options: withArchived(
            [...places].map(([value, label]) => ({ value, label })),
            locations ?? [],
          ),
        },
        groupable: true,
      },
    ],
  );
}
