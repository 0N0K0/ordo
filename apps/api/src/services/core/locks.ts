import { Prisma } from '../../generated/prisma/client';

/**
 * Keys of the database locks (`pg_advisory_xact_lock`), one per kind of work done one at a time: the creation, set-up
 * again and deletion of a workspace; the creation of the account; a list put inside a list (in a workspace); the
 * items of a shopping list written (in a list: lists added or taken out, items changed, bought, removed); the lots of a
 * product written (in a product: a quantity in or out, a lot moved, corrected); the GitHub link of a project written
 * (in a project: its columns and its correspondences); the saved filters rewritten (in a workspace: a deletion, a relation made a member,
 * a merge of categories).
 */
export const LOCKS = {
  workspaceCreation: 7_301_001,
  accountCreation: 7_301_002,
  listChildren: 7_301_003,
  shoppingListItems: 7_301_004,
  productStock: 7_301_005,
  githubLink: 7_301_006,
  savedFilters: 7_301_007,
} as const;

/**
 * Takes a database lock until the end of the current transaction: the same work, from any process, waits for it.
 * @param {Pick<Prisma.TransactionClient, '$executeRaw'>} client Client of the transaction (the scoped client inside `inTransaction`).
 * @param {number} key Kind of work (`LOCKS`).
 * @param {string} [scope] What it is done on (a workspace, a list): the others go on at once. Optional. Default = everything.
 * @returns {Promise<void>}
 */
export async function lockUntilCommit(client: Pick<Prisma.TransactionClient, '$executeRaw'>, key: number, scope?: string): Promise<void> {
  // eslint-disable-next-line no-restricted-syntax -- lockUntilCommit itself.
  if (scope === undefined) await client.$executeRaw`SELECT pg_advisory_xact_lock(${key})`;
  // eslint-disable-next-line no-restricted-syntax -- lockUntilCommit itself.
  else await client.$executeRaw`SELECT pg_advisory_xact_lock(${key}, hashtext(${scope}))`;
}

/** Tables whose rows a transaction keeps from changing (archived, deleted) while it chooses them (`lockRowsForShare`). */
export type SharedRowsTable = 'Project' | 'Routine' | 'ShoppingList' | 'ShoppingOrder';

/**
 * Locks rows for the transaction under way (`FOR SHARE`, in the order of their ids): their archiving or deletion meanwhile
 * waits for its end, and a read of them after the lock sees them as saved (a project or a routine chosen, checked not
 * archived, then written as a link).
 * @param {Pick<Prisma.TransactionClient, '$queryRaw'>} client Client of the transaction (the scoped client inside `inTransaction`).
 * @param {SharedRowsTable} table Table of the rows.
 * @param {readonly (string | null | undefined)[]} ids Rows (empty values skipped).
 * @returns {Promise<void>}
 */
export async function lockRowsForShare(client: Pick<Prisma.TransactionClient, '$queryRaw'>, table: SharedRowsTable, ids: readonly (string | null | undefined)[]): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
  if (unique.length) await client.$queryRaw`SELECT "id" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ANY(${unique}) ORDER BY "id" FOR SHARE`;
}
