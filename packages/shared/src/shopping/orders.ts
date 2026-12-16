import { z } from 'zod';
import { endAfter, optionalText } from '../core/rules';
import { clipText } from '../core/text';
import { dayText } from '../dates/format';
import { formatDay, parisParts } from '../dates/days';
import { daySchema } from '../dates/times';
import { quantitySchema, shoppingLinkSchema } from './shopping';

/** Largest number of items given at once to an order or a delivery. */
export const ORDER_ITEMS_MAX = 500;

/** Items of an order or of a delivery: 500 at most. */
const itemIdsSchema = z.array(z.string()).max(ORDER_ITEMS_MAX);

/**
 * Order placed with a store: its store, the day it was placed, its number and the page of the order on the site of the
 * store; for an order of a shopping list, the items of the list it orders.
 */
export const shoppingOrderSchema = z.object({
  storeId: z.string().nullable(),
  date: daySchema(),
  number: optionalText(),
  url: shoppingLinkSchema,
  /** Project it is put in (never taken from its list); none: none. */
  projectId: z.string().nullable().default(null),
  /** Items of its list it orders (an order without list: its own items, added one by one). */
  itemIds: itemIdsSchema,
});
export type ShoppingOrderInput = z.input<typeof shoppingOrderSchema>;

/**
 * Places of the items of an order a change of its list gives back (its undo): whole numbers from 0, each item and each
 * place once, 500 at most.
 */
export const orderItemPositionsSchema = z
  .array(z.object({ id: z.string().min(1), position: z.number().int('Position invalide.').min(0, 'Position invalide.').max(2_147_483_647, 'Position invalide.') }))
  .max(ORDER_ITEMS_MAX)
  .refine((items) => new Set(items.map((item) => item.id)).size === items.length && new Set(items.map((item) => item.position)).size === items.length, 'Chaque élément et chaque place une fois.');
export type OrderItemPosition = z.infer<typeof orderItemPositionsSchema>[number];

/** Message of the items of their list given to an order without list. */
export const ORDER_WITHOUT_LIST_ITEMS = 'Cette commande n’a pas de liste d’achats : ajoutez-lui ses produits un par un.';

/**
 * Instant (ISO 8601 date and time, with its zone), written back as `toISOString` gives it (so that two compare as texts).
 * @returns {z.ZodType<string>} Schema.
 */
const instantSchema = () =>
  z.iso
    .datetime({ offset: true, error: 'Date et heure invalides.' })
    .transform((value) => new Date(value).toISOString())
    .nullable();

/** Delivery of an order: a parcel, or a pickup (relay point, click and collect…). */
export const shoppingDeliverySchema = z
  .object({
    label: optionalText(),
    trackingUrl: shoppingLinkSchema,
    /** To pick up rather than delivered. */
    pickup: z.boolean(),
    /** Expected from this instant (to pick up: from when). */
    windowFrom: instantSchema(),
    /** Expected until this instant (to pick up: until when). */
    windowTo: instantSchema(),
    /** Where it is delivered, or picked up. */
    address: optionalText(),
    lat: z.number().nullable(),
    lon: z.number().nullable(),
    /** Items of its order it brings. */
    itemIds: itemIdsSchema,
  })
  .refine(...endAfter('windowFrom', 'windowTo'));
export type ShoppingDeliveryInput = z.input<typeof shoppingDeliverySchema>;

export const DELIVERY_STATES = ['UPCOMING', 'LATE', 'DELIVERED', 'TO_PICK_UP', 'PICKED_UP'] as const;
export type DeliveryStateKind = (typeof DELIVERY_STATES)[number];

/** Names of the states of a delivery (« Livrée le … », « À retirer avant le … » add their day). */
export const DELIVERY_STATE_LABELS: Record<DeliveryStateKind, string> = {
  UPCOMING: 'À venir',
  LATE: 'En retard',
  DELIVERED: 'Livrée',
  TO_PICK_UP: 'À retirer',
  PICKED_UP: 'Retirée',
};

/** State of a delivery, read from it (never stored), with the instant it tells (none: no day to tell). */
export interface DeliveryState {
  kind: DeliveryStateKind;
  /** Received: when; late: the end of its period; to pick up: until when; to come: from when. */
  at: string | null;
}

/**
 * State of a delivery: received, « Livrée » (a parcel) or « Retirée » (a pickup) on that day; not received, « En retard »
 * once the end of its period has passed, else « À retirer » (until the end of its period) for a pickup and « À venir »
 * (from the start of its period) for a parcel.
 * @param {{ pickup: boolean, windowFrom: string | Date | null, windowTo: string | Date | null, receivedAt: string | Date | null }} delivery Delivery.
 * @param {number} [now] Now (ms). Optional. Default = now.
 * @returns {DeliveryState} State.
 */
export function deliveryState(
  delivery: { pickup: boolean; windowFrom: string | Date | null; windowTo: string | Date | null; receivedAt: string | Date | null },
  now: number = Date.now(),
): DeliveryState {
  /**
   * Instant as an ISO text (none kept).
   * @param {string | Date | null} value Instant.
   * @returns {string | null} ISO text.
   */
  const iso = (value: string | Date | null): string | null => (value === null ? null : new Date(value).toISOString());
  if (delivery.receivedAt) return { kind: delivery.pickup ? 'PICKED_UP' : 'DELIVERED', at: iso(delivery.receivedAt) };
  if (delivery.windowTo && new Date(delivery.windowTo).getTime() < now) return { kind: 'LATE', at: iso(delivery.windowTo) };
  return delivery.pickup ? { kind: 'TO_PICK_UP', at: iso(delivery.windowTo) } : { kind: 'UPCOMING', at: iso(delivery.windowFrom) };
}

/** Length of a period with one bound alone (minutes), as the agenda draws it and the API reads it: from its start, or up to its end. */
export const DELIVERY_ONE_BOUND_MINUTES = 30;

/** A delivery as its days read it: when it is expected, when it was received. */
type DeliveryTimes = { windowFrom: string | Date | null; windowTo: string | Date | null; receivedAt: string | Date | null };

/** A delivery on a day of « Ma journée » (the fields of its `MyDayItem`): where its period puts it, late, or received. */
export interface DeliveryDay {
  /** First and last days of its period in Paris (YYYY-MM-DD); none: the day alone (received that day). */
  startDate?: string;
  endDate?: string;
  /** Its times in Paris (HH:MM): the start of its period on its first day, the end on its last day. */
  time?: { start: string | null; end: string | null };
  /** Not received after its period (today only). */
  late?: boolean;
  /** Received that day, and when (HH:MM in Paris). */
  done?: boolean;
  doneAt?: string;
}

/**
 * Days of the period of a delivery in Paris: from the day of its start to the day of its end, with their times; one
 * bound alone, its day (the start alone: from then, the end alone: until then); none without period.
 * @param {DeliveryTimes} delivery Delivery.
 * @returns {Required<Pick<DeliveryDay, 'startDate' | 'endDate' | 'time'>> | null} Days and times.
 */
export function deliveryDays(delivery: DeliveryTimes): Required<Pick<DeliveryDay, 'startDate' | 'endDate' | 'time'>> | null {
  const from = delivery.windowFrom ? parisParts(new Date(delivery.windowFrom)) : null;
  const to = delivery.windowTo ? parisParts(new Date(delivery.windowTo)) : null;
  const first = from ?? to;
  const last = to ?? from;
  if (!first || !last) return null;
  return { startDate: first.date, endDate: last.date, time: { start: from?.time ?? null, end: to?.time ?? null } };
}

/**
 * A delivery on a day of « Ma journée »: received, on the day it was received only, done at that time (whatever its
 * period); not received and late now (`deliveryState`), today at its hours when its period is on today (it stays at
 * them: `myDayRows`), not shown when its period ended a day before; otherwise on the days of its period (its first day at its start, its last day at its end); none without period, nor on another day.
 * @param {DeliveryTimes} delivery Delivery.
 * @param {string} day Day shown (YYYY-MM-DD).
 * @param {Date} now Now (today is read in Paris).
 * @returns {DeliveryDay | null} Its fields that day; null: not that day.
 */
export function deliveryDay(delivery: DeliveryTimes, day: string, now: Date): DeliveryDay | null {
  if (delivery.receivedAt) {
    const received = parisParts(new Date(delivery.receivedAt));
    return received.date === day ? { done: true, doneAt: received.time } : null;
  }
  const today = parisParts(now).date;
  const days = deliveryDays(delivery);
  const within = days && days.startDate <= day && day <= days.endDate ? days : null;
  // Late today: at its hours when its period is on today; its period ended a day before, not shown any more.
  if (within && day === today && deliveryState({ pickup: false, windowFrom: delivery.windowFrom, windowTo: delivery.windowTo, receivedAt: null }, now.getTime()).kind === 'LATE') return { ...within, late: true };
  return within;
}

/**
 * Name of an order, the same everywhere (its page, its rows, the lines of split it adds to a treasury entry):
 * « Commande », its store and its number (« Commande Drive Leclerc n° 4521 »); without either, the list it orders from
 * (« Commande « Courses » »), else the day it was placed (« Commande du 12 déc. 2026 »). Cut to 250 characters.
 * @param {{ store?: string | null, number?: string | null, shoppingList?: string | null, date?: string | Date | null }} order Labels of its store and shopping list, its number, its day.
 * @returns {string} Name.
 */
export function shoppingOrderLabel({ store, number, shoppingList, date }: { store?: string | null; number?: string | null; shoppingList?: string | null; date?: string | Date | null }): string {
  const named = [store, number ? `n° ${number}` : null].filter(Boolean).join(' ');
  const day = date ? dayText(typeof date === 'string' ? date : formatDay(date)) : null;
  const label = named ? `Commande ${named}` : shoppingList ? `Commande « ${shoppingList} »` : day ? `Commande du ${day}` : 'Commande';
  return clipText(label);
}

/** A quantity received or sent back: positive (« Quantité positive attendue. »), or none (no quantity). */
const positiveQuantity = quantitySchema.refine((value) => value > 0, 'Quantité positive attendue.').nullable();

/**
 * Purchase of an item once bought (received): the quantity bought (received), and the product received instead of its
 * own (« Remplacé par… »; none: its own).
 */
export const shoppingPurchaseSchema = z.object({ quantity: positiveQuantity, replacementId: z.string().nullable() });
export type ShoppingPurchaseInput = z.infer<typeof shoppingPurchaseSchema>;

/** Return of an item bought: how much is sent back (none: all of it), and the treasury entry of its refund (none yet). */
export const shoppingReturnSchema = z.object({ quantity: positiveQuantity, refundEntryId: z.string().nullable() });
export type ShoppingReturnInput = z.infer<typeof shoppingReturnSchema>;

/**
 * Product whose stock receives the purchase of an item: the one received instead of its own (« Remplacé par… »), else
 * its own (none: an item without product).
 * @param {{ productId?: string | null, replacementId?: string | null }} item Item of a shopping list.
 * @returns {string | null} Product.
 */
export const stockedProductId = (item: { productId?: string | null; replacementId?: string | null }): string | null => item.replacementId ?? item.productId ?? null;

/** Message refusing to change the purchase of an item sent back (its quantity, its replacement, unticked, missing). */
export const RETURNED_MESSAGE = 'Élément renvoyé : annulez son retour pour changer son achat.';

/** Message refusing more sent back than bought. */
export const RETURN_OVER_MESSAGE = 'Pas plus que la quantité achetée.';

/** Where items are added: a shopping list, or an order (an order of a list: they go on its list too). */
export type ItemTarget = { shoppingListId: string; orderId?: undefined } | { orderId: string; shoppingListId?: undefined };

/** How much of a shopping list is paid (`shoppingListPayment`): all of it, part of it. */
export const SHOPPING_LIST_PAYMENTS = ['PAID', 'PARTIAL'] as const;
export type ShoppingListPayment = (typeof SHOPPING_LIST_PAYMENTS)[number];

/** Words of the payment of a list, and of a list not paid at all (its group, its filter). */
export const SHOPPING_LIST_PAYMENT_LABELS: Record<ShoppingListPayment | 'NONE', string> = { PAID: 'Payée', PARTIAL: 'Partiellement payée', NONE: 'À payer' };

/** What the payment of a list reads of one of its items. */
export interface PaymentItem {
  /** Order it is in (none: on the list only). */
  orderId: string | null;
  bought: boolean;
  optional: boolean;
  /** Not bought, nothing to buy (0): covered by the stock, 0 typed by hand, or nothing asked (none typed, none by its lists). */
  nothingToBuy: boolean;
  /** Sent back in full: bought, and all of it returned (a return without quantity, or of at least what was bought). */
  returnedInFull: boolean;
}

/**
 * Whether an item sent back is returned in full: returned without quantity (all of it), or of at least what was
 * bought (1 without quantity).
 * @param {{ returnedAt: unknown, returnedQuantity: number | null, quantity: number | null }} item Item.
 * @returns {boolean} Returned in full.
 */
export const returnedInFull = (item: { returnedAt: unknown; returnedQuantity: number | null; quantity: number | null }): boolean =>
  Boolean(item.returnedAt) && (item.returnedQuantity === null || item.returnedQuantity >= (item.quantity ?? 1));

/**
 * How much of a shopping list is paid, the one rule of the API and the screens. The items that count: all but those
 * with nothing to pay (not bought and nothing to buy: covered by the stock, or nothing wanted; not bought and optional:
 * the list is done without them; returned in full). One has a payer when it is in an order attached to a treasury entry (an order pays all its items), or bought
 * in no order of the list attached to one (the list pays what was bought in the store). « Payée » (`PAID`) when every
 * item that counts has a payer, « Partiellement payée » (`PARTIAL`) when some have, none (null) when none has; with no
 * item that counts, paid when the list or one of its orders is attached to an entry.
 * @param {readonly PaymentItem[]} items Items of the list.
 * @param {{ listPaid: boolean, paidOrderIds: ReadonlySet<string> }} payers Whether the list is attached to an entry, and its orders that are.
 * @returns {ShoppingListPayment | null} Payment.
 */
export function shoppingListPayment(items: readonly PaymentItem[], { listPaid, paidOrderIds }: { listPaid: boolean; paidOrderIds: ReadonlySet<string> }): ShoppingListPayment | null {
  const counted = items.filter((item) => !item.returnedInFull && (item.bought || (!item.nothingToBuy && !item.optional)));
  if (!counted.length) return listPaid || paidOrderIds.size > 0 ? 'PAID' : null;
  const paid = counted.filter((item) => (item.orderId ? paidOrderIds.has(item.orderId) : listPaid && item.bought)).length;
  return paid === counted.length ? 'PAID' : paid > 0 ? 'PARTIAL' : null;
}
