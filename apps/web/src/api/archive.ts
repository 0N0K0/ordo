import { graphql } from '../graphql';
import type { ArchivableKind } from '../graphql/graphql';
import { execute } from './graphql-client';

const SetArchivedDocument = graphql(`
  mutation SetArchived($kind: ArchivableKind!, $ids: [ID!]!, $archived: Boolean!, $confirmLoss: Boolean) {
    setArchived(kind: $kind, ids: $ids, archived: $archived, confirmLoss: $confirmLoss)
  }
`);

/**
 * Archives (hidden by default, read only) or restores elements of a kind, all at once.
 * @param {ArchivableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} archived Archives (else restores).
 * @param {boolean} [confirmLoss] What it loses is confirmed. Optional. Default = to confirm.
 * @returns {Promise<boolean>} Done.
 */
export async function setArchived(kind: ArchivableKind, ids: readonly string[], archived: boolean, confirmLoss?: boolean): Promise<boolean> {
  return (await execute(SetArchivedDocument, { kind, ids: [...ids], archived, confirmLoss })).setArchived;
}
