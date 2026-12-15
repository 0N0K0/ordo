import { MutationObserver, notifyManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GraphQLRequestError, SAVE_TIMEOUT_MESSAGE, TIMEOUT_CODE } from '../src/api/graphql-client';
import { everyCallMutate, HOLD_MS, invalidatingMutationOptions } from '../src/api/mutation';
import { withUsage } from '../src/features/categories/lib/categories';

// A change shown at once (`useInvalidatingMutation`, `docs/web/api.md`) never shows the value, the old one, then the
// value again: a load landing while its save runs is not shown, the query loaded again once it is done; the callbacks of
// each call run; saves of one queue run in the order they were made.

/**
 * Lets the promises and the notifications under way run (no time waited).
 * @returns {Promise<void>} Done.
 */
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

const KEY = ['ticked'] as const;

describe('a change shown at once', () => {
  // The notifications told after a timer again (the scheduler of TanStack Query by default).
  afterEach(() => notifyManager.setScheduler((callback) => setTimeout(callback, 0)));

  it('a load started while its save runs, read before the change is saved, is not shown; the query is loaded again once it is done', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    // Each load of the screen and the save answered when the test says.
    const loads: ((value: boolean) => void)[] = [];
    const observer = new QueryObserver(queryClient, { queryKey: KEY, queryFn: () => new Promise<boolean>((resolve) => loads.push(resolve)) });
    const shown: unknown[] = [];
    // Read as a screen reads it (`useQuery`): once the notifications of a change are over (told at once here, not after a
    // timer, so that no time is waited).
    notifyManager.setScheduler((callback) => callback());
    const unsubscribe = observer.subscribe(notifyManager.batchCalls(() => shown.push(observer.getCurrentResult().data)));
    loads[0](false);
    await settled();
    let answer: (value: boolean) => void = () => undefined;
    const options = invalidatingMutationOptions(queryClient, () => new Promise<boolean>((resolve) => (answer = resolve)), {
      invalidate: [],
      holds: [KEY],
      optimistic: (client, value: boolean) => client.setQueryData(KEY, value),
    });
    const save = new MutationObserver(queryClient, options).mutate(true);
    await settled();
    // A load of the screen (coming back to the window, another save refreshing it) reads the value not saved yet.
    void queryClient.refetchQueries({ queryKey: KEY });
    await settled();
    loads[1](false);
    await settled();
    expect(queryClient.getQueryData(KEY)).toBe(true);
    // Saved: the load hidden is done again, and shows what is saved.
    answer(true);
    await settled();
    expect(loads).toHaveLength(3);
    loads[2](true);
    await save;
    await settled();
    unsubscribe();
    const values = shown.filter((value, index) => value !== shown[index - 1]);
    expect(values).toEqual([false, true]);
  });

  it('a change that fails to show hides nothing: the loads of its queries show', async () => {
    let saved = 'a';
    const queryClient = new QueryClient();
    const observer = new QueryObserver(queryClient, { queryKey: KEY, queryFn: async () => saved });
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    const options = invalidatingMutationOptions(queryClient, () => new Promise<string>(() => undefined), {
      invalidate: [],
      holds: [KEY],
      optimistic: () => {
        throw new Error('Données illisibles.');
      },
    });
    await expect(new MutationObserver(queryClient, options).mutate('b')).rejects.toThrow('Données illisibles.');
    saved = 'c';
    await queryClient.refetchQueries({ queryKey: KEY });
    unsubscribe();
    expect(queryClient.getQueryData(KEY)).toBe('c');
  });

  it('a save that never ends hides the loads of its queries for `HOLD_MS` at most', async () => {
    let saved = 'a';
    const queryClient = new QueryClient();
    const observer = new QueryObserver(queryClient, { queryKey: KEY, queryFn: async () => saved });
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    const options = invalidatingMutationOptions(queryClient, () => new Promise<string>(() => undefined), { invalidate: [], holds: [KEY], optimistic: (client, value: string) => client.setQueryData(KEY, value) });
    void new MutationObserver(queryClient, options).mutate('b');
    await settled();
    saved = 'c';
    await queryClient.refetchQueries({ queryKey: KEY });
    expect(queryClient.getQueryData(KEY)).toBe('b');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + HOLD_MS + 1);
      await queryClient.refetchQueries({ queryKey: KEY });
    } finally {
      vi.useRealTimers();
    }
    unsubscribe();
    expect(queryClient.getQueryData(KEY)).toBe('c');
  });

  it('a save not answered in time (maybe saved) is not put back: the data shown is read again from the server', async () => {
    let saved = 'a';
    const queryClient = new QueryClient();
    const observer = new QueryObserver(queryClient, { queryKey: KEY, queryFn: async () => saved });
    const shown: unknown[] = [];
    notifyManager.setScheduler((callback) => callback());
    const unsubscribe = observer.subscribe(notifyManager.batchCalls(() => shown.push(observer.getCurrentResult().data)));
    await settled();
    const options = invalidatingMutationOptions(
      queryClient,
      async () => {
        // Saved, but its answer lost.
        saved = 'b';
        throw new GraphQLRequestError({ message: SAVE_TIMEOUT_MESSAGE, extensions: { code: TIMEOUT_CODE } });
      },
      { invalidate: [], holds: [KEY], optimistic: (client, value: string) => client.setQueryData(KEY, value) },
    );
    await expect(new MutationObserver(queryClient, options).mutate('b')).rejects.toThrow(SAVE_TIMEOUT_MESSAGE);
    await settled();
    unsubscribe();
    expect(shown.filter((value, index) => value !== shown[index - 1])).toEqual(['a', 'b']);
  });

  it('a load landing once no change holds the query shows', async () => {
    let saved = 'a';
    const queryClient = new QueryClient();
    const observer = new QueryObserver(queryClient, { queryKey: KEY, queryFn: async () => saved });
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    const options = invalidatingMutationOptions(queryClient, async (value: string) => value, { invalidate: [], holds: [KEY], optimistic: (client, value) => client.setQueryData(KEY, value) });
    await new MutationObserver(queryClient, options).mutate('b');
    saved = 'c';
    await queryClient.refetchQueries({ queryKey: KEY });
    unsubscribe();
    expect(queryClient.getQueryData(KEY)).toBe('c');
  });

  it('the callbacks of each call run, a newer call of the same mutation made meanwhile', async () => {
    const queryClient = new QueryClient();
    // Each save answered when the test says: the first refused once the second was made.
    const answers: { value: number; resolve: (value: number) => void; reject: (error: Error) => void }[] = [];
    const observer = new MutationObserver(queryClient, { mutationFn: (value: number) => new Promise<number>((resolve, reject) => answers.push({ value, resolve, reject })) });
    const told: string[] = [];
    const mutate = everyCallMutate(queryClient, ['test'], (value: number) => observer.mutate(value));
    mutate(1, { onError: (error) => told.push(`1 ${error.message}`) });
    mutate(2, { onSuccess: (value) => told.push(`${value} saved`) });
    await settled();
    answers[0].reject(new Error('Refusé.'));
    answers[1].resolve(answers[1].value);
    await settled();
    expect(told.sort()).toEqual(['1 Refusé.', '2 saved']);
  });

  it('usages of a queue saved in the order they were made: a sub-category checked just after its parent is not refused', async () => {
    // Maison (no usage) › Jardin: the server refuses Jardin while Maison has not the usage.
    const server = [
      { id: 'home', parentId: null, forTasks: false },
      { id: 'garden', parentId: 'home', forTasks: false },
    ];
    const queryClient = new QueryClient();
    queryClient.setQueryData(['categories'], server);
    // Requests reaching the server, each answered when the test says.
    const sent: { id: string; answer: () => void }[] = [];
    const options = invalidatingMutationOptions(
      queryClient,
      (change: { id: string; usage: 'TASKS'; value: boolean }) =>
        new Promise<boolean>((resolve, reject) =>
          sent.push({
            id: change.id,
            answer: () => {
              const category = server.find((each) => each.id === change.id)!;
              const parent = server.find((each) => each.id === category.parentId);
              if (parent && change.value && !parent.forTasks) return reject(new Error('La catégorie parente n’est pas utilisable pour les tâches.'));
              category.forTasks = change.value;
              resolve(true);
            },
          }),
        ),
      { invalidate: [], holds: [['categories']], queue: { id: 'category-saves-test' }, optimistic: (client, change) => client.setQueryData<typeof server>(['categories'], (data) => withUsage(data ?? [], change)) },
    );
    const saves = [new MutationObserver(queryClient, options).mutate({ id: 'home', usage: 'TASKS', value: true }), new MutationObserver(queryClient, options).mutate({ id: 'garden', usage: 'TASKS', value: true })];
    await settled();
    // The child's waits for its parent's: only one sent.
    expect(sent.map((request) => request.id)).toEqual(['home']);
    sent[0].answer();
    await settled();
    expect(sent.map((request) => request.id)).toEqual(['home', 'garden']);
    sent[1].answer();
    await Promise.all(saves);
    expect(server.map((category) => category.forTasks)).toEqual([true, true]);
  });
});
