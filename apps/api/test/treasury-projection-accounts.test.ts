import { sumOf } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { balanceSeries, deleteAccount, treasuryProjection, type SeriesAccount } from '../src/services/treasury/treasury';
import { accountWithRole, copiedCollectionAccount, setAccountRole } from '../src/services/treasury/treasury-account-roles';
import { collectionAfterType } from '../src/services/accounting/imported-documents';
import { setDocumentCollectionAccount } from '../src/services/accounting/accounting-documents';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** Two accounts: one open since before the period, one opened during it (cents). */
const ACCOUNTS: SeriesAccount[] = [
  { id: 'current', openingDate: '2026-01-01', openingBalance: 100_00, before: 1_000_00, balance: 1_050_00 },
  { id: 'savings', openingDate: '2026-11-03', openingBalance: 500_00, before: 0, balance: 480_00 },
];

describe('balanceSeries', () => {
  const curves = balanceSeries({
    start: '2026-11-01',
    today: '2026-11-04',
    until: '2026-11-06',
    accounts: ACCOUNTS,
    past: [
      { date: '2026-11-02', amount: 50_00, accountId: 'current' },
      // Before the opening of its account: not counted.
      { date: '2026-11-02', amount: -70_00, accountId: 'savings' },
      { date: '2026-11-04', amount: -20_00, accountId: 'savings' },
    ],
    expected: [
      { date: '2026-11-04', amount: -10_00, accountId: 'current' },
      { date: '2026-11-05', amount: 200_00, accountId: null },
      { date: '2026-11-06', amount: -30_00, accountId: 'savings' },
    ],
  });

  it('gives each account its own curve: actual until today, then its own expected movements', () => {
    const [current, savings] = curves.accounts;
    expect(current.series.map((point) => [point.date, point.balance, point.forecast])).toEqual([
      ['2026-11-01', 1_000_00, false],
      ['2026-11-02', 1_050_00, false],
      ['2026-11-03', 1_050_00, false],
      ['2026-11-04', 1_050_00, false],
      ['2026-11-04', 1_040_00, true],
      ['2026-11-05', 1_040_00, true],
      ['2026-11-06', 1_040_00, true],
    ]);
    // Opened on the 3rd with its opening balance; the movement dated before is left out.
    expect(savings.series.map((point) => point.balance)).toEqual([0, 0, 500_00, 480_00, 480_00, 480_00, 450_00]);
    expect(curves.accounts.map((account) => account.balance)).toEqual([1_050_00, 480_00]);
  });

  it('sums the accounts in the curve of all of them, the movements without account counted there only', () => {
    const summed = curves.series.map((point, index) => sumOf(curves.accounts, (account) => account.series[index].balance) - point.balance);
    // Equal until the document expected on the 5th, which only the total counts.
    expect(summed).toEqual([0, 0, 0, 0, 0, -200_00, -200_00]);
    expect(curves.series.map((point) => point.date)).toEqual(curves.accounts[0].series.map((point) => point.date));
  });

  it('has no forecast when the period ends before today', () => {
    const past = balanceSeries({ start: '2026-10-01', today: '2026-11-04', until: '2026-10-03', accounts: ACCOUNTS, past: [], expected: [] });
    expect(past.series.every((point) => !point.forecast)).toBe(true);
    expect(past.accounts[0].series).toHaveLength(3);
  });
});

/** Rows of the fake database. */
const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {
  treasuryAccount: [
    { id: 'current', label: 'Courant', openingBalance: decimal(100), openingDate: new Date('2026-01-01T00:00:00Z'), archivedAt: null, position: 0, defaultCollection: true },
    { id: 'closed', label: 'Ancien', openingBalance: decimal(0), openingDate: new Date('2026-01-01T00:00:00Z'), archivedAt: new Date('2026-06-01T00:00:00Z'), position: 1 },
  ],
  treasuryEntry: [],
  accountingDocument: [
    {
      id: 'invoice',
      type: 'INVOICE',
      status: 'FINAL',
      sourceId: null,
      number: 'F-1',
      totalGross: decimal(300),
      allocations: [],
      issueDate: new Date('2026-11-10T00:00:00Z'),
      dueDate: null,
      archivedAt: null,
      collectionAccountId: 'current',
      client: { name: 'Client' },
    },
    {
      id: 'quote',
      type: 'QUOTE',
      status: 'FINAL',
      archivedAt: null,
      collectionAccountId: null,
      sourceId: null,
      totalGross: decimal(0),
      allocations: [],
      lines: [],
    },
  ],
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

/**
 * Answer of the fake database: the rows of the test; an account looked for by its fields (`findFirst`: id, archived or
 * not, role) is the first having them all.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @param {unknown} args Arguments.
 * @returns {unknown} Answer.
 */
const answer = (model: string, operation: string, args: unknown) => {
  if (model !== 'treasuryAccount' || operation !== 'findFirst') return rowsAnswer(ROWS)(model, operation, args);
  const where = (args as { where: Record<string, unknown> }).where;
  return (ROWS.treasuryAccount as Record<string, unknown>[]).find((row) => Object.entries(where).every(([key, value]) => (row[key] ?? false) === value || (value === null && row[key] === null))) ?? null;
};

const counter = countingClient(answer);
fake.client = counter.client;

/**
 * Runs a service in the workspace of the test.
 * @param {() => Promise<T>} work Service call.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PRO' }, work);

/**
 * Where clause of the first query of a model.
 * @param {string} model Model.
 * @returns {unknown} Its `where`.
 */
const whereOf = (model: string) => (counter.queries.find((query) => query.model === model)?.args as { where?: unknown } | undefined)?.where;

describe('treasuryProjection of one account', () => {
  beforeEach(() => counter.reset());

  it('counts a document in the curve of its account of collection, and in the total', async () => {
    const all = await inWorkspace(() => treasuryProjection('2026-11-04', '2026-11-01', '2026-11-30', { perAccount: true }));
    expect(all.items.map((item) => [item.kind, item.accountId])).toEqual([['INVOICE', 'current']]);
    const [current] = all.accounts;
    expect(current.series.at(-1)!.balance - current.series.find((point) => point.forecast)!.balance).toBe(300_00);
    expect(all.series.at(-1)?.balance).toBe(sumOf(all.accounts, (account) => account.series.at(-1)!.balance));
  });

  it('asks the documents collected on the account chosen only', async () => {
    await inWorkspace(() => treasuryProjection('2026-11-04', '2026-11-01', '2026-11-30', { accountId: 'current' }));
    expect(whereOf('treasuryAccount')).toEqual({ id: 'current' });
    expect(counter.queries.filter((query) => query.model === 'accountingDocument' && query.operation === 'findMany').at(-1)?.args).toMatchObject({ where: { collectionAccountId: 'current' } });
    expect(whereOf('recurringInvoice')).toMatchObject({ template: { collectionAccountId: 'current' } });
  });

  it('asks all open accounts without account, and makes no curve per account unless asked', async () => {
    const projection = await inWorkspace(() => treasuryProjection('2026-11-04', '2026-11-01', '2026-11-30'));
    expect(whereOf('treasuryAccount')).toEqual({ archivedAt: null });
    expect(projection.accounts).toEqual([]);
  });
});

describe('treasuryProjection of the documents still due', () => {
  /** Imported documents still due: an invoice partly paid (due on the 15th) and a credit note. */
  const IMPORTED = [
    { id: 'imported-invoice', type: 'INVOICE', settled: false, number: 'I-1', totalGross: decimal(120), allocations: [{ amount: decimal(20) }], issueDate: new Date('2026-11-01T00:00:00Z'), dueDate: new Date('2026-11-15T00:00:00Z'), archivedAt: null, collectionAccountId: 'current', clientName: 'Importé', client: null },
    { id: 'imported-credit', type: 'CREDIT_NOTE', settled: false, number: 'I-2', totalGross: decimal(50), allocations: [], issueDate: new Date('2026-11-02T00:00:00Z'), dueDate: null, archivedAt: null, collectionAccountId: 'current', clientName: 'Importé', client: null },
  ];

  it('expects an invoice without due date on its issue date, late after it; an imported one on its due date, for what remains due', async () => {
    fake.client = countingClient((model, operation, args) => (model === 'importedDocument' ? rowsAnswer({ importedDocument: IMPORTED })(model, operation, args) : answer(model, operation, args))).client;
    try {
      const { items } = await inWorkspace(() => treasuryProjection('2026-11-20', '2026-11-01', '2026-11-30'));
      expect(items.map((item) => [item.kind, item.dueDate, item.date, item.amount, item.overdue])).toEqual([
        // No due date: its issue date (10th), passed, so expected today.
        ['INVOICE', '2026-11-10', '2026-11-20', 300_00, true],
        ['IMPORTED', '2026-11-15', '2026-11-20', 100_00, true],
        // An imported credit note is a movement out.
        ['IMPORTED', '2026-11-02', '2026-11-20', -50_00, true],
      ]);
    } finally {
      fake.client = counter.client;
    }
  });
});

describe('roles of the accounts', () => {
  beforeEach(() => counter.reset());

  it('reads an archived account as none', async () => {
    await inWorkspace(() => accountWithRole('navBadge'));
    expect(whereOf('treasuryAccount')).toEqual({ navBadge: true, archivedAt: null });
  });

  it('refuses an archived account under its field, takes the role from the other account', async () => {
    await expect(inWorkspace(() => setAccountRole('navBadge', 'closed'))).rejects.toMatchObject({ extensions: { fields: { accountId: expect.stringContaining('archivé') } } });
    counter.reset();
    expect(await inWorkspace(() => setAccountRole('defaultCollection', 'current'))).toBe('current');
    expect(counter.queries.filter((query) => query.model === 'treasuryAccount').map((query) => [query.operation, query.args])).toEqual([
      ['findUnique', { where: { id: 'current' }, select: { archivedAt: true } }],
      ['updateMany', { where: { defaultCollection: true, id: { not: 'current' } }, data: { defaultCollection: false } }],
      ['update', { where: { id: 'current' }, data: { defaultCollection: true }, select: { id: true } }],
    ]);
  });
});

describe('account of collection of a document', () => {
  beforeEach(() => counter.reset());

  it('changes on a final invoice, writing that field only', async () => {
    await inWorkspace(() => setDocumentCollectionAccount('invoice', 'current'));
    expect(counter.queries.filter((query) => query.operation === 'update').map((query) => query.args)).toEqual([{ where: { id: 'invoice' }, data: { collectionAccountId: 'current' } }]);
  });

  it('is refused on a quote, and an archived account is refused', async () => {
    await expect(inWorkspace(() => setDocumentCollectionAccount('quote', 'current'))).rejects.toThrow('Un devis n’est pas encaissé');
    await expect(inWorkspace(() => setDocumentCollectionAccount('invoice', 'closed'))).rejects.toThrow('archivé');
  });

  it('refuses to delete an account documents are collected on', async () => {
    fake.client = countingClient((model, operation, args) => (operation === 'count' && model === 'accountingDocument' ? 2 : answer(model, operation, args))).client;
    try {
      await expect(inWorkspace(() => deleteAccount('current'))).rejects.toThrow('Des documents ont ce compte d’encaissement : archivez-le plutôt.');
    } finally {
      fake.client = counter.client;
    }
  });
});

describe('account of collection copied or kept', () => {
  it('copies an open account, takes the default one for an archived one or none', async () => {
    expect(await inWorkspace(() => copiedCollectionAccount('current'))).toBe('current');
    expect(await inWorkspace(() => copiedCollectionAccount('closed'))).toBe('current');
    expect(await inWorkspace(() => copiedCollectionAccount(null))).toBe('current');
  });

  it('follows the type of an imported document: none on a quote, the default one when a quote becomes an invoice', async () => {
    expect(await inWorkspace(() => collectionAfterType({ type: 'INVOICE', collectionAccountId: 'closed' }, 'QUOTE'))).toBeNull();
    expect(await inWorkspace(() => collectionAfterType({ type: 'QUOTE', collectionAccountId: null }, 'INVOICE'))).toBe('current');
    // Unchanged otherwise.
    expect(await inWorkspace(() => collectionAfterType({ type: 'INVOICE', collectionAccountId: 'closed' }, 'CREDIT_NOTE'))).toBeUndefined();
    expect(await inWorkspace(() => collectionAfterType({ type: 'INVOICE', collectionAccountId: 'closed' }, 'INVOICE'))).toBeUndefined();
  });
});
