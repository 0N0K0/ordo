import { describe, expect, it, vi } from 'vitest';
import { NOT_SENT_MESSAGE, parseDay, REMINDER_TOO_EARLY_MESSAGE } from '@ordo/shared';
import { IMPORTED_REMINDER_MESSAGE, sendReminders, UNKNOWN_INVOICE_MESSAGE } from '../src/services/accounting/reminders';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** A final invoice still due, never sent, payable on 1 December 2026. */
const NOT_SENT = { id: 'not-sent', type: 'INVOICE', status: 'FINAL', number: 'F-1', sourceId: null, totalGross: decimal(100), allocations: [], archivedAt: null, sentAt: null, issueDate: parseDay('2026-11-01'), dueDate: parseDay('2026-12-01'), clientId: 'client', contactId: null, serviceId: null };
/** The same invoice sent, late by less than 15 days on 10 December 2026. */
const TOO_EARLY = { ...NOT_SENT, id: 'too-early', number: 'F-2', sentAt: parseDay('2026-11-02') };

const fake = vi.hoisted(() => ({ client: {} as object, sent: [] as unknown[] }));
vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
}));
vi.mock('../src/today', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/today')>()), parisToday: () => '2026-12-10' }));
vi.mock('../src/services/mail/accounts', () => ({ findAccount: async () => ({ id: 'box', signature: null }) }));
vi.mock('../src/services/accounting/company', () => ({ getCompanyProfile: async () => ({ name: 'Société' }) }));
vi.mock('../src/services/mail/sender', () => ({ sendMail: async (mail: unknown) => fake.sent.push(mail) }));
vi.mock('../src/services/accounting/accounting-pdf', () => ({ documentPdf: async () => ({ content: Buffer.from(''), filename: 'F-1.pdf' }) }));
fake.client = countingClient(rowsAnswer({ accountingDocument: [NOT_SENT, TOO_EARLY], importedDocument: [{ id: 'imported', number: 'I-1' }] })).client;

describe('sendReminders refusals', () => {
  it('answers each id asked: never sent, late by less than 15 days, imported, unknown; no mail leaves', async () => {
    const results = await sendReminders({ accountId: 'box', documentIds: ['not-sent', 'too-early', 'imported', 'unknown'] });
    expect(results.map((result) => [result.documentId, result.error])).toEqual(
      expect.arrayContaining([
        ['not-sent', NOT_SENT_MESSAGE],
        ['too-early', REMINDER_TOO_EARLY_MESSAGE],
        ['imported', IMPORTED_REMINDER_MESSAGE],
        ['unknown', UNKNOWN_INVOICE_MESSAGE],
      ]),
    );
    expect(results).toHaveLength(4);
    expect(fake.sent).toEqual([]);
  });
});
