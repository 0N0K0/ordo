import { MutationObserver, notifyManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { everyCallMutate, invalidatingMutationOptions } from '../src/api/mutation';
import { withUsage } from '../src/features/categories/lib/categories';

// A change shown at once (`useInvalidatingMutation`, `docs/web/api.md`) never shows the value, the old one, then the
// value again: a load landing while its save runs is not shown, the query loaded again once it is done; the callbacks of
// each call run; saves of one queue run in the order they were made.

/**
 * Waits some milliseconds.
 * @param {number} ms Delay.
 * @returns {Promise<void>} Done.
 */
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const KEY = ['ticked'] as const;

describe('a change shown at once', () => {
  it('a load started while its save runs, read before the change is saved, is not shown; the query is loaded again once it is done', async () => {
    let saved = false;
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
    const shown: unknown[] = [];
    const observer = new QueryObserver(queryClient, {
      queryKey: KEY,
      queryFn: async () => {
        const value = saved;
        await wait(10);
        return value;
      },
    });
    // Read as a screen reads it (`useQuery`): once the notifications of a change are over.
    const unsubscribe = observer.subscribe(notifyManager.batchCalls(() => shown.push(observer.getCurrentResult().data)));
    await wait(30);
    const options = invalidatingMutationOptions(
      queryClient,
      async (value: boolean) => {
        await wait(30);
        saved = value;
        return value;
      },
      { invalidate: [], holds: [KEY], optimistic: (client, value) => client.setQueryData(KEY, value) },
    );
    const save = new MutationObserver(queryClient, options).mutate(true);
    // A load of the screen (coming back to the window, another save refreshing it) reads the value not saved yet.
    await wait(5);
    void queryClient.refetchQueries({ queryKey: KEY });
    await save;
    await wait(30);
    unsubscribe();
    const values = shown.filter((value, index) => value !== shown[index - 1]);
    expect(values).toEqual([false, true]);
    expect(queryClient.getQueryData(KEY)).toBe(true);
  });

  it('a load landing once no change holds the query shows', async () => {
    let saved = 'a';
    const queryClient = new QueryClient();
    const observer = new QueryObserver(queryClient, { queryKey: KEY, queryFn: async () => saved });
    const unsubscribe = observer.subscribe(() => undefined);
    await wait(10);
    const options = invalidatingMutationOptions(queryClient, async (value: string) => value, { invalidate: [], holds: [KEY], optimistic: (client, value) => client.setQueryData(KEY, value) });
    await new MutationObserver(queryClient, options).mutate('b');
    saved = 'c';
    await queryClient.refetchQueries({ queryKey: KEY });
    unsubscribe();
    expect(queryClient.getQueryData(KEY)).toBe('c');
  });

  it('the callbacks of each call run, a newer call of the same mutation made meanwhile', async () => {
    const queryClient = new QueryClient();
    const observer = new MutationObserver(queryClient, {
      mutationFn: async (value: number) => {
        await wait(value);
        if (value === 20) throw new Error('Refusé.');
        return value;
      },
    });
    const told: string[] = [];
    const mutate = everyCallMutate(queryClient, ['test'], (value: number) => observer.mutate(value));
    mutate(20, { onError: (error) => told.push(`20 ${error.message}`) });
    mutate(5, { onSuccess: (value) => told.push(`${value} saved`) });
    await wait(40);
    expect(told.sort()).toEqual(['20 Refusé.', '5 saved']);
  });

  it('usages of a queue saved in the order they were made: a sub-category checked just after its parent is not refused', async () => {
    // Maison (no usage) › Jardin: the server refuses Jardin while Maison has not the usage.
    const server = [
      { id: 'home', parentId: null, forTasks: false },
      { id: 'garden', parentId: 'home', forTasks: false },
    ];
    const queryClient = new QueryClient();
    queryClient.setQueryData(['categories'], server);
    const options = invalidatingMutationOptions(
      queryClient,
      async (change: { id: string; usage: 'TASKS'; value: boolean }) => {
        // The parent's save takes longer: without a queue, the child's would reach the server first.
        await wait(change.id === 'home' ? 30 : 1);
        const category = server.find((each) => each.id === change.id)!;
        const parent = server.find((each) => each.id === category.parentId);
        if (parent && change.value && !parent.forTasks) throw new Error('La catégorie parente n’est pas utilisable pour les tâches.');
        category.forTasks = change.value;
        return true;
      },
      { invalidate: [], holds: [['categories']], queue: { id: 'category-saves-test' }, optimistic: (client, change) => client.setQueryData<typeof server>(['categories'], (data) => withUsage(data ?? [], change)) },
    );
    const saves = [new MutationObserver(queryClient, options).mutate({ id: 'home', usage: 'TASKS', value: true }), new MutationObserver(queryClient, options).mutate({ id: 'garden', usage: 'TASKS', value: true })];
    await Promise.all(saves);
    expect(server.map((category) => category.forTasks)).toEqual([true, true]);
  });
});
