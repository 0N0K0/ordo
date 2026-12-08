import { movedTo } from '@ordo/shared';
import { hashKey, partialMatchKey, useMutation, useQueryClient, type MutationOptions, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { patchedById, replacedById } from '../lib/sets';

/** What a mutation refreshes once done, and what it shows before. */
interface InvalidatingOptions<V, R = unknown> {
  /**
   * Queries refreshed once the mutation is done (with what starts with these keys); or those a change refreshes, from
   * its variables (`touchedKeys`: a label changed refreshes nothing, its item written from the answer by `written`).
   */
  invalidate: readonly QueryKey[] | ((variables: V) => readonly QueryKey[]);
  /** Changes the data shown at once, before the answer; put back as it was on an error. Optional. */
  optimistic?: (queryClient: QueryClient, variables: V) => void;
  /**
   * Puts back on an error only what `optimistic` changed, item by item, instead of the data held before it (a change
   * of other items saved meanwhile stays: pointing two lines one after the other, the first saved and the second
   * failing). Optional. Default = the data held before put back.
   */
  rollback?: (queryClient: QueryClient, variables: V) => void;
  /**
   * Queries holding the item the mutation changes, those `optimistic` changes and `written` writes: cancelled before the
   * optimistic change and kept to be put back on an error; one loading when the answer is written (a load started before
   * the save) is refreshed once the save is done. To give with `optimistic` or `written` when `invalidate` is a function.
   * Optional. Default = `invalidate` when it is a list, none when it is a function.
   */
  holds?: readonly QueryKey[];
  /**
   * Writes the answer of the mutation in the cache (the item saved, as the API gives it back) in place of a reload of
   * it: the item shows as saved at once, and `invalidate` lists only what the change touches besides (never written for
   * a save of a queue not sent, `superseded`). Optional.
   */
  written?: (queryClient: QueryClient, result: R, variables: V) => void;
  /** Refreshed in the background: the mutation does not wait for the reload (the change is shown already). Optional. Default = false. */
  background?: boolean;
  /**
   * Saves of one thing in a row (a set of settings saved as a whole): the mutations of the same `id` run one after the
   * other, and the queries are refreshed after the last only (a reload between two saves would show the first one back
   * for a moment); a save that fails while a newer one waits leaves the data shown as the newer one changed it. With
   * `superseded`, a save a newer one waits behind is not sent (the newer one sends it all) and resolves with
   * `superseded(variables)`. Optional. Default = each mutation on its own.
   */
  queue?: { id: string; superseded?: (variables: V) => R };
}

/**
 * Variables of the saves of a queue not sent (a newer one sends it all): their stand-in result is not written. Kept
 * apart from the options, made again at each render while the save runs (the same variables from its request to its
 * answer).
 */
const SUPERSEDED = new Set<unknown>();

/**
 * Options of a mutation of the app (`useInvalidatingMutation`), for a query client: its request, its optimistic
 * change, the answer written in the cache, then the queries it changes refreshed.
 * @param {QueryClient} queryClient Query client.
 * @param {(variables: V) => Promise<R>} mutationFn Request.
 * @param {InvalidatingOptions<V, R>} options Queries refreshed, optimistic change and its rollback, queries holding the item, answer written, refresh in the background, queue.
 * @returns {MutationOptions<R, Error, V, MutationContext>} Options of the mutation.
 */
export function invalidatingMutationOptions<V, R>(
  queryClient: QueryClient,
  mutationFn: (variables: V) => Promise<R>,
  { invalidate, optimistic, rollback, holds, written, background = false, queue }: InvalidatingOptions<V, R>,
): MutationOptions<R, Error, V, MutationContext> {
  /**
   * Queries the mutation refreshes, for its variables.
   * @param {V} variables Variables.
   * @returns {readonly QueryKey[]} Keys.
   */
  const keysOf = (variables: V) => (typeof invalidate === 'function' ? invalidate(variables) : invalidate);
  const held = holds ?? (typeof invalidate === 'function' ? [] : invalidate);
  /**
   * Queries holding the item that are loading now (each by its own key): a load started before the save would show the
   * item as it was; cancelled before the cache is changed, they are loaded again once the save is done.
   * @returns {QueryKey[]} Keys.
   */
  const loading = (): QueryKey[] => held.flatMap((queryKey) => queryClient.getQueryCache().findAll({ queryKey, fetchStatus: 'fetching' }).map((query) => query.queryKey));
  /**
   * Whether another mutation of the queue is pending (waiting behind the one running), the one running counted.
   * @returns {boolean} Another one pending.
   */
  const othersQueued = () => Boolean(queue) && queryClient.isMutating({ predicate: (mutation) => mutation.options.scope?.id === queue?.id }) > 1;
  return {
    mutationFn: (variables) => {
      if (!queue?.superseded || !othersQueued()) return mutationFn(variables);
      SUPERSEDED.add(variables);
      return Promise.resolve(queue.superseded(variables));
    },
    scope: queue ? { id: queue.id } : undefined,
    onMutate: async (variables) => {
      if (!optimistic) return { previous: [], stale: [] };
      // Loads cancelled for the change shown at once: loaded again once the save is done.
      const stale = loading();
      await Promise.all(held.map((queryKey) => queryClient.cancelQueries({ queryKey })));
      const previous = held.flatMap((queryKey) => queryClient.getQueriesData({ queryKey }));
      optimistic(queryClient, variables);
      return { previous, stale };
    },
    onSuccess: async (result, variables, context) => {
      if (SUPERSEDED.delete(variables) || !written) return;
      // Loads started before the save, cancelled (they would show the item as it was): loaded again once it is done.
      const loads = loading();
      await Promise.all(loads.map((queryKey) => queryClient.cancelQueries({ queryKey, exact: true })));
      written(queryClient, result, variables);
      context?.stale.push(...loads);
    },
    // A newer save of the queue waiting holds the data shown: kept, the refresh after it shows what was saved.
    // An item-by-item rollback undoes this change only (a change saved meanwhile stays).
    onError: (_error, variables, context) => {
      SUPERSEDED.delete(variables);
      if (othersQueued()) return;
      if (rollback) rollback(queryClient, variables);
      else context?.previous.forEach(([queryKey, data]) => queryClient.setQueryData(queryKey, data));
    },
    onSettled: async (_result, _error, variables, context) => {
      // A save of the queue still waiting: the refresh comes after it.
      if (othersQueued()) return;
      const keys = keysOf(variables);
      // Loads to redo, once each, unless the queries refreshed hold them already.
      const stale = [...new Map((context?.stale ?? []).map((queryKey) => [hashKey(queryKey), queryKey])).values()].filter((queryKey) => !keys.some((key) => partialMatchKey(queryKey, key)));
      const refreshed = Promise.all([
        ...keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        ...stale.map((queryKey) => queryClient.invalidateQueries({ queryKey, exact: true })),
      ]);
      if (!background) await refreshed;
    },
  };
}

/** What a mutation keeps from its start to its end: the data shown before its optimistic change, the loads to redo. */
interface MutationContext {
  previous: (readonly [QueryKey, unknown])[];
  /** Queries holding the item whose load was cancelled for the change of the cache (each by its own key): refreshed once it is done. */
  stale: QueryKey[];
}

/**
 * Mutation of the app: its request, then the queries it changes refreshed; optionally, the data shown at once before
 * the answer (optimistic), put back as it was when the request fails, and the answer written in the cache in place of
 * a reload of the item saved (`written`, with the queries a change touches besides: `touchedKeys`).
 * @param {(variables: V) => Promise<R>} mutationFn Request.
 * @param {InvalidatingOptions<V, R>} options Queries refreshed, optimistic change, answer written, refresh in the background, queue.
 * @returns {UseMutationResult<R, Error, V>} Mutation state.
 */
export function useInvalidatingMutation<V, R>(mutationFn: (variables: V) => Promise<R>, options: InvalidatingOptions<V, R>) {
  return useMutation(invalidatingMutationOptions(useQueryClient(), mutationFn, options));
}

/**
 * Fields of an item that touch only the item (written from the answer of its save): nothing reloaded for them
 * (`touchedKeys`).
 * @param {readonly F[]} fields Fields.
 * @returns {Record<F, readonly QueryKey[]>} Each with no query.
 */
export function reloadingNothing<F extends string>(fields: readonly F[]): Record<F, readonly QueryKey[]> {
  return Object.fromEntries(fields.map((field) => [field, []])) as unknown as Record<F, readonly QueryKey[]>;
}

/**
 * Queries a change of some fields of an item refreshes, its item written in the cache from the answer
 * (`useInvalidatingMutation`'s `written`): those of each field given (none: the field touches nothing but its item, a
 * label); a field not listed refreshes `others` (what the whole item touches). Each key once.
 * @param {C} changes Fields given (undefined: not changed).
 * @param {{ [K in keyof C]?: readonly QueryKey[] }} byField Queries each field touches besides its item.
 * @param {readonly QueryKey[]} others Queries any other field refreshes.
 * @returns {QueryKey[]} Keys.
 */
export function touchedKeys<C extends object>(changes: C, byField: { readonly [K in keyof C]?: readonly QueryKey[] }, others: readonly QueryKey[]): QueryKey[] {
  const keys = (Object.keys(changes) as (keyof C)[]).filter((field) => changes[field] !== undefined).flatMap((field) => byField[field] ?? others);
  return [...new Map(keys.map((key) => [JSON.stringify(key), key])).values()];
}


/**
 * Writes an item as saved (the answer of its save) in every list of the queries of a key (the key and those it
 * prefixes) that holds it: the lists of a period, of a project, of a filter… (a query whose data is no list is left
 * as it is). An answer with some fields of the item only (`merged`: its lists hold more, the items of a sheet) is
 * merged into the item held.
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} queryKey Queries (a prefix).
 * @param {T} item Item saved.
 * @param {boolean} [merged] The answer is merged into the item held, its other fields kept. Optional. Default = false (the item replaced).
 * @returns {void}
 */
export function writeInLists<T extends { id: string }>(queryClient: QueryClient, queryKey: QueryKey, item: T, merged = false): void {
  // eslint-disable-next-line no-restricted-syntax -- writeInLists itself.
  queryClient.setQueriesData<T[]>({ queryKey, predicate: (query) => Array.isArray(query.state.data) }, (list) => list && (merged ? patchedById(list, item.id, (held) => ({ ...held, ...item })) : replacedById(list, item)));
}

/**
 * Changes the data of one query in place (an optimistic change), when it is loaded.
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} queryKey Query.
 * @param {(data: D) => D} patch New data, from the current one.
 * @returns {void}
 */
export function patchQuery<D>(queryClient: QueryClient, queryKey: QueryKey, patch: (data: D) => D): void {
  const data = queryClient.getQueryData<D>(queryKey);
  if (data !== undefined) queryClient.setQueryData(queryKey, patch(data));
}

/**
 * List with an item moved to an index (the optimistic order of a drag and drop), null when the item is not in it.
 * @param {readonly T[]} list Items in their order.
 * @param {string} id Item moved.
 * @param {number} index Its new index.
 * @returns {T[] | null} New order.
 */
export function moveToIndex<T extends { id: string }>(list: readonly T[], id: string, index: number): T[] | null {
  const moved = list.find((item) => item.id === id);
  if (!moved) return null;
  // Bounded as the server does (moveInOrder, on the same movedTo): the order shown is the one saved.
  return movedTo(
    list.filter((item) => item.id !== id),
    moved,
    index,
  );
}

/**
 * First item matching in the queries of a key (the key and those it prefixes), as the cache holds them now.
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} queryKey Queries (a prefix).
 * @param {(data: D) => readonly T[] | undefined} items Items of the data of a query.
 * @param {(item: T) => boolean} match Item looked for.
 * @returns {T | undefined} Item, none when not (yet) loaded.
 */
function cachedFind<D, T>(queryClient: QueryClient, queryKey: QueryKey, items: (data: D) => readonly T[] | undefined, match: (item: T) => boolean): T | undefined {
  for (const [, data] of queryClient.getQueriesData<D>({ queryKey })) {
    const found = data === undefined ? undefined : items(data)?.find(match);
    if (found) return found;
  }
  return undefined;
}

/**
 * Item by id in the queries of a key (the key and those it prefixes), as the cache holds them now: a copy just saved,
 * once its mutation refreshed them (a duplicate opens it).
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} queryKey Queries (a prefix).
 * @param {string} id Item.
 * @param {(data: D) => readonly T[] | undefined} items Items of the data of a query.
 * @returns {T | undefined} Item, none when not (yet) loaded.
 */
export function cachedItem<D, T extends { id: string }>(queryClient: QueryClient, queryKey: QueryKey, id: string, items: (data: D) => readonly T[] | undefined): T | undefined {
  return cachedFind(queryClient, queryKey, items, (item: T) => item.id === id);
}

/**
 * Item of the cache, followed as it changes (refreshed, changed elsewhere): the item of a detail panel saved field by
 * field opened on a copy of it (`useFieldSave`'s `saved`), whatever query holds it.
 * @param {QueryKey} queryKey Queries (a prefix).
 * @param {(data: D) => readonly T[] | undefined} items Items of the data of a query.
 * @param {(item: T) => boolean} match Item looked for.
 * @returns {T | undefined} Item as the cache holds it now, none when not (or no longer) there.
 */
export function useCachedItem<D, T>(queryKey: QueryKey, items: (data: D) => readonly T[] | undefined, match: (item: T) => boolean): T | undefined {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    (onChange) => queryClient.getQueryCache().subscribe(onChange),
    () => cachedFind(queryClient, queryKey, items, match),
  );
}
