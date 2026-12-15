import { fromCents, productCents, toCents } from '../core/numbers';
import { z } from 'zod';
import { markdownSchema, requiredText } from '../core/rules';
import { nameKey } from '../core/text';
import { joinedKey } from '../core/collections';
import { dateSchema, labelFormSchema, type LabelFormValues } from '../core/workspace';
import { daySchema } from '../dates/times';

/** Link of a product, an item or an order: http(s), or none (empty: none). */
export const shoppingLinkSchema = z
  .union([z.url({ protocol: /^https?$/, error: 'Lien invalide (http ou https).' }), z.literal('')])
  .transform((value) => value || null)
  .nullable();

/** Quantity of a product (list, stock or shopping item): 0 or more. */
/** Largest quantity of a product, an item, a list item or a stock line. */
export const QUANTITY_MAX = 999_999;

export const quantitySchema = z.number({ error: 'Nombre attendu.' }).min(0, 'Quantité positive attendue.').max(QUANTITY_MAX, 'Quantité trop grande.');
/** Unit of a product (list, stock or shopping item): may be left empty (null). */
/** Unit of quantity of a line (a product, an item of a list, of a list, of a checklist, of the stock): its id; none: no unit. */
export const unitIdSchema = z.string().nullable().default(null);
/** Note of a product (list, stock or shopping item, markdown): may be left empty (null). */
export const itemNoteSchema = markdownSchema;
const priceSchema = z.number({ error: 'Montant attendu.' }).min(0, 'Le prix ne peut pas être négatif.').max(9_999_999, 'Prix trop grand.').nullable();

/** Store or storage mode: a label and a color (labelFormSchema). */
export type ShoppingStoreInput = LabelFormValues;

/** Unit of quantity: a label alone (it has no color: its image or its initials show it). */
export const shoppingUnitSchema = labelFormSchema.pick({ label: true });
export type ShoppingUnitInput = z.input<typeof shoppingUnitSchema>;

/** Most members, and most relations, an article is for (a product, an item of a list, of a list, of the stock). */
export const BENEFICIARIES_MAX = 50;

/** Members or relations an article is for: `BENEFICIARIES_MAX` at most. */
export const beneficiariesSchema = z.array(z.string()).max(BENEFICIARIES_MAX);

/** Fields shared by a product and an item of a list (the quantity apart: a product's, the quantity typed by hand of an item). */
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
 * Product: its fields (its quantities and dates are those of its lots in the stock), how often it is renewed, whether
 * it is marked missing by hand (any product) and the quantity in stock under which it is missing (all places together;
 * none: 0).
 */
export const shoppingProductSchema = z.object({
  ...shoppingFields,
  renewal: z.enum(SHOPPING_RENEWALS).default('REGULAR'),
  missing: z.boolean(),
  stockThreshold: quantitySchema.nullable().default(null),
});
export type ShoppingProductInput = z.input<typeof shoppingProductSchema>;

/**
 * Whether a product is missing by its stock: renewed regularly and followed in stock, its quantity in stock, all places
 * together, under its threshold (no threshold, or 0: when there is none left, 0 or less); never an occasional product
 * (missing only when marked by hand) nor one not followed in stock.
 * @param {{ renewal: ShoppingRenewal, stockTracked: boolean, stockThreshold: number | null }} product Product.
 * @param {number} inStock Its quantity in stock, all places together.
 * @returns {boolean} Missing by its stock.
 */
export function missingByStock(product: { renewal: ShoppingRenewal; stockTracked: boolean; stockThreshold: number | null }, inStock: number): boolean {
  if (product.renewal !== 'REGULAR' || !product.stockTracked) return false;
  return product.stockThreshold ? inStock < product.stockThreshold : inStock <= 0;
}

/**
 * Whether a product is missing (put on the next list made of the missing products): marked missing by hand (any
 * product), or missing by its stock (`missingByStock`: renewed regularly and followed in stock).
 * @param {{ renewal: ShoppingRenewal, stockTracked: boolean, missing: boolean, stockThreshold: number | null }} product Product (`missing`: its mark by hand).
 * @param {number} inStock Its quantity in stock, all places together.
 * @returns {boolean} Missing.
 */
export function productMissing(product: { renewal: ShoppingRenewal; stockTracked: boolean; missing: boolean; stockThreshold: number | null }, inStock: number): boolean {
  return product.missing || missingByStock(product, inStock);
}

/**
 * Item of a list: its fields, its quantity typed by hand (`typedQuantity`: what is bought in place of the quantity computed
 * from the needs of its lists less the stock; none: the computed one), and whether it is optional (bought if possible,
 * the list done without it).
 */
export const shoppingItemSchema = z.object({
  ...shoppingFields,
  /** "Best before" date of what is bought, YYYY-MM-DD (perishable). */
  expiresAt: dateSchema.default(null),
  typedQuantity: quantitySchema.nullable().default(null),
  optional: z.boolean().default(false),
});
export type ShoppingItemInput = z.input<typeof shoppingItemSchema>;

export const shoppingListLabelSchema = requiredText();

/** Most occurrences of routines a shopping list is for. */
export const SHOPPING_LIST_OCCURRENCES_MAX = 50;

/** Occurrence of a routine a shopping list is for: the routine, and the day that identifies the occurrence. */
export const routineOccurrenceLinkSchema = z.object({ routineId: z.string().min(1), date: daySchema() });
export type RoutineOccurrenceLink = z.infer<typeof routineOccurrenceLinkSchema>;

/**
 * Label, tasks, project (its own field; none: in a project only by its tasks or occurrences) and occurrences of
 * routines of a shopping list, as its forms edit them.
 */
export const shoppingListFormSchema = z.object({
  label: shoppingListLabelSchema,
  taskIds: z.array(z.string()),
  projectId: z.string().nullable(),
  routineOccurrences: z.array(routineOccurrenceLinkSchema).max(SHOPPING_LIST_OCCURRENCES_MAX, `${SHOPPING_LIST_OCCURRENCES_MAX} occurrences au plus.`),
});

/** What puts a shopping list in projects: its own field, the projects of its tasks and those of the routines of its occurrences. */
export interface ShoppingListProjectSources {
  projectId: string | null;
  taskProjectIds: readonly (string | null)[];
  routineProjectIds: readonly (string | null)[];
}

/**
 * Projects a shopping list is in: its own (first), those of its tasks and those of the routines of the occurrences it
 * is for, each once.
 * @param {ShoppingListProjectSources} list Its project, and those of its tasks and routines.
 * @returns {string[]} Projects.
 */
export function shoppingListProjectIds({ projectId, taskProjectIds, routineProjectIds }: ShoppingListProjectSources): string[] {
  return [...new Set([projectId, ...taskProjectIds, ...routineProjectIds].filter((id): id is string => id !== null))];
}

/**
 * The one project of a shopping list (what a treasury entry paying it takes): its own, else the only project its tasks
 * and occurrences put it in; none when they put it in several, or in none.
 * @param {ShoppingListProjectSources} list Its project, and those of its tasks and routines.
 * @returns {string | null} Project.
 */
export function shoppingListProject(list: ShoppingListProjectSources): string | null {
  if (list.projectId) return list.projectId;
  const ids = shoppingListProjectIds(list);
  return ids.length === 1 ? ids[0] : null;
}

/**
 * Estimated cost of a product or an item: its quantity (1 without) times its unit price, to the cent (`productCents`).
 * @param {{ quantity: number | null, unitPrice: number | null }} item Product or item.
 * @returns {number | null} Cost, null without price.
 */
export function shoppingCost({ quantity, unitPrice }: { quantity: number | null; unitPrice: number | null }): number | null {
  return unitPrice === null ? null : fromCents(productCents(quantity ?? 1, unitPrice));
}

/**
 * Share of each person in the cost of items: an item for several people is split evenly; an item for nobody is
 * left out.
 * @param {readonly { quantity: number | null, unitPrice: number | null, memberIds: readonly string[], relationIds: readonly string[] }[]} items Items.
 * @returns {{ members: Map<string, number>, relations: Map<string, number> }} Shares in cents.
 */
export function shoppingShares(items: readonly { quantity: number | null; unitPrice: number | null; memberIds: readonly string[]; relationIds: readonly string[] }[]): {
  members: Map<string, number>;
  relations: Map<string, number>;
} {
  const members = new Map<string, number>();
  const relations = new Map<string, number>();
  for (const item of items) {
    const cents = toCents(shoppingCost(item) ?? 0);
    const people = item.memberIds.length + item.relationIds.length;
    if (!cents || !people) continue;
    // Cents left by an uneven split go to the first people.
    const base = Math.floor(cents / people);
    let left = cents - base * people;
    const share = () => base + (left-- > 0 ? 1 : 0);
    for (const id of item.memberIds) members.set(id, (members.get(id) ?? 0) + share());
    for (const id of item.relationIds) relations.set(id, (relations.get(id) ?? 0) + share());
  }
  return { members, relations };
}

/** Units of quantity a new workspace starts with (then set in the shopping settings). */
export const DEFAULT_SHOPPING_UNITS = ['pièce', 'kg', 'g', 'L', 'cl', 'boîte', 'paquet', 'bouteille', 'sachet', 'lot', 'rouleau', 'carton', 'paire'] as const;

/**
 * Key of what a product line holds, the same in the lists, the shopping lists and the stock: its product, or else its
 * label (case, accents and spaces aside, as `sameName`) and unit. Two lines of the same key are the same product (summed, stored together).
 * @param {{ productId?: string | null, label: string, unitId?: string | null }} item Item.
 * @returns {string} Key.
 */
export function productKey(item: { productId?: string | null; label: string; unitId?: string | null }): string {
  if (item.productId) return `p:${item.productId}`;
  return `l:${joinedKey(nameKey(item.label), item.unitId ?? '')}`;
}
