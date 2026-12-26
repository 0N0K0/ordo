import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AMOUNT_NOT_ZERO, DEFAULT_RECURRENCE } from '@ordo/shared';
import { attachEntry } from '../src/services/shopping/entry-links';
import { createEntry, EXCEPTION_AMOUNT_WAY, realizeForecast, updateEntry } from '../src/services/treasury/treasury';
import { moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { importStatement } from '../src/services/treasury/treasury-import';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/**
 * A line of a split as stored, in amount.
 * @param {string} id Line id.
 * @param {number} value Signed amount.
 * @param {number} position Rank.
 * @returns {Record<string, unknown>} Line.
 */
const storedLine = (id: string, value: number, position: number) => ({
  id,
  position,
  label: null,
  mode: 'AMOUNT',
  value: decimal(value),
  memberId: null,
  relationId: null,
  loan: false,
  date: null,
  contextId: null,
  projectId: null,
  counterpartyId: null,
  url: null,
  pointed: false,
  pointedOccurrences: [],
  realizedForecastId: null,
  realizedDate: null,
  realizedPart: 'WHOLE',
  realizedLineId: null,
  realizedExpected: null,
  realizedWithRest: false,
  categories: [],
  libraryDocuments: [],
  projectResources: [],
  links: [],
  linkedBy: [],
  linkedEntries: [],
});

/**
 * An entry as stored, with what its services read of it.
 * @param {Record<string, unknown>} fields Fields that differ.
 * @returns {Record<string, unknown>} Entry.
 */
const storedEntry = (fields: Record<string, unknown>) => ({
  id: 'entry',
  accountId: 'account',
  status: 'ACTUAL',
  date: new Date('2026-11-02T00:00:00Z'),
  valueDate: new Date('2026-11-02T00:00:00Z'),
  label: 'Courses',
  amount: decimal(-100),
  contextId: null,
  methodId: null,
  clientId: null,
  counterpartyId: null,
  projectId: null,
  note: null,
  url: null,
  pointed: false,
  pointedOccurrences: [],
  recurrence: null,
  exceptions: [],
  archivedAt: null,
  realizedForecastId: null,
  realizedDate: null,
  categories: [],
  libraryDocuments: [],
  projectResources: [],
  links: [],
  linkedBy: [],
  linkedByLines: [],
  allocations: [],
  lines: [],
  realizations: [],
  lineRealizations: [],
  ...fields,
});

/** Monthly rule of a forecast, as sent and stored. */
const MONTHLY = { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' as const };

const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {};

// The client of the services, read on each use: the fake one of the test, set below.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  inOpenTransaction: () => true,
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/accounting/document-tracking', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/accounting/document-tracking')>()),
  syncPaymentStatus: async () => undefined,
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Runs a save in a personal workspace.
 * @param {() => Promise<T>} save Save.
 * @returns {Promise<T>} What it gives.
 */
const inPerso = <T>(save: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, save);

/**
 * What a save refused tells: its message and the message of each field (none: not refused).
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<string>} Message, and the fields refused as JSON.
 */
async function refusal(save: () => Promise<unknown>): Promise<string> {
  try {
    await inPerso(save);
    return '';
  } catch (error) {
    return `${(error as Error).message} ${JSON.stringify((error as { extensions?: unknown }).extensions ?? {})}`;
  }
}

/** A line of a split as sent, in amount. */
const sentLine = (value: number) => ({ label: null, mode: 'AMOUNT' as const, value, memberId: null, contextId: null });

/**
 * Lines created by the last save, as written: label, mode and value.
 * @returns {[string | null, string, number][]} Lines.
 */
const createdLines = (): [string | null, string, number][] =>
  counter.queries
    .filter((query) => query.model === 'treasuryEntryLine' && query.operation === 'create')
    .map((query) => {
      const data = (query.args as { data: { label: string | null; mode: string; value: { toNumber: () => number } } }).data;
      return [data.label, data.mode, Number(data.value)];
    });

describe('a split may go past the amount of its entry: never refused', () => {
  beforeEach(() => {
    for (const key of Object.keys(ROWS)) delete ROWS[key];
    ROWS.treasuryAccount = { id: 'account', archivedAt: null };
    counter.reset();
  });

  it('a new entry whose lines go past it: saved', async () => {
    const entry = { accountId: 'account', status: 'ACTUAL' as const, date: '2026-11-02', valueDate: null, label: 'Courses', amount: -100, methodId: null, clientId: null, counterpartyId: null, projectId: null, note: null, url: null, recurrence: null, allocations: [], linkedEntryIds: [], libraryDocumentIds: [], projectResourceIds: [] };
    await expect(inPerso(() => createEntry({ ...entry, lines: [sentLine(-120)] }))).resolves.toBeTruthy();
    await expect(inPerso(() => createEntry({ ...entry, status: 'FORECAST', lines: [sentLine(-80), sentLine(-70)] }))).resolves.toBeTruthy();
  });

  it('a change of its lines or its amount taking it past, or further past, its amount: saved', async () => {
    ROWS.treasuryEntry = storedEntry({ lines: [storedLine('line-1', -80, 0)] });
    await expect(inPerso(() => updateEntry('entry', { lines: [sentLine(-110)] }))).resolves.toBeTruthy();
    await expect(inPerso(() => updateEntry('entry', { amount: -50 }))).resolves.toBeTruthy();
    ROWS.treasuryEntry = storedEntry({ lines: [storedLine('line-1', -150, 0)] });
    await expect(inPerso(() => updateEntry('entry', { lines: [sentLine(-160)] }))).resolves.toBeTruthy();
    await expect(inPerso(() => updateEntry('entry', { amount: -110 }))).resolves.toBeTruthy();
  });

  it('a repeated forecast: its lines past the other amount of an occurrence « modifiée » still to come: saved', async () => {
    const lowered = { date: '2030-12-05', kind: 'MOVED' as const, amount: -50 };
    const forecast = { status: 'FORECAST', date: new Date('2026-01-05T00:00:00Z'), recurrence: MONTHLY };
    ROWS.treasuryEntry = storedEntry({ ...forecast, lines: [storedLine('line-1', -80, 0)] });
    await expect(inPerso(() => updateEntry('entry', { exceptions: [lowered] }))).resolves.toBeTruthy();
    ROWS.treasuryEntry = storedEntry({ ...forecast, exceptions: [lowered], lines: [storedLine('line-1', -80, 0)] });
    await expect(inPerso(() => updateEntry('entry', { lines: [sentLine(-90)] }))).resolves.toBeTruthy();
  });

  it('a repeated forecast: the other amount of an occurrence « modifiée » has its sign', async () => {
    ROWS.treasuryEntry = storedEntry({ status: 'FORECAST', date: new Date('2026-01-05T00:00:00Z'), recurrence: MONTHLY });
    expect(await refusal(() => updateEntry('entry', { exceptions: [{ date: '2030-12-05', kind: 'MOVED', amount: 50 }] }))).toContain(EXCEPTION_AMOUNT_WAY);
    await expect(inPerso(() => updateEntry('entry', { exceptions: [{ date: '2030-12-05', kind: 'MOVED', amount: -50 }] }))).resolves.toBeTruthy();
    // Its direction changed, its exceptions not turned round: refused.
    ROWS.treasuryEntry = storedEntry({ status: 'FORECAST', date: new Date('2026-01-05T00:00:00Z'), recurrence: MONTHLY, exceptions: [{ date: '2030-12-05', kind: 'MOVED', amount: -50 }] });
    expect(await refusal(() => updateEntry('entry', { amount: 100 }))).toContain(EXCEPTION_AMOUNT_WAY);
  });

  it('a repeated forecast: an occurrence « modifiée » to 0 is refused, as a movement', async () => {
    ROWS.treasuryEntry = storedEntry({ status: 'FORECAST', date: new Date('2026-01-05T00:00:00Z'), recurrence: MONTHLY });
    expect(await refusal(() => updateEntry('entry', { exceptions: [{ date: '2030-12-05', kind: 'MOVED', amount: 0 }] }))).toContain(AMOUNT_NOT_ZERO);
  });

  it('a split forecast realized for less than its lines in amount: the gap is one more line, of its label, the split the amount paid', async () => {
    ROWS.treasuryEntry = storedEntry({ status: 'FORECAST', amount: decimal(-900), label: 'Loyer + charges', lines: [storedLine('rent', -800, 0), storedLine('charges', -100, 1)] });
    counter.reset();
    await inPerso(() => realizeForecast('entry', '2026-11-02', { date: '2026-11-03', amount: -850 }));
    const created = counter.queries.find((query) => query.model === 'treasuryEntry' && query.operation === 'create');
    const lines = (created?.args as { data: { lines: { create: { label: string | null; mode: string; value: { toNumber: () => number } }[] } } }).data.lines.create;
    expect(lines.map((line) => [line.label, line.mode, Number(line.value)])).toEqual([
      ['Loyer + charges', 'AMOUNT', -800],
      ['Loyer + charges', 'AMOUNT', -100],
      ['Loyer + charges', 'AMOUNT', 50],
    ]);
  });

  it('a split forecast with a line of 0 €: realized in full without it, the forecast deleted', async () => {
    ROWS.treasuryEntry = storedEntry({ status: 'FORECAST', amount: decimal(-900), label: 'Loyer + charges', lines: [storedLine('rent', -800, 0), storedLine('zero', 0, 1), storedLine('charges', -100, 2)] });
    counter.reset();
    await inPerso(() => realizeForecast('entry', '2026-11-02', { date: '2026-11-03', amount: -900 }));
    const created = counter.queries.find((query) => query.model === 'treasuryEntry' && query.operation === 'create');
    const lines = (created?.args as { data: { lines: { create: { value: { toNumber: () => number } }[] } } }).data.lines.create;
    expect(lines.map((line) => Number(line.value))).toEqual([-800, -100]);
    expect(counter.queries.some((query) => query.model === 'treasuryEntry' && query.operation === 'delete')).toBe(true);
  });

  it('an entry not split yet, with categories, given lines leaving nothing: its own line written at 0, keeping them', async () => {
    ROWS.treasuryEntry = [storedEntry({ id: 'target', amount: decimal(-100), categories: [{ categoryId: 'food' }] }), storedEntry({ id: 'moved', amount: decimal(-100), label: 'Glace' })];
    await inPerso(() => moveEntriesIntoSplit({ entryIds: ['moved'], targetId: 'target' }));
    const created = createdLines();
    expect(created[0]).toEqual(['Courses', 'AMOUNT', 0]);
    const own = counter.queries.find((query) => query.model === 'treasuryEntryLine' && query.operation === 'create');
    expect((own?.args as { data: { categories: unknown } }).data.categories).toEqual({ create: [{ categoryId: 'food' }] });
  });

  it('a statement import realizing a split forecast for less than its lines is not refused', async () => {
    ROWS.treasuryEntry = storedEntry({ status: 'FORECAST', amount: decimal(-900), label: 'Loyer + charges', lines: [storedLine('rent', -800, 0), storedLine('charges', -100, 1)] });
    await expect(inPerso(() => importStatement({ accountId: 'account', mapping: null, rows: [{ date: '2026-11-03', label: 'PRLV LOYER', amount: -850, forecastId: 'entry' }] }))).resolves.toEqual({ created: 0, realized: 1, debited: 0 });
  });

  it('entries put into a split: saved when they take it past its amount, or further past it', async () => {
    ROWS.treasuryEntry = [storedEntry({ id: 'target', amount: decimal(-100), lines: [storedLine('line-1', -60, 0)] }), storedEntry({ id: 'moved', amount: decimal(-50), label: 'Glace' })];
    await expect(inPerso(() => moveEntriesIntoSplit({ entryIds: ['moved'], targetId: 'target' }))).resolves.toBeTruthy();
    ROWS.treasuryEntry = [storedEntry({ id: 'target', amount: decimal(-100), lines: [storedLine('line-1', -120, 0)] }), storedEntry({ id: 'moved', amount: decimal(-5), label: 'Glace' })];
    await expect(inPerso(() => moveEntriesIntoSplit({ entryIds: ['moved'], targetId: 'target' }))).resolves.toBeTruthy();
  });

  it('a shopping list or order attached costing more than what the entry leaves: its lines added in amounts, past it', async () => {
    ROWS.treasuryEntry = storedEntry({ amount: decimal(-100), lines: [storedLine('line-1', -80, 0)] });
    ROWS.shoppingList = { id: 'list', label: 'Courses', entryId: null, archivedAt: null, projectId: null, tasks: [], routineOccurrences: [] };
    ROWS.shoppingOrder = { id: 'order', shoppingListId: 'list', holderId: 'list', archivedAt: null, date: new Date('2026-12-01T00:00:00Z'), number: null, entryId: null, projectId: null, store: null, shoppingList: { label: 'Courses' } };
    // Its items as read under the lock of their holder: 30 € bought for one person.
    ROWS.shoppingItem = { id: 'item', quantity: decimal(1), unitPrice: decimal(30), purchasedAt: new Date('2026-12-01T10:00:00Z'), members: [{ contributorId: 'member' }], relations: [] };
    await inPerso(() => attachEntry({ shoppingListId: 'list' }, 'entry'));
    expect(createdLines()).toEqual([['Courses', 'AMOUNT', -30]]);
    // Costing more than the entry itself: still in amounts, not in percentages.
    ROWS.treasuryEntry = storedEntry({ amount: decimal(-20) });
    counter.reset();
    await inPerso(() => attachEntry({ orderId: 'order' }, 'entry'));
    expect(createdLines().map(([, mode, value]) => [mode, value])).toEqual([['AMOUNT', -30]]);
  });
});
