import { MutationObserver, QueryClient, type QueryKey } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { invalidatingMutationOptions } from '../src/api/mutation';

// The queries a mutation refreshes are decided when it starts (`docs/web/api.md`, `useInvalidatingMutation`,
// `invalidate`): a function reading the cache reads it as it was before the change was sent, not as a reload made
// while the request runs shows it (an event moved to another project: the task data refreshed).

const EVENTS = ['events'] as const;
const TASKS = ['tasks'] as const;

describe('queries refreshed by a mutation', () => {
  it('decided from the cache as it was before the request, not as reloaded meanwhile', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(EVENTS, { projectId: 'before' });
    const invalidated = vi.spyOn(queryClient, 'invalidateQueries');
    /**
     * Queries the change of project of the event refreshes: the tasks when its project changes.
     * @param {{ projectId: string }} variables Variables.
     * @returns {QueryKey[]} Keys.
     */
    const keys = ({ projectId }: { projectId: string }): QueryKey[] => (queryClient.getQueryData<{ projectId: string }>(EVENTS)?.projectId === projectId ? [] : [TASKS]);
    const options = invalidatingMutationOptions(
      queryClient,
      async () => {
        // A reload while the request runs: the cache shows the event saved already.
        queryClient.setQueryData(EVENTS, { projectId: 'after' });
        return true;
      },
      { invalidate: keys },
    );
    await new MutationObserver(queryClient, options).mutate({ projectId: 'after' });
    expect(invalidated).toHaveBeenCalledWith({ queryKey: TASKS });
  });
});
