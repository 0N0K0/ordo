import { graphql } from '../graphql';
import type { DraftableKind } from '../graphql/graphql';
import { execute } from './graphql-client';

const SetDraftDocument = graphql(`
  mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!, $ownDrafts: [ID!]) {
    setDraft(kind: $kind, ids: $ids, draft: $draft, ownDrafts: $ownDrafts) {
      __typename
    }
  }
`);

/**
 * Makes elements of a kind drafts (prepared, counting nowhere yet) or active, all at once.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} draft Makes them drafts (else active).
 * @param {readonly string[]} [ownDrafts] Tasks or routines made drafts on their own, even under another one of the selection (an undo of an activation). Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function setDraft(kind: DraftableKind, ids: readonly string[], draft: boolean, ownDrafts: readonly string[] = []): Promise<void> {
  await execute(SetDraftDocument, { kind, ids: [...ids], draft, ownDrafts: [...ownDrafts] });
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
