import type { QueryKey } from '@tanstack/react-query';
import { useInvalidatingMutation } from '../api/mutation';
import { setDraft } from '../api/drafts';
import type { DraftableKind } from '../lib/drafts';

/**
 * Makes elements of a kind drafts or active (`mutate({ ids, draft })`), then refreshes the queries showing them.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly QueryKey[]} [invalidate] Queries refreshed (with what starts with these keys). Optional. Default = every query (a draft counts nowhere: totals, agenda, « Ma journée »…).
 * @returns {UseMutationResult<void, Error, { ids: readonly string[], draft: boolean }>} Mutation state.
 */
export function useSetDraft(kind: DraftableKind, invalidate: readonly QueryKey[] = [[]]) {
  return useInvalidatingMutation(({ ids, draft }: { ids: readonly string[]; draft: boolean }) => setDraft(kind, ids, draft), { invalidate });
}
