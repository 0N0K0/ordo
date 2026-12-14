import { z } from 'zod';
import { markdownSchema, requiredText } from '../core/rules';
import { daySchema } from '../dates/times';
import { optionalColorSchema } from '../core/workspace';
import { quantitySchema as quantity } from './shopping';

/** Place things are kept (Frigo, Congélateur…), in a tree. */
export const stockLocationSchema = z.object({
  label: requiredText(),
  color: optionalColorSchema,
  parentId: z.string().nullable(),
});
export type StockLocationInput = z.infer<typeof stockLocationSchema>;

/** Stock of a product at a place (none: without place): the product, the place. */
const stockLineFields = { productId: z.string().min(1), locationId: z.string().nullable() };

/** Lot put in the stock: a product at a place, its quantity (none: the product only followed in stock) and its date. */
export const stockAddSchema = z.object({ ...stockLineFields, quantity: quantity.nullable(), expiresAt: daySchema().nullable() });
export type StockAddInput = z.infer<typeof stockAddSchema>;

/** Lot of the stock as it is changed in place: its place (none: without place) and its date. */
export const stockLotSchema = z.object({ locationId: z.string().nullable(), expiresAt: daySchema().nullable() });
export type StockLotInput = z.infer<typeof stockLotSchema>;

export const STOCK_MOVEMENT_KINDS = ['PURCHASE', 'CONSUMPTION', 'LOSS', 'CORRECTION', 'RETURN'] as const;
export type StockMovementKind = (typeof STOCK_MOVEMENT_KINDS)[number];

/** Names of the kinds of movements. */
export const STOCK_MOVEMENT_LABELS: Record<StockMovementKind, string> = {
  PURCHASE: 'Achat',
  CONSUMPTION: 'Consommation',
  LOSS: 'Perte',
  CORRECTION: 'Correction',
  RETURN: 'Retour',
};

/**
 * Quantity in or out of the stock of a product at a place by hand: bought (a lot, with its date), used up or lost (from
 * the lots that expire first, or from one lot), corrected (signed).
 */
export const stockMoveSchema = z
  .object({
    ...stockLineFields,
    kind: z.enum(['PURCHASE', 'CONSUMPTION', 'LOSS', 'CORRECTION']),
    /** Positive; a correction is signed. */
    quantity: z
      .number()
      .min(-999_999)
      .max(999_999)
      .refine((value) => value !== 0, 'Quantité non nulle attendue.'),
    /** Lot taken from (none: those that expire first) or added to (none: a new lot). */
    lotId: z.string().nullable(),
    /** Date of a new lot. */
    expiresAt: daySchema().nullable(),
    /** Markdown. */
    note: markdownSchema,
  })
  .refine((move) => move.kind === 'CORRECTION' || move.quantity > 0, { path: ['quantity'], message: 'Quantité positive attendue.' });
export type StockMoveInput = z.infer<typeof stockMoveSchema>;

/** Stock settings of a product. */
export const productStockSchema = z.object({
  stockTracked: z.boolean(),
  consumable: z.boolean(),
  autoStock: z.boolean(),
  stockLocationId: z.string().nullable(),
});
export type ProductStockInput = z.infer<typeof productStockSchema>;

/** Purchase added to the stock: how much (its quantity bought), where, and until when. */
export const stockPurchaseSchema = z.object({
  shoppingItemId: z.string().min(1),
  quantity: quantity.refine((value) => value > 0, 'Quantité positive attendue.'),
  locationId: z.string().nullable(),
  expiresAt: daySchema().nullable(),
});
export type StockPurchaseInput = z.infer<typeof stockPurchaseSchema>;
