/**
 * First date among some lots (of a product at a place: the one to use first).
 * @param {{ lots: readonly { expiresAt?: string | null }[] }} line Line of the stock.
 * @returns {string | null} YYYY-MM-DD.
 */
export const nextExpiry = (line: { lots: readonly { expiresAt?: string | null }[] }): string | null =>
  line.lots
    .map((lot) => lot.expiresAt || null)
    .filter((date): date is string => date !== null)
    .sort()[0] ?? null;
