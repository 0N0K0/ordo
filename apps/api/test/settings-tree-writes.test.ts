import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_LISTS, type SettingsListKind } from '../src/services/core/settings-lists';
import { reorder, setLook } from '../src/services/workspaces/settings-lists';
import { projectStatuses } from '../src/services/projects/project-statuses';
import { mailLabels } from '../src/services/mail/organize';
import { createCategory, deleteCategory, moveCategory, updateCategory } from '../src/services/categories/categories';
import { bulkDeleteRoutines } from '../src/services/routines/routines';
import { bulkDeleteTasks } from '../src/services/tasks/tasks';
import { deleteCatalogItem } from '../src/services/accounting/catalog';
import { updatePlace } from '../src/services/core/geo';
import { updateLocation } from '../src/services/shopping/stock';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, type CountedQuery, type FakeAnswer, rowsAnswer } from './query-counter';

// The rows of the settings lists, of their labels and trees, and of the tasks and routines deleted in a tree are
// written by the domain of each model, with the rules of services/core (`docs/business-rules/cross-cutting/ordering.md`,
// `docs/business-rules/cross-cutting/naming.md`): the same rows and values, the same transactions and refusals.

// The client of the services, read on each use: the fake one of the test (`prisma` and `unscopedPrisma`).
const fake = vi.hoisted(() => ({ state: { client: {} as object } }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.state.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.state.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client?: object) => Reflect.get(client ?? fake.state.client, model),
}));

/** Rows of the settings lists, the tasks, the routines and the catalogue (the other models have none): an item at the top, its child. */
const ROWS = [
  { id: 'row', parentId: null, position: 0, archivedAt: null, iconId: null, label: 'A', color: '#112233' },
  { id: 'child', parentId: 'row', position: 1, archivedAt: null, iconId: null, label: 'B', color: '#112233' },
];

/** Saved places: two at the top with their address, a zone of the first. */
const PLACES = [
  { id: 'home', parentId: null, position: 0, archivedAt: null, label: 'Maison', address: '1 rue A', lat: 1, lon: 2 },
  { id: 'office', parentId: null, position: 1, archivedAt: null, label: 'Bureau', address: '2 rue B', lat: 3, lon: 4 },
  { id: 'kitchen', parentId: 'home', position: 0, archivedAt: null, label: 'Cuisine', address: '', lat: null, lon: null },
  { id: 'desk', parentId: 'office', position: 0, archivedAt: null, label: 'Poste', address: '', lat: null, lon: null },
];

/**
 * Answer of the fake database: the rows above for their models; nothing deleted for the id `missing`; rows asked by their ids alone counted; no task nor routine
 * with inherited fields.
 * @type {FakeAnswer}
 */
const answer: FakeAnswer = (model, operation, args) => {
  const where = (args as { where?: { id?: unknown; NOT?: unknown } } | undefined)?.where;
  if (operation === 'deleteMany' && where?.id === 'missing') return { count: 0 };
  if (operation === 'findMany' && where?.NOT) return [];
  const owned = (Object.values(SETTINGS_LISTS) as string[]).includes(model) || ['routine', 'task', 'catalogItem', 'stockLocation'].includes(model);
  const ids = (where?.id as { in?: string[] } | undefined)?.in;
  if (operation === 'count' && owned && ids && Object.keys(where ?? {}).length === 1) return ids.filter((id) => ROWS.some((row) => row.id === id)).length;
  return rowsAnswer(owned ? { [model]: model === 'place' ? [...ROWS, ...PLACES] : ROWS } : {})(model, operation, args);
};

const counter = countingClient(answer);
fake.state.client = counter.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PRO' }, work);

/**
 * Writes sent, as `model.operation` and their arguments.
 * @param {CountedQuery[]} [queries] Queries sent. Optional. Default = those of the fake client.
 * @returns {{ query: string, args: unknown }[]} Writes.
 */
const writes = (queries: CountedQuery[] = counter.queries) => queries.filter((query) => /^(create|update|delete|upsert)/.test(query.operation)).map((query) => ({ query: `${query.model}.${query.operation}`, args: query.args }));

/**
 * Writes of the deletion of items of a tree: their deletions, and the changes of parent of their children.
 * @param {string} model Model of the items.
 * @returns {{ query: string, args: unknown }[]} Writes.
 */
const treeDeletions = (model: string) => writes().filter((write) => write.query.startsWith(`${model}.`) && (write.query.includes('delete') || 'parentId' in ((write.args as { where?: object }).where ?? {})));

/** Settings lists with a color. */
const COLORED = (Object.keys(SETTINGS_LISTS) as SettingsListKind[]).filter((kind) => kind !== 'SHOPPING_UNIT');

describe('rows of the settings lists and trees written by their domain', () => {
  beforeEach(() => counter.reset());

  it.each(COLORED)('setLook(%s): the color on its own model', async (kind) => {
    await run(() => setLook(kind, 'row', { color: '#445566' }));
    expect(writes()).toEqual([{ query: `${SETTINGS_LISTS[kind]}.update`, args: { where: { id: 'row' }, data: { color: '#445566' } } }]);
  });

  it.each(Object.keys(SETTINGS_LISTS) as SettingsListKind[])('reorder(%s): each position on its own model', async (kind) => {
    await run(() => reorder(kind, ['child', 'row']));
    expect(writes()).toEqual([
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: `${SETTINGS_LISTS[kind]}.update`, args: { where: { id: 'child' }, data: { position: 0 } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: `${SETTINGS_LISTS[kind]}.update`, args: { where: { id: 'row' }, data: { position: 1 } } },
    ]);
  });

  it.each([
    ['projectStatus', projectStatuses],
    ['mailLabel', mailLabels],
  ] as const)('a label of %s: created last, changed, deleted, « introuvable » when missing', async (model, service) => {
    await run(() => service.create({ label: 'C', color: '#445566' }));
    await run(() => service.update('row', { label: 'D' }));
    await run(() => service.remove('row'));
    expect(writes()).toEqual([
      { query: `${model}.create`, args: { data: { label: 'C', color: '#445566', position: 0 } } },
      { query: `${model}.update`, args: { where: { id: 'row' }, data: { label: 'D' } } },
      { query: `${model}.deleteMany`, args: { where: { id: 'row' } } },
    ]);
    await expect(run(() => service.remove('missing'))).rejects.toMatchObject({ extensions: { code: 'NOT_FOUND' } });
  });

  it('a category: created, changed, moved, deleted with its children going up a level (and the budgets left without category)', async () => {
    await run(() => createCategory({ label: 'C', color: '#445566', parentId: null, forEvents: false }));
    await run(() => updateCategory('child', { label: 'D' }));
    await run(() => moveCategory('row', undefined, 0));
    await run(() => deleteCategory('child'));
    expect(writes()).toEqual([
      { query: 'category.create', args: { data: { label: 'C', color: '#445566', parentId: null, forEvents: false, position: 0 } } },
      // The label alone: neither its color, parent nor usages.
      { query: 'category.update', args: { where: { id: 'child' }, data: { label: 'D' } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'category.update', args: { where: { id: 'row' }, data: { position: 0 } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'category.update', args: { where: { id: 'child' }, data: { position: 1 } } },
      // The budgets it was the only category of go with it.
      { query: 'treasuryBudget.deleteMany', args: { where: { categories: { some: { categoryId: 'child' }, every: { categoryId: 'child' } } } } },
      { query: 'category.updateMany', args: { where: { parentId: 'child' }, data: { parentId: 'row' } } },
      { query: 'category.delete', args: { where: { id: 'child' } } },
    ]);
  });

  it('a settings tree: only the fields whose value changes are written', async () => {
    await run(() => updateLocation('child', { color: '#445566' }));
    // A field given with its stored value is not written.
    await run(() => updateLocation('child', { label: 'B', color: '#112233' }));
    await run(() => updatePlace('home', { label: 'Domicile' }));
    expect(writes()).toEqual([
      { query: 'stockLocation.update', args: { where: { id: 'child' }, data: { color: '#445566' } } },
      { query: 'stockLocation.update', args: { where: { id: 'child' }, data: {} } },
      { query: 'place.update', args: { where: { id: 'home' }, data: { label: 'Domicile' } } },
    ]);
  });

  it('a settings tree: under another parent, the parent and its position', async () => {
    await run(() => updateLocation('child', { parentId: null }));
    // A zone under another place: its address and point (none) left as they are.
    await run(() => updatePlace('desk', { parentId: 'home' }));
    expect(writes()).toEqual([
      { query: 'stockLocation.update', args: { where: { id: 'child' }, data: { parentId: null, position: 0 } } },
      { query: 'place.update', args: { where: { id: 'desk' }, data: { parentId: 'home', position: 0 } } },
    ]);
  });

  it.each([
    ['routine', (withSubtree: boolean): Promise<unknown> => bulkDeleteRoutines(['row'], withSubtree)],
    ['task', (withSubtree: boolean): Promise<unknown> => bulkDeleteTasks(['row'], withSubtree)],
  ] as const)('%s items deleted in their tree: with their sub-trees, or alone (their children up a level)', async (model, remove) => {
    await run(() => remove(true));
    expect(treeDeletions(model)).toEqual([{ query: `${model}.deleteMany`, args: { where: { id: { in: ['row', 'child'] } } } }]);
    // The tree read once, no item read one by one.
    const treeReads = counter.queries.filter((query) => query.model === model && (query.operation === 'findUnique' || (query.operation === 'findMany' && JSON.stringify(query.args) === '{"select":{"id":true,"parentId":true}}')));
    expect(treeReads.map((query) => query.operation)).toEqual(['findMany']);
    counter.reset();
    await run(() => remove(false));
    expect(treeDeletions(model)).toEqual([
      { query: `${model}.updateMany`, args: { where: { parentId: 'row' }, data: { parentId: null } } },
      { query: `${model}.delete`, args: { where: { id: 'row' } } },
      { query: `${model}.deleteMany`, args: { where: { id: { in: ['row'] } } } },
    ]);
  });

  it('deleteOrNotFound: the deletion of the domain, « introuvable » when nothing was deleted', async () => {
    await run(() => deleteCatalogItem('row'));
    expect(writes()).toEqual([{ query: 'catalogItem.deleteMany', args: { where: { id: 'row' } } }]);
    await expect(run(() => deleteCatalogItem('missing'))).rejects.toMatchObject({ message: 'Article introuvable.' });
  });
});
