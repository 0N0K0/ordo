import { randomUUID } from 'node:crypto';
import {
  formatOptionalDay,
  fromCents,
  ORDER_WITHOUT_LIST_ITEMS,
  parseOptionalDay,
  type ShoppingDeliveryInput,
  shoppingDeliverySchema,
  type ShoppingOrderInput,
  shoppingOrderLabel,
  shoppingOrderSchema,
  shoppingShares,
  SPLIT_OVER_AMOUNT,
  splitOverrun,
  TREASURY_LINES_MAX,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { ShoppingDelivery, ShoppingOrder } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { assertNotArchived, findActive, refuseArchived } from '../core/archive';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { nextPositionIn } from '../core/ordering';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { fullyRealizedDays, REALIZATIONS, splitPastOccurrences } from '../treasury/treasury';
import { lockEntries } from '../treasury/treasury-locks';
import { itemsToBuy } from './list-stock';
import { peopleIds, withPeople } from './people';
import { assertActiveRefs } from './refs';
import { lockListItems } from './sheet-parts';
import { findOpenList } from './shopping';
import { writePurchased } from './purchases';

// Orders: placed with a store, of some items of a shopping list or of items of their own (no list), paid by a treasury
// entry, brought by their deliveries. An order of a list follows it: read only while the list is archived; an order
// without list is archived on its own. The writes of the items of an order (and of its deliveries) take the lock of
// their holder first (`lockListItems`: its list, else the order), then read what they change.

/** What the name of an order is made of: its store, its number, its list, its day. */
export const ORDER_NAME = { number: true, date: true, store: { select: { label: true } }, list: { select: { label: true } } } as const;

/** An order with what its name is made of (`ORDER_NAME`). */
type NamedOrder = { number: string | null; date: Date; store: { label: string } | null; list: { label: string } | null };

/**
 * Name of an order (`shoppingOrderLabel`), from what `ORDER_NAME` reads.
 * @param {NamedOrder} order Order.
 * @returns {string} Name.
 */
export const orderName = (order: NamedOrder): string => shoppingOrderLabel({ store: order.store?.label, number: order.number, list: order.list?.label, date: order.date });

/** What tells whether the entry of an order pays another order too (`entryShared`). */
export const ENTRY_SHARED = { id: true, entry: { select: { shoppingOrders: { select: { id: true } } } } } as const;

/**
 * Whether the treasury entry of an order pays another order too (its key, `entryId`): its amount is then never counted as
 * the order's; false without entry.
 * @param {{ id: string, entry: { shoppingOrders: { id: string }[] } | null }} order Order, read with `ENTRY_SHARED`.
 * @returns {boolean} Shared.
 */
export const entryShared = (order: { id: string; entry: { shoppingOrders: { id: string }[] } | null }): boolean =>
  order.entry !== null && order.entry.shoppingOrders.some((other) => other.id !== order.id);

/** What an item that leaves its delivery is written with: no delivery, and so no longer missing from it. */
const OUT_OF_DELIVERY = { deliveryId: null, missingFromDelivery: false } as const;

/** Message refusing to archive an order of a list on its own. */
export const ORDER_OF_LIST_ARCHIVED = 'Une commande d’une liste suit sa liste : archivez la liste.';

/**
 * Loads an order that can be changed: NOT_FOUND (« Commande introuvable. »), or BAD_USER_INPUT « Élément archivé… »
 * when it is archived, or its list.
 * @param {string} id Order.
 * @returns {Promise<ShoppingOrder>} Order.
 */
async function writableOrder(id: string): Promise<ShoppingOrder> {
  const order = await findActive(prisma.shoppingOrder, id, 'Commande');
  await assertNotArchived('SHOPPING_LIST', order.listId);
  return order;
}

/**
 * Refuses to archive an order of a list on its own (it follows its list; the database holds it too:
 * `ShoppingOrder_archived_without_list_check`).
 * @param {readonly string[]} ids Orders archived or restored.
 * @returns {Promise<void>}
 */
export async function assertOrdersArchivable(ids: readonly string[]): Promise<void> {
  if (ids.length && (await prisma.shoppingOrder.count({ where: { id: { in: [...ids] }, listId: { not: null } } }))) throw clientError('BAD_USER_INPUT', ORDER_OF_LIST_ARCHIVED);
}

/**
 * Loads an order that can be deleted: NOT_FOUND (« Commande introuvable. »), or « Élément archivé… » when its list is
 * archived; an archived order without list stays deletable (as every archived element).
 * @param {string} id Order.
 * @returns {Promise<ShoppingOrder>} Order.
 */
async function deletableOrder(id: string): Promise<ShoppingOrder> {
  const order = await findOrNotFound(prisma.shoppingOrder, id, 'Commande');
  await assertNotArchived('SHOPPING_LIST', order.listId);
  return order;
}

/**
 * Runs a write of the items of an order (or of its deliveries) under the lock of their holder, the order read again
 * after it (deleted in between: « Commande introuvable. »).
 * @param {string} id Order.
 * @param {(order: ShoppingOrder) => Promise<T>} work Write.
 * @param {(id: string) => Promise<ShoppingOrder>} [check] Check of the order before the lock. Optional. Default = one that can be changed (`writableOrder`).
 * @returns {Promise<T>} What the write gives.
 */
async function underOrderLock<T>(id: string, work: (order: ShoppingOrder) => Promise<T>, check: (id: string) => Promise<ShoppingOrder> = writableOrder): Promise<T> {
  const { holderId } = await check(id);
  return inTransaction(async () => {
    await lockListItems(prisma, holderId);
    return work(await findOrNotFound(prisma.shoppingOrder, id, 'Commande'));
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
const orderColumns = (data: ReturnType<typeof shoppingOrderSchema.parse>) => ({ storeId: data.storeId, date: parseOptionalDay(data.date), number: data.number, url: data.url });

/**
 * Items of its list an order orders (those it no longer orders leave it and their delivery; those taken from another
 * order of the list leave the delivery they were in). An order without list takes no item of a list: its items are
 * added one by one (`ORDER_WITHOUT_LIST_ITEMS`). In the transaction of the caller, under the lock of the holder taken
 * by it (`underOrderLock`), the items read after it; the database refuses an item of another list
 * (`ShoppingItem_orderId_holderId_fkey`).
 * @param {{ id: string, listId: string | null }} order Order.
 * @param {string[]} itemIds Items of its list.
 * @returns {Promise<void>}
 */
async function assignOrderItems(order: { id: string; listId: string | null }, itemIds: string[]): Promise<void> {
  const ids = [...new Set(itemIds)];
  if (!order.listId) {
    if (ids.length) throw fieldError('itemIds', ORDER_WITHOUT_LIST_ITEMS);
    return;
  }
  if (ids.length && (await prisma.shoppingItem.count({ where: { id: { in: ids }, listId: order.listId } })) !== ids.length) throw notFound('Élément');
  await prisma.shoppingItem.updateMany({ where: { orderId: order.id, id: { notIn: ids } }, data: { orderId: null, ...OUT_OF_DELIVERY } });
  await prisma.shoppingItem.updateMany({ where: { id: { in: ids }, OR: [{ orderId: null }, { orderId: { not: order.id } }] }, data: { orderId: order.id, ...OUT_OF_DELIVERY } });
}

/**
 * Places an order: of some items of a list (not archived; closed, its items stay read only but can be ordered), or of
 * items of its own (no list: added afterwards).
 * @param {string | null} listId List (none: an order of its own items).
 * @param {ShoppingOrderInput} input Order.
 * @returns {Promise<ShoppingOrder>} Order.
 */
export async function createOrder(listId: string | null, input: ShoppingOrderInput): Promise<ShoppingOrder> {
  const data = parseInput(shoppingOrderSchema, input);
  if (listId) await findOpenList(listId);
  await assertStore(data.storeId);
  // Its holder: its list, else itself (its id given here, so that the row holds it at once; no cuid generator on the
  // server without a new dependency: a UUID, as the other ids made by the API).
  const id = randomUUID();
  const holderId = listId ?? id;
  return inTransaction(async () => {
    await lockListItems(prisma, holderId);
    const order = await prisma.shoppingOrder.create({ data: { ...orderColumns(data), id, listId, holderId } });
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
  const stored = { storeId: order.storeId, date: formatOptionalDay(order.date) ?? '', number: order.number, url: order.url, itemIds: [] };
  const { values } = checkedPatch(shoppingOrderSchema, stored, changes);
  if (patchGives(changes, ['storeId'])) await assertStore(values.storeId, order.storeId);
  return underOrderLock(id, async (locked) => {
    if (patchGives(changes, ['itemIds'])) await assignOrderItems(locked, values.itemIds);
    return prisma.shoppingOrder.update({ where: { id }, data: givenColumns(orderColumns(values), changes) });
  });
}

/**
 * Deletes an order with its deliveries and its own items, archived too (an order without list); the items of its list
 * stay on it, ordered no more (the treasury split it added stays). Under the lock of its holder.
 * @param {string} id Order.
 * @returns {Promise<void>}
 */
export async function deleteOrder(id: string): Promise<void> {
  await underOrderLock(id, async () => {
    // The items of its list leave it first: its key would take them with it (`ShoppingItem_orderId_holderId_fkey`).
    await prisma.shoppingItem.updateMany({ where: { orderId: id, listId: { not: null } }, data: { orderId: null, ...OUT_OF_DELIVERY } });
    await prisma.shoppingOrder.deleteMany({ where: { id } });
  }, deletableOrder);
}

/**
 * Attaches an order to the treasury entry paying it, or detaches it. Attaching adds to the entry one line of split
 * by person its items are for (an item for several people split evenly), named after the order (`shoppingOrderLabel`):
 * in amounts, or in percentages of the entry when the order costs more than it; refused when the new lines would take
 * its split past the amount of the entry (or the other amount of an occurrence « modifiée » of a repeated forecast
 * still to come), or further past it when it was already. Detaching leaves the lines.
 * @param {string} id Order.
 * @param {string | null} entryId Entry, or null to detach.
 * @returns {Promise<ShoppingOrder>} Order.
 */
export async function attachOrderEntry(id: string, entryId: string | null): Promise<ShoppingOrder> {
  if (entryId === null) {
    await writableOrder(id);
    return prisma.shoppingOrder.update({ where: { id }, data: { entryId: null } });
  }
  return inTransaction(() => attachLocked(id, entryId));
}

/**
 * Attaches an order to an entry (`attachOrderEntry`), in its transaction, the entry locked first (`lockEntries`: a save
 * of its split at the same time waits, its lines read as saved), then the order and its items read and checked.
 * @param {string} id Order.
 * @param {string} entryId Entry.
 * @returns {Promise<ShoppingOrder>} Order.
 */
async function attachLocked(id: string, entryId: string): Promise<ShoppingOrder> {
  await lockEntries([entryId]);
  const order = await orNotFound(
    prisma.shoppingOrder.findUnique({ where: { id }, include: { items: { include: withPeople }, list: { select: { label: true } }, store: { select: { label: true } } } }),
    'Commande',
  );
  refuseArchived(order);
  await assertNotArchived('SHOPPING_LIST', order.listId);
  if (order.entryId === entryId) throw clientError('BAD_USER_INPUT', 'La commande est déjà rattachée à ce mouvement.');
  await assertNotArchived('TREASURY_ENTRY', entryId);
  const entry = await orNotFound(
    prisma.treasuryEntry.findUnique({
      where: { id: entryId },
      select: {
        date: true,
        amount: true,
        status: true,
        recurrence: true,
        exceptions: true,
        lines: { select: { id: true, position: true, mode: true, value: true } },
        ...REALIZATIONS,
      },
    }),
    'Mouvement',
  );
  // Not bought yet: what it is to buy now (counted with the items of its holder: its list, or the order without list).
  const toBuy = await itemsToBuy([order.holderId]);
  const { members, relations, total } = shoppingShares(
    order.items.map((item) => ({
      quantity: item.purchasedAt ? fromDecimal(item.quantity) : (toBuy.get(item.id)?.quantity ?? null),
      unitPrice: fromDecimal(item.unitPrice),
      ...peopleIds(item),
    })),
  );
  const shares = [...[...members].map(([memberId, cents]) => ({ memberId, relationId: null, cents })), ...[...relations].map(([relationId, cents]) => ({ memberId: null, relationId, cents }))];
  if (entry.lines.length + shares.length > TREASURY_LINES_MAX) throw clientError('BAD_USER_INPUT', `Le mouvement aurait plus de ${TREASURY_LINES_MAX} lignes de répartition.`);
  const amount = decimalCents(entry.amount);
  const percent = total > Math.abs(amount);
  const start = Math.max(-1, ...entry.lines.map((line) => line.position)) + 1;
  const lines = shares.map((share) => ({
    mode: percent ? ('PERCENT' as const) : ('AMOUNT' as const),
    value: percent ? Math.round((share.cents / total) * 1_000_000) / 10_000 : (Math.sign(amount) || -1) * fromCents(share.cents),
  }));
  // Only what comes in is checked: a split stored past its amount takes lines that do not take it further.
  const stored = entry.lines.map((line) => ({ mode: line.mode, value: fromDecimal(line.value) }));
  const realized = fullyRealizedDays(entry);
  if (splitOverrun(fromDecimal(entry.amount), [...stored, ...lines]) > splitOverrun(fromDecimal(entry.amount), stored) || splitPastOccurrences([...stored, ...lines], entry, { realized, before: stored })) {
    throw clientError('BAD_USER_INPUT', SPLIT_OVER_AMOUNT);
  }
  const label = orderName(order);
  await prisma.$transaction([
    ...shares.map((share, index) =>
      prisma.treasuryEntryLine.create({
        data: { entryId, position: start + index, label, mode: lines[index].mode, value: toDecimal(lines[index].value), memberId: share.memberId, relationId: share.relationId },
      }),
    ),
    prisma.shoppingOrder.update({ where: { id }, data: { entryId } }),
  ]);
  return findOrNotFound(prisma.shoppingOrder, id, 'Commande');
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
 * the lock of the items of its list (or of its order without list).
 * @param {string} id Delivery.
 * @param {boolean} received Received or not.
 * @returns {Promise<string[]>} Items ticked now (to propose adding them to the stock).
 */
export async function setDeliveryReceived(id: string, received: boolean): Promise<string[]> {
  const found = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
  const { holderId: holder } = await writableOrder(found.orderId);
  const now = new Date();
  return inTransaction(async () => {
    await lockListItems(prisma, holder);
    // Read under the lock: received once only.
    const delivery = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
    await prisma.shoppingDelivery.update({ where: { id }, data: { receivedAt: received ? (delivery.receivedAt ?? now) : null } });
    if (!received) return [];
    // Read again under the lock: those bought since left out, those covered by the stock and those missing too; each
    // keeps what it is to buy.
    const items = await prisma.shoppingItem.findMany({ where: { deliveryId: id, purchasedAt: null, missingFromDelivery: false } });
    const toBuy = await itemsToBuy([holder]);
    const brought = items.filter((item) => !toBuy.get(item.id)?.covered);
    // Each item bought, as when it is ticked.
    for (const item of brought) await writePurchased(item, { quantity: toBuy.get(item.id)?.quantity ?? null }, now);
    return brought.map((item) => item.id);
  });
}
