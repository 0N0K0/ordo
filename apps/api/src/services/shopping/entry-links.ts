import { type ShoppingListPayment, shoppingListPayment, shoppingListProject, returnedInFull, shoppingShares, DRAFT_FORECAST_PAID_MESSAGE } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { clientError, orNotFound } from '../../graphql/errors';
import { assertNotArchived, findActive, refuseArchived } from '../core/archive';
import { refuseDrafts } from '../core/drafts';
import { fromDecimal } from '../core/decimal';
import { lockEntries } from '../treasury/treasury-locks';
import { appendShareLines } from '../treasury/treasury-shares';
import { lockHolderItems, refuseDraftShoppingList } from './holders';
import { itemsToBuy } from './list-stock';
import { ORDER_MOVED_MESSAGE, ORDER_NAME, orderName } from './orders';
import { peopleIds, withPeople } from './people';
import { LIST_PROJECTS, listProjectSources } from './list-projects';

// Links of the shopping to the treasury entries: the entry paying a shopping list (its items bought in no order: in a
// store) or an order (its items); the entry refunding a return is written by `purchases.ts`, the links moved by
// `entry-moves.ts`. An item counts for one payer only: its order when it is in one, else its list (an item bought in
// no order of a list paid never goes into an order: `assertNotPaidWithShoppingList`).

/** What a treasury entry pays: a shopping list (its items bought in no order) or an order (its items). */
export type Payer = { shoppingListId: string } | { orderId: string };

/** A payer read and checked, with what its link is written with. */
interface PayerRow {
  /** Holder of its items (its list, else the order), whose lock they are read under. */
  holderId: string;
  entryId: string | null;
  /** Name of the lines of split it adds: the name of the list, or of the order (`shoppingOrderLabel`). */
  label: string;
  /** Its project, which an entry without one takes: the one project of a list (`shoppingListProject`), the own one of an order. */
  projectId: string | null;
  /** Its items: those of the list bought in no order, or those of the order. */
  items: Prisma.ShoppingItemWhereInput;
  /** Message refusing to attach it again to its entry. */
  attached: string;
  /** Writes its link (null: none). */
  link: (entryId: string | null) => Promise<unknown>;
}

/**
 * Holder of the items of a payer (its list, or the holder of the order), whose lock its attachment takes first
 * (« Commande introuvable. »).
 * @param {Payer} payer List or order.
 * @returns {Promise<string>} Holder.
 */
async function holderOf(payer: Payer): Promise<string> {
  if ('shoppingListId' in payer) return payer.shoppingListId;
  return (await orNotFound(prisma.shoppingOrder.findUnique({ where: { id: payer.orderId }, select: { holderId: true } }), 'Commande')).holderId;
}

/**
 * Reads a payer that can be changed: a list not archived (« Liste introuvable. », « Élément archivé… »; closed, it can
 * still be paid), or an order not archived whose list is not archived (« Commande introuvable. »).
 * @param {Payer} payer List or order.
 * @returns {Promise<PayerRow>} Payer.
 */
async function payerOf(payer: Payer): Promise<PayerRow> {
  if ('shoppingListId' in payer) {
    const list = await findActive(prisma.shoppingList, payer.shoppingListId, 'Liste d’achats');
    const projects = await prisma.shoppingList.findUniqueOrThrow({ where: { id: list.id }, select: LIST_PROJECTS });
    return {
      holderId: list.id,
      entryId: list.entryId,
      label: list.label,
      projectId: shoppingListProject(listProjectSources(projects)),
      // Bought in the store: those bought, in no order.
      items: { shoppingListId: list.id, orderId: null, purchasedAt: { not: null } },
      attached: 'La liste d’achats est déjà rattachée à ce mouvement.',
      link: (entryId) => prisma.shoppingList.update({ where: { id: list.id }, data: { entryId } }),
    };
  }
  const order = await orNotFound(prisma.shoppingOrder.findUnique({ where: { id: payer.orderId }, select: { ...ORDER_NAME, id: true, shoppingListId: true, holderId: true, entryId: true, archivedAt: true, projectId: true } }), 'Commande');
  refuseArchived(order);
  await assertNotArchived('SHOPPING_LIST', order.shoppingListId);
  return {
    holderId: order.holderId,
    entryId: order.entryId,
    label: orderName(order),
    projectId: order.projectId,
    items: { orderId: order.id },
    attached: 'La commande est déjà rattachée à ce mouvement.',
    link: (entryId) => prisma.shoppingOrder.update({ where: { id: order.id }, data: { entryId } }),
  };
}

/** Message refusing to attach a list or an order already attached to another entry. */
export const ATTACHED_ELSEWHERE = 'Détachez d’abord du mouvement actuel.';

/**
 * Attaches a shopping list or an order to the treasury entry paying it, or detaches it. Attaching adds to the entry
 * one line of split by person its items are for (an item for several people split evenly), named after it
 * (`appendShareLines` of the treasury, in amounts; they may take its split past its amount, never refused): for a
 * list, its items bought in no order (those of an order count for the order); for an order, its items (not bought
 * yet: what they are to buy now). An entry without project takes the project of the list or the order (`appendShareLines`).
 * Refused when it is attached to another entry already (detached first), for a list that is a draft, or an order of
 * one (`DRAFT_SHOPPING_LIST_MESSAGE`), and with a forecast that is a draft (`DRAFT_FORECAST_PAID_MESSAGE`).
 * Detaching leaves the lines. In one transaction: the items of its holder locked first (`lockHolderItems`: an item put in
 * an order, or taken out of one, and another attachment of it wait), then the entry (`lockEntries`: a save of its split
 * at the same time waits, its lines read as saved), then the list or order read again (its link) and its items: the
 * order of the locks of every write of the shopping (the holder, then the entries).
 * @param {Payer} payer List or order.
 * @param {string | null} entryId Entry, or null to detach.
 * @returns {Promise<void>}
 */
export async function attachEntry(payer: Payer, entryId: string | null): Promise<void> {
  if (entryId === null) {
    await (await payerOf(payer)).link(null);
    return;
  }
  const holderId = await holderOf(payer);
  // A list that is a draft is not paid (the holder of an order of a list is that list).
  await refuseDraftShoppingList(holderId);
  await inTransaction(async () => {
    await lockHolderItems(prisma, holderId);
    await lockEntries([entryId]);
    // Nor with a forecast that is a draft, read under its lock.
    await refuseDrafts('TREASURY_ENTRY', [entryId], { message: DRAFT_FORECAST_PAID_MESSAGE });
    // Read under the locks: attached at the same time to another entry, the second one is refused.
    const found = await payerOf(payer);
    // An order moved to another list in between: its items are no longer under the lock taken.
    if (found.holderId !== holderId) throw clientError('CONFLICT', ORDER_MOVED_MESSAGE);
    if (found.entryId === entryId) throw clientError('BAD_USER_INPUT', found.attached);
    if (found.entryId !== null) throw clientError('BAD_USER_INPUT', ATTACHED_ELSEWHERE);
    const items = await prisma.shoppingItem.findMany({ where: found.items, include: withPeople });
    // Not bought yet (an order's): what it is to buy now (counted with the items of its holder).
    const toBuy = items.some((item) => !item.purchasedAt) ? await itemsToBuy([found.holderId]) : new Map<string, never>();
    const { members, relations } = shoppingShares(
      items.map((item) => ({ quantity: item.purchasedAt ? fromDecimal(item.quantity) : (toBuy.get(item.id)?.quantity ?? null), unitPrice: fromDecimal(item.unitPrice), ...peopleIds(item) })),
    );
    const shares = [...[...members].map(([memberId, cents]) => ({ memberId, relationId: null, cents })), ...[...relations].map(([relationId, cents]) => ({ memberId: null, relationId, cents }))];
    await appendShareLines(entryId, found.label, shares, found.projectId);
    await found.link(entryId);
  });
}

/** What tells whether the entry of a list or an order pays another list or order too (`entryShared`). */
export const ENTRY_SHARED = { entry: { select: { shoppingLists: { select: { id: true } }, shoppingOrders: { select: { id: true } } } } } as const;

/**
 * Whether the treasury entry of a list or an order pays another list or order too: its amount is then never counted
 * as theirs; false without entry. The list or order is one of those its entry pays: shared when it pays more than one.
 * @param {{ entry: { shoppingLists: { id: string }[], shoppingOrders: { id: string }[] } | null }} payer List or order, read with `ENTRY_SHARED`.
 * @returns {boolean} Shared.
 */
export const entryShared = (payer: { entry: { shoppingLists: { id: string }[]; shoppingOrders: { id: string }[] } | null }): boolean =>
  payer.entry !== null && payer.entry.shoppingLists.length + payer.entry.shoppingOrders.length > 1;

/**
 * How much of some shopping lists is paid (`shoppingListPayment` of `@ordo/shared`, the one rule): their items read with
 * what they are to buy now (0: nothing to pay), the lists and orders attached to an entry.
 * @param {readonly string[]} shoppingListIds Shopping lists.
 * @returns {Promise<Map<string, ShoppingListPayment | null>>} Payment of each list.
 */
export async function shoppingListPayments(shoppingListIds: readonly string[]): Promise<Map<string, ShoppingListPayment | null>> {
  const ids = [...new Set(shoppingListIds)];
  const lists = await prisma.shoppingList.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      entryId: true,
      orders: { select: { id: true, entryId: true } },
      items: { select: { id: true, orderId: true, purchasedAt: true, optional: true, quantity: true, returnedAt: true, returnedQuantity: true } },
    },
  });
  const toBuy = await itemsToBuy(ids);
  return new Map(
    lists.map((list) => [
      list.id,
      shoppingListPayment(
        list.items.map((item) => ({
          orderId: item.orderId,
          bought: item.purchasedAt !== null,
          optional: item.optional,
          // Covered by the stock, 0 typed by hand, or nothing asked (0 to buy); none to buy is still to buy (one, without quantity).
          nothingToBuy: !item.purchasedAt && toBuy.get(item.id)?.quantity === 0,
          returnedInFull: returnedInFull({ returnedAt: item.returnedAt, returnedQuantity: fromDecimal(item.returnedQuantity), quantity: fromDecimal(item.quantity) }),
        })),
        { listPaid: list.entryId !== null, paidOrderIds: new Set(list.orders.flatMap((order) => (order.entryId ? [order.id] : []))) },
      ),
    ]),
  );
}
