import { graphql } from '../graphql';
import type { DraftableKind } from '../graphql/graphql';
import { execute } from './graphql-client';

const SetDraftDocument = graphql(`
  mutation SetDraft($kind: DraftableKind!, $ids: [ID!]!, $draft: Boolean!) {
    setDraft(kind: $kind, ids: $ids, draft: $draft) {
      __typename
    }
  }
`);

/**
 * Makes elements of a kind drafts (prepared, counting nowhere yet) or active, all at once.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} draft Makes them drafts (else active).
 * @returns {Promise<void>}
 */
export async function setDraft(kind: DraftableKind, ids: readonly string[], draft: boolean): Promise<void> {
  await execute(SetDraftDocument, { kind, ids: [...ids], draft });
}
