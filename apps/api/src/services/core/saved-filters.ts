import type { Prisma } from '../../generated/prisma/client';
import { toJson, withReferencesRewritten, type ReferenceRewrite } from './json';

/**
 * Saved filters of one table, given by the domain that owns them (the views of the tables, the charts, the settings of
 * « Ma journée », the mail search folders): the rows of the workspace with their JSON, and its write.
 */
export interface SavedFilterRows {
  /** Rows of the current workspace and the JSON holding their filters (null: none). */
  rows(): Promise<{ id: string; value: unknown }[]>;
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

/**
 * Rewrites references in the saved filters of the workspace (`withReferencesRewritten`), each table written by its
 * domain (`rows`, kept readable by its `settled`), in the transaction of its caller: only the rows whose JSON holds one
 * of the texts looked for, and changes, are written.
 * @param {readonly SavedFilterRows[]} tables Saved filters, by table.
 * @param {readonly string[]} texts Texts looked for (the ids concerned): a row holding none of them is left as it is.
 * @param {ReferenceRewrite} rewrite What each text of the JSON becomes.
 * @returns {Promise<void>}
 */
export async function rewriteSavedFilters(tables: readonly SavedFilterRows[], texts: readonly string[], rewrite: ReferenceRewrite): Promise<void> {
  if (!texts.length) return;
  for (const table of tables) {
    for (const row of await table.rows()) {
      if (row.value === null || row.value === undefined) continue;
      const before = JSON.stringify(row.value);
      if (!texts.some((text) => before.includes(text))) continue;
      const rewritten = withReferencesRewritten(row.value, rewrite);
      const after = table.settled ? table.settled(row.value, rewritten) : rewritten;
      if (JSON.stringify(after) !== before) await table.write(row.id, toJson(after));
    }
  }
}
