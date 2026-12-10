import { parseDay, parseOptionalDay } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { remindableInvoiceIds, type DocumentBalance } from '../src/services/accounting/document-tracking';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A sent invoice with its dates.
 * @param {string} id Id.
 * @param {string} type Type.
 * @param {string} issueDate Issue date.
 * @param {string | null} dueDate Due date.
 * @returns {object} Row.
 */
const row = (id: string, type: string, issueDate: string, dueDate: string | null) => ({
  id,
  type,
  number: id,
  issueDate: parseDay(issueDate),
  dueDate: parseOptionalDay(dueDate),
  sentAt: parseDay(issueDate),
});

/** Invoices of Ordo, on 10 December 2026. */
const ROWS = [
  // Late by 9 days only.
  row('late-9-days', 'INVOICE', '2026-11-01', '2026-12-01'),
  row('late-16-days', 'INVOICE', '2026-11-01', '2026-11-24'),
  // Payable on receipt, on the 1st of November.
  row('on-receipt', 'DEPOSIT_INVOICE', '2026-11-01', null),
  row('paid', 'INVOICE', '2026-10-01', '2026-10-15'),
];

const fake = vi.hoisted(() => ({ client: {} as object }));
vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
}));
const counter = countingClient(rowsAnswer({ accountingDocument: ROWS }));
fake.client = counter.client;

/**
 * Balances: all still due but the paid one.
 * @returns {Map<string, DocumentBalance>} Balances.
 */
const balances = () => new Map<string, DocumentBalance>(ROWS.map((document) => [document.id, { paid: 0, credited: 0, balance: document.id === 'paid' ? 0 : 100_00 }]));

describe('remindableInvoiceIds', () => {
  it('lists the invoices sent, still due, late by more than 15 days (due date, else issue date), the first payable first', async () => {
    expect(await remindableInvoiceIds('2026-12-10', balances())).toEqual(['on-receipt', 'late-16-days']);
  });

  it('reads only the invoices still due and sent', async () => {
    counter.reset();
    await remindableInvoiceIds('2026-12-10', balances());
    expect(counter.queries[0].args).toMatchObject({ where: { id: { in: ['late-9-days', 'late-16-days', 'on-receipt'] }, sentAt: { not: null } } });
  });
});
