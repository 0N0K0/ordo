import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that takes the invoicing out of the dashboards of the workspaces already personal: its own SQL (read
// from the migration file, never copied here) run over dashboards and charts written as they were before it, on the
// database as it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216130000_personal_billing_charts';

/** A chart read after the migration. */
interface ChartRow {
  id: string;
  config: unknown;
}

describe('migration de la facturation des tableaux de bord des espaces personnels', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('deletes the accounting dashboards and the invoicing charts of the personal workspaces, takes the invoicing data sets out of their other charts, leaves the professional ones alone', async () => {
    const { id: proId } = await freshWorkspace();
    const { id: persoId } = await workspaceOf('PERSO', 'Maison');
    const mixed = {
      source: 'tasks',
      datasets: [
        { id: 'bills', source: 'documents', stack: null },
        { id: 'more', source: 'tasks', stack: 'bills' },
        { id: 'other', source: 'treasury', stack: 'main' },
      ],
      comparisons: [
        { id: 'share', a: 'bills', b: 'main' },
        { id: 'back', a: 'main', b: 'bills' },
        { id: 'gap', a: 'other', b: 'main' },
      ],
    };
    const after = await migratedRows(
      MIGRATION,
      async (tx: Prisma.TransactionClient) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO "Dashboard" ("id", "label", "section", "workspaceId") VALUES
           ('pb-acc', 'Factures', 'ACCOUNTING', $1), ('pb-gen', 'Suivi', 'GENERAL', $1), ('pb-pro-acc', 'Factures', 'ACCOUNTING', $2), ('pb-pro-gen', 'Suivi', 'GENERAL', $2)`,
          persoId,
          proId,
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO "DashboardChart" ("id", "dashboardId", "label", "config", "updatedAt", "workspaceId") VALUES
           ('pb-acc-chart', 'pb-acc', 'Encaissé', '{"source": "documents"}', now(), $1),
           ('pb-bills', 'pb-gen', 'Devis', '{"source": "documents", "datasets": [{"id": "t", "source": "tasks"}]}', now(), $1),
           ('pb-mixed', 'pb-gen', 'Mixte', $3::jsonb, now(), $1),
           ('pb-no-comparisons', 'pb-gen', 'Sans comparaison', '{"source": "tasks", "datasets": [{"id": "b", "source": "documents"}]}', now(), $1),
           ('pb-tasks', 'pb-gen', 'Tâches', '{"source": "tasks", "datasets": [{"id": "t", "source": "tasks"}]}', now(), $1),
           ('pb-old', 'pb-gen', 'Ancien', '{"source": "tasks"}', now(), $1),
           ('pb-pro-acc-chart', 'pb-pro-acc', 'Encaissé', '{"source": "documents"}', now(), $2),
           ('pb-pro-mixed', 'pb-pro-gen', 'Mixte', $3::jsonb, now(), $2)`,
          persoId,
          proId,
          JSON.stringify(mixed),
        );
      },
      async (tx) => ({
        dashboards: await tx.$queryRawUnsafe<{ id: string }[]>(`SELECT "id" FROM "Dashboard" WHERE "id" LIKE 'pb-%' ORDER BY "id"`),
        charts: await tx.$queryRawUnsafe<ChartRow[]>(`SELECT "id", "config" FROM "DashboardChart" WHERE "id" LIKE 'pb-%' ORDER BY "id"`),
      }),
    );
    expect(after.dashboards).toEqual([{ id: 'pb-gen' }, { id: 'pb-pro-acc' }, { id: 'pb-pro-gen' }]);
    expect(after.charts).toEqual([
      {
        id: 'pb-mixed',
        config: {
          source: 'tasks',
          datasets: [
            { id: 'more', source: 'tasks', stack: null },
            { id: 'other', source: 'treasury', stack: 'main' },
          ],
          comparisons: [{ id: 'gap', a: 'other', b: 'main' }],
        },
      },
      { id: 'pb-no-comparisons', config: { source: 'tasks', datasets: [], comparisons: [] } },
      { id: 'pb-old', config: { source: 'tasks' } },
      { id: 'pb-pro-acc-chart', config: { source: 'documents' } },
      { id: 'pb-pro-mixed', config: mixed },
      { id: 'pb-tasks', config: { source: 'tasks', datasets: [{ id: 't', source: 'tasks' }] } },
    ]);
  });
});
