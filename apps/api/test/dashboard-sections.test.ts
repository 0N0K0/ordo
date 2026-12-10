import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultChartConfig } from '@ordo/shared';
import { createChart, createDashboard, duplicateChart, transferChart, updateChart } from '../src/services/dashboards/dashboards';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

// Sections of the dashboards (`docs/business-rules/resources/dashboards.md`, « Sections »): the general one by
// default, the treasury one taking only treasury charts, the accounting one only invoicing charts, in a PRO workspace.

const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

/** Treasury chart with a tasks data set. */
const MIXED = { ...defaultChartConfig('treasury'), type: 'line', datasets: [{ id: 'd1', label: 'Tâches', source: 'tasks', measure: 'count', dateField: 'createdAt' }] };

/** The dashboard of a chart as its query reads it (what locks it, its section). */
const GENERAL = { archivedAt: null, project: null, section: 'GENERAL' };

/**
 * The fake database of a test: a general dashboard, a treasury one, an accounting one, a project, a treasury chart on
 * the general dashboard and a tasks chart on it.
 * @returns {ReturnType<typeof countingClient>} Client.
 */
const database = () =>
  countingClient(
    rowsAnswer({
      dashboard: [
        { id: 'general', section: 'GENERAL', projectId: null, archivedAt: null },
        { id: 'treasury', section: 'TREASURY', projectId: null, archivedAt: null },
        { id: 'accounting', section: 'ACCOUNTING', projectId: null, archivedAt: null },
      ],
      dashboardChart: [
        { id: 'cash', dashboardId: 'general', label: 'Trésorerie', config: defaultChartConfig('treasury'), wide: false, dashboard: GENERAL },
        { id: 'tasks', dashboardId: 'general', label: 'Tâches', config: defaultChartConfig('tasks'), wide: false, dashboard: GENERAL },
        { id: 'revenue', dashboardId: 'accounting', label: 'CA', config: defaultChartConfig('documents'), wide: false, dashboard: { ...GENERAL, section: 'ACCOUNTING' } },
        { id: 'flows', dashboardId: 'treasury', label: 'Entrées et sorties', config: defaultChartConfig('treasury'), wide: false, dashboard: { ...GENERAL, section: 'TREASURY' } },
      ],
      project: { id: 'project', archivedAt: null },
    }),
  );

let counter = database();

beforeEach(() => {
  counter = database();
  fake.client = counter.client;
});

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @param {'PRO' | 'PERSO'} [kind] Kind of the workspace. Optional. Default = PRO.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>, kind: 'PRO' | 'PERSO' = 'PRO') => runInWorkspace({ id: 'workspace', kind }, work);

/**
 * Queries of a model and an operation.
 * @param {CountedQuery[]} queries Queries sent.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @returns {CountedQuery[]} Queries.
 */
const sent = (queries: CountedQuery[], model: string, operation: string) => queries.filter((query) => query.model === model && query.operation === operation);

const TREASURY_ONLY = 'Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie ou de budgets.';
const ACCOUNTING_ONLY = 'Un tableau de bord de la facturation ne montre que des graphiques de facturation.';

describe('createDashboard', () => {
  it('is general by default, placed at the end of the general dashboards of its project', async () => {
    await run(() => createDashboard('KPI', null));
    expect(sent(counter.queries, 'dashboard', 'create')[0].args).toMatchObject({ data: { section: 'GENERAL', projectId: null } });
    expect(sent(counter.queries, 'dashboard', 'aggregate')[0].args).toMatchObject({ where: { section: 'GENERAL', projectId: null } });
  });

  it('places a treasury dashboard at the end of the treasury ones', async () => {
    await run(() => createDashboard('Trésorerie', null, 'TREASURY'));
    expect(sent(counter.queries, 'dashboard', 'create')[0].args).toMatchObject({ data: { section: 'TREASURY', projectId: null } });
    expect(sent(counter.queries, 'dashboard', 'aggregate')[0].args).toMatchObject({ where: { section: 'TREASURY', projectId: null } });
  });

  it('refuses a treasury or accounting dashboard of a project, and an accounting one in a personal workspace', async () => {
    await expect(run(() => createDashboard('Trésorerie', 'project', 'TREASURY'))).rejects.toThrow('n’a pas de projet');
    await expect(run(() => createDashboard('Factures', null, 'ACCOUNTING'), 'PERSO')).rejects.toThrow('Indisponible dans un espace personnel (facturation).');
    expect(sent(counter.queries, 'dashboard', 'create')).toEqual([]);
  });
});

describe('charts of a section', () => {
  it('refuses on a treasury dashboard a chart of another source, or with a data set of another source', async () => {
    await expect(run(() => createChart('treasury', { label: 'Tâches', config: defaultChartConfig('tasks'), wide: false }))).rejects.toThrow(TREASURY_ONLY);
    await expect(run(() => createChart('treasury', { label: 'Mixte', config: MIXED, wide: false }))).rejects.toThrow(TREASURY_ONLY);
    await expect(run(() => updateChart('flows', { config: defaultChartConfig('documents') }))).rejects.toThrow(TREASURY_ONLY);
    expect(sent(counter.queries, 'dashboardChart', 'create')).toEqual([]);
    expect(sent(counter.queries, 'dashboardChart', 'update')).toEqual([]);
  });

  it('takes a treasury chart on a treasury dashboard, an invoicing one on an accounting dashboard, any on a general one', async () => {
    await run(() => createChart('treasury', { label: 'Flux', config: defaultChartConfig('treasury'), wide: false }));
    await run(() => createChart('accounting', { label: 'CA', config: defaultChartConfig('documents'), wide: false }));
    await run(() => createChart('general', { label: 'Mixte', config: MIXED, wide: false }));
    expect(sent(counter.queries, 'dashboardChart', 'create')).toHaveLength(3);
  });

  it('refuses on an accounting dashboard a treasury chart', async () => {
    await expect(run(() => createChart('accounting', { label: 'Flux', config: defaultChartConfig('treasury'), wide: false }))).rejects.toThrow(ACCOUNTING_ONLY);
  });
});

describe('an accounting dashboard in a personal workspace', () => {
  it('takes no chart created, changed, duplicated or transferred to it', async () => {
    const refused = 'Indisponible dans un espace personnel (facturation).';
    await expect(run(() => createChart('accounting', { label: 'CA', config: defaultChartConfig('documents'), wide: false }), 'PERSO')).rejects.toThrow(refused);
    await expect(run(() => updateChart('revenue', { wide: true }), 'PERSO')).rejects.toThrow(refused);
    await expect(run(() => duplicateChart('revenue'), 'PERSO')).rejects.toThrow(refused);
    await expect(run(() => transferChart('cash', { dashboardId: 'accounting', projectId: null }), 'PERSO')).rejects.toThrow(refused);
    expect(sent(counter.queries, 'dashboardChart', 'create')).toEqual([]);
    expect(sent(counter.queries, 'dashboardChart', 'update')).toEqual([]);
  });
});

describe('transferChart', () => {
  it('moves a treasury chart to the treasury dashboard, refuses a tasks chart there or a treasury chart to the accounting one', async () => {
    await run(() => transferChart('cash', { dashboardId: 'treasury', projectId: null }));
    expect(sent(counter.queries, 'dashboardChart', 'update')[0].args).toMatchObject({ where: { id: 'cash' }, data: { dashboardId: 'treasury' } });
    counter.reset();
    await expect(run(() => transferChart('tasks', { dashboardId: 'treasury', projectId: null }))).rejects.toThrow(TREASURY_ONLY);
    await expect(run(() => transferChart('cash', { dashboardId: 'accounting', projectId: null }))).rejects.toThrow(ACCOUNTING_ONLY);
    expect(sent(counter.queries, 'dashboardChart', 'update')).toEqual([]);
  });

  it('to a project: its first general dashboard', async () => {
    await run(() => transferChart('flows', { dashboardId: null, projectId: 'project' }));
    expect(sent(counter.queries, 'dashboard', 'findFirst')[0].args).toMatchObject({ where: { section: 'GENERAL', projectId: 'project', archivedAt: null } });
  });
});
