import { movedTo } from '@ordo/shared';
import { hashKey, MutationObserver, partialMatchKey, useMutation, useQueryClient, type MutateOptions, type MutationOptions, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useId, useSyncExternalStore } from 'react';
import { patchedById, replacedById } from '../lib/sets';
import { GraphQLRequestError, TIMEOUT_CODE } from './graphql-client';

/** Data of the queries holding an item, each by its key, as they were before a change shown at once. */
export type HeldData = readonly (readonly [QueryKey, unknown])[];

/** What a mutation refreshes once done, and what it shows before. */
interface InvalidatingOptions<V, R = unknown> {
  /**
   * Queries refreshed once the mutation is done (with what starts with these keys); or those a change refreshes, from
   * its variables (`touchedKeys`: a label changed refreshes nothing, its item written from the answer by `written`),
   * decided when the mutation starts (a function reading the cache reads it as it was before the change was sent).
   */
  invalidate: readonly QueryKey[] | ((variables: V) => readonly QueryKey[]);
  /** Changes the data shown at once, before the answer; put back as it was on an error. Optional. */
  optimistic?: (queryClient: QueryClient, variables: V) => void;
  /**
   * Puts back on an error only what `optimistic` changed, item by item, instead of the data held before it (a change
   * of other items saved meanwhile stays: pointing two lines one after the other, the first saved and the second
   * failing); given the data held before (for a `queue`, before the first of its changes still waiting). Optional.
   * Default = the data held before put back.
   */
  rollback?: (queryClient: QueryClient, variables: V, before: HeldData) => void;
  /**
   * Queries holding the item the mutation changes, those `optimistic` changes and `written` writes: cancelled before the
   * optimistic change and kept to be put back on an error; one loading when the answer is written (a load started before
   * the save) is refreshed once the save is done. To give with `optimistic` or `written` when `invalidate` is a function.
   * Optional. Default = `invalidate` when it is a list, none when it is a function.
   */
  holds?: readonly QueryKey[];
  /**
   * Writes the answer of the mutation in the cache (the item saved, as the API gives it back) in place of a reload of
   * it: the item shows as saved at once, and `invalidate` lists only what the change touches besides. Optional.
   */
  written?: (queryClient: QueryClient, result: R, variables: V) => void;
  /** Refreshed in the background: the mutation does not wait for the reload (the change is shown already). Optional. Default = false. */
  background?: boolean;
  /**
   * Saves of one thing in a row (the settings of a page changed one after the other): the mutations of the same `id`
   * run one after the other, and the queries are refreshed after the last only, those each of them touches (a reload
   * between two saves would show the first one back for a moment); the answer of a save is written (`written`) only when no newer one waits (it
   * would show the item without the newer change for a moment; the answer of the newer one holds both); a save that
   * fails while a newer one waits leaves the data shown as the newer one changed it; the last one failing puts back
   * the data held before the first of them still waiting (`rollback`: given that data), then writes over it the last
   * answer not written yet (the item as last saved), and reloads the queries holding the item (`holds`). The answer of
   * every save is kept for that (`QUEUE_SAVED`, written or not): the mutations of one queue (several hooks may share
   * an `id`: the lines of an entry and the entry itself) share the same `written` (they give back the same item, one
   * of them writes the answer of another). Its id may follow the variables (a function: the queue of the entry
   * changed, `useInvalidatingMutation` then running each save with it). Optional. Default = each mutation on its own.
   */
  queue?: { id: string } | ((variables: V) => { id: string });
}

/**
 * Data held before the first change still waiting of each queue (by its id): what the last one failing puts back.
 * Kept apart from the options, made again at each render while the saves run.
 */
const QUEUE_BEFORE = new Map<string, HeldData>();

/** Queries the saves of each queue done while a newer one waited refresh (by its id): refreshed after the last one. */
const QUEUE_KEYS = new Map<string, QueryKey[]>();

/**
 * Last answer of each queue running (by its id), written or not, with its variables: written when the last save of the
 * queue fails, the data shown then as last saved.
 */
const QUEUE_SAVED = new Map<string, { result: unknown; variables: unknown }>();

/** A change shown at once whose save runs: the queries holding its item, and those whose load it kept from showing. */
interface ShownChange {
  held: readonly QueryKey[];
  /** Queries loaded while it ran, their answer not shown (it could miss the change): loaded again once it is done. */
  hidden: QueryKey[];
  /** Time (ms since 1970) after which it hides nothing any more, done or not (`HOLD_MS`). */
  until: number;
}

/**
 * Longest time a change shown at once hides the loads of its queries (2 minutes, the longest wait of a request:
 * `REQUEST_TIMEOUT_MS`): a save that never ends never keeps the screens from showing what the server says.
 */
export const HOLD_MS = 120_000;

/** Changes shown at once of a query client whose save runs, and the data each of its queries shows. */
interface ShownState {
  changes: Set<ShownChange>;
  /** Data each query shows (its last data not hidden), by query (`queryHash`; dropped with the query): what a load hidden puts back. */
  shown: Map<string, unknown>;
}

/** State of the changes shown at once, by query client (each followed once). */
// eslint-disable-next-line no-restricted-syntax -- keyed by the query client (gone with it), not by an item of a list.
const SHOWN_STATES = new WeakMap<QueryClient, ShownState>();

/**
 * Changes shown at once of a query client whose save runs, followed once per client: a load of a query one of them
 * holds, landing while it runs, is not shown (its answer, read before the change was saved, would show the item as it
 * was for a moment: the value, the old one, the value again); the data shown stays, and the query is loaded again once
 * the change is done (`hidden`). A load landing once no change holds the query (or once they are all older than
 * `HOLD_MS`) shows as usual.
 * @param {QueryClient} queryClient Query client.
 * @returns {ShownState} Changes running and data shown.
 */
function shownState(queryClient: QueryClient): ShownState {
  const known = SHOWN_STATES.get(queryClient);
  if (known) return known;
  const state: ShownState = { changes: new Set(), shown: new Map() };
  const { changes, shown } = state;
  SHOWN_STATES.set(queryClient, state);
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'removed') shown.delete(event.query.queryHash);
    if (event.type !== 'updated') return;
    const { query, action } = event;
    const now = Date.now();
    // Held too long (a save that never ends): it hides nothing any more.
    for (const change of changes) if (change.until <= now) changes.delete(change);
    const holding = action.type === 'success' && !action.manual && shown.get(query.queryHash) !== undefined ? [...changes].filter((change) => change.held.some((key) => partialMatchKey(query.queryKey, key))) : [];
    if (!holding.length) {
      shown.set(query.queryHash, query.state.data);
      return;
    }
    for (const change of holding) change.hidden.push(query.queryKey);
    // Put back in the same notification: the screens never see the answer hidden.
    queryClient.setQueryData(query.queryKey, shown.get(query.queryHash));
  });
  return state;
}

/**
 * Starts following a change shown at once, once shown (a change that failed to show hides nothing): from now on, a load
 * of the queries holding its item is not shown until it is done, `HOLD_MS` at most (`shownState`).
 * @param {QueryClient} queryClient Query client.
 * @param {readonly QueryKey[]} held Queries holding its item.
 * @returns {ShownChange} Change, to end with `endShownChange`.
 */
function startShownChange(queryClient: QueryClient, held: readonly QueryKey[]): ShownChange {
  const { changes, shown } = shownState(queryClient);
  // The data shown now, the change shown: what a load hidden puts back.
  for (const queryKey of held) for (const query of queryClient.getQueryCache().findAll({ queryKey })) shown.set(query.queryHash, query.state.data);
  const change: ShownChange = { held, hidden: [], until: Date.now() + HOLD_MS };
  changes.add(change);
  return change;
}

/**
 * Stops following a change shown at once (its save done): the loads of its queries show again.
 * @param {QueryClient} queryClient Query client.
 * @param {ShownChange | undefined} change Change.
 * @returns {QueryKey[]} Queries whose load it hid: to load again.
 */
function endShownChange(queryClient: QueryClient, change: ShownChange | undefined): QueryKey[] {
  if (!change) return [];
  SHOWN_STATES.get(queryClient)?.changes.delete(change);
  return change.hidden;
}

/**
 * Whether a save failed for want of an answer in time (`TIMEOUT_CODE`): it may have been saved all the same.
 * @param {unknown} error Error of the save.
 * @returns {boolean} Not answered in time.
 */
const unanswered = (error: unknown): boolean => error instanceof GraphQLRequestError && error.code === TIMEOUT_CODE;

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
   * Id of the queue of a save, none when each mutation is on its own.
   * @param {V} variables Variables.
   * @returns {string | undefined} Id.
   */
  const queueOf = (variables: V): string | undefined => (typeof queue === 'function' ? queue(variables) : queue)?.id;
  /**
   * Whether another mutation of the queue of a save is pending (waiting behind the one running), the one running counted.
   * @param {V} variables Variables.
   * @returns {boolean} Another one pending.
   */
  const othersQueued = (variables: V) => {
    const id = queueOf(variables);
    return id !== undefined && queryClient.isMutating({ predicate: (mutation) => mutation.options.scope?.id === id }) > 1;
  };
  return {
    mutationFn,
    // A queue following the variables: its scope given to each save (`queuedMutate`).
    scope: queue && typeof queue !== 'function' ? { id: queue.id } : undefined,
    onMutate: async (variables) => {
      // Decided before the change is sent: the cache read as it was (a reload meanwhile would show the change).
      const keys = keysOf(variables);
      if (!optimistic) return { previous: [], stale: [], keys };
      // Loads cancelled for the change shown at once: loaded again once the save is done.
      const stale = loading();
      await Promise.all(held.map((queryKey) => queryClient.cancelQueries({ queryKey })));

      const current = held.flatMap((queryKey) => queryClient.getQueriesData({ queryKey }));
      // In a queue: the data before the first change still waiting (those after it show changes not saved yet).
      const id = queueOf(variables);
      const previous = (id !== undefined && QUEUE_BEFORE.get(id)) || current;
      if (id !== undefined) QUEUE_BEFORE.set(id, previous);
      optimistic(queryClient, variables);
      // Shown: a load started from now on, landing before the save is done, is not shown (it could miss the change).
      return { previous, stale, keys, shown: startShownChange(queryClient, held) };
    },
    onSuccess: async (result, variables, context) => {
      // Every answer of a queue kept: written over what the last one failing puts back.
      const id = queueOf(variables);
      if (id !== undefined) QUEUE_SAVED.set(id, { result, variables });
      // A newer save of the queue waiting: its answer, written once it is done, holds this one too.
      if (!written || othersQueued(variables)) return;
      // Loads started before the save, cancelled (they would show the item as it was): loaded again once it is done.
      const loads = loading();
      await Promise.all(loads.map((queryKey) => queryClient.cancelQueries({ queryKey, exact: true })));
      written(queryClient, result, variables);
      context?.stale.push(...loads);
    },
    // A newer save of the queue waiting holds the data shown: kept, the refresh after it shows what was saved.
    // An item-by-item rollback undoes this change only (a change saved meanwhile stays).
    // The last one failing after a save of the queue whose answer waited: that answer written over what is put back
    // (the data shown as last saved, not as before the first save).
    // Not answered in time: maybe saved all the same, nothing put back (the queries holding the item read again once it
    // is done, `onSettled`: the data shown is the server's).
    onError: (error, variables, context) => {
      if (othersQueued(variables) || unanswered(error)) return;
      if (rollback) rollback(queryClient, variables, context?.previous ?? []);
      else context?.previous.forEach(([queryKey, data]) => queryClient.setQueryData(queryKey, data));
      const id = queueOf(variables);
      const saved = id !== undefined && QUEUE_SAVED.get(id);
      if (written && saved) written(queryClient, saved.result as R, saved.variables as V);
    },
    onSettled: async (_result, error, variables, context) => {
      // Done: the loads of its queries show again; those it hid are loaded again (a change still running hides them
      // until it is done too).
      context?.stale.push(...endShownChange(queryClient, context.shown));
      // A save of the queue still waiting: the refresh comes after it, with what this one touches.
      const id = queueOf(variables);
      const own = context?.keys ?? keysOf(variables);
      if (othersQueued(variables)) {
        // Its loads to redo too (cancelled or hidden for it), with the refresh after the last one.
        if (id !== undefined) QUEUE_KEYS.set(id, [...(QUEUE_KEYS.get(id) ?? []), ...own, ...(context?.stale ?? [])]);
        return;
      }
      // The last one of a queue failing, or one not answered in time (maybe saved): the queries holding the item read
      // again too (what is shown is put together, or the server's).
      const touched = [...(id !== undefined ? (QUEUE_KEYS.get(id) ?? []) : []), ...own, ...((id !== undefined && error) || unanswered(error) ? held : [])];
      if (id !== undefined) {
        QUEUE_BEFORE.delete(id);
        QUEUE_KEYS.delete(id);
        QUEUE_SAVED.delete(id);
      }
      const keys = [...new Map(touched.map((queryKey) => [hashKey(queryKey), queryKey])).values()];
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
  previous: HeldData;
  /** Queries holding the item whose load was cancelled for the change of the cache (each by its own key): refreshed once it is done. */
  stale: QueryKey[];
  /** Queries refreshed once it is done, decided when it started (`invalidate`). */
  keys: readonly QueryKey[];
  /** The change shown at once, followed while its save runs (its loads hidden). Optional. Default = none (no optimistic change). */
  shown?: ShownChange;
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
  const queryClient = useQueryClient();
  // Key of the saves of this hook (a queue following the variables: run apart, counted by it).
  const mutationKey = ['queued-save', useId()];
  const built = { ...invalidatingMutationOptions(queryClient, mutationFn, options), mutationKey };
  const mutation = useMutation(built);
  const { queue } = options;
  const running = useQueuedSaves(queryClient, mutationKey, typeof queue === 'function');
  // Its callbacks run for each call (TanStack Query runs those of the last one only). The variables as given (`mutateAsync`
  // types them as a rest of arguments, none for a mutation without variables).
  if (typeof queue !== 'function') return { ...mutation, mutate: everyCallMutate(queryClient, mutationKey, (variables: V) => mutation.mutateAsync(...([variables] as Parameters<typeof mutation.mutateAsync>))) };
  // A queue following the variables: each save run in its own queue; `isPending` while one of them runs or waits
  // (the other fields of the state, `data`, `error`…, do not follow them: their callbacks and promises tell them).
  return {
    ...mutation,
    isPending: running > 0,
    isIdle: running === 0,
    mutate: (variables: V, callbacks?: MutateOptions<R, Error, V, MutationContext>) => void queuedMutate(queryClient, built, queue(variables).id, variables, callbacks).catch(() => undefined),
    mutateAsync: (variables: V, callbacks?: MutateOptions<R, Error, V, MutationContext>) => queuedMutate(queryClient, built, queue(variables).id, variables, callbacks),
  };
}

/**
 * `mutate` of a mutation whose callbacks (`onSuccess`, `onError`, `onSettled`) run for each call, even when another call
 * of the same hook came meanwhile, or once its screen is closed: TanStack Query runs those of the last call only, while
 * its screen is shown (two boxes ticked one after the other, the first one failing, put back without its error told).
 * The callbacks get no result of `onMutate` (none of the app reads it).
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} mutationKey Key of the saves of the hook.
 * @param {(variables: V) => Promise<R>} mutateAsync Save, its promise settled for each call.
 * @returns {(variables: V, callbacks?: MutateOptions<R, Error, V, unknown>) => void} Mutate.
 */
export function everyCallMutate<V, R>(queryClient: QueryClient, mutationKey: QueryKey, mutateAsync: (variables: V) => Promise<R>) {
  return (variables: V, callbacks?: MutateOptions<R, Error, V, unknown>): void => {
    const context = { client: queryClient, meta: undefined, mutationKey };
    void mutateAsync(variables).then(
      (result) => {
        callbacks?.onSuccess?.(result, variables, undefined, context);
        callbacks?.onSettled?.(result, null, variables, undefined, context);
      },
      (error: Error) => {
        callbacks?.onError?.(error, variables, undefined, context);
        callbacks?.onSettled?.(undefined, error, variables, undefined, context);
      },
    );
  };
}

/**
 * Saves of a hook still running or waiting in their queues (`queue` following the variables), read only by such a
 * hook: any other hook neither subscribes to the mutations nor counts them (each row of a table holds several
 * mutations: counting them all at each change of any mutation made a table's first render quadratic).
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} mutationKey Key of the saves of the hook.
 * @param {boolean} queued Its queue follows the variables.
 * @returns {number} Saves running or waiting (0 for a hook without such a queue).
 */
function useQueuedSaves(queryClient: QueryClient, mutationKey: QueryKey, queued: boolean): number {
  const subscribe = useCallback((changed: () => void) => (queued ? queryClient.getMutationCache().subscribe(changed) : () => undefined), [queryClient, queued]);
  return useSyncExternalStore(subscribe, () => (queued ? queryClient.isMutating({ mutationKey }) : 0));
}

/**
 * Runs a save of a mutation of the app in a queue (`queue` following the variables): the mutations of the same `id`
 * one after the other (`scope` of TanStack Query).
 * @param {QueryClient} queryClient Query client.
 * @param {MutationOptions<R, Error, V, MutationContext>} options Options of the mutation (`invalidatingMutationOptions`).
 * @param {string} id Queue.
 * @param {V} variables Variables.
 * @param {MutateOptions<R, Error, V, MutationContext>} [callbacks] Callbacks of this save. Optional.
 * @returns {Promise<R>} Answer.
 */
export function queuedMutate<V, R>(queryClient: QueryClient, options: MutationOptions<R, Error, V, MutationContext>, id: string, variables: V, callbacks?: MutateOptions<R, Error, V, MutationContext>): Promise<R> {
  return new MutationObserver(queryClient, { ...options, scope: { id } }).mutate(variables, callbacks);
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
 * as it is). An answer with some fields of the item only (`merged`: its lists hold more, the items of a list) is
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

/** Which queries a reading of the cache looks in. */
export interface CachedFindOptions {
  /**
   * Only the queries in use (`type: 'active'`: a page or a component shows them), the most recently updated first: an
   * item left in an older query no longer shown (another period) is not read. Optional. Default = every query, in the
   * order of the cache.
   */
  active?: boolean;
}

/**
 * First item matching in the queries of a key (the key and those it prefixes), as the cache holds them now.
 * @param {QueryClient} queryClient Query client.
 * @param {QueryKey} queryKey Queries (a prefix).
 * @param {(data: D) => readonly T[] | undefined} items Items of the data of a query.
 * @param {(item: T) => boolean} match Item looked for.
 * @param {CachedFindOptions} [options] Queries looked in. Optional. Default = all.
 * @returns {T | undefined} Item, none when not (yet) loaded.
 */
export function cachedFind<D, T>(queryClient: QueryClient, queryKey: QueryKey, items: (data: D) => readonly T[] | undefined, match: (item: T) => boolean, { active = false }: CachedFindOptions = {}): T | undefined {
  const datas = active
    ? queryClient
        .getQueryCache()
        .findAll({ queryKey, type: 'active' })
        .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
        .map((query) => query.state.data as D | undefined)
    : queryClient.getQueriesData<D>({ queryKey }).map(([, data]) => data);
  for (const data of datas) {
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
 * @param {CachedFindOptions} [options] Queries looked in (`active`: those in use only). Optional. Default = all.
 * @returns {T | undefined} Item as the cache holds it now, none when not (or no longer) there.
 */
export function useCachedItem<D, T>(queryKey: QueryKey, items: (data: D) => readonly T[] | undefined, match: (item: T) => boolean, options?: CachedFindOptions): T | undefined {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    (onChange) => queryClient.getQueryCache().subscribe(onChange),
    () => cachedFind(queryClient, queryKey, items, match, options),
  );
}

/**
 * How the changes of an object saved field by field apply (`objectPatchOptions`): by default a change is some fields of
 * it, set over the others; an object whose change goes deeper (a field changed part by part) gives both ways.
 */
export interface ObjectPatchMerge<T, P> {
  /** Object once a change is applied. */
  merge: (value: T, patch: P) => T;
  /** Change putting back what a change replaced, read from the object before it. */
  before: (old: T, patch: P) => P;
}

/**
 * Optimistic change and rollback of the saves of some fields of one object held in a query (a set of settings saved
 * field by field, with a `queue`): the fields sent merged into it at once (the data shown is the last value sent); on
 * an error, only the fields this save sent put back as they were before the first change still waiting, the others
 * kept as shown. Nothing changes while the query is not loaded.
 * @param {QueryKey} queryKey Query holding the object.
 * @param {(data: D) => T} read Object, in the data of the query.
 * @param {(data: D, value: T) => D} write Data of the query with the object changed.
 * @param {ObjectPatchMerge<T, P>} [merge] How a change applies and is put back. Optional. Default = its fields set over the others.
 * @returns {{ optimistic: (queryClient: QueryClient, variables: P) => void, rollback: (queryClient: QueryClient, variables: P, before: HeldData) => void }} Options of `useInvalidatingMutation`.
 */
export function objectPatchOptions<D, T extends object, P extends object = Partial<T>>(
  queryKey: QueryKey,
  read: (data: D) => T,
  write: (data: D, value: T) => D,
  merge: ObjectPatchMerge<T, P> = {
    merge: (value, patch) => ({ ...value, ...patch }),
    before: (old, patch) => Object.fromEntries(Object.keys(patch).map((field) => [field, (old as Record<string, unknown>)[field]])) as P,
  },
) {
  /**
   * Applies a change to the object held.
   * @param {QueryClient} queryClient Query client.
   * @param {P} patch Change.
   * @returns {void}
   */
  const change = (queryClient: QueryClient, patch: P) => queryClient.setQueryData<D>(queryKey, (data) => data && write(data, merge.merge(read(data), patch)));
  return {
    optimistic: (queryClient: QueryClient, variables: P) => change(queryClient, variables),
    rollback: (queryClient: QueryClient, variables: P, before: HeldData) => {
      const held = before.find(([key]) => hashKey(key) === hashKey(queryKey))?.[1] as D | undefined;
      if (held === undefined) return;
      change(queryClient, merge.before(read(held), variables));
    },
  };
}
