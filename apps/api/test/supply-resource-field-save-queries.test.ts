import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateChart } from '../src/services/dashboards/dashboards';
import { updateGithubLink } from '../src/services/github/links-admin';
import { updateMailAccount } from '../src/services/mail/accounts';
import { updateSearch } from '../src/services/mail/searches';
import { updateChecklistItem, updateList, updateListItem } from '../src/services/shopping/lists';
import { updateItem, updateShoppingList, updateProduct } from '../src/services/shopping/shopping';
import { setProductStock, updateLot } from '../src/services/shopping/stock';
import { updateDelivery, updateOrder } from '../src/services/shopping/orders';
import { updateRingSettings } from '../src/services/tasks/alarm-rings';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** What a product and an item of a list have in common, as stored. */
const BOUGHT = {
  label: 'Lait',
  categoryId: 'category',
  storeId: null,
  url: null,
  note: null,
  quantity: decimal(2),
  unit: 'L',
  unitPrice: decimal(1.2),
  perishable: true,
  storageId: 'fridge',
  expiresAt: new Date('2026-12-10T00:00:00Z'),
  members: [{ contributorId: 'ann' }],
  relations: [],
  archivedAt: null,
};

const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {
  shoppingProduct: { ...BOUGHT, id: 'product', renewal: 'REGULAR', missing: true, stockThreshold: null, stockTracked: true, consumable: true, autoStock: true, stockLocationId: null },
  listItem: {
    id: 'list-item',
    listId: 'list',
    productId: 'product',
    label: 'Lait',
    categoryId: 'category',
    quantity: decimal(1),
    unitId: 'litre',
    note: null,
    consumable: true,
    storeId: null,
    url: null,
    perishable: true,
    storageId: 'fridge',
    optional: false,
    members: [{ contributorId: 'ann' }],
    relations: [],
  },
  checklistItem: { id: 'checklist-item', checklistId: 'checklist', productId: 'product', label: 'Lait', categoryId: 'category', quantity: decimal(1), unitId: 'litre', note: null, consumable: true, checkedAt: new Date('2026-12-01T10:00:00Z') },
  checklist: { id: 'checklist', routineId: null, eventId: null, taskId: 'task' },
  stockLocation: { id: 'cellar', archivedAt: null },
  stockLot: { id: 'lot', productId: 'product', locationId: 'fridge', quantity: decimal(1), expiresAt: null, createdAt: new Date('2026-12-01T00:00:00Z'), product: { archivedAt: null } },
  shoppingItem: { ...BOUGHT, typedQuantity: decimal(1), id: 'item', shoppingListId: 'list', orderId: null, holderId: 'list', productId: 'product', optional: false, purchasedAt: new Date('2026-12-01T10:00:00Z') },
  shoppingList: { id: 'list', label: 'Courses', closedAt: null, archivedAt: null },
  shoppingOrder: { id: 'order', shoppingListId: 'list', holderId: 'list', archivedAt: null, storeId: 'shop', date: new Date('2026-12-10T00:00:00Z'), number: null, url: null, entryId: null },
  shoppingDelivery: { id: 'delivery', orderId: 'order', label: null, trackingUrl: null, pickup: false, windowFrom: null, windowTo: null, address: null, lat: null, lon: null, receivedAt: null },
  list: { id: 'list', label: 'Crêpes', color: null, iconId: null, note: null, projectId: null, archivedAt: null, categories: [{ categoryId: 'dessert' }] },
  mailSearch: { id: 'search', label: 'À traiter', criteria: { state: 'todo' }, projectId: 'project', position: 0 },
  mailAccount: {
    id: 'account',
    label: 'Pro',
    email: 'moi@atelier.fr',
    displayName: null,
    imapHost: 'imap.atelier.fr',
    imapPort: 993,
    imapSecure: true,
    imapUser: 'moi@atelier.fr',
    imapPassword: 'secret',
    smtpHost: 'smtp.atelier.fr',
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: 'moi@atelier.fr',
    smtpPassword: 'secret',
    saveSent: true,
    archivedAt: null,
  },
  user: { id: 'user', ringSettings: null },
  dashboardChart: { id: 'chart', dashboardId: 'dashboard', label: 'Tâches', config: {}, wide: false, dashboard: { archivedAt: null } },
  dashboard: { id: 'dashboard', archivedAt: null },
  project: [{ id: 'project', parentId: null, archivedAt: null }],
  taskStatus: { id: 'done' },
  githubProjectLink: {
    id: 'link',
    projectId: 'project',
    githubProjectId: 'board',
    url: 'https://github.com/orgs/atelier/projects/1',
    label: 'Tableau',
    statusFieldId: null,
    priorityFieldId: null,
    iterationFieldId: null,
    startFieldId: null,
    endFieldId: null,
    effortFieldId: null,
    deadlineFieldId: null,
    timeSpentFieldId: null,
    typeSource: null,
    typeFieldId: null,
    statusOptions: [],
    priorityOptions: [],
    typeOptions: [],
    syncAssignees: true,
    syncLabels: true,
    repositoryId: null,
    repositoryName: null,
    pushExisting: false,
    enabled: true,
    writeIterations: false,
  },
};

// The client of the services, read on each use: the fake one of the test, set below.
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

// The open connection of a mail account, closed when its connection changes: told, not reached.
const closeImap = vi.hoisted(() => vi.fn());

vi.mock('../src/services/mail/imap', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/services/mail/imap')>()), closeImap }));

// The board of a link read on GitHub: told, not reached.
const resolveBoard = vi.hoisted(() =>
  vi.fn(async () => ({
    id: 'board',
    url: 'https://github.com/orgs/atelier/projects/1',
    title: 'Tableau',
    fields: [{ id: 'status', name: 'Status', dataType: 'SINGLE_SELECT', options: [{ id: 'todo', name: 'Todo' }] }],
    issueTypes: [],
  })),
);

vi.mock('../src/services/github/board', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/services/github/board')>()), resolveBoard }));
vi.mock('../src/services/github/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/services/github/client')>()), githubToken: async () => 'token' }));

const rows = rowsAnswer(ROWS);
// No other link in the project tree nor on the board: the link checked is the only one.
const counter = countingClient((model, operation, args) => (model === 'githubProjectLink' && operation === 'findFirst' ? null : rows(model, operation, args)));
fake.client = counter.client;

/**
 * Queries a save sends in a personal workspace, as « model.operation », and the fields its write of the item sets.
 * @param {string} model Model of the item saved.
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<{ queries: string[], written: string[] }>} Queries and fields written.
 */
async function saveOf(model: string, save: () => Promise<unknown>): Promise<{ queries: string[]; written: string[] }> {
  counter.reset();
  await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, save);
  const write = counter.queries.find((query) => query.model === model && query.operation === 'update');
  const data = ((write?.args as { data?: Record<string, unknown> } | undefined)?.data ?? {}) as Record<string, unknown>;
  return { queries: counter.queries.map((query) => `${query.model}.${query.operation}`), written: Object.keys(data).filter((field) => data[field] !== undefined) };
}

describe('save of one field of a supply or a resource: the queries it sends, the fields it writes', () => {
  beforeEach(() => {
    counter.reset();
    closeImap.mockClear();
    resolveBoard.mockClear();
  });

  it('a product label: its category, store, storage, unit and people not checked again, the label only written', async () => {
    const { queries, written } = await saveOf('shoppingProduct', () => updateProduct('product', { label: 'Lait entier' }));
    expect(queries.filter((query) => /^(category|shoppingStore|shoppingStorage|shoppingUnit|contributor|treasuryRelation)\./.test(query))).toEqual([]);
    expect(written).toEqual(['label']);
  });

  it('a product made not perishable: its storage mode taken away with it (a product has no date: its lots have)', async () => {
    const { written } = await saveOf('shoppingProduct', () => updateProduct('product', { perishable: false }));
    expect(written.sort()).toEqual(['perishable', 'storageId']);
  });

  it('a product made occasional: its renewal only, its mark « Manque » kept', async () => {
    const { written, queries } = await saveOf('shoppingProduct', () => updateProduct('product', { renewal: 'OCCASIONAL' }));
    expect(written).toEqual(['renewal']);
    expect(queries.filter((query) => /^(category|shoppingStore|shoppingStorage|shoppingUnit)\./.test(query))).toEqual([]);
  });

  it('a product stock threshold: written alone; a negative one refused', async () => {
    expect((await saveOf('shoppingProduct', () => updateProduct('product', { stockThreshold: 2 }))).written).toEqual(['stockThreshold']);
    await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateProduct('product', { stockThreshold: -1 }))).rejects.toThrow('Certains champs sont invalides.');
  });

  it('a product label emptied: refused as the whole product', async () => {
    await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateProduct('product', { label: '' }))).rejects.toThrow();
  });

  it('an item note: the date of its product left as it is', async () => {
    const { queries, written } = await saveOf('shoppingItem', () => updateItem('item', { note: 'Demi-écrémé' }));
    expect(queries).not.toContain('shoppingProduct.update');
    expect(written).toEqual(['note']);
  });

  it('the date of an item bought: its product left as it is', async () => {
    const { queries, written } = await saveOf('shoppingItem', () => updateItem('item', { expiresAt: '2026-12-12' }));
    expect(queries).not.toContain('shoppingProduct.update');
    expect(written.sort()).toEqual(['expiresAt', 'perishable', 'storageId']);
  });

  it('a list label: its tasks neither read nor set again', async () => {
    const { queries, written } = await saveOf('shoppingList', () => updateShoppingList('list', { label: 'Marché' }));
    expect(queries).not.toContain('task.findMany');
    expect(written).toEqual(['label']);
  });

  it('a delivery label: its items not moved; its address: its point written with it', async () => {
    const label = await saveOf('shoppingDelivery', () => updateDelivery('delivery', { label: 'Colis 1' }));
    expect(label.queries).not.toContain('shoppingItem.updateMany');
    expect(label.written).toEqual(['label']);
    expect((await saveOf('shoppingDelivery', () => updateDelivery('delivery', { address: '1 rue des Lilas', lat: 48.8, lon: 2.3 }))).written.sort()).toEqual(['address', 'lat', 'lon']);
  });

  it('an order number: its store not checked again, its items not moved, the number only written', async () => {
    const { queries, written } = await saveOf('shoppingOrder', () => updateOrder('order', { number: '4521' }));
    expect(queries.filter((query) => /^shoppingStore\.|^shoppingItem\./.test(query))).toEqual([]);
    expect(written).toEqual(['number']);
  });

  it('a list note: its project and its categories not checked, the note only written', async () => {
    const { queries, written } = await saveOf('list', () => updateList('list', { note: 'Pour 6.' }));
    expect(queries).toEqual(['list.findUnique', 'list.update']);
    expect(written).toEqual(['note']);
  });

  it('a list color: written alone, its image untouched; an invalid one refused', async () => {
    const { queries, written } = await saveOf('list', () => updateList('list', { color: '#40c057' }));
    expect(queries).toEqual(['list.findUnique', 'list.update']);
    expect(written).toEqual(['color']);
    await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateList('list', { color: 'vert' }))).rejects.toThrow('Certains champs sont invalides.');
  });

  it('a search folder label: its criteria not written again; a criterion: the criteria only; its project: its column only', async () => {
    expect((await saveOf('mailSearch', () => updateSearch('search', { label: 'Urgent' }))).written).toEqual(['label']);
    expect((await saveOf('mailSearch', () => updateSearch('search', { unread: true }))).written).toEqual(['criteria']);
    expect((await saveOf('mailSearch', () => updateSearch('search', { projectId: null }))).written).toEqual(['projectId']);
  });

  it('a mail account label: its connection left open; its server: closed, its password asked again', async () => {
    const { written } = await saveOf('mailAccount', () => updateMailAccount('account', { label: 'Atelier' }));
    expect(written).toEqual(['label']);
    expect(closeImap).not.toHaveBeenCalled();
    await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateMailAccount('account', { imapHost: 'mail.atelier.fr' }))).rejects.toThrow();
    expect((await saveOf('mailAccount', () => updateMailAccount('account', { imapHost: 'mail.atelier.fr', imapPassword: 'new' }))).written.sort()).toEqual(['imapHost', 'imapPassword']);
    expect(closeImap).toHaveBeenCalledWith('account');
  });

  it('the ringtone of the rings: checked with the settings saved, written in their column', async () => {
    const { queries, written } = await saveOf('user', () => updateRingSettings('user', { ringtone: 'cloche' }));
    expect(queries).toEqual(['user.findUniqueOrThrow', 'user.update']);
    expect(written).toEqual(['ringSettings']);
  });

  it('the width of a chart: the width only', async () => {
    expect((await saveOf('dashboardChart', () => updateChart('chart', { wide: true }))).written).toEqual(['wide']);
  });

  it('a switch of a GitHub link: nothing read on GitHub, that switch only written', async () => {
    const { written } = await saveOf('githubProjectLink', () => updateGithubLink('project', { syncLabels: false }));
    expect(resolveBoard).not.toHaveBeenCalled();
    expect(written).toEqual(['syncLabels']);
  });

  it('a field of the board of a GitHub link: checked on its board, written with its options (rows of its correspondence replaced)', async () => {
    const { written, queries } = await saveOf('githubProjectLink', () => updateGithubLink('project', { statusFieldId: 'status', statusOptions: { done: 'todo', gone: 'todo' } }));
    expect(resolveBoard).toHaveBeenCalled();
    expect(written).toEqual(['statusFieldId']);
    expect(queries.filter((query) => query.startsWith('githubStatusOption.'))).toEqual(['githubStatusOption.deleteMany', 'githubStatusOption.createMany']);
    // A status that no longer exists is left out.
    const created = counter.queries.find((query) => query.model === 'githubStatusOption' && query.operation === 'createMany');
    expect(created?.args).toEqual({ data: [{ linkId: 'link', statusId: 'done', optionId: 'todo' }] });
    expect(queries.filter((query) => /^github(Priority|Type)Option\./.test(query))).toEqual([]);
  });

  it('a field of the board of a GitHub link: the correspondences of the other fields not filtered again', async () => {
    const { written, queries } = await saveOf('githubProjectLink', () => updateGithubLink('project', { startFieldId: null }));
    expect(written).toEqual(['startFieldId']);
    expect(queries.filter((query) => /^github(Status|Priority|Type)Option\./.test(query))).toEqual([]);
  });

  it('a field of the board of a GitHub link emptied: its correspondence emptied with it', async () => {
    const { queries } = await saveOf('githubProjectLink', () => updateGithubLink('project', { priorityFieldId: null }));
    expect(queries.filter((query) => query.startsWith('githubPriorityOption.'))).toEqual(['githubPriorityOption.deleteMany']);
  });

  it('a lot moved to another place: the place checked, that lot only written, the product left as it is', async () => {
    counter.reset();
    await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateLot('lot', { locationId: 'cellar' }));
    const queries = counter.queries.map((query) => `${query.model}.${query.operation}`);
    expect(queries).toContain('stockLocation.findUnique');
    expect(queries.filter((query) => query.startsWith('shoppingProduct.update'))).toEqual([]);
    const move = counter.queries.find((query) => query.model === 'stockLot' && query.operation === 'update');
    expect(move?.args).toEqual({ where: { id: 'lot' }, data: { locationId: 'cellar' } });
  });

  it('a product followed in stock: « Manque » written by hand too (missing by its stock as well)', async () => {
    await saveOf('shoppingProduct', () => updateProduct('product', { missing: true }));
    const write = counter.queries.find((query) => query.model === 'shoppingProduct' && query.operation === 'update');
    expect((write?.args as { data: Record<string, unknown> }).data).toEqual({ missing: true });
  });

  it('a stock setting of a reference: that setting only; not followed any more, no longer added by itself', async () => {
    expect((await saveOf('shoppingProduct', () => setProductStock('product', { consumable: false }))).written).toEqual(['consumable']);
    const untracked = await saveOf('shoppingProduct', () => setProductStock('product', { stockTracked: false }));
    expect(untracked.written.sort()).toEqual(['autoStock', 'stockTracked']);
    const write = counter.queries.find((query) => query.model === 'shoppingProduct' && query.operation === 'update');
    expect((write?.args as { data: Record<string, unknown> }).data).toEqual({ stockTracked: false, autoStock: false });
  });

  it('a product followed in stock from now on: its mark « Manque » by hand kept', async () => {
    await saveOf('shoppingProduct', () => setProductStock('product', { stockTracked: true }));
    const write = counter.queries.find((query) => query.model === 'shoppingProduct' && query.operation === 'update');
    expect((write?.args as { data: Record<string, unknown> }).data).toEqual({ stockTracked: true, autoStock: true });
  });

  it('a list item note: its product, category, store, storage, unit and people not checked again, the note only written', async () => {
    const { queries, written } = await saveOf('listItem', () => updateListItem('list-item', { note: 'Entier' }));
    expect(queries.filter((query) => /^(shoppingProduct|category|shoppingStore|shoppingStorage|shoppingUnit|contributor|treasuryRelation)\./.test(query))).toEqual([]);
    expect(written).toEqual(['note']);
  });

  it('a list item made not perishable: its storage mode taken away with it', async () => {
    expect((await saveOf('listItem', () => updateListItem('list-item', { perishable: false }))).written.sort()).toEqual(['perishable', 'storageId']);
  });

  it('a ticked checklist item note: the note only, the stock left as it is', async () => {
    const { queries, written } = await saveOf('checklistItem', () => updateChecklistItem('checklist-item', { note: 'Bio' }));
    expect(queries.filter((query) => query.startsWith('stock'))).toEqual([]);
    expect(written).toEqual(['note']);
  });

  it('a ticked checklist item quantity: the quantity written, the stock following it', async () => {
    const { queries, written } = await saveOf('checklistItem', () => updateChecklistItem('checklist-item', { quantity: 2 }));
    expect(written).toEqual(['quantity']);
    expect(queries.some((query) => query.startsWith('stock'))).toBe(true);
  });

  it('a ticked checklist item made permanent, or no longer a reference: that field written, the stock following it', async () => {
    const permanent = await saveOf('checklistItem', () => updateChecklistItem('checklist-item', { consumable: false }));
    expect(permanent.written).toEqual(['consumable']);
    expect(permanent.queries.some((query) => query.startsWith('stock'))).toBe(true);
    const own = await saveOf('checklistItem', () => updateChecklistItem('checklist-item', { productId: null }));
    expect(own.written).toEqual(['productId']);
    expect(own.queries.some((query) => query.startsWith('stock'))).toBe(true);
  });

  it('a ticked checklist item given its own value again: nothing taken from nor given back to the stock', async () => {
    const { queries } = await saveOf('checklistItem', () => updateChecklistItem('checklist-item', { consumable: true, quantity: 1 }));
    expect(queries.filter((query) => query.startsWith('stock'))).toEqual([]);
  });
});
