import { inOpenTransaction, prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';

/**
 * Refuses a lock outside a transaction (`inTransaction`): it would be released at once, the save not protected (an
 * error of the code, never of the user).
 * @returns {void}
 */
function assertInTransaction(): void {
  if (!inOpenTransaction()) throw new Error('Verrou de mouvements de trésorerie hors transaction : lancer la sauvegarde dans inTransaction.');
}

/**
 * Locks treasury entries of the workspace for the transaction under way, before they are read and their lines written:
 * a second save of one of them (a line, the entry, a move, a realization, a shopping list or order attached) waits for it, then
 * reads them as saved. `FOR NO KEY UPDATE`: the foreign keys of the rows written meanwhile (a line of another entry
 * linked to them) take a `KEY SHARE` lock that it does not block, so two entries linked to each other never wait for
 * each other; several entries locked in the order of their ids (`ORDER BY "id"`), as every save locking several does.
 * Nothing is locked for an id of another workspace or an entry not found (its own read tells it). Only inside a
 * transaction (`inTransaction`): refused otherwise (`assertInTransaction`).
 * @param {readonly (string | null | undefined)[]} ids Entries (empty values left out).
 * @returns {Promise<void>}
 */
export async function lockEntries(ids: readonly (string | null | undefined)[]): Promise<void> {
  assertInTransaction();
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return;
  await prisma.$queryRaw`SELECT "id" FROM "TreasuryEntry" WHERE "id" = ANY(${unique}) AND "workspaceId" = ${currentWorkspaceId()} ORDER BY "id" FOR NO KEY UPDATE`;
}

/**
 * Locks the entry of a line for the transaction under way, as `lockEntries` does (inside a transaction only).
 * @param {string} lineId Line.
 * @returns {Promise<string | undefined>} Its entry, none when the line is not found.
 */
export async function lockEntryOfLine(lineId: string): Promise<string | undefined> {
  assertInTransaction();
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT e."id" FROM "TreasuryEntry" e JOIN "TreasuryEntryLine" l ON l."entryId" = e."id" WHERE l."id" = ${lineId} AND e."workspaceId" = ${currentWorkspaceId()} FOR NO KEY UPDATE OF e`;
  return rows[0]?.id;
}
