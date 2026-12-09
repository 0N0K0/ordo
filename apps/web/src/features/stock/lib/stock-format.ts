import type { StockItem } from '../api';

/**
 * First date among the lots of an item (the one to use first).
 * @param {StockItem} item Item.
 * @returns {string | null} YYYY-MM-DD.
 */
export const nextExpiry = (item: StockItem): string | null =>
  item.lots
    .map((lot) => lot.expiresAt || null)
    .filter((date): date is string => date !== null)
    .sort()[0] ?? null;
