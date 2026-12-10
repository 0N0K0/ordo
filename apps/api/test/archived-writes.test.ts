import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultChartConfig } from '@ordo/shared';
import { recordPayment } from '../src/services/accounting/document-tracking';
import { setArchived } from '../src/services/workspaces/archive';
import { addComment } from '../src/services/core/comments';
import { createChart, deleteDashboard, renameDashboard, updateChart } from '../src/services/dashboards/dashboards';
import { createCalendarEvent } from '../src/services/calendar/calendar-events';
import { setClientFavorite } from '../src/services/projects/clients';
import { setProjectFavorite } from '../src/services/projects/projects';
import { addSheetProducts, setSheetLinks } from '../src/services/shopping/sheets';
import { OCCASIONAL_MISSING_MESSAGE, setProductsMissing } from '../src/services/shopping/shopping';
import { addPurchase, setProductStock, useSheet } from '../src/services/shopping/stock';
import { createAlarm, patchAlarm } from '../src/services/tasks/alarms';
import { deleteMilestone } from '../src/services/tasks/milestones';
import { deleteSprint } from '../src/services/tasks/sprints';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, type FakeAnswer, rowsAnswer } from './query-counter';

/** A date of archive. */
const ARCHIVED = new Date('2026-11-01T00:00:00Z');

/** An archived row, as its parent is read with it. */
const LOCKED = { archivedAt: ARCHIVED };

/** An active row, as its parent is read with it. */
const OPEN = { archivedAt: null };

/**
 * Configuration of a chart of the invoicing, on some clients.
 * @param {string[]} clientIds Clients.
 * @returns {object} Configuration.
 */
const documentsChart = (clientIds: string[]) => {
  const config = defaultChartConfig('documents');
  return { ...config, documents: { ...config.documents, clientIds } };
};

type Rows = Record<string, Record<string, unknown>[]>;

/**
 * Rows of the test, each test changing its own copy.
 * @returns {Rows} Rows by model.
 */
const baseRows = (): Rows => ({
  accountingDocument: [{ id: 'invoice', type: 'INVOICE', status: 'FINAL', number: 'F-001', clientId: 'old-client', projectId: 'old-project', archivedAt: null, client: { name: 'Atelier' }, allocations: [], totalGross: { toNumber: () => 120 }, sentAt: null, trackingStatus: null, derived: [], sourceId: null }],
  documentStatus: [{ id: 'to-send', scope: 'INVOICE', category: 'TO_SEND', archivedAt: null }],
  treasuryAccount: [{ id: 'account', archivedAt: null }],
  treasuryPaymentMethod: [],
  treasuryCategory: [
    { id: 'sales', archivedAt: null },
    { id: 'gone', archivedAt: ARCHIVED },
  ],
  companyProfile: [{ id: 'company', invoiceCategories: [{ id: 'sales' }, { id: 'gone' }], creditNoteCategories: [] }],
  shoppingProduct: [
    { id: 'locked', renewal: 'REGULAR', stockLocationId: null, archivedAt: ARCHIVED },
    { id: 'open', renewal: 'REGULAR', stockLocationId: null, archivedAt: null },
    { id: 'occasional', renewal: 'OCCASIONAL', stockLocationId: null, archivedAt: null },
  ],
  shoppingItem: [
    { id: 'archived-item', list: LOCKED },
    { id: 'item', list: OPEN },
  ],
  sheet: [
    { id: 'sheet', archivedAt: null },
    { id: 'other-sheet', archivedAt: null },
  ],
  routine: [{ id: 'routine', archivedAt: null }],
  // A multiplier stored before the floor of 0,25.
  sheetLink: [{ routineId: 'routine', sheetId: 'sheet', multiplier: { toNumber: () => 0.1 } }],
  stockLocation: [],
  dashboard: [
    { id: 'project-board', projectId: 'old-project', archivedAt: null, project: LOCKED },
    { id: 'board', projectId: null, archivedAt: null, project: null },
  ],
  dashboardChart: [
    { id: 'project-chart', dashboardId: 'project-board', label: 'Ventes', config: {}, wide: false, dashboard: { archivedAt: null, project: LOCKED } },
    {
      id: 'chart',
      dashboardId: 'board',
      label: 'Ventes',
      config: documentsChart(['old-client']),
      wide: false,
      dashboard: { archivedAt: null, project: null },
    },
  ],
  client: [
    { id: 'old-client', archivedAt: ARCHIVED },
    { id: 'client', archivedAt: null },
  ],
  project: [
    { id: 'old-project', parentId: null, archivedAt: ARCHIVED },
    { id: 'project', parentId: null, archivedAt: null },
    { id: 'other', parentId: null, archivedAt: null },
  ],
  milestone: [{ id: 'milestone', projectId: 'old-project', project: LOCKED }],
  sprint: [{ id: 'sprint', projectId: 'old-project', project: LOCKED }],
  task: [
    { id: 'old-task', projectId: 'project', archivedAt: ARCHIVED },
    { id: 'task', projectId: 'project', archivedAt: null },
    { id: 'elsewhere', projectId: 'other', archivedAt: null },
  ],
  alarm: [
    {
      id: 'alarm',
      label: 'Relance',
      note: null,
      type: 'REMINDER',
      startDate: new Date('2026-12-01T00:00:00Z'),
      time: '09:00',
      recurrence: null,
      exceptions: [],
      minutes: null,
      projectId: 'project',
      taskId: 'old-task',
      enabled: true,
      lastFiredAt: null,
    },
  ],
  calendarEvent: [{ id: 'old-event', calendarId: 'calendar', archivedAt: ARCHIVED }],
  calendar: [{ id: 'calendar', archivedAt: null }],
});

let rows = baseRows();

/**
 * Whether a row matches a condition on its archive: its own (`archivedAt`) or its parent's (`project: { archivedAt }`);
 * on how a product is renewed (`renewal`).
 * @param {Record<string, unknown>} row Row.
 * @param {string} key Field of the condition.
 * @param {unknown} value Condition.
 * @returns {boolean} Matches (other conditions are not looked at).
 */
function matches(row: Record<string, unknown>, key: string, value: unknown): boolean {
  const archivedAs = (archivedAt: unknown, wanted: unknown) => (wanted === null ? !archivedAt : (wanted as { not?: unknown }).not === null ? Boolean(archivedAt) : true);
  if (key === 'archivedAt') return archivedAs(row.archivedAt, value);
  if (key === 'renewal') return row.renewal === value;
  const nested = value as { archivedAt?: unknown } | null;
  if (nested && typeof nested === 'object' && 'archivedAt' in nested) return archivedAs((row[key] as { archivedAt?: unknown } | null)?.archivedAt, nested.archivedAt);
  return true;
}

/**
 * Answer of the fake database: the rows of the test, counts and lists filtered by their ids and their archive.
 * @type {FakeAnswer}
 */
const answer: FakeAnswer = (model, operation, args) => {
  const where = (args as { where?: Record<string, unknown> } | undefined)?.where ?? {};
  if (operation === 'count' || operation === 'findMany') {
    const ids = (where.id as { in?: string[] } | undefined)?.in;
    const found = (rows[model] ?? []).filter((row) => (!ids || ids.includes(row.id as string)) && Object.entries(where).every(([key, value]) => key === 'id' || matches(row, key, value)));
    return operation === 'count' ? found.length : found;
  }
  return rowsAnswer(rows)(model, operation, args);
};

// The client of the services, read on each use: the fake one of the test.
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

const counter = countingClient(answer);
fake.client = counter.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @param {'PRO' | 'PERSO'} [kind] Kind of the workspace. Optional. Default = PRO.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>, kind: 'PRO' | 'PERSO' = 'PRO'): Promise<T> => runInWorkspace({ id: 'workspace', kind }, work);

/**
 * Data of the first write of a model.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @returns {Record<string, unknown> | undefined} Its data.
 */
const written = (model: string, operation: string) => (counter.queries.find((query) => query.model === model && query.operation === operation)?.args as { data?: Record<string, unknown> } | undefined)?.data;

/** Error of an archived element. */
const REFUSED = 'Élément archivé';

describe('writes on archived elements and on elements of archived parents', () => {
  beforeEach(() => {
    rows = baseRows();
    counter.reset();
  });

  it('a payment from a document: the archived categories of the setting left out, its archived client and project kept', async () => {
    await run(() => recordPayment('invoice', { accountId: 'account', date: '2026-12-01', amount: 120, methodId: null }));
    const entry = written('treasuryEntry', 'create');
    expect(entry?.categories).toEqual({ connect: [{ id: 'sales' }] });
    expect(entry).toMatchObject({ clientId: 'old-client', projectId: 'old-project' });
  });

  it('an archived product: « Manquant », stock settings, sheet, comments refused', async () => {
    await expect(run(() => setProductsMissing(['locked'], true))).rejects.toThrow(REFUSED);
    await expect(run(() => setProductStock('locked', { stockTracked: true, consumable: true, autoStock: false, stockLocationId: null }))).rejects.toThrow(REFUSED);
    await expect(run(() => addSheetProducts('sheet', ['locked']))).rejects.toThrow(REFUSED);
    await expect(run(() => addComment('SHOPPING_PRODUCT', 'locked', 'Bio'))).rejects.toThrow(REFUSED);
  });

  it('an active product renewed regularly: marked missing', async () => {
    await run(() => setProductsMissing(['open'], true));
    expect(counter.queries.map((query) => `${query.model}.${query.operation}`)).toContain('shoppingProduct.updateMany');
  });

  it('an occasional product: never marked missing (the write keeps those renewed regularly, refused when one is left out), but marked not missing', async () => {
    await expect(run(() => setProductsMissing(['open', 'occasional'], true))).rejects.toThrow(OCCASIONAL_MISSING_MESSAGE);
    const write = counter.queries.find((query) => query.model === 'shoppingProduct' && query.operation === 'updateMany');
    expect((write?.args as { where: Record<string, unknown> }).where).toMatchObject({ renewal: 'REGULAR' });
    counter.reset();
    await run(() => setProductsMissing(['occasional'], false));
    expect(counter.queries.map((query) => `${query.model}.${query.operation}`)).toContain('shoppingProduct.updateMany');
  });

  it('« Ajouter au stock » from an archived shopping list: refused', async () => {
    await expect(run(() => addPurchase({ shoppingItemId: 'archived-item', quantity: 1, locationId: null, expiresAt: null }))).rejects.toThrow(REFUSED);
  });

  it('a dashboard of an archived project: renaming, deleting, archiving and its charts refused', async () => {
    await expect(run(() => renameDashboard('project-board', 'KPI'))).rejects.toThrow(REFUSED);
    await expect(run(() => deleteDashboard('project-board'))).rejects.toThrow(REFUSED);
    await expect(run(() => setArchived('DASHBOARD', ['project-board'], true))).rejects.toThrow(REFUSED);
    await expect(run(() => updateChart('project-chart', { wide: true }))).rejects.toThrow(REFUSED);
    await expect(run(() => createChart('project-board', { label: 'Tâches', wide: false }))).rejects.toThrow(REFUSED);
  });

  it('a chart: an archived client newly chosen refused, one it had kept; the invoicing newly chosen refused in a personal workspace', async () => {
    const config = documentsChart;
    await expect(run(() => createChart('board', { label: 'Ventes', config: config(['old-client']), wide: false }))).rejects.toThrow(REFUSED);
    await expect(run(() => createChart('board', { label: 'Ventes', config: config(['unknown']), wide: false }))).rejects.toThrow('Client introuvable.');
    await run(() => updateChart('chart', { config: config(['old-client', 'client']) }));
    expect(written('dashboardChart', 'update')?.config).toBeDefined();
    await expect(run(() => createChart('board', { label: 'Ventes', config: config([]), wide: false }), 'PERSO')).rejects.toThrow('Indisponible dans un espace personnel (facturation).');
    await run(() => updateChart('chart', { config: config([]) }), 'PERSO');
  });

  it('the favourite of an archived project or client: refused', async () => {
    await expect(run(() => setProjectFavorite('old-project', true))).rejects.toThrow(REFUSED);
    await expect(run(() => setClientFavorite('old-client', false))).rejects.toThrow(REFUSED);
  });

  it('a milestone or a sprint of an archived project: deletion and archiving refused', async () => {
    await expect(run(() => deleteMilestone('milestone'))).rejects.toThrow(REFUSED);
    await expect(run(() => deleteSprint('sprint'))).rejects.toThrow(REFUSED);
    await expect(run(() => setArchived('SPRINT', ['sprint'], true))).rejects.toThrow(REFUSED);
  });

  it('the task of an alarm: an archived one newly chosen and one out of its project tree refused, the archived one it has kept', async () => {
    const alarm = { label: 'Relance', note: null, type: 'REMINDER' as const, startDate: '2026-12-01', time: '09:00', recurrence: null, minutes: null, projectId: 'project', enabled: true };
    await expect(run(() => createAlarm({ ...alarm, taskId: 'old-task' }))).rejects.toThrow(REFUSED);
    await expect(run(() => createAlarm({ ...alarm, taskId: 'elsewhere' }))).rejects.toThrow('La tâche doit appartenir au projet de l’alarme ou à ses sous-projets.');
    await expect(run(() => createAlarm({ ...alarm, projectId: null, taskId: 'task' }))).rejects.toThrow('Choisissez d’abord le projet de la tâche.');
    await run(() => createAlarm({ ...alarm, taskId: 'task' }));
    await run(() => patchAlarm('alarm', { label: 'Relancer' }));
    expect(written('alarm', 'update')?.taskId).toBe('old-task');
  });

  it('« Dupliquer » an archived event: refused before anything is created', async () => {
    const input = { label: 'Réunion' } as Parameters<typeof createCalendarEvent>[0];
    await expect(run(() => createCalendarEvent(input, [], 'old-event'))).rejects.toThrow(REFUSED);
    expect(counter.queries.some((query) => query.operation === 'create')).toBe(false);
  });
});

describe('multipliers of sheets: 0,25 at least when new or changed', () => {
  beforeEach(() => {
    rows = baseRows();
    counter.reset();
  });

  it('a multiplier stored below 0,25 kept unchanged: the sheets of the item still saved', async () => {
    await run(() => setSheetLinks({ routineId: 'routine' }, [{ sheetId: 'sheet', multiplier: 0.1 }, { sheetId: 'other-sheet', multiplier: 2 }]));
    expect(written('sheetLink', 'createMany')).toBeDefined();
  });

  it('a multiplier below 0,25 changed, or given to a sheet newly attached: refused under its field', async () => {
    await expect(run(() => setSheetLinks({ routineId: 'routine' }, [{ sheetId: 'sheet', multiplier: 0.2 }]))).rejects.toThrow('0,25 au moins.');
    await expect(run(() => setSheetLinks({ routineId: 'routine' }, [{ sheetId: 'sheet', multiplier: 0.1 }, { sheetId: 'other-sheet', multiplier: 0.1 }]))).rejects.toThrow('0,25 au moins.');
  });

  it('a sheet used below 0,25: refused', async () => {
    const error = await run(() => useSheet('sheet', 0.1)).catch((caught: unknown) => caught);
    // The schema refuses it: its message among those of the fields.
    expect(JSON.stringify((error as { extensions?: unknown }).extensions)).toContain('0,25 au moins.');
  });
});
