import { z } from 'zod';
import { endAfter, optionalText } from '../core/rules';
import { clipText } from '../core/text';
import { dayText } from '../dates/format';
import { formatDay } from '../dates/days';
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
  /** Items of its list it orders (an order without list: its own items, added one by one). */
  itemIds: itemIdsSchema,
});
export type ShoppingOrderInput = z.input<typeof shoppingOrderSchema>;

/** Message of the items of their list given to an order without list. */
export const ORDER_WITHOUT_LIST_ITEMS = 'Cette commande n’a pas de liste : ajoutez-lui ses produits un par un.';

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

/**
 * Name of an order, the same everywhere (its page, its rows, the lines of split it adds to a treasury entry):
 * « Commande », its store and its number (« Commande Drive Leclerc n° 4521 »); without either, the list it orders from
 * (« Commande « Courses » »), else the day it was placed (« Commande du 12 déc. 2026 »). Cut to 250 characters.
 * @param {{ store?: string | null, number?: string | null, list?: string | null, date?: string | Date | null }} order Labels of its store and list, its number, its day.
 * @returns {string} Name.
 */
export function shoppingOrderLabel({ store, number, list, date }: { store?: string | null; number?: string | null; list?: string | null; date?: string | Date | null }): string {
  const named = [store, number ? `n° ${number}` : null].filter(Boolean).join(' ');
  const day = date ? dayText(typeof date === 'string' ? date : formatDay(date)) : null;
  const label = named ? `Commande ${named}` : list ? `Commande « ${list} »` : day ? `Commande du ${day}` : 'Commande';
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
export type ItemTarget = { listId: string; orderId?: undefined } | { orderId: string; listId?: undefined };
