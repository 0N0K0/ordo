import { describe, expect, it } from 'vitest';
import { workspaceOf } from '../prisma/fixtures/factories';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that makes rows of the correspondences of the GitHub links (`GithubStatusOption`,
// `GithubPriorityOption`, `GithubTypeOption`) from their JSON maps keyed by Ordo id: its own SQL (read from the
// migration file, never copied here) run over rows written as they were before it, on the database as it was right
// before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261214130000_github_link_option_rows';

/** Rows of one correspondence after the migration: link, Ordo value, option, workspace. */
type OptionRow = [string, string, string, string];

/**
 * Rows of a table of correspondences of the test, in a stable order.
 * @param {Prisma.TransactionClient} tx Client of the schema of the test.
 * @param {string} table Table.
 * @param {string} column Column of the Ordo value.
 * @returns {Promise<OptionRow[]>} Rows.
 */
async function optionRows(tx: Prisma.TransactionClient, table: string, column: string): Promise<OptionRow[]> {
  const rows = await tx.$queryRawUnsafe<{ linkId: string; ordoId: string; optionId: string; workspaceId: string }[]>(
    `SELECT "linkId", "${column}" AS "ordoId", "optionId", "workspaceId" FROM "${table}" ORDER BY "linkId", "${column}"`,
  );
  return rows.map((row) => [row.linkId, row.ordoId, row.optionId, row.workspaceId]);
}

/**
 * Writes, as before the migration, a project of a workspace linked to a board.
 * @param {Prisma.TransactionClient} tx Client of the schema of the test.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<void>} Once written.
 */
async function linkedProject(tx: Prisma.TransactionClient, workspaceId: string): Promise<void> {
  await tx.$executeRawUnsafe(`INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-project', 'Site', now(), $1)`, workspaceId);
  await tx.$executeRawUnsafe(
    `INSERT INTO "GithubProjectLink" ("id", "projectId", "githubProjectId", "url", "label", "workspaceId")
     VALUES ('t-link', 't-project', 't-board', 'https://github.com/orgs/a/projects/1', 'Tableau', $1)`,
    workspaceId,
  );
}

describe('migration des correspondances des liaisons GitHub en lignes', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every entry whose Ordo value exists in the workspace of its link, drops the others, then the JSON columns', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test ($1).
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        await run(`INSERT INTO "TaskStatus" ("id", "label", "color", "workspaceId") VALUES ('t-todo', 't-À faire', '#228be6', $1), ('t-done', 't-Fait', '#40c057', $1)`);
        await tx.$executeRawUnsafe(`INSERT INTO "TaskStatus" ("id", "label", "color", "workspaceId") VALUES ('t-elsewhere', 't-Ailleurs', '#fab005', $1)`, otherId);
        await run(`INSERT INTO "TaskPriority" ("id", "label", "color", "workspaceId") VALUES ('t-high', 't-Haute', '#fa5252', $1)`);
        await run(`INSERT INTO "TaskType" ("id", "label", "color", "workspaceId") VALUES ('t-bug', 't-Bogue', '#fa5252', $1), ('t-feature', 't-Fonction', '#228be6', $1)`);
        await run(`INSERT INTO "Project" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-project', 'Site', now(), $1), ('t-empty-project', 'Vide', now(), $1), ('t-odd-project', 'Autre', now(), $1)`);
        // Two statuses on one option (several values may share one), a deleted status, a status of another workspace;
        // a priority, and a status as priority whose option is not a text; two types on one issue type, one deleted.
        // A link with empty maps, and one whose JSON are not maps.
        await run(
          `INSERT INTO "GithubProjectLink" ("id", "projectId", "githubProjectId", "url", "label", "statusOptions", "priorityOptions", "typeOptions", "workspaceId") VALUES
           ('t-link', 't-project', 't-board', 'https://github.com/orgs/a/projects/1', 'Tableau',
            '{"t-todo": "opt-todo", "t-done": "opt-done", "t-gone": "opt-todo", "t-elsewhere": "opt-done"}',
            '{"t-high": "opt-high", "t-todo": 3}',
            '{"t-bug": "type-bug", "t-feature": "type-bug", "t-deleted": "type-task"}', $1),
           ('t-empty', 't-empty-project', 't-board-2', 'https://github.com/orgs/a/projects/2', 'Vide', '{}', '{}', '{}', $1),
           ('t-odd', 't-odd-project', 't-board-3', 'https://github.com/orgs/a/projects/3', 'Autre', 'null', '["t-high"]', '"t-bug"', $1)`,
        );
      },
      async (tx) => ({
        statuses: await optionRows(tx, 'GithubStatusOption', 'statusId'),
        priorities: await optionRows(tx, 'GithubPriorityOption', 'priorityId'),
        types: await optionRows(tx, 'GithubTypeOption', 'typeId'),
        columns: Number(
          (
            await tx.$queryRawUnsafe<{ n: unknown }[]>(
              `SELECT count(*) AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'GithubProjectLink' AND column_name IN ('statusOptions', 'priorityOptions', 'typeOptions')`,
            )
          )[0]!.n,
        ),
      }),
    );
    expect(after.statuses).toEqual([
      ['t-link', 't-done', 'opt-done', workspaceId],
      ['t-link', 't-todo', 'opt-todo', workspaceId],
    ]);
    expect(after.priorities).toEqual([['t-link', 't-high', 'opt-high', workspaceId]]);
    expect(after.types).toEqual([
      ['t-link', 't-bug', 'type-bug', workspaceId],
      ['t-link', 't-feature', 'type-bug', workspaceId],
    ]);
    // The empty maps, and the JSON that are not maps (null, a list, a text), give no row; the JSON columns are gone.
    expect(after.columns).toBe(0);
  });

  it('refuses a second option for one value, an Ordo value or a link that does not exist, no option; deletes the correspondences with their Ordo value and with their link', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      MIGRATION,
      async () => undefined,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test ($1).
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        /**
         * Message of the refusal of a correspondence of a status written, or null when it is written.
         * @param {string} row Values of the row (`$1`: the workspace of the test).
         * @returns {Promise<string | null>} Message of the refusal.
         */
        const refusal = (row: string) =>
          undoneOnError(tx, () => run(`INSERT INTO "GithubStatusOption" ("linkId", "statusId", "optionId", "workspaceId") VALUES ${row}`)).then(
            () => null,
            (error: Error) => error.message,
          );
        await run(`INSERT INTO "TaskStatus" ("id", "label", "color", "workspaceId") VALUES ('t-todo', 'À faire', '#228be6', $1), ('t-done', 'Fait', '#40c057', $1)`);
        await run(`INSERT INTO "TaskPriority" ("id", "label", "color", "workspaceId") VALUES ('t-high', 'Haute', '#fa5252', $1)`);
        await run(`INSERT INTO "TaskType" ("id", "label", "color", "workspaceId") VALUES ('t-bug', 'Bogue', '#fa5252', $1)`);
        await linkedProject(tx, workspaceId);
        await run(`INSERT INTO "GithubStatusOption" ("linkId", "statusId", "optionId", "workspaceId") VALUES ('t-link', 't-todo', 'opt-todo', $1), ('t-link', 't-done', 'opt-done', $1)`);
        await run(`INSERT INTO "GithubPriorityOption" ("linkId", "priorityId", "optionId", "workspaceId") VALUES ('t-link', 't-high', 'opt-high', $1)`);
        await run(`INSERT INTO "GithubTypeOption" ("linkId", "typeId", "optionId", "workspaceId") VALUES ('t-link', 't-bug', 'type-bug', $1)`);
        const refusals = {
          secondOption: await refusal(`('t-link', 't-todo', 'opt-other', $1)`),
          statusGone: await refusal(`('t-link', 't-gone', 'opt-todo', $1)`),
          linkGone: await refusal(`('t-no-link', 't-todo', 'opt-todo', $1)`),
          noOption: await refusal(`('t-link', 't-done', NULL, $1)`),
        };
        await tx.$executeRawUnsafe(`DELETE FROM "TaskStatus" WHERE "id" = 't-done'`);
        const statusDeleted = await optionRows(tx, 'GithubStatusOption', 'statusId');
        await tx.$executeRawUnsafe(`DELETE FROM "GithubProjectLink" WHERE "id" = 't-link'`);
        return {
          refusals,
          statusDeleted,
          linkDeleted: [
            ...(await optionRows(tx, 'GithubStatusOption', 'statusId')),
            ...(await optionRows(tx, 'GithubPriorityOption', 'priorityId')),
            ...(await optionRows(tx, 'GithubTypeOption', 'typeId')),
          ],
        };
      },
    );
    expect(after.refusals.secondOption).toMatch(/GithubStatusOption_pkey/);
    expect(after.refusals.statusGone).toMatch(/GithubStatusOption_statusId_fkey/);
    expect(after.refusals.linkGone).toMatch(/GithubStatusOption_linkId_fkey/);
    expect(after.refusals.noOption).toMatch(/optionId/);
    expect(after.statusDeleted).toEqual([['t-link', 't-todo', 'opt-todo', workspaceId]]);
    expect(after.linkDeleted).toEqual([]);
  });
});
