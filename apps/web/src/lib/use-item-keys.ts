import { useState } from 'react';

/** Keys of the items of an edited list (`useItemKeys`). */
export interface ItemKeys<T extends object> {
  /**
   * Stable key of an item: given once to its object, kept by the item that replaces it (`replaced`, its change).
   * @param {T} item Item.
   * @param {T} [replaced] Item it replaces. Optional.
   * @returns {string} Key.
   */
  keyOf: (item: T, replaced?: T) => string;
  /**
   * Keys of a list in its order: each item its key (`keyOf`); an item never seen at a place whose item of the last list
   * is gone takes its key (the whole list copied anew, values taken back from a save: the same fields stay).
   * @param {readonly T[]} items Items.
   * @returns {string[]} Keys.
   */
  keysOf: (items: readonly T[]) => string[];
}

/** Keys given so far: by item object, the next number, and the last list keyed (`keysOf`). */
interface KeysState<T extends object> {
  ids: WeakMap<T, string>;
  next: number;
  last: readonly T[];
}

/**
 * Key of an item in the keys given so far (`ItemKeys.keyOf`).
 * @template {object} T
 * @param {KeysState<T>} state Keys given so far.
 * @param {T} item Item.
 * @param {T} [replaced] Item it replaces. Optional.
 * @returns {string} Key.
 */
function keyIn<T extends object>(state: KeysState<T>, item: T, replaced?: T): string {
  const key = state.ids.get(item) ?? (replaced && state.ids.get(replaced)) ?? `item-${(state.next += 1)}`;
  state.ids.set(item, key);
  return key;
}

/**
 * Keys of a list in its order (`ItemKeys.keysOf`), the list kept as the last one keyed.
 * @template {object} T
 * @param {KeysState<T>} state Keys given so far.
 * @param {readonly T[]} items Items.
 * @returns {string[]} Keys.
 */
function keysIn<T extends object>(state: KeysState<T>, items: readonly T[]): string[] {
  const before = state.last;
  const keys = items.map((item, index) => {
    const gone = before[index] && !items.includes(before[index]) ? before[index] : undefined;
    return keyIn(state, item, state.ids.has(item) ? undefined : gone);
  });
  state.last = items;
  return keys;
}

/**
 * Stable keys of the items of a list edited in place (lines of hours, exceptions…), never their position: removing an
 * item from the middle does not give its fields to the next one, a card keeps its fold whatever its fields become.
 * Items are objects never changed in place.
 * @template {object} T
 * @returns {ItemKeys<T>} Keys.
 */
export function useItemKeys<T extends object>(): ItemKeys<T> {
  // eslint-disable-next-line no-restricted-syntax -- the one map of the keys.
  const [state] = useState<KeysState<T>>(() => ({ ids: new WeakMap(), next: 0, last: [] }));
  return { keyOf: (item, replaced) => keyIn(state, item, replaced), keysOf: (items) => keysIn(state, items) };
}
