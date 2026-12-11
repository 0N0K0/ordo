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

/** Product put in the stock at a place, with what it starts with (a first lot, dated when it is perishable). */
export const stockAddSchema = z.object({ ...stockLineFields, quantity: quantity.nullable(), expiresAt: daySchema().nullable() });
export type StockAddInput = z.infer<typeof stockAddSchema>;

/** Stock of a product moved from a place to another (all its lots there). */
export const stockRelocateSchema = z.object({ productId: z.string().min(1), fromLocationId: z.string().nullable(), toLocationId: z.string().nullable() });
export type StockRelocateInput = z.infer<typeof stockRelocateSchema>;

export const STOCK_MOVEMENT_KINDS = ['PURCHASE', 'CONSUMPTION', 'COUNT', 'LOSS', 'CORRECTION', 'RETURN'] as const;
export type StockMovementKind = (typeof STOCK_MOVEMENT_KINDS)[number];

/** Names of the kinds of movements. */
export const STOCK_MOVEMENT_LABELS: Record<StockMovementKind, string> = {
  PURCHASE: 'Achat',
  CONSUMPTION: 'Consommation',
  COUNT: 'Comptage',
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

/** Inventory: the quantities counted (of a place, or of everything). */
export const stockCountSchema = z.object({
  locationId: z.string().nullable(),
  /** Markdown. */
  note: markdownSchema,
  lines: z
    .array(z.object({ ...stockLineFields, counted: quantity }))
    .min(1, 'Comptez au moins un produit.')
    .max(2000),
});
export type StockCountInput = z.infer<typeof stockCountSchema>;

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
