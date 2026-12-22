import type { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';
import { holdsAnyId, toJson, withReferencesRewritten, type ReferenceRewrite } from './json';
import { LOCKS, lockUntilCommit } from './locks';

/**
 * Saved filters of one table, given by the domain that owns them (the views of the tables, the charts, the settings of
 * « Ma journée », the mail search folders): the rows of the workspace with their JSON, and its write.
 */
export interface SavedFilterRows {
  /** Table, its rows of the current workspace read locked in the transaction of the rewrite (`lockedFilterRows`). */
  table: SavedFilterTable;
  /** JSON column holding their filters (null: none). */
  column: SavedFilterColumn;
  /** Writes the JSON of a row. */
  write(id: string, value: Prisma.InputJsonValue): Promise<unknown>;
  /**
   * What the domain keeps of a JSON rewritten so that it still reads as it did (a folder of a mailbox gone becomes a
   * search of the inboxes…). Optional. Default = the JSON rewritten.
   * @param {unknown} before JSON as stored.
   * @param {unknown} after JSON rewritten.
   * @returns {unknown} JSON to write.
   */
  settled?(before: unknown, after: unknown): unknown;
}

/** Tables of saved filters, read by `lockedFilterRows`. */
export type SavedFilterTable = 'TaskView' | 'DashboardChart' | 'UserWorkspaceSettings' | 'MailSearch';

/** JSON columns of saved filters. */
export type SavedFilterColumn = 'config' | 'myDay' | 'criteria';

/**
 * Rows of a table of saved filters of the current workspace with their JSON, read locked until the end of the
 * transaction (`FOR UPDATE`, in the order of their ids): a save of one of them made meanwhile waits for it (as it waits
 * for any write of the row), and is neither lost nor overwritten.
 * @param {SavedFilterTable} table Table.
 * @param {string} column JSON column holding the filters.
 * @returns {Promise<{ id: string, value: unknown }[]>} Rows.
 */
function lockedFilterRows(table: SavedFilterTable, column: SavedFilterColumn): Promise<{ id: string; value: unknown }[]> {
  return prisma.$queryRawUnsafe<{ id: string; value: unknown }[]>(`SELECT "id", "${column}" AS "value" FROM "${table}" WHERE "workspaceId" = $1 ORDER BY "id" FOR UPDATE`, currentWorkspaceId());
}

/**
 * Takes the lock of the saved filters of the current workspace until the end of the transaction (`LOCKS.savedFilters`):
 * two rewrites (deletions, a relation made a member, a merge of categories) run one after the other. Taken before a
 * deletion that deletes rows of saved filters itself (a project, with its views), and at the start of a merge of
 * categories, so that the rows are always locked in the same order.
 * @returns {Promise<void>}
 */
export async function lockSavedFilters(): Promise<void> {
  await lockUntilCommit(prisma, LOCKS.savedFilters, currentWorkspaceId());
}

/**
 * Rewrites references in the saved filters of the workspace (`withReferencesRewritten`), the rows read locked
 * (`lockedFilterRows`), each table written by its domain (kept readable by its `settled`), in the transaction of its
 * caller, under the lock of the saved filters of the workspace (`lockSavedFilters`): only the rows whose JSON holds one
 * of the texts looked for, and changes, are written.
 * @param {readonly SavedFilterRows[]} tables Saved filters, by table.
 * @param {readonly string[]} texts Ids concerned (`holdsAnyId`): a row holding none of them is left as it is.
 * @param {ReferenceRewrite} rewrite What each text of the JSON becomes.
 * @returns {Promise<void>}
 */
export async function rewriteSavedFilters(tables: readonly SavedFilterRows[], texts: readonly string[], rewrite: ReferenceRewrite): Promise<void> {
  if (!texts.length) return;
  await lockSavedFilters();
  const looked = new Set(texts);
  for (const table of tables) {
    for (const row of await lockedFilterRows(table.table, table.column)) {
      if (row.value === null || row.value === undefined) continue;
      if (!holdsAnyId(row.value, looked)) continue;
      const before = JSON.stringify(row.value);
      const rewritten = withReferencesRewritten(row.value, rewrite);
      const after = table.settled ? table.settled(row.value, rewritten) : rewritten;
      if (JSON.stringify(after) !== before) await table.write(row.id, toJson(after));
    }
  }
}
