import type { QueryKey } from '@tanstack/react-query';
import { useInvalidatingMutation } from '../api/mutation';
import { setDraft, type DraftLeft, type SetDraftOptions } from '../api/drafts';
import type { DraftableKind } from '../lib/drafts';

/**
 * Makes elements of a kind drafts or active (`mutate({ ids, draft, ownDrafts?, leaveRefused? })`: `ownDrafts`, those
 * made drafts on their own, by an undo of an activation; `leaveRefused`, those refused left as they were, given back with
 * their message), then refreshes the queries showing them.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly QueryKey[]} [invalidate] Queries refreshed (with what starts with these keys). Optional. Default = every query (a draft counts nowhere: totals, agenda, « Ma journée »…).
 * @returns {UseMutationResult<DraftLeft[], Error, { ids: readonly string[], draft: boolean, ownDrafts?: readonly string[], leaveRefused?: boolean }>} Mutation state.
 */
export function useSetDraft(kind: DraftableKind, invalidate: readonly QueryKey[] = [[]]) {
  return useInvalidatingMutation(
    ({ ids, draft, ...options }: { ids: readonly string[]; draft: boolean } & SetDraftOptions): Promise<DraftLeft[]> => setDraft(kind, ids, draft, options),
    { invalidate },
  );
}
