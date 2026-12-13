import { z } from 'zod';
import { optionalPlainText, requiredText } from '../core/rules';
import { round2 } from '../core/numbers';
import { reaches } from '../core/tree';
import { colorSchema, optionalColorSchema } from '../core/workspace';
import { itemNoteSchema, quantitySchema, shoppingItemSchema, unitIdSchema } from './shopping';

const shopping = shoppingItemSchema.shape;

/** Item of a list: a product, or a label of its own. */
export const listItemSchema = z.object({
  /** Item kept (its comments with it); none: a new one. */
  id: z.string().nullish(),
  productId: z.string().nullable(),
  label: requiredText(),
  /** Category of the shopping products. */
  categoryId: z.string().nullable(),
  quantity: quantitySchema.nullable(),
  unitId: unitIdSchema,
  /** Description (markdown). */
  note: itemNoteSchema,
  /** Used up when the list is used (taken from the stock); a checklist item: taken when ticked. */
  consumable: z.boolean().default(true),
  /** As the items of the shopping lists: store, link, conservation, whom it is for, optional. */
  storeId: shopping.storeId.default(null),
  url: shopping.url.default(null),
  perishable: shopping.perishable,
  storageId: shopping.storageId,
  memberIds: shopping.memberIds,
  relationIds: shopping.relationIds,
  optional: shopping.optional,
});
export type ListItemInput = z.input<typeof listItemSchema>;

/** Most portions a list is made for. */
export const LIST_PORTIONS_MAX = 999;

/** Portions a list is made for (a recipe for 4): a whole number from 1 to 999, or none. */
export const listPortionsSchema = z
  .number({ error: 'Nombre attendu.' })
  .int('Nombre entier attendu.')
  .min(1, '1 au moins.')
  .max(LIST_PORTIONS_MAX, `${LIST_PORTIONS_MAX} au plus.`)
  .nullable();

/** List: a label, a color, a note, its portions, its project and categories (its items are changed one by one; its image apart). */
export const listSchema = z.object({
  label: requiredText(),
  /** Color of its avatar (none: gray). */
  color: optionalColorSchema.default(null),
  note: optionalPlainText(),
  /** Portions it is made for; none: no portions. */
  portions: listPortionsSchema.default(null),
  /** Project it belongs to; none: of the workspace. */
  projectId: z.string().nullable(),
  categoryIds: z.array(z.string()).max(50),
});
export type ListInput = z.input<typeof listSchema>;

/** Category of the lists: a label and a color. */
export const listCategorySchema = z.object({
  label: requiredText(),
  color: colorSchema,
});
export type ListCategoryInput = z.infer<typeof listCategorySchema>;

/** Smallest multiplier newly given to a list (one stored smaller stays valid while it is kept unchanged). */
export const LIST_MULTIPLIER_MIN = 0.25;

/** Message of a multiplier newly given below `LIST_MULTIPLIER_MIN`. */
export const LIST_MULTIPLIER_MIN_MESSAGE = '0,25 au moins.';

/** How many times a list is added (2 × « Crêpes »), as it may be stored: positive, 999 at most (2 decimals stored). */
export const listMultiplierSchema = z.number().positive('Multiplicateur positif attendu.').max(999, '999 au plus.');

/** Multiplier newly given (a list used, added to a list or to a checklist): from 0,25 to 999. */
export const newListMultiplierSchema = listMultiplierSchema.min(LIST_MULTIPLIER_MIN, LIST_MULTIPLIER_MIN_MESSAGE);

/** List of a routine, an event or a task, times a multiplier. */
export const listLinkSchema = z.object({ listId: z.string().min(1), multiplier: listMultiplierSchema });
export type ListLinkInput = z.infer<typeof listLinkSchema>;
/**
 * Lists of a routine, an event or a task as their panel edits them: a multiplier emptied is not
 * positive (« Multiplicateur positif attendu. »).
 */
export const listLinksFormSchema = z.object({
  links: z.array(
    z.object({
      listId: z.string().min(1),
      multiplier: z
        .union([z.number(), z.literal('')])
        .transform((value) => (value === '' ? 0 : value))
        .pipe(listMultiplierSchema),
    }),
  ),
});

/** Item of a checklist added by hand, or changed. */
export const checklistItemSchema = listItemSchema;

/** List put in a list, times a multiplier (« Week-end ski » contains « Valise de base » × 1). */
export const listChildSchema = z.object({ childListId: z.string().min(1), multiplier: newListMultiplierSchema });
export type ListChildInput = z.infer<typeof listChildSchema>;

/** Share of a list in an item of a list (shopping list or checklist): the list added, whatever lists it contains. */
export interface ListSource {
  /** List added; none once it is deleted. */
  listId: string | null;
  /** Label of the list when it was added. */
  label: string;
  /** Quantity it brings (none: no quantity). */
  quantity: number | null;
}

/**
 * Quantity rounded to the thousandth (the precision of the quantities stored).
 * @param {number} value Quantity.
 * @returns {number} Rounded quantity.
 */
export const roundQuantity = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Sum of two quantities, one of them possibly missing.
 * @param {number | null} a Quantity.
 * @param {number | null} b Quantity.
 * @returns {number | null} Sum (none when both are missing).
 */
export const addQuantities = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : roundQuantity((a ?? 0) + (b ?? 0)));

/** A line of a shopping list as the stock is counted: what it takes first (what an item bought still claims), and what each of its lists asks for. */
export interface NeedLine {
  /** Quantity taken before its lists: what an item bought still claims of the stock (none: nothing). */
  wanted: number | null;
  /** What each of its lists asks for, in their order (none: no quantity). */
  needs: readonly (number | null)[];
}

/** An item of a shopping list once the stock is counted: its quantity to buy, and what each of its lists adds to it. */
export interface StockedLine {
  quantity: number | null;
  shares: (number | null)[];
}

/**
 * Whether an item of a shopping list is covered by the stock: not bought, without a quantity typed by hand, nothing to
 * buy (0) while one of its lists asks for something: the stock of its product has it all. A quantity typed by hand
 * (even 0) is what is bought: never covered.
 * @param {{ purchasedAt: unknown, quantity: number | null, wanted: number | null, sources: readonly { needed: number | null }[] }} item Item (`quantity`: to buy, `wanted`: typed by hand) and its sources.
 * @returns {boolean} Covered by the stock.
 */
export const coveredByStock = (item: { purchasedAt: unknown; quantity: number | null; wanted: number | null; sources: readonly { needed: number | null }[] }): boolean =>
  !item.purchasedAt && item.wanted === null && item.quantity === 0 && item.sources.some((source) => (source.needed ?? 0) > 0);

/**
 * Lines of a shopping list of one product once its stock is counted: the stock (all places together) covers what they
 * take, in their order, each what it takes first (`wanted`: what an item bought still claims) then what its lists ask
 * for; a line is to buy for what the stock left lacks, so the lines hold max(0, Σ taken + Σ needs − stock) (0 when the
 * stock covers it all). Without stock to count (a product not followed in stock, another unit, a label of its own), a
 * line is to buy for what it takes plus what its lists ask for.
 * @param {readonly NeedLine[]} lines Items, in their order.
 * @param {number | null} inStock Quantity in stock (none: not counted).
 * @returns {StockedLine[]} Items, in the same order.
 */
export function linesAfterStock(lines: readonly NeedLine[], inStock: number | null): StockedLine[] {
  let free = inStock === null ? 0 : Math.max(0, inStock);
  /**
   * What lacks of a quantity once the stock left covers it (all of it without stock to count).
   * @param {number | null} wanted Quantity.
   * @returns {number | null} To buy.
   */
  const lacking = (wanted: number | null): number | null => {
    if (wanted === null || inStock === null) return wanted;
    const short = roundQuantity(Math.max(0, wanted - free));
    free = roundQuantity(Math.max(0, free - wanted));
    return short;
  };
  return lines.map((line) => {
    const own = lacking(line.wanted);
    const shares = line.needs.map(lacking);
    return { quantity: shares.reduce<number | null>((sum, share) => addQuantities(sum, share), own), shares };
  });
}

/** An item bought of a product followed in stock, as its claim on the stock of today is counted (`purchaseClaim`). */
export interface BoughtLine {
  /** What it wants in all: its quantity typed by hand (what it took beyond the stock) and what its lists ask for (none: no quantity). */
  wanted: number | null;
  /** What was bought (none: no quantity, counted as 1, as its stock entry and its return). */
  bought: number | null;
  /** What was sent back (none: nothing; `all`: all of it, a return without quantity). */
  returned: number | 'all' | null;
  /** What its purchase put in the stock of its product, less what its return took out of it. */
  inStock: number;
}

/**
 * What an item bought still claims of the stock of its product today: what it wants in all, less what was sent back
 * (a return is not to buy again), less what was kept without entering the stock: max(0, (wanted − returned) −
 * max(0, (bought − returned) − in stock)), never more than it wants. What entered beyond its purchase (put in the stock
 * by hand) is free for the other items (2 wanted and bought, 5 put in the stock: it claims 2); a purchase never covers
 * its own need and another one (5 wanted, bought, 2 sent back, all entered then 2 taken out: it claims 3).
 * @param {BoughtLine} line Item bought.
 * @returns {number} Quantity claimed.
 */
export function purchaseClaim({ wanted, bought, returned, inStock }: BoughtLine): number {
  const quantity = bought ?? 1;
  const sentBack = returned === 'all' ? quantity : (returned ?? 0);
  const kept = Math.max(0, quantity - sentBack);
  return roundQuantity(Math.max(0, Math.max(0, (wanted ?? 0) - sentBack) - Math.max(0, kept - inStock)));
}

/**
 * Quantity of a list item times a multiplier.
 * @param {number | null} value Quantity.
 * @param {number} multiplier Multiplier.
 * @returns {number | null} Quantity.
 */
export const timesList = (value: number | null, multiplier: number): number | null => (value === null ? null : roundQuantity(value * multiplier));

/** Line of a list as it is unfolded: an item of its own, or another list (`childListId`) times its multiplier. */
export interface ListLine {
  childListId?: string | null;
  multiplier?: number | null;
}

/** Item of a list once unfolded, with the multiplier it is taken by (those of the lists above it multiplied). */
export interface UnfoldedLine<L> {
  line: L;
  multiplier: number;
}

/**
 * Items of a list times a multiplier, the lists it contains unfolded at any depth, in their order: the multiplier of
 * each inner list multiplies those above it (« Week-end ski » × 2 containing « Valise de base » × 1,5: its items × 3).
 * A list met again on its own path (a loop, never written by the services) or not known is left out.
 * @param {(listId: string) => readonly L[] | undefined} linesOf Lines of a list, in their order (none: not known).
 * @param {string} listId List.
 * @param {number} multiplier Times.
 * @returns {UnfoldedLine<L>[]} Items of their own (never a line of a list), each with its multiplier.
 */
export function unfoldList<L extends ListLine>(linesOf: (listId: string) => readonly L[] | undefined, listId: string, multiplier: number): UnfoldedLine<L>[] {
  const result: UnfoldedLine<L>[] = [];
  /**
   * Adds the items of a list, then those of the lists it contains.
   * @param {string} id List.
   * @param {number} times Its multiplier, those above it included.
   * @param {ReadonlySet<string>} path Lists above it, itself included.
   * @returns {void}
   */
  const walk = (id: string, times: number, path: ReadonlySet<string>): void => {
    for (const line of linesOf(id) ?? []) {
      if (!line.childListId) result.push({ line, multiplier: times });
      else if (!path.has(line.childListId)) walk(line.childListId, times * (line.multiplier ?? 1), new Set([...path, line.childListId]));
    }
  };
  walk(listId, multiplier, new Set([listId]));
  return result;
}

/**
 * Whether putting a list inside another would close a loop: the list itself, or a list that contains it already,
 * even through others (`LINK_LOOP_MESSAGE`).
 * @param {(listId: string) => readonly string[]} childrenOf Lists a list contains.
 * @param {string} listId List the line is added to.
 * @param {string} childListId List put inside it.
 * @returns {boolean} A loop.
 */
export const listWouldLoop = (childrenOf: (listId: string) => readonly string[], listId: string, childListId: string): boolean => reaches(childrenOf, [childListId], listId);

/**
 * Multiplier of a list asked for some portions (« pour 6 » when it is made for 4: × 1,5), rounded to the hundredth as a
 * multiplier is stored: a list used once and a list attached give the same quantities (5 portions of a list for 3:
 * × 1,67), and never under the smallest multiplier (`LIST_MULTIPLIER_MIN`: 1 portion of a list for 999 gives × 0,25).
 * @param {number} wanted Portions asked.
 * @param {number} base Portions it is made for.
 * @returns {number} Multiplier.
 */
export const portionsMultiplier = (wanted: number, base: number): number => Math.max(LIST_MULTIPLIER_MIN, round2(wanted / base));

/** Distance to a whole number under which portions read as that whole number (× 1,67 of a list for 3: 5, not 5,01). */
const WHOLE_PORTIONS_GAP = 0.05;

/**
 * Portions a multiplier gives of a list made for some (× 1,5 of a list for 4: 6): a whole number when it is within
 * 0,05 of one (the multiplier rounded to the hundredth), else to the hundredth.
 * @param {number} multiplier Multiplier.
 * @param {number} base Portions it is made for.
 * @returns {number} Portions.
 */
export function portionsOf(multiplier: number, base: number): number {
  const portions = multiplier * base;
  const whole = Math.round(portions);
  return Math.abs(portions - whole) <= WHOLE_PORTIONS_GAP ? whole : round2(portions);
}
