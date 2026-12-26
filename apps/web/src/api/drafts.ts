import { graphql } from '../graphql';
import type { DraftableKind } from '../graphql/graphql';
import { execute } from './graphql-client';

const SetDraftDocument = graphql(`
  mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!, $ownDrafts: [ID!], $leaveRefused: Boolean) {
    setDraft(kind: $kind, ids: $ids, draft: $draft, ownDrafts: $ownDrafts, leaveRefused: $leaveRefused) {
      left {
        id
        message
      }
    }
  }
`);

/** An element left as it was by a change of state that leaves the refused ones, and why. */
export interface DraftLeft {
  id: string;
  /** Message of its refusal. */
  message: string;
}

/** How elements change state (`setDraft`). */
export interface SetDraftOptions {
  /** Tasks or routines made drafts on their own, even under another one of the selection (an undo of an activation). Optional. Default = none. */
  ownDrafts?: readonly string[];
  /** The elements refused left as they were (given back with their message), the others changed. Optional. Default = all or none. */
  leaveRefused?: boolean;
}

/**
 * Makes elements of a kind drafts (prepared, counting nowhere yet) or active, all at once, or, leaving the refused ones,
 * each whole or not at all.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} draft Makes them drafts (else active).
 * @param {SetDraftOptions} [options] Drafts on their own, refused ones left. Optional. Default = none, all or none.
 * @returns {Promise<DraftLeft[]>} The elements left as they were (none without `leaveRefused`).
 */
export async function setDraft(kind: DraftableKind, ids: readonly string[], draft: boolean, { ownDrafts = [], leaveRefused = false }: SetDraftOptions = {}): Promise<DraftLeft[]> {
  return (await execute(SetDraftDocument, { kind, ids: [...ids], draft, ownDrafts: [...ownDrafts], leaveRefused })).setDraft.left;
}

const DraftRefusalDocument = graphql(`
  query DraftRefusal($kind: DraftableKind!, $id: ID!) {
    draftRefusal(kind: $kind, id: $id)
  }
`);

/** Root key of the refusals foreseen of a change of state (`useDraftRefusal`). */
export const draftRefusalKey = ['draft-refusal'] as const;

/**
 * Why the state of an element cannot be changed now (the message `setDraft` would refuse it with), null when it can.
 * @param {DraftableKind} kind Kind of the element.
 * @param {string} id Element.
 * @returns {Promise<string | null>} Message of the refusal.
 */
export async function draftRefusal(kind: DraftableKind, id: string): Promise<string | null> {
  return (await execute(DraftRefusalDocument, { kind, id })).draftRefusal ?? null;
}
