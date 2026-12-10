import { describe, expect, it, vi } from 'vitest';
import { assertSettledBeforeArchive, UNSETTLED_ARCHIVE_MESSAGE } from '../src/services/accounting/document-tracking';
import { countingClient } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** A final invoice still due, one paid, a credit note still owing, a draft invoice, and an imported invoice still due. */
const DOCUMENTS = [
  { id: 'due', type: 'INVOICE', status: 'FINAL', number: 'F-1', sourceId: null, totalGross: decimal(100), allocations: [] },
  { id: 'paid', type: 'INVOICE', status: 'FINAL', number: 'F-2', sourceId: null, totalGross: decimal(100), allocations: [{ amount: decimal(100) }] },
  { id: 'credit', type: 'CREDIT_NOTE', status: 'FINAL', number: 'A-1', sourceId: null, totalGross: decimal(40), allocations: [] },
  { id: 'draft', type: 'INVOICE', status: 'DRAFT', number: null, sourceId: null, totalGross: decimal(100), allocations: [] },
];
const IMPORTED = [{ id: 'imported-due', type: 'INVOICE', number: 'I-1', settled: false, totalGross: decimal(50), allocations: [] }];

/**
 * Whether a row matches a `where` of the services: a value, `{ in }` or `{ not }` per field.
 * @param {Record<string, unknown>} row Row.
 * @param {Record<string, unknown>} where Where clause.
 * @returns {boolean} Matches.
 */
const matches = (row: Record<string, unknown>, where: Record<string, unknown> = {}) =>
  Object.entries(where).every(([field, wanted]) => {
    if (wanted && typeof wanted === 'object' && 'in' in wanted) return (wanted.in as unknown[]).includes(row[field]);
    if (wanted && typeof wanted === 'object' && 'not' in wanted) return row[field] !== wanted.not;
    return row[field] === wanted;
  });

/** Rows of each model, filtered by the `where` of a `findMany`. */
const ROWS: Record<string, Record<string, unknown>[]> = { accountingDocument: DOCUMENTS, importedDocument: IMPORTED };

const fake = vi.hoisted(() => ({ client: {} as object }));
vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
}));
fake.client = countingClient((model, _operation, args) => (ROWS[model] ?? []).filter((row) => matches(row, (args as { where?: Record<string, unknown> } | undefined)?.where))).client;

describe('assertSettledBeforeArchive', () => {
  it('refuses to archive an invoice still due, of Ordo or imported', async () => {
    await expect(assertSettledBeforeArchive({ ACCOUNTING_DOCUMENT: ['due'] }, true)).rejects.toThrow(UNSETTLED_ARCHIVE_MESSAGE);
    await expect(assertSettledBeforeArchive({ IMPORTED_DOCUMENT: ['imported-due'] }, true)).rejects.toThrow(UNSETTLED_ARCHIVE_MESSAGE);
    await expect(assertSettledBeforeArchive({ ACCOUNTING_DOCUMENT: ['due'], IMPORTED_DOCUMENT: ['imported-due'] }, true)).rejects.toThrow('2 factures non réglées ne peuvent pas être archivées : F-1, I-1.');
  });

  it('archives a paid invoice, a credit note still owing and a draft, and never refuses a restore', async () => {
    await expect(assertSettledBeforeArchive({ ACCOUNTING_DOCUMENT: ['paid'] }, true)).resolves.toBeUndefined();
    await expect(assertSettledBeforeArchive({ ACCOUNTING_DOCUMENT: ['credit'] }, true)).resolves.toBeUndefined();
    await expect(assertSettledBeforeArchive({ ACCOUNTING_DOCUMENT: ['draft'] }, true)).resolves.toBeUndefined();
    await expect(assertSettledBeforeArchive({ ACCOUNTING_DOCUMENT: ['due'] }, false)).resolves.toBeUndefined();
  });
});
