import { MutationObserver, QueryClient, QueryObserver, type QueryKey } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { invalidatingMutationOptions, objectPatchOptions, touchedKeys } from '../src/api/mutation';
import { patchedById, replacedById } from '../src/lib/sets';

interface Item {
  id: string;
  label: string;
  dueDate: string | null;
}

interface Items {
  items: Item[];
}

/** Items list as the cache holds it, with what an item follows elsewhere (a list of tasks under the same root). */
const ROOT = ['items'] as const;
const FOLLOWING = [...ROOT, 'following'] as const;

/** A page of the app: its query client, the items the server holds, the loads made and the delay of the next one. */
interface Page {
  queryClient: QueryClient;
  server: Items;
  fetches: string[];
  /** Delay of the loads of the items list (ms): a load in flight while the item is saved. */
  delay: { ms: number };
  stop: () => void;
}

/**
 * Waits some time.
 * @param {number} ms Milliseconds.
 * @returns {Promise<void>} Done.
 */
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Query client with the queries a page shows (observed, so refreshed when invalidated), the data the server holds, and
 * the loads they make.
 * @returns {Page} Page.
 */
function page(): Page {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const server: Items = { items: [{ id: 'a', label: 'Avant', dueDate: null }, { id: 'b', label: 'Autre', dueDate: null }] };
  const fetches: string[] = [];
  const delay = { ms: 0 };
  /**
   * Observes a query, its data loaded from the server.
   * @param {QueryKey} queryKey Key.
   * @param {() => unknown} read What the server gives (read when the load starts).
   * @returns {() => void} End of the observer.
   */
  const observed = (queryKey: QueryKey, read: () => unknown) => {
    queryClient.setQueryData(queryKey, read());
    return new QueryObserver(queryClient, {
      queryKey,
      queryFn: async () => {
        fetches.push(JSON.stringify(queryKey));
        const data = read();
        await wait(queryKey === ROOT ? delay.ms : 0);
        return data;
      },
    }).subscribe(() => undefined);
  };
  const stops = [observed(ROOT, () => structuredClone(server)), observed(FOLLOWING, () => ['x'])];
  return { queryClient, server, fetches, delay, stop: () => stops.forEach((stop) => stop()) };
}

/**
 * Saves a patch of item « a » through a mutation of the app, its answer the item as saved (the server changed).
 * @param {Page} on Page.
 * @param {Partial<Item>} input Fields changed.
 * @param {object} [options] How it is saved. Optional.
 * @param {'patch' | 'reload'} [options.mode] Patch (answer written, keys touched only) or the former save (everything under the root reloaded). Optional. Default = patch.
 * @param {boolean} [options.fails] The request fails. Optional. Default = false.
 * @param {boolean} [options.optimistic] The label shown at once. Optional. Default = false.
 * @returns {Promise<string[]>} Requests sent.
 */
async function save(on: Page, input: Partial<Item>, { mode = 'patch', fails = false, optimistic = false }: { mode?: 'patch' | 'reload'; fails?: boolean; optimistic?: boolean } = {}): Promise<string[]> {
  const sent: string[] = [];
  /**
   * Request of the save.
   * @param {{ input: Partial<Item> }} variables Fields changed.
   * @returns {Promise<Item>} Item saved.
   */
  const mutationFn = async ({ input: changes }: { input: Partial<Item> }) => {
    sent.push(`mutation ${JSON.stringify(changes)}`);
    if (fails) throw new Error('Refusé.');
    on.server.items = patchedById(on.server.items, 'a', (item) => ({ ...item, ...changes }));
    return on.server.items[0];
  };
  const options =
    mode === 'patch'
      ? invalidatingMutationOptions(on.queryClient, mutationFn, {
          invalidate: ({ input: changes }) => touchedKeys(changes, { label: [] }, [FOLLOWING]),
          holds: [ROOT],
          optimistic: optimistic ? (client, { input: changes }) => client.setQueryData<Items>(ROOT, (data) => data && { items: patchedById(data.items, 'a', (item) => ({ ...item, ...changes })) }) : undefined,
          written: (client, item) => client.setQueryData<Items>(ROOT, (data) => data && { items: replacedById(data.items, item) }),
        })
      : invalidatingMutationOptions(on.queryClient, mutationFn, { invalidate: [ROOT] });
  await new MutationObserver(on.queryClient, options).mutate({ input }).catch(() => undefined);
  return sent;
}

describe('save of a field: its answer written in the cache, only what it touches reloaded', () => {
  it('a label: one request, nothing reloaded, the item shown as saved', async () => {
    const on = page();
    expect(await save(on, { label: 'Après' })).toEqual(['mutation {"label":"Après"}']);
    expect(on.fetches).toEqual([]);
    expect(on.queryClient.getQueryData<Items>(ROOT)?.items).toEqual([
      { id: 'a', label: 'Après', dueDate: null },
      { id: 'b', label: 'Autre', dueDate: null },
    ]);
    on.stop();
  });

  it('a field others follow: its answer written, what follows it reloaded only', async () => {
    const on = page();
    await save(on, { dueDate: '2026-12-24' });
    expect(on.fetches).toEqual([JSON.stringify(FOLLOWING)]);
    expect(on.queryClient.getQueryData<Items>(ROOT)?.items[0].dueDate).toBe('2026-12-24');
    on.stop();
  });

  it('the former save of a label: every query under the root reloaded', async () => {
    const on = page();
    await save(on, { label: 'Après' }, { mode: 'reload' });
    expect(on.fetches.sort()).toEqual([JSON.stringify(ROOT), JSON.stringify(FOLLOWING)].sort());
    on.stop();
  });

  it('a request that fails after a change shown at once: the data put back as it was', async () => {
    const on = page();
    await save(on, { label: 'Après' }, { fails: true, optimistic: true });
    expect(on.queryClient.getQueryData<Items>(ROOT)?.items[0].label).toBe('Avant');
    on.stop();
  });

  it('a load of the list started before the save: loaded again once saved, the item as saved shown', async () => {
    const on = page();
    on.delay.ms = 20;
    // A load started elsewhere (another save, the focus back), reading the server before the save.
    void on.queryClient.invalidateQueries({ queryKey: ROOT, exact: true });
    await save(on, { label: 'Après' });
    on.delay.ms = 0;
    await wait(40);
    expect(on.fetches.filter((key) => key === JSON.stringify(ROOT))).toHaveLength(2);
    expect(on.queryClient.getQueryData<Items>(ROOT)?.items[0].label).toBe('Après');
    on.stop();
  });
});

describe('loads cancelled by a save', () => {
  it('a load of another query of the item started before the save: loaded again, once', async () => {
    const on = page();
    void on.queryClient.invalidateQueries({ queryKey: FOLLOWING, exact: true });
    await save(on, { label: 'Après' });
    await wait(10);
    expect(on.fetches.filter((key) => key === JSON.stringify(FOLLOWING))).toHaveLength(2);
    expect(on.queryClient.getQueryState(FOLLOWING)?.status).toBe('success');
    on.stop();
  });

  it('a first load (no data yet) under way during the save: it ends with its data', async () => {
    const on = page();
    const key = [...ROOT, 'first'];
    const stop = new QueryObserver(on.queryClient, { queryKey: key, queryFn: async () => (await wait(10), 'data') }).subscribe(() => undefined);
    await save(on, { label: 'Après' });
    await wait(30);
    expect(on.queryClient.getQueryData(key)).toBe('data');
    stop();
    on.stop();
  });

  it('a load the save refreshes anyway: loaded again once only', async () => {
    const on = page();
    on.delay.ms = 20;
    void on.queryClient.invalidateQueries({ queryKey: ROOT, exact: true });
    await save(on, { label: 'Après' }, { mode: 'reload' });
    on.delay.ms = 0;
    await wait(40);
    expect(on.fetches.filter((key) => key === JSON.stringify(ROOT))).toHaveLength(2);
    on.stop();
  });
});

describe('saves of a queue, an object saved field by field (objectPatchOptions)', () => {
  /** Settings held by a query. */
  type Settings = { a: number; b: number };
  const SETTINGS = ['settings'] as const;

  /**
   * Two saves of a queue in a row, each failing or not: what each one sends, the settings shown along the way, the
   * failures told.
   * @param {[Partial<Settings>, Partial<Settings>]} changes Fields of each save.
   * @param {[boolean, boolean]} fails Each save fails.
   * @returns {Promise<{ sent: Partial<Settings>[], shown: Settings[], failures: number }>} Sent, shown (once both started, after the first ended, after the second ended), failures.
   */
  async function twoSaves(changes: [Partial<Settings>, Partial<Settings>], fails: [boolean, boolean]) {
    const queryClient = new QueryClient();
    queryClient.setQueryData<Settings>(SETTINGS, { a: 1, b: 1 });
    const sent: Partial<Settings>[] = [];
    const gates: (() => void)[] = [];
    /**
     * Request of a save: it ends once let go (`gates`), failing or not.
     * @param {Partial<Settings>} input Fields sent.
     * @returns {Promise<Settings>} Settings saved.
     */
    const mutationFn = async (input: Partial<Settings>) => {
      const index = sent.push(input) - 1;
      await new Promise<void>((resolve) => gates.push(resolve));
      if (fails[index]) throw new Error('Refusé.');
      return { a: 1, b: 1, ...input };
    };
    const options = invalidatingMutationOptions(queryClient, mutationFn, {
      invalidate: [],
      holds: [SETTINGS],
      queue: { id: 'settings' },
      ...objectPatchOptions<Settings, Settings>(SETTINGS, (settings) => settings, (_settings, changed) => changed),
    });
    let failures = 0;
    const shown: Settings[] = [];
    const runs = changes.map((input) => new MutationObserver(queryClient, options).mutate(input).catch(() => (failures += 1)));
    await wait(0);
    shown.push(queryClient.getQueryData<Settings>(SETTINGS)!);
    for (const run of runs) {
      gates.shift()?.();
      await run;
      await wait(0);
      shown.push(queryClient.getQueryData<Settings>(SETTINGS)!);
    }
    return { sent, shown, failures };
  }

  it('the first one failing while the second waits: the second sent with its own fields, nothing put back until the last fails, then only its fields', async () => {
    const { sent, shown, failures } = await twoSaves([{ a: 2 }, { b: 3 }], [true, true]);
    expect(sent).toEqual([{ a: 2 }, { b: 3 }]);
    expect(failures).toBe(2);
    expect(shown).toEqual([
      { a: 2, b: 3 },
      { a: 2, b: 3 },
      // Its field as it was before the first change waiting; the other one shown until the settings are read again.
      { a: 2, b: 1 },
    ]);
  });

  it('the same field changed twice, both failing: put back as it was before the first one', async () => {
    const { shown } = await twoSaves([{ a: 2 }, { a: 3 }], [true, true]);
    expect(shown[2]).toEqual({ a: 1, b: 1 });
  });

  it('the last one saved: nothing put back', async () => {
    const { shown, failures } = await twoSaves([{ a: 2 }, { b: 3 }], [true, false]);
    expect(failures).toBe(1);
    expect(shown[2]).toEqual({ a: 2, b: 3 });
  });
});

describe('objectPatchOptions: a change that goes part by part (merge)', () => {
  /** Settings with a field changed part by part. */
  type Parts = { a: number; parts: { x: number; y: number } };
  /** A change: its fields, its parts. */
  type PartsPatch = { a?: number; parts?: Partial<Parts['parts']> };
  const KEY = ['parts'] as const;
  const merge = {
    merge: (value: Parts, patch: PartsPatch): Parts => ({ ...value, ...patch, parts: { ...value.parts, ...patch.parts } }),
    before: (old: Parts, patch: PartsPatch): PartsPatch => (patch.parts ? { parts: Object.fromEntries(Object.keys(patch.parts).map((key) => [key, old.parts[key as 'x' | 'y']])) } : {}),
  };

  it('shows the part sent over the others, and puts back only that part on a failure', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData<Parts>(KEY, { a: 1, parts: { x: 1, y: 1 } });
    const options = objectPatchOptions<Parts, Parts, PartsPatch>(KEY, (value) => value, (_value, changed) => changed, merge);
    const before = [[KEY, queryClient.getQueryData(KEY)]] as Parameters<typeof options.rollback>[2];
    options.optimistic(queryClient, { parts: { x: 2 } });
    options.optimistic(queryClient, { parts: { y: 3 } });
    expect(queryClient.getQueryData(KEY)).toEqual({ a: 1, parts: { x: 2, y: 3 } });
    options.rollback(queryClient, { parts: { y: 3 } }, before);
    expect(queryClient.getQueryData(KEY)).toEqual({ a: 1, parts: { x: 2, y: 1 } });
  });
});

describe('touchedKeys', () => {
  it('a field listed touches its keys, a field not listed the others, each key once, undefined fields left out', () => {
    expect(touchedKeys({ label: 'A' }, { label: [] }, [ROOT])).toEqual([]);
    expect(touchedKeys({ label: 'A', dueDate: null }, { label: [] }, [ROOT])).toEqual([ROOT]);
    expect(touchedKeys({ label: 'A', dueDate: undefined }, { label: [FOLLOWING], dueDate: [ROOT] }, [])).toEqual([FOLLOWING]);
    expect(touchedKeys({ label: 'A', other: 1 }, { label: [ROOT] }, [ROOT])).toEqual([ROOT]);
  });

  it('replacedById and patchedById: the item of the same id replaced or changed, a list without it unchanged', () => {
    const list = [{ id: 'a', label: 'A', dueDate: null }];
    expect(replacedById(list, { id: 'a', label: 'B', dueDate: null })).toEqual([{ id: 'a', label: 'B', dueDate: null }]);
    expect(replacedById(list, { id: 'z', label: 'Z', dueDate: null })).toEqual(list);
    expect(patchedById(list, 'a', (item) => ({ ...item, label: 'C' }))).toEqual([{ id: 'a', label: 'C', dueDate: null }]);
  });
});
