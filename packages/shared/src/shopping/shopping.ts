import { round2, toCents } from '../core/numbers';
import { z } from 'zod';
import { markdownSchema, requiredText } from '../core/rules';
import { nameKey } from '../core/text';
import { joinedKey } from '../core/collections';
import { dateSchema, labelFormSchema, optionalColorSchema, type LabelFormValues } from '../core/workspace';

/** Link of a product, an item or an order: http(s), or none (empty: none). */
export const shoppingLinkSchema = z
  .union([z.url({ protocol: /^https?$/, error: 'Lien invalide (http ou https).' }), z.literal('')])
  .transform((value) => value || null)
  .nullable();

/** Quantity of a product (sheet, stock or shopping item): 0 or more. */
/** Largest quantity of a product, an item, a sheet item or a stock line. */
export const QUANTITY_MAX = 999_999;

export const quantitySchema = z.number({ error: 'Nombre attendu.' }).min(0, 'Quantité positive attendue.').max(QUANTITY_MAX, 'Quantité trop grande.');
/** Unit of a product (sheet, stock or shopping item): may be left empty (null). */
/** Unit of quantity of a line (a product, an item of a list, of a sheet, of a checklist, of the stock): its id; none: no unit. */
export const unitIdSchema = z.string().nullable().default(null);
/** Note of a product (sheet, stock or shopping item, markdown): may be left empty (null). */
export const itemNoteSchema = markdownSchema;
const priceSchema = z.number({ error: 'Montant attendu.' }).min(0, 'Le prix ne peut pas être négatif.').max(9_999_999, 'Prix trop grand.').nullable();

/** Store or storage mode: a label and a color (labelFormSchema). */
export type ShoppingStoreInput = LabelFormValues;

/** Unit of quantity: a label alone (it has no color: its image or its initials show it). */
export const shoppingUnitSchema = labelFormSchema.pick({ label: true });
export type ShoppingUnitInput = z.input<typeof shoppingUnitSchema>;

/** Category of products, in a tree. */
/** Most members, and most relations, an article is for (a product, an item of a list, of a sheet, of the stock). */
export const BENEFICIARIES_MAX = 50;

/** Members or relations an article is for: `BENEFICIARIES_MAX` at most. */
export const beneficiariesSchema = z.array(z.string()).max(BENEFICIARIES_MAX);

export const shoppingCategorySchema = z.object({
  label: requiredText(),
  color: optionalColorSchema,
  parentId: z.string().nullable(),
});
export type ShoppingCategoryInput = z.input<typeof shoppingCategorySchema>;

/** Fields shared by a product and an item of a list (the quantity apart: a product's, the quantity wanted of an item). */
const shoppingFields = {
  label: requiredText(),
  categoryId: z.string().nullable(),
  storeId: z.string().nullable(),
  url: shoppingLinkSchema,
  note: itemNoteSchema,
  unitId: unitIdSchema,
  unitPrice: priceSchema,
  /** Members of the team or household it is for. */
  memberIds: beneficiariesSchema.default([]),
  /** Relations (out of the team or household) it is for. */
  relationIds: beneficiariesSchema.default([]),
  /** Perishable: kept in a storage mode until a "best before" date (both ignored otherwise). */
  perishable: z.boolean().default(false),
  storageId: z.string().nullable().default(null),
  /** "Best before" date, YYYY-MM-DD. */
  expiresAt: dateSchema.default(null),
};

/** How often a product is bought: renewed regularly (milk), or occasional (puff pastry, bought when a list asks for it). */
export const SHOPPING_RENEWALS = ['REGULAR', 'OCCASIONAL'] as const;
export type ShoppingRenewal = (typeof SHOPPING_RENEWALS)[number];

/** Names of the ways a product is renewed. */
export const SHOPPING_RENEWAL_LABELS: Record<ShoppingRenewal, string> = {
  REGULAR: 'À renouveler régulièrement',
  OCCASIONAL: 'Occasionnel',
};

/**
 * Product: its fields, how often it is renewed, whether it is missing (a product renewed regularly
 * only: an occasional one is saved not missing) and the quantity in stock under which it is missing (all places
 * together; none: 0).
 */
export const shoppingProductSchema = z.object({
  ...shoppingFields,
  /** Its usual quantity (what an item made from it wants). */
  quantity: quantitySchema.nullable(),
  renewal: z.enum(SHOPPING_RENEWALS).default('REGULAR'),
  missing: z.boolean(),
  stockThreshold: quantitySchema.nullable().default(null),
});
export type ShoppingProductInput = z.input<typeof shoppingProductSchema>;

/**
 * Whether a product may be marked missing by hand: renewed regularly and not followed in stock (an occasional one is
 * never missing; one followed in stock is missing by its stock, `productMissing`).
 * @param {{ renewal: ShoppingRenewal, stockTracked?: boolean }} product Product.
 * @returns {boolean} Whether « Manque » is set by hand.
 */
export const canBeMissing = (product: { renewal: ShoppingRenewal; stockTracked?: boolean }): boolean => product.renewal === 'REGULAR' && !product.stockTracked;

/**
 * Whether a product is missing (put on the next list made of the missing products): an occasional one never; one
 * renewed regularly and followed in stock when its quantity in stock, all places together, is under its threshold
 * (no threshold, or 0: when there is none left, 0 or less); one renewed regularly not followed in stock when it is
 * marked missing by hand.
 * @param {{ renewal: ShoppingRenewal, stockTracked: boolean, missing: boolean, stockThreshold: number | null }} product Product (`missing`: its mark by hand).
 * @param {number} inStock Its quantity in stock, all places together.
 * @returns {boolean} Missing.
 */
export function productMissing(product: { renewal: ShoppingRenewal; stockTracked: boolean; missing: boolean; stockThreshold: number | null }, inStock: number): boolean {
  if (product.renewal !== 'REGULAR') return false;
  if (!product.stockTracked) return product.missing;
  return product.stockThreshold ? inStock < product.stockThreshold : inStock <= 0;
}

/**
 * Item of a list: its fields, its quantity wanted (typed by hand, wanted in all the stock included; its sheets add their
 * needs to it; what it is to buy is read, never given), and whether it is optional (bought if possible, the list done
 * without it).
 */
export const shoppingItemSchema = z.object({ ...shoppingFields, wanted: quantitySchema.nullable().default(null), optional: z.boolean().default(false) });
export type ShoppingItemInput = z.input<typeof shoppingItemSchema>;

export const shoppingListLabelSchema = requiredText();

/** Label and tasks of a shopping list, as its forms edit them. */
export const shoppingListFormSchema = z.object({ label: shoppingListLabelSchema, taskIds: z.array(z.string()) });

/**
 * Estimated cost of a product or an item: its quantity (1 without) times its unit price.
 * @param {{ quantity: number | null, unitPrice: number | null }} item Product or item.
 * @returns {number | null} Cost, null without price.
 */
export function shoppingCost({ quantity, unitPrice }: { quantity: number | null; unitPrice: number | null }): number | null {
  return unitPrice === null ? null : round2((quantity ?? 1) * unitPrice);
}

/**
 * Share of each person in the cost of items: an item for several people is split evenly; an item for nobody is
 * left out.
 * @param {readonly { quantity: number | null, unitPrice: number | null, memberIds: readonly string[], relationIds: readonly string[] }[]} items Items.
 * @returns {{ members: Map<string, number>, relations: Map<string, number>, total: number }} Shares in cents, and the total in cents.
 */
export function shoppingShares(items: readonly { quantity: number | null; unitPrice: number | null; memberIds: readonly string[]; relationIds: readonly string[] }[]): {
  members: Map<string, number>;
  relations: Map<string, number>;
  total: number;
} {
  const members = new Map<string, number>();
  const relations = new Map<string, number>();
  let total = 0;
  for (const item of items) {
    const cents = toCents(shoppingCost(item) ?? 0);
    total += cents;
    const people = item.memberIds.length + item.relationIds.length;
    if (!cents || !people) continue;
    // Cents left by an uneven split go to the first people.
    const base = Math.floor(cents / people);
    let left = cents - base * people;
    const share = () => base + (left-- > 0 ? 1 : 0);
    for (const id of item.memberIds) members.set(id, (members.get(id) ?? 0) + share());
    for (const id of item.relationIds) relations.set(id, (relations.get(id) ?? 0) + share());
  }
  return { members, relations, total };
}

/** Units of quantity a new workspace starts with (then set in the shopping settings). */
export const DEFAULT_SHOPPING_UNITS = ['pièce', 'kg', 'g', 'L', 'cl', 'boîte', 'paquet', 'bouteille', 'sachet', 'lot', 'rouleau', 'carton', 'paire'] as const;

/**
 * Key of what a product line holds, the same in the sheets, the shopping lists and the stock: its product, or else its
 * label (case, accents and spaces aside, as `sameName`) and unit. Two lines of the same key are the same product (summed, stored together).
 * @param {{ productId?: string | null, label: string, unitId?: string | null }} item Item.
 * @returns {string} Key.
 */
export function productKey(item: { productId?: string | null; label: string; unitId?: string | null }): string {
  if (item.productId) return `p:${item.productId}`;
  return `l:${joinedKey(nameKey(item.label), item.unitId ?? '')}`;
}
