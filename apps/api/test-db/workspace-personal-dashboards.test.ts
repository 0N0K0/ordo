import { chartConfigSchema, defaultChartConfig, type ChartConfig } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { BY_POSITION } from '../src/services/core/ordering';
import { createChart, createDashboard } from '../src/services/dashboards/dashboards';
import { personalSwitchLosses, updateWorkspace } from '../src/services/workspaces/workspaces';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory } from '../prisma/fixtures/factories';
import { createClient } from '../src/services/projects/clients';
import { freshWorkspace } from './database';

// A professional workspace becoming personal loses its invoicing (`docs/business-rules/cross-cutting/workspaces.md`):
// its dashboards of the accounting go with their charts, its charts of the invoicing go, its other charts lose their
// data sets of the invoicing (and what points to them); counted first for the confirmation.

let scope: WorkspaceScope;

beforeEach(async () => {
  scope = await freshWorkspace();
});

/**
 * Runs a service in the workspace of the test.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Result.
 */
const inWorkspace = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace(scope, work);

/**
 * A data set of a chart, of a source.
 * @param {string} id Id.
 * @param {'tasks' | 'documents'} source Source.
 * @param {string | null} [stack] Data set it stacks on. Optional. Default = its own.
 * @returns {object} Data set.
 */
const dataset = (id: string, source: 'tasks' | 'documents', stack: string | null = null) => ({
  id,
  label: id,
  source,
  measure: 'count',
  type: 'bar',
  stack,
  dateField: source === 'documents' ? 'issueDate' : null,
});

describe('espace devenu personnel', () => {
  it('deletes the dashboards of the accounting and the charts of the invoicing, takes the invoicing data sets out of the other charts', async () => {
    const { tasksChart, mixed, accounting, general, ofProject } = await inWorkspace(async () => {
      const general = await createDashboard('Suivi', null);
      const accounting = await createDashboard('Factures', null, 'ACCOUNTING');
      await createChart(accounting.id, { label: 'Encaissé', config: defaultChartConfig('documents'), wide: false });
      // Archived ones go too.
      const archived = await createDashboard('Anciennes factures', null, 'ACCOUNTING');
      await prisma.dashboard.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
      await createChart(general.id, { label: 'Devis', config: defaultChartConfig('documents'), wide: false });
      // A chart of a project's dashboard, archived, goes as well.
      const project = await projectFactory.create({ label: 'Chantier' });
      const ofProject = await createDashboard('Chantier', project.id);
      await createChart(ofProject.id, { label: 'Factures du chantier', config: defaultChartConfig('documents'), wide: false });
      await prisma.dashboard.update({ where: { id: ofProject.id }, data: { archivedAt: new Date() } });
      const base: ChartConfig = defaultChartConfig('tasks');
      const mixed = await createChart(general.id, {
        label: 'Tâches et factures',
        config: {
          ...base,
          datasets: [dataset('bills', 'documents'), dataset('more', 'tasks', 'bills'), dataset('other', 'tasks')],
          comparisons: [
            { id: 'share', label: 'Part', kind: 'ratio', a: 'bills', b: 'main', type: 'line' },
            { id: 'gap', label: 'Écart', kind: 'difference', a: 'other', b: 'main', type: 'line' },
          ],
        },
        wide: false,
      });
      const tasksChart = await createChart(general.id, { label: 'Tâches', config: base, wide: false });
      return { tasksChart, mixed, accounting, general, ofProject };
    });

    // A named company profile keeps the workspace professional; the purge of the tests leaves it: removed here.
    await inWorkspace(() => prisma.companyProfile.deleteMany());
    expect(await personalSwitchLosses(scope.id)).toEqual({ dashboards: 2, charts: 2, trimmedCharts: 1 });
    try {
      await updateWorkspace(scope.id, { kind: 'PERSO' });
      await inWorkspace(async () => {
        expect(await prisma.dashboard.findMany({ select: { id: true }, orderBy: { label: 'asc' } })).toEqual([{ id: ofProject.id }, { id: general.id }]);
        expect(await prisma.dashboard.findUnique({ where: { id: accounting.id } })).toBeNull();
        const charts = await prisma.dashboardChart.findMany({ orderBy: BY_POSITION });
        expect(charts.map((chart) => chart.id)).toEqual([mixed.id, tasksChart.id]);
        expect(charts[1].config).toEqual(tasksChart.config);
        const config = chartConfigSchema.parse(charts[0].config);
        expect(config.datasets.map(({ id, stack }) => ({ id, stack }))).toEqual([
          { id: 'more', stack: null },
          { id: 'other', stack: null },
        ]);
        expect(config.comparisons.map((comparison) => comparison.id)).toEqual(['gap']);
      });
      expect(await personalSwitchLosses(scope.id)).toEqual({ dashboards: 0, charts: 0, trimmedCharts: 0 });
      // No invoicing chart in a personal workspace any more, nor a data set of the invoicing.
      const personal = { ...scope, kind: 'PERSO' as const };
      await expect(runInWorkspace(personal, () => createChart(general.id, { label: 'Devis', config: defaultChartConfig('documents'), wide: false }))).rejects.toThrow('Indisponible dans un espace personnel');
      await expect(
        runInWorkspace(personal, () => createChart(general.id, { label: 'Mixte', config: { ...defaultChartConfig('tasks'), datasets: [dataset('bills', 'documents')] }, wide: false })),
      ).rejects.toThrow('Indisponible dans un espace personnel');
    } finally {
      await updateWorkspace(scope.id, { kind: 'PRO' });
    }
  });

  it('refuses to count what a workspace that cannot become personal would lose', async () => {
    await inWorkspace(async () => {
      await prisma.companyProfile.deleteMany();
      await createClient({ name: 'Dupont' });
    });
    await expect(personalSwitchLosses(scope.id)).rejects.toThrow('Cet espace a des clients : il ne peut pas devenir personnel.');
  });
});
