import type { ShoppingItemInput } from '@ordo/shared';

/** Conservation of a product, item or sheet item: whether it is perishable, and its way of keeping. */
export interface Conservation {
  perishable: boolean;
  storageId: string | null;
}

/** Key of a row that is not perishable (filters, grouping, conservation cell). */
export const NOT_PERISHABLE = 'no';
/** Key of a perishable row without a way of keeping. */
export const PERISHABLE = 'yes';

/**
 * Key of a conservation: not perishable, perishable without a way of keeping, or the id of its way of keeping.
 * @param {{ perishable: boolean, storageId?: string | null }} item Row.
 * @returns {string} Key.
 */
// eslint-disable-next-line no-restricted-syntax -- conservationKey itself.
export const conservationKey = (item: { perishable: boolean; storageId?: string | null }): string => (item.perishable ? (item.storageId ?? PERISHABLE) : NOT_PERISHABLE);

/**
 * Conservation of a key made by `conservationKey`.
 * @param {string} key Key.
 * @returns {Conservation} Conservation.
 */
export function conservationOf(key: string): Conservation {
  if (key === NOT_PERISHABLE) return { perishable: false, storageId: null };
  return { perishable: true, storageId: key === PERISHABLE ? null : key };
}

/** Storage mode and date of a perishable product or item. */
export interface Kept {
  storageId: string | null;
  expiresAt: string | null;
}

/**
 * Patch of a product or an item from its fields changed: made perishable again, the storage mode and date it had
 * go with it (written together: not perishable, the API emptied them).
 * @param {C} changes Fields changed.
 * @param {Kept} kept Storage mode and date it had before it was made not perishable.
 * @returns {C} Patch.
 */
export const conservationPatch = <C extends Partial<ShoppingItemInput>>(changes: C, kept: Kept): C =>
  changes.perishable === true ? { storageId: kept.storageId, expiresAt: kept.expiresAt, ...changes } : changes;

/**
 * Patches of a product or an item saved field by field, keeping its storage mode and date when it is made not
 * perishable (read from the values as saved then: the answer empties them in the form), to send them again when it is
 * made perishable again (`conservationPatch`).
 * @param {Kept} start Storage mode and date it has when its panel opens.
 * @returns {(changes: C, previous: Kept) => C} Patch of the fields changed, given the values as saved before.
 */
export function conservationKeeper(start: Kept): <C extends Partial<ShoppingItemInput>>(changes: C, previous: Kept) => C {
  let kept = start;
  return (changes, previous) => {
    if (changes.perishable === false) kept = { storageId: previous.storageId, expiresAt: previous.expiresAt };
    return conservationPatch(changes, kept);
  };
}
