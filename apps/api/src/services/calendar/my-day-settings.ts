import { myDaySettingsSchema, readMyDaySettings, type MyDaySettings } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { isUniqueConflict, notFound } from '../../graphql/errors';
import { checkedPatch } from '../core/patch';
import { currentWorkspaceId } from '../../workspace-context';
import { toJson } from '../core/json';
import { meContributorId } from '../workspaces/workspaces';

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
 * set read as a view of the agenda is (`myDaySettingsSchema`: a field invalid takes its default, unknown keys dropped).
 * @param {unknown} stored Stored JSON (null: none chosen yet).
 * @param {Partial<MyDaySettings>} changes Fields changed.
 * @returns {MyDaySettings} Settings.
 */
const changedSettings = (stored: unknown, changes: Partial<MyDaySettings>): MyDaySettings => checkedPatch(myDaySettingsSchema, readMyDaySettings(stored), changes).values;

/**
 * Changes some of the settings of « Ma journée » of a user in the current workspace (`changedSettings`). Its row is
 * read and written locked (`FOR UPDATE`, in the workspace, in one transaction): two tabs changing a setting each at
 * once both keep their change. Without a row yet, it is created; one created meanwhile by a first save of another tab
 * (a unique conflict) is changed as any row. Ids of calendars or schedules are not checked against the workspace: one
 * deleted since stays listed, without effect.
 * @param {string} userId User of the session.
 * @param {Partial<MyDaySettings>} changes Fields changed.
 * @returns {Promise<MyDaySettings>} Settings saved.
 */
export async function updateMyDaySettings(userId: string, changes: Partial<MyDaySettings>): Promise<MyDaySettings> {
  await assertMember(userId);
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
 * @param {Partial<MyDaySettings>} changes Fields changed.
 * @returns {Promise<MyDaySettings | null>} Settings saved; null: no row yet.
 */
function changeStoredSettings(userId: string, changes: Partial<MyDaySettings>): Promise<MyDaySettings | null> {
  return inTransaction(async () => {
    const [row] = await prisma.$queryRaw<{ id: string; myDay: unknown }[]>`SELECT "id", "myDay" FROM "UserWorkspaceSettings" WHERE "userId" = ${userId} AND "workspaceId" = ${currentWorkspaceId()} FOR UPDATE`;
    if (!row) return null;
    const settings = changedSettings(row.myDay, changes);
    await prisma.userWorkspaceSettings.update({ where: { id: row.id }, data: { myDay: toJson(settings) } });
    return settings;
  });
}
