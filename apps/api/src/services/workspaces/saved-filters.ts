import { birthdaySlotId, memberFilterValue, personBirthdayId, personKey } from '@ordo/shared';
import { inTransaction } from '../../db';
import { idsReplaced, referencesDropped } from '../core/json';
import { lockSavedFilters, rewriteSavedFilters, type SavedFilterColumn, type SavedFilterRows, type SavedFilterTable } from '../core/saved-filters';
import { MY_DAY_FILTER_ROWS } from '../calendar/my-day-settings';
import { CHART_FILTER_ROWS } from '../dashboards/dashboards';
import { MAIL_SEARCH_FILTER_ROWS } from '../mail/searches';
import { TASK_VIEW_FILTER_ROWS } from '../tasks/task-views';

/**
 * Saved filters of the workspace, each table written by its domain: the views of the tables and of the agenda, the
 * charts, the settings of « Ma journée », the mail search folders. Read when called (the modules import each other).
 * @returns {SavedFilterRows[]} Tables.
 */
const savedFilterTables = (): SavedFilterRows[] => [TASK_VIEW_FILTER_ROWS, CHART_FILTER_ROWS, MY_DAY_FILTER_ROWS, MAIL_SEARCH_FILTER_ROWS];

/**
 * JSON columns of the saved filters of the workspace, each with its table.
 * @returns {{ table: SavedFilterTable, column: SavedFilterColumn }[]} Columns.
 */
export const savedFilterColumns = (): { table: SavedFilterTable; column: SavedFilterColumn }[] => savedFilterTables().map(({ table, column }) => ({ table, column }));

/**
 * Drops the ids of rows deleted from the saved filters of the workspace (`referencesDropped`: the id, or a key of it
 * mixing kinds), in the transaction of its caller: a filter emptied that way no longer filters (as one emptied by
 * hand). The saved filters of other workspaces are left as they are. In one transaction (that of its caller when it
 * has one: the rows read locked until it ends).
 * @param {readonly string[]} ids Rows deleted.
 * @returns {Promise<void>}
 */
export async function forgetFilterValues(ids: readonly string[]): Promise<void> {
  await inTransaction(() => rewriteSavedFilters(savedFilterTables(), ids, referencesDropped(ids)));
}

/**
 * Runs a deletion and drops the ids of the rows it deletes from the saved filters of the workspace
 * (`forgetFilterValues`), in one transaction (that of its caller when it has one).
 * @param {readonly string[] | (() => Promise<readonly string[]>)} ids Rows deleted, or how to read them before the deletion.
 * @param {() => Promise<T>} remove Deletion.
 * @returns {Promise<T>} What the deletion returns.
 */
export async function deletingFilterValues<T>(ids: readonly string[] | (() => Promise<readonly string[]>), remove: () => Promise<T>): Promise<T> {
  return inTransaction(async () => {
    // Before the deletion: the rows of saved filters it deletes itself (a project's views) locked after this lock too.
    await lockSavedFilters();
    const gone = typeof ids === 'function' ? await ids() : ids;
    const result = await remove();
    await forgetFilterValues(gone);
    return result;
  });
}

/**
 * Gives the contributor of a relation made a member its place in the saved filters of the workspace, in the
 * transaction of its caller: the relation chosen in a filter on a column of people becomes its contributor in the
 * form of that column (`memberFilterValue`: a member key, a contributor key or the bare id; a column holding no
 * member drops it), a reference to its birthday the contributor's; any other value naming it is dropped.
 * @param {string} relationId Relation made a member (deleted).
 * @param {string} contributorId Its contributor.
 * @returns {Promise<void>}
 */
export async function replaceFilterRelation(relationId: string, contributorId: string): Promise<void> {
  const relationKey = personKey('relation', relationId);
  const relationBirthday = birthdaySlotId(personBirthdayId('relation', relationId));
  const dropped = referencesDropped([relationId]);
  await inTransaction(() =>
    rewriteSavedFilters(savedFilterTables(), [relationId], (text, field) => {
      if (text === relationKey) return memberFilterValue(field, contributorId);
      if (text === relationBirthday) return birthdaySlotId(personBirthdayId('contributor', contributorId));
      return dropped(text, field);
    }),
  );
}

/**
 * Replaces ids by others in the saved filters of the workspace (`idsReplaced`: wherever a text holds one), each id
 * given kept once in a list, in one transaction (that of its caller when it has one: the rows read locked until it
 * ends, after the rewrites running).
 * @param {ReadonlyMap<string, string>} ids Id given instead of each id replaced.
 * @returns {Promise<void>}
 */
export async function replaceFilterIds(ids: ReadonlyMap<string, string>): Promise<void> {
  await inTransaction(() => rewriteSavedFilters(savedFilterTables(), [...ids.keys()], idsReplaced(ids)));
}
