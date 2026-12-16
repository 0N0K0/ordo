import { blockFieldsPatchSchema, myDaySettingsSchema, patchedMyDaySettings, readMyDaySettings, type MyDaySettings, type MyDaySettingsPatch } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { isUniqueConflict, notFound, parseInput } from '../../graphql/errors';
import { checkedPatch } from '../core/patch';
import { currentWorkspaceId } from '../../workspace-context';
import { toJson } from '../core/json';
import { lockedFilterRows, type SavedFilterRows } from '../core/saved-filters';
import { meContributorId } from '../people/contributors';

/**
 * Settings of the page « Ma journée », one set per user and workspace (`UserWorkspaceSettings.myDay`): the user is the
 * one of the session, the workspace the one of the request; nobody reads or writes the settings of someone else.
 */

/**
 * Refuses a user who is not a member of the current workspace (no « Moi » profile in it): « Espace introuvable. ».
 * @param {string} userId User of the session.
 * @returns {Promise<void>}
 */
async function assertMember(userId: string): Promise<void> {
  if (!(await meContributorId(userId))) throw notFound('Espace');
}

/**
 * Settings of « Ma journée » of a user in the current workspace (the defaults for what was never chosen).
 * @param {string} userId User of the session.
 * @returns {Promise<MyDaySettings>} Settings.
 */
export async function myDaySettingsOf(userId: string): Promise<MyDaySettings> {
  await assertMember(userId);
  const row = await prisma.userWorkspaceSettings.findFirst({ where: { userId }, select: { myDay: true } });
  return readMyDaySettings(row?.myDay ?? null);
}

/**
 * Settings of « Ma journée » once changed: the fields given over those stored (a field omitted stays as stored), the
 * fields under the labels kind by kind (`patchedMyDaySettings`: the kinds sent over those stored, the others kept), the set read
 * as a view of the agenda is (`myDaySettingsSchema`: a field invalid takes its default, unknown keys dropped).
 * @param {unknown} stored Stored JSON (null: none chosen yet).
 * @param {MyDaySettingsPatch} changes Fields changed (`blockFields` checked by `checkedChanges`).
 * @returns {MyDaySettings} Settings.
 */
function changedSettings(stored: unknown, changes: MyDaySettingsPatch): MyDaySettings {
  const settings = readMyDaySettings(stored);
  return checkedPatch(myDaySettingsSchema, settings, patchedMyDaySettings(settings, changes)).values;
}

/**
 * Change sent, its `blockFields` checked strictly (`blockFieldsPatchSchema`): a kind unknown or a list that is not one
 * of ids is refused (« Certains champs sont invalides. », under `blockFields.<kind>`), never read as none.
 * @param {MyDaySettingsPatch} changes Change sent.
 * @returns {MyDaySettingsPatch} Change checked.
 */
function checkedChanges(changes: MyDaySettingsPatch): MyDaySettingsPatch {
  if (changes.blockFields === undefined) return changes;
  return { ...changes, blockFields: parseInput(blockFieldsPatchSchema, changes.blockFields) };
}

/**
 * Changes some of the settings of « Ma journée » of a user in the current workspace (`changedSettings`), the change
 * checked first (`checkedChanges`). Its row is
 * read and written locked (`FOR UPDATE`, in the workspace, in one transaction): two tabs changing a setting each at
 * once both keep their change. Without a row yet, it is created; one created meanwhile by a first save of another tab
 * (a unique conflict) is changed as any row. Ids of calendars or schedules are not checked against the workspace: one
 * deleted in the workspace leaves the settings with it (`forgetFilterValues`); one of another workspace stays listed,
 * without effect.
 * @param {string} userId User of the session.
 * @param {MyDaySettingsPatch} sent Fields changed.
 * @returns {Promise<MyDaySettings>} Settings saved.
 */
export async function updateMyDaySettings(userId: string, sent: MyDaySettingsPatch): Promise<MyDaySettings> {
  await assertMember(userId);
  const changes = checkedChanges(sent);
  const changed = await changeStoredSettings(userId, changes);
  if (changed) return changed;
  const settings = changedSettings(null, changes);
  try {
    await prisma.userWorkspaceSettings.create({ data: { userId, myDay: toJson(settings) } });
    return settings;
  } catch (error) {
    // A first save of another tab created the row meanwhile: this change goes over it.
    if (!isUniqueConflict(error)) throw error;
    return (await changeStoredSettings(userId, changes)) ?? settings;
  }
}

/**
 * Changes the row of settings of a user in the current workspace, locked for the transaction (`FOR UPDATE`).
 * @param {string} userId User.
 * @param {MyDaySettingsPatch} changes Fields changed.
 * @returns {Promise<MyDaySettings | null>} Settings saved; null: no row yet.
 */
function changeStoredSettings(userId: string, changes: MyDaySettingsPatch): Promise<MyDaySettings | null> {
  return inTransaction(async () => {
    const [row] = await prisma.$queryRaw<{ id: string; myDay: unknown }[]>`SELECT "id", "myDay" FROM "UserWorkspaceSettings" WHERE "userId" = ${userId} AND "workspaceId" = ${currentWorkspaceId()} FOR UPDATE`;
    if (!row) return null;
    const settings = changedSettings(row.myDay, changes);
    await prisma.userWorkspaceSettings.update({ where: { id: row.id }, data: { myDay: toJson(settings) } });
    return settings;
  });
}

/**
 * Saved filters of « Ma journée » of every user of the workspace (`UserWorkspaceSettings.myDay`: calendars and schedules
 * left out, filters), rewritten when a row they cite goes: read locked (`lockedFilterRows`, as a save of the settings
 * reads them).
 */
export const MY_DAY_FILTER_ROWS: SavedFilterRows = {
  rows: () => lockedFilterRows('UserWorkspaceSettings', 'myDay'),
  write: (id, myDay) => prisma.userWorkspaceSettings.update({ where: { id }, data: { myDay } }),
};
