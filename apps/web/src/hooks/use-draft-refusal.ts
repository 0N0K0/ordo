import { useQuery } from '@tanstack/react-query';
import { draftRefusal, draftRefusalKey } from '../api/drafts';
import type { DraftableKind } from '../lib/drafts';

/**
 * Why the state of an element cannot be changed now (a task already an issue on GitHub, time spent, a parent that is a
 * draft, a shopping list bought…), read again each time its button is shown: null when it can, or while it is read.
 * @param {DraftableKind} kind Kind of the element.
 * @param {string} id Element.
 * @param {boolean} [enabled] Read (not on an element shown read only). Optional. Default = true.
 * @returns {string | null} Message of the refusal.
 */
export function useDraftRefusal(kind: DraftableKind, id: string, enabled = true): string | null {
  const { data } = useQuery({ queryKey: [...draftRefusalKey, kind, id], queryFn: () => draftRefusal(kind, id), enabled, staleTime: 0, refetchOnMount: 'always' });
  return data ?? null;
}
