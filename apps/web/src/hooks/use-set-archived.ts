import type { QueryKey } from '@tanstack/react-query';
import { useInvalidatingMutation } from '../api/mutation';
import { setArchived } from '../api/archive';
import type { ArchivableKind, LossConfirmation } from '../lib/archive';

/**
 * Archives or restores elements of a kind (`mutate({ ids, archived })`), then refreshes the queries showing them.
 * @param {ArchivableKind} kind Kind of the elements.
 * @param {readonly QueryKey[]} [invalidate] Queries refreshed (with what starts with these keys). Optional. Default = every query (the element may show in many lists, selects, filters…).
 * @param {LossConfirmation} [confirmLoss] Asks what the change loses when the API refuses it unconfirmed (archiving a
 * schedule, a kind or a person: occurrences of routines). Optional. Default = never asked.
 * @returns {UseMutationResult<boolean, Error, { ids: readonly string[], archived: boolean }>} Mutation state.
 */
export function useSetArchived(kind: ArchivableKind, invalidate: readonly QueryKey[] = [[]], confirmLoss?: LossConfirmation) {
  return useInvalidatingMutation(
    ({ ids, archived }: { ids: readonly string[]; archived: boolean }) => (confirmLoss ? confirmLoss((confirm) => setArchived(kind, ids, archived, confirm)) : setArchived(kind, ids, archived)),
    { invalidate },
  );
}
