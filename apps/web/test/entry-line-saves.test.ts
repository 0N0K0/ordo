import { MutationObserver, QueryClient, type QueryKey } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { invalidatingMutationOptions, queuedMutate, type HeldData } from '../src/api/mutation';
import { TREASURY_ENTRY_KEYS, treasuryBudgetChartKey, treasuryBudgetsKey, treasuryCardDebitsKey, treasuryLoansKey, treasuryProjectionKey, treasurySettingsKey } from '../src/api/query-keys';
import { entryQueue, heldEntry, withLineBack, withLineFields } from '../src/features/treasury/api/entry-cache';
import { lineListChanges, linePatch } from '../src/features/treasury/lib/entry-patch';
import { lineLinked, type AnyEntry } from '../src/features/treasury/lib/entry-env';
import { newSplitLine } from '../src/features/treasury/lib/lines';
import { lineSetTouchedKeys, lineTouchedKeys } from '../src/features/treasury/lib/touched-keys';

/** What the money of a line follows. */
const MONEY = [treasuryProjectionKey, treasuryBudgetsKey, treasuryBudgetChartKey, treasuryLoansKey, treasuryCardDebitsKey];

describe('what a change of a line reloads besides its entry written from the answer', () => {
  it('never the accounts nor the documents: its label the loans; its link or documents nothing; its value what follows its money', () => {
    expect(lineTouchedKeys({ label: 'Pain' }, false)).toEqual([treasuryLoansKey]);
    expect(lineTouchedKeys({ url: 'https://exemple.fr', libraryDocumentIds: [], projectId: null, counterpartyId: null }, false)).toEqual([]);
    expect(lineTouchedKeys({ value: -5 }, false)).toEqual(MONEY);
    expect(lineTouchedKeys({ mode: 'PERCENT', value: 50 }, false)).toEqual(MONEY);
  });

  it('its beneficiary, categories or context: the settings too (their lines counted)', () => {
    expect(lineTouchedKeys({ categoryIds: ['food'] }, false)).toEqual([...MONEY, treasurySettingsKey]);
    expect(lineTouchedKeys({ memberId: null, relationId: 'granny', loan: false }, false)).toEqual([...MONEY, treasurySettingsKey]);
  });

  it('the movements only when they show it: its links, or its label or amount once it or its entry is linked', () => {
    expect(lineTouchedKeys({ value: -5 }, false)).not.toEqual(expect.arrayContaining([TREASURY_ENTRY_KEYS[0]]));
    expect(lineTouchedKeys({ label: 'Pain' }, true)).toEqual([treasuryLoansKey, ...TREASURY_ENTRY_KEYS]);
    expect(lineTouchedKeys({ value: -5 }, true)).toEqual([...MONEY, ...TREASURY_ENTRY_KEYS]);
    expect(lineTouchedKeys({ linkedLineIds: ['other'] }, false)).toEqual([...TREASURY_ENTRY_KEYS, ...MONEY]);
  });

  it('a line added or removed: its money and the settings; the movements when linked', () => {
    expect(lineSetTouchedKeys(false)).toEqual([...MONEY, treasurySettingsKey]);
    expect(lineSetTouchedKeys(true)).toEqual([...MONEY, treasurySettingsKey, ...TREASURY_ENTRY_KEYS]);
  });
});

describe('patch of a line: the fields changed only', () => {
  const line = newSplitLine({ id: 'line', value: 30, label: 'Pain', categoryIds: ['food'] });

  it('one field: that field alone, never its id nor its links as shown', () => {
    expect(linePatch({ label: 'Lait' }, line, 'OUT')).toEqual({ label: 'Lait' });
    expect(linePatch({ links: [], linkedLineIds: [], linkedEntryIds: [] }, line, 'OUT')).toEqual({ linkedLineIds: [], linkedEntryIds: [] });
  });

  it('its value signed by the direction of its entry; its unit changed, its value with it', () => {
    expect(linePatch({ value: 20 }, line, 'OUT')).toEqual({ value: -20 });
    expect(linePatch({ value: 20 }, line, 'IN')).toEqual({ value: 20 });
    expect(linePatch({ mode: 'PERCENT' }, line, 'OUT')).toEqual({ mode: 'PERCENT', value: 30 });
  });
});

/** An entry of the cache with three lines. */
const ENTRY = {
  id: 'entry',
  pointed: false,
  lines: [
    { id: 'a', label: 'A', value: -10, documents: [] },
    { id: 'b', label: 'B', value: -20, documents: [] },
    { id: 'c', label: 'C', value: -30, documents: [] },
  ],
};

describe('a line shown at once in its entry of the cache', () => {
  it('its fields changed: those a line shows, its documents and links once saved', () => {
    const changed = withLineFields(ENTRY, 'b', { label: 'Pain', libraryDocumentIds: ['doc'] });
    expect(changed.lines[1]).toEqual({ id: 'b', label: 'Pain', value: -20, documents: [] });
    expect(changed.lines[0]).toBe(ENTRY.lines[0]);
  });

  it('removed then put back on an error: in its place, a line added meanwhile kept', () => {
    const removed = { ...ENTRY, lines: [ENTRY.lines[0], ENTRY.lines[2], { id: 'd', label: 'D', value: -5, documents: [] }] };
    expect(withLineBack(removed, ENTRY, 'b').lines.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(withLineBack(ENTRY, ENTRY, 'b')).toBe(ENTRY);
  });

  it('the entry held before a change: from a list, or alone', () => {
    const held: HeldData = [
      [['accounting', 'treasury', 'search', 'x'], [{ id: 'entry', label: 'Courses' }]],
      [['accounting', 'treasury', 'entries'], [ENTRY]],
    ];
    expect(heldEntry(held, 'entry')).toBe(ENTRY);
    expect(heldEntry([[['accounting', 'treasury', 'entry', 'entry'], ENTRY]], 'entry')).toBe(ENTRY);
    expect(heldEntry([], 'entry')).toBeUndefined();
  });
});

describe('saves of one queue with their answer written', () => {
  /**
   * Two saves of the lines of an entry in a row, each answering the entry as saved: what is shown along the way, and
   * the queries refreshed.
   * @returns {Promise<{ shown: string[], refreshed: string[] }>} Labels shown (once both started, after the first answer, after the second), keys refreshed.
   */
  async function twoSaves() {
    const queryClient = new QueryClient();
    const key = ['entry'] as const;
    queryClient.setQueryData(key, { a: 'A', b: 'B' });
    const server = { a: 'A', b: 'B' };
    const gates: (() => void)[] = [];
    const refreshed: string[] = [];
    queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'invalidate') refreshed.push(JSON.stringify(event.query.queryKey));
    });
    // Queries the saves touch, observed: invalidated once done.
    for (const queryKey of [['budgets'], ['settings']] as QueryKey[]) queryClient.setQueryData(queryKey, 1);
    const options = invalidatingMutationOptions(
      queryClient,
      async (change: { field: 'a' | 'b'; value: string }) => {
        await new Promise<void>((resolve) => gates.push(resolve));
        server[change.field] = change.value;
        return { ...server };
      },
      {
        invalidate: ({ field }) => (field === 'a' ? [['settings']] : [['budgets']]),
        holds: [key],
        optimistic: (client, { field, value }) => client.setQueryData<Record<string, string>>(key, (data) => ({ ...data, [field]: value })),
        written: (client, saved) => client.setQueryData(key, saved),
        queue: { id: 'entry-lines' },
        background: true,
      },
    );
    const shown: string[] = [];
    const show = () => shown.push(Object.values(queryClient.getQueryData<Record<string, string>>(key) ?? {}).join(''));
    const runs = [
      { field: 'a' as const, value: 'X' },
      { field: 'b' as const, value: 'Y' },
    ].map((change) => new MutationObserver(queryClient, options).mutate(change));
    await new Promise((resolve) => setTimeout(resolve, 0));
    show();
    for (const run of runs) {
      gates.shift()?.();
      await run;
      await new Promise((resolve) => setTimeout(resolve, 0));
      show();
    }
    return { shown, refreshed };
  }

  it('the first answer not written while the second waits (it would show the second change undone); both refreshes after the last', async () => {
    const { shown, refreshed } = await twoSaves();
    expect(shown).toEqual(['XY', 'XY', 'XY']);
    expect(refreshed.sort()).toEqual(['["budgets"]', '["settings"]']);
  });
});

describe('links and documents of a line sent as what is added and removed', () => {
  const shown = newSplitLine({ id: 'line', libraryDocumentIds: ['invoice'], linkedLineIds: ['b'], label: 'Pain' });

  it('the lists changed told against the line as shown, its other fields kept as they are', () => {
    const { changes, lists } = lineListChanges({ libraryDocumentIds: ['invoice', 'receipt'], linkedLineIds: [], links: [], label: 'Lait' }, shown);
    expect(lists).toEqual({ libraryDocumentIds: { added: ['receipt'], removed: [] }, linkedLineIds: { added: [], removed: ['b'] } });
    expect(changes).toEqual({ links: [], label: 'Lait' });
  });

  it('a list unchanged: nothing sent for it', () => {
    expect(lineListChanges({ linkedLineIds: ['b'] }, shown).lists).toEqual({});
  });
});

describe('a line shown by other movements: they are reloaded when it changes', () => {
  /**
   * An entry with one line, as `lineLinked` reads it.
   * @param {Record<string, unknown>} fields Fields that differ.
   * @param {Record<string, unknown>} [line] Fields of its line that differ. Optional. Default = none.
   * @returns {AnyEntry} Entry.
   */
  const entryWith = (fields: Record<string, unknown>, line: Record<string, unknown> = {}) =>
    ({ linkedEntries: [], linkedByLines: [], realizedForecast: null, realizations: [], lines: [{ id: 'line', realizedForecast: null, ...line }], ...fields }) as unknown as AnyEntry;
  const line = newSplitLine({ id: 'line' });

  it('a line realizing an occurrence of a forecast, or a part of a forecast realized: shown by the forecasts', () => {
    expect(lineLinked(entryWith({}), line)).toBe(false);
    expect(lineLinked(entryWith({}, { realizedForecast: { id: 'rent', label: 'Loyer' } }), line)).toBe(true);
    expect(lineLinked(entryWith({ realizations: [{ partLineId: 'line' }] }), line)).toBe(true);
    expect(lineLinked(entryWith({ realizations: [{ partLineId: 'other' }] }), line)).toBe(false);
  });

  it('a line linked, or what the lines leave linked; a line added to an entry realizing a forecast', () => {
    expect(lineLinked(entryWith({}), { ...line, links: [{ kind: 'line', id: 'x', entryLabel: 'X', date: '2026-11-02', label: null, amount: 1 }] })).toBe(true);
    expect(lineLinked(entryWith({ linkedByLines: [{ id: 'x', entryLabel: 'X', date: '2026-11-02', label: null, amount: 1 }] }), line)).toBe(true);
    expect(lineLinked(entryWith({ realizedForecast: { id: 'rent', label: 'Loyer' } }), null)).toBe(false);
    expect(lineLinked(entryWith({ realizedForecast: { id: 'rent', label: 'Loyer' } }), null, true)).toBe(true);
  });
});

describe('the last save of a queue failing after a save whose answer waited', () => {
  /**
   * Saves of one queue in a row, each failing or not, their answers written: what is shown once all are done, and
   * the queries refreshed.
   * @param {{ change: Record<string, number>, fails: boolean }[]} saves Saves, in order.
   * @returns {Promise<{ shown: unknown, refreshed: string[] }>} Data shown at the end, keys refreshed.
   */
  async function inQueue(saves: { change: Record<string, number>; fails: boolean }[]) {
    const queryClient = new QueryClient();
    const key = ['entry'] as const;
    queryClient.setQueryData(key, { value: 10 });
    const server: Record<string, number> = { value: 10 };
    const gates: (() => void)[] = [];
    const refreshed: string[] = [];
    queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'invalidate') refreshed.push(JSON.stringify(event.query.queryKey));
    });
    const options = invalidatingMutationOptions(
      queryClient,
      async ({ change, fails }: { change: Record<string, number>; fails: boolean }) => {
        await new Promise<void>((resolve) => gates.push(resolve));
        if (fails) throw new Error('Refusé.');
        Object.assign(server, change);
        return { ...server };
      },
      {
        invalidate: [],
        holds: [key],
        optimistic: (client, { change }) => client.setQueryData<Record<string, number>>(key, (data) => ({ ...data, ...change })),
        written: (client, saved) => client.setQueryData(key, saved),
        queue: { id: 'entry-lines' },
        background: true,
      },
    );
    const runs = saves.map((save) => new MutationObserver(queryClient, options).mutate(save).catch(() => undefined));
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const run of runs) {
      gates.shift()?.();
      await run;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { shown: queryClient.getQueryData(key), refreshed };
  }

  it('10 → 20 saved, 20 → 30 refused: 20 shown (the last saved), not 10; the item read again', async () => {
    const { shown, refreshed } = await inQueue([
      { change: { value: 20 }, fails: false },
      { change: { value: 30 }, fails: true },
    ]);
    expect(shown).toEqual({ value: 20 });
    expect(refreshed).toEqual(['["entry"]']);
  });

  it('a line added, then a change refused: the line added shown', async () => {
    const { shown } = await inQueue([
      { change: { added: 5 }, fails: false },
      { change: { value: 30 }, fails: true },
    ]);
    expect(shown).toEqual({ value: 10, added: 5 });
  });
});

describe('the saves of an entry and of its lines in one queue', () => {
  it('the same queue for an entry, whatever saves it; another one for another entry', () => {
    expect(entryQueue('a')).toEqual(entryQueue('a'));
    expect(entryQueue('a')).not.toEqual(entryQueue('b'));
  });

  it('a queue following the variables: saves of one entry one after the other, of another one at once; the answer of the entry saved written when a save of its line fails', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['entries'], { a: 'A', b: 'B' });
    const started: string[] = [];
    const gates = new Map<string, () => void>();
    /**
     * Request of a save: started at once, it ends once let go.
     * @param {{ id: string, value: string, fails?: boolean }} change Entry, value, refused.
     * @returns {Promise<{ id: string, value: string }>} Entry saved.
     */
    const request = async (change: { id: string; value: string; fails?: boolean }) => {
      started.push(change.value);
      await new Promise<void>((resolve) => gates.set(change.value, resolve));
      if (change.fails) throw new Error('Refusé.');
      return { id: change.id, value: change.value };
    };
    // Two hooks sharing the queue of an entry (the entry, its lines), the same `written`.
    const shared = {
      invalidate: [],
      holds: [['entries']],
      optimistic: (client: QueryClient, { id, value }: { id: string; value: string }) => client.setQueryData<Record<string, string>>(['entries'], (data) => ({ ...data, [id]: value })),
      // Its entry only put back (that of another queue kept).
      rollback: (client: QueryClient, { id }: { id: string }, before: HeldData) =>
        client.setQueryData<Record<string, string>>(['entries'], (data) => ({ ...data, [id]: (before[0]?.[1] as Record<string, string>)[id] })),
      written: (client: QueryClient, saved: { id: string; value: string }) => client.setQueryData<Record<string, string>>(['entries'], (data) => ({ ...data, [saved.id]: saved.value })),
      queue: ({ id }: { id: string }) => entryQueue(id),
    };
    const entrySave = invalidatingMutationOptions(queryClient, request, shared);
    const lineSave = invalidatingMutationOptions(queryClient, request, shared);
    const runs = [
      queuedMutate(queryClient, entrySave, entryQueue('a').id, { id: 'a', value: 'A1' }),
      queuedMutate(queryClient, lineSave, entryQueue('a').id, { id: 'a', value: 'A2', fails: true }).catch(() => undefined),
      queuedMutate(queryClient, lineSave, entryQueue('b').id, { id: 'b', value: 'B1' }),
    ];
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The second save of « a » waits for the first; that of « b » runs at once.
    expect(started).toEqual(['A1', 'B1']);
    gates.get('A1')?.();
    gates.get('B1')?.();
    await runs[0];
    await new Promise((resolve) => setTimeout(resolve, 0));
    gates.get('A2')?.();
    await Promise.all(runs);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queryClient.getQueryData(['entries'])).toEqual({ a: 'A1', b: 'B1' });
  });
});

describe('the state of a hook whose queue follows the variables', () => {
  it('its saves counted under its own key while they run or wait (what `isPending` reads)', async () => {
    const queryClient = new QueryClient();
    const gates: (() => void)[] = [];
    const options = {
      ...invalidatingMutationOptions(queryClient, () => new Promise<void>((resolve) => gates.push(resolve)), { invalidate: [], queue: ({ id }: { id: string }) => entryQueue(id) }),
      mutationKey: ['queued-save', 'hook'],
    };
    const runs = ['a', 'a'].map((id) => queuedMutate(queryClient, options, entryQueue(id).id, { id }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queryClient.isMutating({ mutationKey: ['queued-save', 'hook'] })).toBe(2);
    for (const run of runs) {
      gates.shift()?.();
      await run;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(queryClient.isMutating({ mutationKey: ['queued-save', 'hook'] })).toBe(0);
  });
});
