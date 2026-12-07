import { useState } from 'react';

/** Keys of the items of an edited list (`useItemKeys`). */
export interface ItemKeys<T> {
  /**
   * Stable key of an item: given once to its object, kept by the item that replaces it (`replaced`, its change). Objects
   * only: the keys of a list of values (texts) are given by `keysOf`.
   * @param {T} item Item.
   * @param {T} [replaced] Item it replaces. Optional.
   * @returns {string} Key.
   */
  keyOf: (item: T & object, replaced?: T & object) => string;
  /**
   * Keys of a list in its order: each item its key (`keyOf`); an item never seen at a place whose item of the last list
   * is gone takes its key (the whole list copied anew, values taken back from a save: the same fields stay). A list of
   * values (texts, two of them may be the same): a key by place, the places after one removed moved up (`removedAt`).
   * @param {readonly T[]} items Items.
   * @returns {string[]} Keys.
   */
  keysOf: (items: readonly T[]) => string[];
  /**
   * Tells a list of values that the item at a place is removed: the keys after it move up with their items. Nothing to
   * tell for a list of objects (their keys follow them).
   * @param {number} index Place of the item removed.
   * @returns {void}
   */
  removedAt: (index: number) => void;
}

/** Keys given so far: by item object, the next number, the last list keyed (`keysOf`), and the keys by place of a list of values. */
interface KeysState {
  ids: WeakMap<object, string>;
  next: number;
  last: readonly unknown[];
  places: string[];
}

/**
 * Whether an item is an object (its key kept by the object), not a value (its key kept by its place).
 * @param {unknown} item Item.
 * @returns {boolean} An object.
 */
const isObject = (item: unknown): item is object => typeof item === 'object' && item !== null;

/**
 * Key of an item in the keys given so far (`ItemKeys.keyOf`).
 * @param {KeysState} state Keys given so far.
 * @param {object} item Item.
 * @param {object} [replaced] Item it replaces. Optional.
 * @returns {string} Key.
 */
function keyIn(state: KeysState, item: object, replaced?: object): string {
  const key = state.ids.get(item) ?? (replaced && state.ids.get(replaced)) ?? `item-${(state.next += 1)}`;
  state.ids.set(item, key);
  return key;
}

/**
 * Keys of a list in its order (`ItemKeys.keysOf`), the list kept as the last one keyed: an object its key (`keyIn`),
 * a value (a text, `null`) the key of its place; never the same key twice in the list (an object twice, one put back).
 * @param {KeysState} state Keys given so far.
 * @param {readonly unknown[]} items Items.
 * @returns {string[]} Keys.
 */
function keysIn(state: KeysState, items: readonly unknown[]): string[] {
  const before = state.last;
  const used = new Set<string>();
  /**
   * A key not used yet in the list.
   * @param {string} key Key wanted.
   * @returns {string} It, or a new one when taken.
   */
  const free = (key: string) => (used.has(key) ? `item-${(state.next += 1)}` : key);
  const keys = items.map((item, index) => {
    let key: string;
    if (isObject(item)) {
      const previous = before[index];
      const gone = isObject(previous) && !items.includes(previous) ? previous : undefined;
      key = free(keyIn(state, item, state.ids.has(item) ? undefined : gone));
    } else {
      // Values: a key by place, new places at the end, moved up by `removedAt`.
      key = free(state.places[index] ?? `item-${(state.next += 1)}`);
      state.places[index] = key;
    }
    used.add(key);
    return key;
  });
  state.places.length = items.length;
  state.last = items;
  return keys;
}

/**
 * Keys of the items of a list edited in place (`useItemKeys`, which keeps them while the component lives).
 * @template T
 * @returns {ItemKeys<T>} Keys.
 */
export function itemKeys<T>(): ItemKeys<T> {
  // eslint-disable-next-line no-restricted-syntax -- the one map of the keys.
  const state: KeysState = { ids: new WeakMap(), next: 0, last: [], places: [] };
  return {
    keyOf: (item, replaced) => keyIn(state, item, replaced),
    keysOf: (items) => keysIn(state, items),
    removedAt: (index) => {
      state.places = state.places.filter((_, place) => place !== index);
    },
  };
}

/**
 * Stable keys of the items of a list edited in place (lines of hours, exceptions, links, lines of an address…), never
 * their position: removing an item from the middle does not give its fields to the next one, a card keeps its fold
 * whatever its fields become. Objects are never changed in place; a list of values tells its removals (`removedAt`).
 * @template T
 * @returns {ItemKeys<T>} Keys.
 */
export function useItemKeys<T>(): ItemKeys<T> {
  const [keys] = useState(() => itemKeys<T>());
  return keys;
}
