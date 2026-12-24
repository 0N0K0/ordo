import { randomUUID } from 'node:crypto';
import {
  formatOptionalDay,
  ORDER_WITHOUT_LIST_ITEMS,
  orderItemPositionsSchema,
  parseOptionalDay,
  type ShoppingDeliveryInput,
  shoppingDeliverySchema,
  type ShoppingOrderInput,
  shoppingOrderLabel,
  shoppingOrderSchema,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { ShoppingDelivery, ShoppingOrder } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { assertNotArchived, findActive, refuseArchived } from '../core/archive';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { BY_POSITION_ONLY, nextPositionIn } from '../core/ordering';
import { lockRowsForShare } from '../core/locks';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { itemsToBuy } from './list-stock';
import { typedZero } from './list-parts';
import { assertNotBackToPaidShoppingList, assertNotOutOfPaidOrder, assertNotPaidWithShoppingList, lockedUnderHolder, lockHolderItems, ORDER_MOVED_MESSAGE, OUT_OF_DELIVERY, refuseDraftShoppingList } from './holders';
import { assertActiveRefs } from './refs';
import { assertShoppingProject, findOpenShoppingList, tasksClosed } from './shopping';
import { writePurchased } from './purchases';

// Orders: placed with a store, of some items of a shopping list or of items of their own (no list), paid by a treasury
// entry (`attachEntry` of `entry-links.ts`), brought by their deliveries. An order of a list follows it: read only while the list is archived; an order
// without list is archived on its own. The writes of the items of an order (and of its deliveries) take the lock of
// their holder first (`lockHolderItems`: its list, else the order), then read what they change.

/** What the name of an order is made of: its store, its number, its list, its day. */
export const ORDER_NAME = { number: true, date: true, store: { select: { label: true } }, shoppingList: { select: { label: true } } } as const;

/** An order with what its name is made of (`ORDER_NAME`). */
type NamedOrder = { number: string | null; date: Date; store: { label: string } | null; shoppingList: { label: string } | null };

/**
 * Name of an order (`shoppingOrderLabel`), from what `ORDER_NAME` reads.
 * @param {NamedOrder} order Order.
 * @returns {string} Name.
 */
export const orderName = (order: NamedOrder): string => shoppingOrderLabel({ store: order.store?.label, number: order.number, shoppingList: order.shoppingList?.label, date: order.date });

/** Message refusing to archive an order of a list on its own. */
export const ORDER_OF_LIST_ARCHIVED = 'Une commande d’une liste d’achats suit sa liste : archivez la liste d’achats.';

/**
 * Loads an order that can be changed: NOT_FOUND (« Commande introuvable. »), or BAD_USER_INPUT « Élément archivé… »
 * when it is archived, or its list.
 * @param {string} id Order.
 * @returns {Promise<ShoppingOrder>} Order.
 */
async function writableOrder(id: string): Promise<ShoppingOrder> {
  const order = await findActive(prisma.shoppingOrder, id, 'Commande');
  await assertNotArchived('SHOPPING_LIST', order.shoppingListId);
  return order;
}

/**
 * Refuses to archive an order of a list on its own (it follows its list; the database holds it too:
 * `ShoppingOrder_archived_without_list_check`).
 * @param {readonly string[]} ids Orders archived or restored.
 * @returns {Promise<void>}
 */
export async function assertOrdersArchivable(ids: readonly string[]): Promise<void> {
  if (ids.length && (await prisma.shoppingOrder.count({ where: { id: { in: [...ids] }, shoppingListId: { not: null } } }))) throw clientError('BAD_USER_INPUT', ORDER_OF_LIST_ARCHIVED);
}

/**
 * Loads an order that can be deleted: NOT_FOUND (« Commande introuvable. »), or « Élément archivé… » when its list is
 * archived; an archived order without list stays deletable (as every archived element).
 * @param {string} id Order.
 * @returns {Promise<ShoppingOrder>} Order.
 */
async function deletableOrder(id: string): Promise<ShoppingOrder> {
  const order = await findOrNotFound(prisma.shoppingOrder, id, 'Commande');
  await assertNotArchived('SHOPPING_LIST', order.shoppingListId);
  return order;
}

export { ORDER_MOVED_MESSAGE } from './holders';

/**
 * Runs a write of the items of an order (or of its deliveries) under the lock of their holder, the order read again
 * after it (deleted in between: « Commande introuvable. » ; moved to another list in between, its holder changed:
 * `ORDER_MOVED_MESSAGE`, nothing written under a lock that no longer holds its items).
 * @param {string} id Order.
 * @param {(order: ShoppingOrder) => Promise<T>} work Write.
 * @param {(id: string) => Promise<ShoppingOrder>} [check] Check of the order before the lock. Optional. Default = one that can be changed (`writableOrder`).
 * @returns {Promise<T>} What the write gives.
 */
async function underOrderLock<T>(id: string, work: (order: ShoppingOrder) => Promise<T>, check: (id: string) => Promise<ShoppingOrder> = writableOrder): Promise<T> {
  const { holderId } = await check(id);
  return inTransaction(async () => {
    // Deleted, an archived order may be (`deletableOrder`); the other writes, not.
    return work(await lockedUnderHolder(holderId, () => findOrNotFound(prisma.shoppingOrder, id, 'Commande'), ORDER_MOVED_MESSAGE, check !== writableOrder));
  });
}

/**
 * Checks the store of an order: one of the workspace (« Magasin introuvable. »), not newly archived.
 * @param {string | null} storeId Store chosen.
 * @param {string | null} [current] Store it has now (still valid when archived). Optional. Default = none.
 * @returns {Promise<void>}
 */
async function assertStore(storeId: string | null, current: string | null = null): Promise<void> {
  await assertExists(prisma.shoppingStore, storeId, 'Magasin', { field: 'storeId' });
  await assertActiveRefs({ storeId }, { storeId: current });
}

/**
 * Columns of an order.
 * @param {ReturnType<typeof shoppingOrderSchema.parse>} data Order.
 * @returns {object} Columns.
 */
const orderColumns = (data: ReturnType<typeof shoppingOrderSchema.parse>) => ({ storeId: data.storeId, date: parseOptionalDay(data.date), number: data.number, url: data.url, projectId: data.projectId });

/**
 * Items of its list an order orders (those it no longer orders leave it and their delivery; those taken from another
 * order of the list leave the delivery they were in; one bought in no order of a list paid refused: `PAID_WITH_LIST`;
 * while the list is paid, one bought leaving the order refused: `BOUGHT_IN_ORDER`; one bought leaving an order paid,
 * back to the list or into this one: `BOUGHT_IN_PAID_ORDER`). An order without list takes no item of a list: its items are
 * added one by one (`ORDER_WITHOUT_LIST_ITEMS`). In the transaction of the caller, under the lock of the holder taken
 * by it (`underOrderLock`), the items read after it; the database refuses an item of another list
 * (`ShoppingItem_orderId_holderId_workspaceId_fkey`).
 * @param {{ id: string, shoppingListId: string | null }} order Order.
 * @param {string[]} itemIds Items of its list.
 * @returns {Promise<void>}
 */
async function assignOrderItems(order: { id: string; shoppingListId: string | null }, itemIds: string[]): Promise<void> {
  const ids = [...new Set(itemIds)];
  if (!order.shoppingListId) {
    if (ids.length) throw fieldError('itemIds', ORDER_WITHOUT_LIST_ITEMS);
    return;
  }
  if (ids.length && (await prisma.shoppingItem.count({ where: { id: { in: ids }, shoppingListId: order.shoppingListId } })) !== ids.length) throw notFound('Élément');
  await assertNotPaidWithShoppingList(ids);
  await assertNotBackToPaidShoppingList({ orderId: order.id, id: { notIn: ids } });
  // Bought with a paid order: never out of it (back to the list, or into this one from another).
  await assertNotOutOfPaidOrder({ OR: [{ orderId: order.id, id: { notIn: ids } }, { id: { in: ids }, orderId: { not: order.id } }] });
  await prisma.shoppingItem.updateMany({ where: { orderId: order.id, id: { notIn: ids } }, data: { orderId: null, ...OUT_OF_DELIVERY } });
  await prisma.shoppingItem.updateMany({ where: { id: { in: ids }, OR: [{ orderId: null }, { orderId: { not: order.id } }] }, data: { orderId: order.id, ...OUT_OF_DELIVERY } });
}

/**
 * Places an order: of some items of a list (neither archived nor a draft, `DRAFT_SHOPPING_LIST_MESSAGE`; closed, its
 * items stay read only but can be ordered), or of items of its own (no list: added afterwards); in a project of its own when given, never taken from its list.
 * @param {string | null} shoppingListId Shopping list (none: an order of its own items).
 * @param {ShoppingOrderInput} input Order.
 * @returns {Promise<ShoppingOrder>} Order.
 */
export async function createOrder(shoppingListId: string | null, input: ShoppingOrderInput): Promise<ShoppingOrder> {
  const data = parseInput(shoppingOrderSchema, input);
  if (shoppingListId) await findOpenShoppingList(shoppingListId);
  await refuseDraftShoppingList(shoppingListId);
  await assertStore(data.storeId);
  // Its holder: its list, else itself (its id given here, so that the row holds it at once; no cuid generator on the
  // server without a new dependency: a UUID, as the other ids made by the API).
  const id = randomUUID();
  const holderId = shoppingListId ?? id;
  return inTransaction(async () => {
    await lockHolderItems(prisma, holderId);
    await assertShoppingProject(data.projectId);
    const order = await prisma.shoppingOrder.create({ data: { ...orderColumns(data), id, shoppingListId, holderId } });
    await assignOrderItems(order, data.itemIds);
    return order;
  });
}

/**
 * Changes some fields of an order (`undefined`: unchanged; null empties an optional one), checked as the whole order;
 * only the columns of the fields given written, the items of its list it orders when given.
 * @param {string} id Order.
 * @param {Partial<ShoppingOrderInput>} changes Fields given.
 * @returns {Promise<ShoppingOrder>} Order.
 */
export async function updateOrder(id: string, changes: Partial<ShoppingOrderInput>): Promise<ShoppingOrder> {
  const order = await writableOrder(id);
  // Its items are read and written only when given (no rule ties them to its other fields).
  const stored = { storeId: order.storeId, date: formatOptionalDay(order.date) ?? '', number: order.number, url: order.url, projectId: order.projectId, itemIds: [] };
  const { values } = checkedPatch(shoppingOrderSchema, stored, changes);
  if (patchGives(changes, ['storeId'])) await assertStore(values.storeId, order.storeId);
  return underOrderLock(id, async (locked) => {
    if (patchGives(changes, ['projectId'])) await assertShoppingProject(values.projectId, order.projectId);
    if (patchGives(changes, ['itemIds'])) await assignOrderItems(locked, values.itemIds);
    return prisma.shoppingOrder.update({ where: { id }, data: givenColumns(orderColumns(values), changes) });
  });
}

/**
 * Deletes an order with its deliveries and its own items, archived too (an order without list); the items of its list
 * stay on it, ordered no more (refused when one is bought and the list or the order is paid: `BOUGHT_IN_ORDER`, `BOUGHT_IN_PAID_ORDER`) (the treasury split it added stays). Under the lock of its holder.
 * @param {string} id Order.
 * @returns {Promise<void>}
 */
export async function deleteOrder(id: string): Promise<void> {
  await underOrderLock(id, async () => {
    // Bought with it, they cannot go back to a list paid by an entry.
    await assertNotBackToPaidShoppingList({ orderId: id, shoppingListId: { not: null } });
    await assertNotOutOfPaidOrder({ orderId: id });
    // The items of its list leave it first: its key would take them with it (`ShoppingItem_orderId_holderId_workspaceId_fkey`).
    await prisma.shoppingItem.updateMany({ where: { orderId: id, shoppingListId: { not: null } }, data: { orderId: null, ...OUT_OF_DELIVERY } });
    await prisma.shoppingOrder.deleteMany({ where: { id } });
  }, deletableOrder);
}

// List of an order -----------------------------------------------------------------------------------------------

/** Message refusing to attach an order to a closed list. */
export const TARGET_LIST_CLOSED_MESSAGE = 'Liste d’achats clôturée : rouvrez-la pour y rattacher une commande.';

/** Message refusing to take an order out of a closed list (moved to another one, or detached). */
export const SOURCE_LIST_CLOSED_MESSAGE = 'Liste d’achats clôturée : rouvrez-la pour en retirer une commande.';

/**
 * Whether a shopping list is closed: by hand, or with its tasks (all of them closed).
 * @param {string} shoppingListId List.
 * @returns {Promise<boolean>} Closed.
 */
async function listClosed(shoppingListId: string): Promise<boolean> {
  const list = await prisma.shoppingList.findUnique({ where: { id: shoppingListId }, select: { closedAt: true, tasks: { select: { task: { select: { closedAt: true } } } } } });
  return Boolean(list && (list.closedAt || tasksClosed(list.tasks.map((link) => link.task))));
}

/**
 * Checks the list an order is attached to, in the transaction of the change, its row locked first (`lockRowsForShare`:
 * archived or closed by hand meanwhile, that waits for the change, or the change sees it): one of the workspace
 * (« Liste d’achats introuvable. », under `shoppingListId`), not archived (« Liste d’achats : Élément archivé… », under
 * it), not a draft (`DRAFT_SHOPPING_LIST_MESSAGE`, under it), not closed by hand or with its tasks
 * (`TARGET_LIST_CLOSED_MESSAGE`).
 * @param {string} shoppingListId List.
 * @returns {Promise<void>}
 */
async function assertTargetList(shoppingListId: string): Promise<void> {
  await lockRowsForShare(prisma, 'ShoppingList', [shoppingListId]);
  const list = await orNotFound(prisma.shoppingList.findUnique({ where: { id: shoppingListId }, select: { archivedAt: true } }), 'Liste d’achats', 'shoppingListId');
  refuseArchived(list, 'shoppingListId', 'Liste d’achats');
  await refuseDraftShoppingList(shoppingListId, 'shoppingListId');
  if (await listClosed(shoppingListId)) throw fieldError('shoppingListId', TARGET_LIST_CLOSED_MESSAGE);
}

/** Position of an item of an order, to give back when a change of its list is undone. */
export interface ItemPosition {
  id: string;
  position: number;
}

/** What a change of the list of an order did: the order, and the positions its items had before (for an undo). */
export interface OrderListChange {
  order: ShoppingOrder;
  positions: ItemPosition[];
}

/**
 * Attaches an order to a shopping list, moves it to another one, or detaches it from its list (`shoppingListId`
 * null): it and its items change holder together (`holderId`: the list, else the order itself), its items becoming
 * items of the new list (or its own ones), each kept as it is (bought, received, its delivery, its sources, its
 * comments), after the items there; an item of the same product already on the list keeps its own line. Its project,
 * its entry and its deliveries stay; what its items not bought yet are to buy is computed again with their new holder
 * (the stock they share, `itemsToBuy`). Refused for an archived order, an order of an archived list (« Élément
 * archivé… »), an order of a closed list (`SOURCE_LIST_CLOSED_MESSAGE`: its items are read only there), an archived or
 * closed list (`assertTargetList`). In one transaction, under the locks of both holders taken in the order of their ids
 * (no deadlock with another change of list), every check made after them, on the order read again: moved by another
 * change in the meantime, refused (`ORDER_MOVED_MESSAGE`). The database keys tie an item to its order by their holder:
 * the items leave the order first (on the new list, or still on their old one when the order leaves its list), the
 * order changes holder, then they come back into it with their delivery, after the items there, or at the positions
 * given (an undo: those they had, `positions` of the change undone; checked: whole numbers from 0, each once, items of
 * the order only; one taken there since by another item: all after the items there).
 * @param {string} id Order.
 * @param {string | null} shoppingListId List it goes to (none: an order of its own items).
 * @param {readonly ItemPosition[]} [positions] Positions its items go back to (an undo). Optional. Default = after the items there.
 * @returns {Promise<OrderListChange>} Order, and the positions its items had before.
 */
export async function setOrderList(id: string, shoppingListId: string | null, positions: readonly ItemPosition[] = []): Promise<OrderListChange> {
  const places = parseInput(orderItemPositionsSchema, positions);
  const before = await findOrNotFound(prisma.shoppingOrder, id, 'Commande');
  const holderId = shoppingListId ?? id;
  return inTransaction(async () => {
    for (const holder of [...new Set([before.holderId, holderId])].sort()) await lockHolderItems(prisma, holder);
    // Its list and itself locked before they are checked: archived or closed by hand meanwhile, one waits for the other.
    await lockRowsForShare(prisma, 'ShoppingList', [before.shoppingListId]);
    await lockRowsForShare(prisma, 'ShoppingOrder', [id]);
    const order = await writableOrder(id);
    if (order.holderId !== before.holderId) throw clientError('CONFLICT', ORDER_MOVED_MESSAGE);
    if (order.shoppingListId === shoppingListId) return { order, positions: [] };
    if (order.shoppingListId && (await listClosed(order.shoppingListId))) throw clientError('BAD_USER_INPUT', SOURCE_LIST_CLOSED_MESSAGE);
    if (shoppingListId) await assertTargetList(shoppingListId);
    const items = await prisma.shoppingItem.findMany({ where: { orderId: id }, select: { id: true, deliveryId: true, position: true }, orderBy: BY_POSITION_ONLY });
    const own = new Set(items.map((item) => item.id));
    if (places.some((item) => !own.has(item.id))) throw notFound('Élément', 'positions');
    // Out of the order, on the list they go to (or still on theirs when the order leaves its list).
    const through = shoppingListId ?? order.shoppingListId;
    if (items.length) await prisma.shoppingItem.updateMany({ where: { orderId: id }, data: { orderId: null, deliveryId: null, shoppingListId: through, holderId: through! } });
    const moved = await prisma.shoppingOrder.update({ where: { id }, data: { shoppingListId, holderId } });
    // Places given back (an undo) when none is taken there since; else after the items there.
    const taken = await prisma.shoppingItem.count({ where: { holderId, id: { notIn: [...own] }, position: { in: places.map((item) => item.position) } } });
    const given = new Map(taken ? [] : places.map((item) => [item.id, item.position]));
    const start = await nextPositionIn('shoppingItem', { holderId, id: { notIn: [...own] } });
    for (const [index, item] of items.entries()) {
      const position = given.get(item.id) ?? start + index;
      await prisma.shoppingItem.update({ where: { id: item.id }, data: { shoppingListId, holderId, orderId: id, deliveryId: item.deliveryId, position } });
    }
    return { order: moved, positions: items.map((item) => ({ id: item.id, position: item.position })) };
  });
}

// Deliveries -----------------------------------------------------------------------------------------------------

/**
 * Columns of a delivery.
 * @param {ReturnType<typeof shoppingDeliverySchema.parse>} data Delivery.
 * @returns {object} Columns.
 */
const deliveryColumns = (data: ReturnType<typeof shoppingDeliverySchema.parse>) => ({
  label: data.label,
  trackingUrl: data.trackingUrl,
  pickup: data.pickup,
  windowFrom: data.windowFrom ? new Date(data.windowFrom) : null,
  windowTo: data.windowTo ? new Date(data.windowTo) : null,
  address: data.address,
  lat: data.address ? data.lat : null,
  lon: data.address ? data.lon : null,
});

/**
 * Items of its order a delivery brings (those of other orders refused): each in one delivery at most, those it no
 * longer brings left without delivery. In the transaction of the caller, under the lock of the holder taken by it
 * (`underOrderLock`), the items read after it; the database refuses an item of another order
 * (`ShoppingItem_deliveryId_orderId_fkey`).
 * @param {string} orderId Order.
 * @param {string} deliveryId Delivery.
 * @param {string[]} itemIds Items.
 * @returns {Promise<void>}
 */
async function assignDeliveryItems(orderId: string, deliveryId: string, itemIds: string[]): Promise<void> {
  const ids = [...new Set(itemIds)];
  if (ids.length && (await prisma.shoppingItem.count({ where: { id: { in: ids }, orderId } })) !== ids.length) throw notFound('Élément');
  await prisma.shoppingItem.updateMany({ where: { deliveryId, id: { notIn: ids } }, data: OUT_OF_DELIVERY });
  // Those coming from another delivery are no longer missing from it.
  await prisma.shoppingItem.updateMany({ where: { id: { in: ids }, OR: [{ deliveryId: null }, { deliveryId: { not: deliveryId } }] }, data: { deliveryId, missingFromDelivery: false } });
}

/**
 * Adds a delivery (a parcel or a pickup) to an order, last, with the items it brings.
 * @param {string} orderId Order.
 * @param {ShoppingDeliveryInput} input Delivery.
 * @returns {Promise<ShoppingDelivery>} Delivery.
 */
export async function createDelivery(orderId: string, input: ShoppingDeliveryInput): Promise<ShoppingDelivery> {
  const data = parseInput(shoppingDeliverySchema, input);
  return underOrderLock(orderId, async () => {
    const position = await nextPositionIn('shoppingDelivery', { orderId });
    const delivery = await prisma.shoppingDelivery.create({ data: { ...deliveryColumns(data), orderId, position } });
    await assignDeliveryItems(orderId, delivery.id, data.itemIds);
    return delivery;
  });
}

/**
 * Changes some fields of a delivery (`undefined`: unchanged; null empties an optional one), checked as the whole
 * delivery; only the columns of the fields given written (its place with its address), the items it brings when given.
 * @param {string} id Delivery.
 * @param {Partial<ShoppingDeliveryInput>} changes Fields given.
 * @returns {Promise<ShoppingDelivery>} Delivery.
 */
export async function updateDelivery(id: string, changes: Partial<ShoppingDeliveryInput>): Promise<ShoppingDelivery> {
  const delivery = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
  const stored = {
    label: delivery.label,
    trackingUrl: delivery.trackingUrl,
    pickup: delivery.pickup,
    windowFrom: delivery.windowFrom?.toISOString() ?? null,
    windowTo: delivery.windowTo?.toISOString() ?? null,
    address: delivery.address,
    lat: delivery.lat,
    lon: delivery.lon,
    // Its items are read and written only when given (no rule ties them to its other fields).
    itemIds: [],
  };
  const { values } = checkedPatch(shoppingDeliverySchema, stored, changes);
  return underOrderLock(delivery.orderId, async () => {
    if (patchGives(changes, ['itemIds'])) await assignDeliveryItems(delivery.orderId, id, values.itemIds);
    return prisma.shoppingDelivery.update({ where: { id }, data: givenColumns(deliveryColumns(values), changes, [['address', 'lat', 'lon']]) });
  });
}

/**
 * Deletes a delivery (its items stay in the order, without delivery, none missing from it any more), under the lock
 * of the holder of its order.
 * @param {string} id Delivery.
 * @returns {Promise<void>}
 */
export async function deleteDelivery(id: string): Promise<void> {
  const delivery = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
  await underOrderLock(delivery.orderId, async () => {
    // Its items leave it first: « Manquant » goes with the delivery (`ShoppingItem_missing_check`).
    await prisma.shoppingItem.updateMany({ where: { deliveryId: id }, data: OUT_OF_DELIVERY });
    await deleteOrNotFound(prisma.shoppingDelivery.deleteMany({ where: { id } }), 'Livraison');
  });
}

/**
 * Marks a delivery received (or not): received, its items are ticked as bought (received as planned), but those
 * covered by the stock (nothing to buy), as the items ticked at once on the list, and those marked « Manquant ». Under
 * the lock of the items of its list (or of its order without list). Refused for an order of a list that is a draft
 * (`DRAFT_SHOPPING_LIST_MESSAGE`).
 * @param {string} id Delivery.
 * @param {boolean} received Received or not.
 * @returns {Promise<string[]>} Items ticked now (to propose adding them to the stock).
 */
export async function setDeliveryReceived(id: string, received: boolean): Promise<string[]> {
  const found = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
  const { holderId: holder, shoppingListId } = await writableOrder(found.orderId);
  // Received, its items are bought: refused for a list that is a draft.
  await refuseDraftShoppingList(shoppingListId);
  const now = new Date();
  return inTransaction(async () => {
    // Its order read again under the lock: moved to another list in between, refused.
    await lockedUnderHolder(holder, () => findOrNotFound(prisma.shoppingOrder, found.orderId, 'Commande'), ORDER_MOVED_MESSAGE);
    // Read under the lock: received once only.
    const delivery = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
    await prisma.shoppingDelivery.update({ where: { id }, data: { receivedAt: received ? (delivery.receivedAt ?? now) : null } });
    if (!received) return [];
    // Read again under the lock: those bought since left out, those covered by the stock, those with 0 typed by hand
    // and those missing too; each keeps what it is to buy.
    const items = await prisma.shoppingItem.findMany({ where: { deliveryId: id, purchasedAt: null, missingFromDelivery: false } });
    const toBuy = await itemsToBuy([holder]);
    const brought = items.filter((item) => !toBuy.get(item.id)?.covered && !typedZero(item));
    // Each item bought, as when it is ticked.
    for (const item of brought) await writePurchased(item, { quantity: toBuy.get(item.id)?.quantity ?? null, stockTaken: toBuy.get(item.id)?.taken ?? null }, now);
    return brought.map((item) => item.id);
  });
}
