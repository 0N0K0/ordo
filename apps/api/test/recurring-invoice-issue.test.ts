import { DEFAULT_RECURRENCE, parseDay, ruleApart } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOT_DRAFT } from '../src/services/core/draft-rules';
import { DRAFT_ISSUE, hasIssueDue, ISSUE_DUE_FIRST, issueRecurringInvoice, NOT_NEXT_ISSUE, PAUSED_ISSUE, settleRecurringArchive, updateRecurringInvoice } from '../src/services/accounting/recurring-invoices';

/** « Tous les mois le 1er » from 1 December 2026, as stored. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' });

// The fake database of the recurring invoice issued, and the invoices created.
const fake = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  created: [] as { issueDate: string; dueDate: string | null }[],
  deleted: [] as string[],
  /** Creations that succeed before one fails (none: no failure). */
  failAfter: null as number | null,
  /** Date of the latest final invoice (none: no final invoice). */
  latest: null as string | null,
  /** Next issue date another save gives the schedule while its invoice is made (none: no other save). */
  changedMeanwhile: null as Date | null,
}));

/**
 * The recurring invoice stored, its next issue date given.
 * @param {Record<string, unknown>} changes Fields changed.
 * @returns {Record<string, unknown>} Row.
 */
const stored = (changes: Record<string, unknown> = {}) => ({
  id: 'recurring',
  templateId: 'template',
  recurrence: MONTHLY.recurrence,
  exceptions: MONTHLY.exceptions,
  startDate: parseDay('2026-12-01'),
  nextDate: parseDay('2026-12-01'),
  active: true,
  archivedAt: null,
  ...NOT_DRAFT,
  ...changes,
});

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: {
    recurringInvoice: {
      findUnique: async () => fake.row,
      findMany: async () => [fake.row],
      update: async ({ data }: { data: Record<string, unknown> }) => (fake.row = { ...fake.row, ...data }),
      // Moved only from the day it is on: a second issue of that day finds it moved.
      updateMany: async ({ where, data }: { where: { nextDate: Date | null }; data: { nextDate: Date | null } }) => {
        if (((fake.row.nextDate as Date | null)?.getTime() ?? null) !== (where.nextDate?.getTime() ?? null)) return { count: 0 };
        fake.row = { ...fake.row, ...data };
        return { count: 1 };
      },
    },
    // No account of collection: the model has none, nor is there one by default.
    treasuryAccount: { findFirst: async () => null },
    accountingDocument: {
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        fake.deleted.push(...where.id.in);
        return { count: where.id.in.length };
      },
    },
  },
}));

vi.mock('../src/services/accounting/accounting-documents', () => ({
  findDocument: async () => ({ id: 'template' }),
  // The model: issued on 10 November, due 30 days later.
  editableFields: async () => ({ issueDate: '2026-11-10', dueDate: '2026-12-10' }),
  // A model without lines here: nothing to take out.
  withoutDeductions: <T>(fields: T): T => fields,
  latestIssueDate: async () => fake.latest,
  createDocument: async (_type: string, fields: { issueDate: string; dueDate: string | null }) => {
    if (fake.changedMeanwhile) fake.row = { ...fake.row, nextDate: fake.changedMeanwhile };
    if (fake.failAfter !== null && fake.created.length >= fake.failAfter) throw new Error('Échec');
    fake.created.push(fields);
    return { id: `invoice-${fake.created.length}` };
  },
}));

beforeEach(() => {
  fake.row = stored();
  fake.created = [];
  fake.deleted = [];
  fake.failAfter = null;
  fake.changedMeanwhile = null;
  fake.latest = null;
});

describe('recurring invoices: issued by hand only', () => {
  it('has invoices to issue once its next issue date is today or past, active, neither archived nor a draft', () => {
    const row = stored();
    expect(hasIssueDue(row, '2026-11-30')).toBe(false);
    expect(hasIssueDue(row, '2026-12-01')).toBe(true);
    expect(hasIssueDue(row, '2027-03-15')).toBe(true);
    expect(hasIssueDue({ ...row, active: false }, '2027-03-15')).toBe(false);
    expect(hasIssueDue({ ...row, archivedAt: new Date() }, '2027-03-15')).toBe(false);
    expect(hasIssueDue({ ...row, draft: true }, '2027-03-15')).toBe(false);
    expect(hasIssueDue({ ...row, nextDate: null }, '2027-03-15')).toBe(false);
  });

  it('issues a draft of its next issue date, its due date shifted as much, then moves to the following one', async () => {
    expect(await issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).toEqual(['invoice-1']);
    expect(fake.created).toEqual([{ issueDate: '2026-12-01', dueDate: '2026-12-31' }]);
    // January is still to issue, at its own date.
    expect(fake.row.nextDate).toEqual(parseDay('2027-01-01'));
  });

  it('dates the draft no earlier than the latest final invoice, its due date shifted as much; the occurrence stays that of its own day', async () => {
    fake.latest = '2026-12-20';
    expect(await issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).toEqual(['invoice-1']);
    expect(fake.created).toEqual([{ issueDate: '2026-12-20', dueDate: '2027-01-19' }]);
    expect(fake.row.nextDate).toEqual(parseDay('2027-01-01'));
    // An earlier final invoice changes nothing.
    fake.latest = '2026-12-15';
    await issueRecurringInvoice('recurring', '2027-01-01', '2027-01-15');
    expect(fake.created[1]).toEqual({ issueDate: '2027-01-01', dueDate: '2027-01-31' });
  });

  it('never issues a day twice, nor a day that is not its next one due', async () => {
    await issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15');
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow(NOT_NEXT_ISSUE);
    await expect(issueRecurringInvoice('recurring', '2027-02-01', '2027-01-15')).rejects.toThrow(NOT_NEXT_ISSUE);
    // Not due yet.
    fake.row = stored({ nextDate: parseDay('2027-02-01') });
    await expect(issueRecurringInvoice('recurring', '2027-02-01', '2027-01-15')).rejects.toThrow(NOT_NEXT_ISSUE);
    expect(fake.created).toHaveLength(1);
  });

  it('refuses a paused, draft or archived one', async () => {
    fake.row = stored({ active: false });
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow(PAUSED_ISSUE);
    fake.row = stored({ draft: true });
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow(DRAFT_ISSUE);
    fake.row = stored({ archivedAt: new Date() });
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow(/archiv/i);
    expect(fake.created).toHaveLength(0);
  });

  it('a failed issue leaves the day to issue', async () => {
    fake.failAfter = 0;
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow('Échec');
    expect(fake.row.nextDate).toEqual(parseDay('2026-12-01'));
  });

  it('a failure on the second invoice of a day removes the first one: nothing is issued twice', async () => {
    fake.row = stored({ exceptions: [{ date: '2027-01-01', kind: 'MOVED', startDate: '2026-12-01' }] });
    fake.failAfter = 1;
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow('Échec');
    expect(fake.deleted).toEqual(['invoice-1']);
    expect(fake.row.nextDate).toEqual(parseDay('2026-12-01'));
  });

  it('a failed issue of the last invoice of a schedule gives its day back', async () => {
    const last = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY', until: '2026-12-15' });
    fake.row = stored({ recurrence: last.recurrence });
    fake.failAfter = 0;
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow('Échec');
    expect(fake.row.nextDate).toEqual(parseDay('2026-12-01'));
  });

  it('a failed issue does not give the day back once the schedule changed meanwhile', async () => {
    fake.failAfter = 0;
    fake.changedMeanwhile = parseDay('2027-03-01');
    await expect(issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).rejects.toThrow('Échec');
    expect(fake.row.nextDate).toEqual(parseDay('2027-03-01'));
  });

  it('issues two drafts when two occurrences are issued the same day', async () => {
    fake.row = stored({ exceptions: [{ date: '2027-01-01', kind: 'MOVED', startDate: '2026-12-01' }] });
    // Both dated after the latest final invoice.
    fake.latest = '2026-12-20';
    expect(await issueRecurringInvoice('recurring', '2026-12-01', '2027-01-15')).toEqual(['invoice-1', 'invoice-2']);
    expect(fake.created.map((invoice) => invoice.issueDate)).toEqual(['2026-12-20', '2026-12-20']);
    expect(fake.row.nextDate).toEqual(parseDay('2027-02-01'));
  });
});

describe('recurring invoices: paused or archived with nothing to issue, starting again from today', () => {
  it('refuses a pause or an archive while something is to issue, the whole selection', async () => {
    await expect(updateRecurringInvoice('recurring', { active: false }, '2027-01-15')).rejects.toThrow(ISSUE_DUE_FIRST);
    await expect(settleRecurringArchive(['recurring'], true, '2027-01-15')).rejects.toThrow(ISSUE_DUE_FIRST);
    expect(fake.row.active).toBe(true);
  });

  it('accepts a pause or an archive with nothing to issue', async () => {
    fake.row = stored({ nextDate: parseDay('2027-02-01') });
    await updateRecurringInvoice('recurring', { active: false }, '2027-01-15');
    expect(fake.row.active).toBe(false);
    fake.row = stored({ nextDate: parseDay('2027-02-01') });
    await expect(settleRecurringArchive(['recurring'], true, '2027-01-15')).resolves.toBeUndefined();
  });

  it('resumed after 3 dates passed, has nothing to issue for them', async () => {
    // Paused on 15 January: February, March and April fell during the pause.
    fake.row = stored({ active: false, nextDate: parseDay('2027-02-01') });
    await updateRecurringInvoice('recurring', { active: true }, '2027-04-15');
    expect(fake.row.nextDate).toEqual(parseDay('2027-05-01'));
    expect(hasIssueDue(fake.row as Parameters<typeof hasIssueDue>[0], '2027-04-15')).toBe(false);
  });

  it('resumed before its next issue date, keeps it', async () => {
    fake.row = stored({ active: false, nextDate: parseDay('2027-02-01') });
    await updateRecurringInvoice('recurring', { active: true }, '2027-01-20');
    expect(fake.row.nextDate).toEqual(parseDay('2027-02-01'));
  });

  it('a paused one is archived even with dates past (nothing to issue), and restored starts from today', async () => {
    fake.row = stored({ active: false, nextDate: parseDay('2027-02-01') });
    await expect(settleRecurringArchive(['recurring'], true, '2027-04-15')).resolves.toBeUndefined();
    await settleRecurringArchive(['recurring'], false, '2027-04-15');
    expect(fake.row.nextDate).toEqual(parseDay('2027-05-01'));
  });

  it('resumed after its rule changed during the pause, starts from today', async () => {
    fake.row = stored({ active: false, nextDate: parseDay('2027-02-01') });
    await updateRecurringInvoice('recurring', { startDate: '2026-12-01', exceptions: [{ date: '2027-03-01', kind: 'CANCELLED' }] }, '2027-04-15');
    await updateRecurringInvoice('recurring', { active: true }, '2027-04-15');
    expect(fake.row.nextDate).toEqual(parseDay('2027-05-01'));
  });

  it('resumed on a day of its rule, has that day to issue', async () => {
    fake.row = stored({ active: false, nextDate: parseDay('2027-02-01') });
    await updateRecurringInvoice('recurring', { active: true }, '2027-04-01');
    expect(fake.row.nextDate).toEqual(parseDay('2027-04-01'));
  });

  it('restored after 3 dates passed, has nothing to issue for them', async () => {
    fake.row = stored({ archivedAt: new Date(), nextDate: parseDay('2027-02-01') });
    await settleRecurringArchive(['recurring'], false, '2027-04-15');
    expect(fake.row.nextDate).toEqual(parseDay('2027-05-01'));
    expect(hasIssueDue({ ...(fake.row as Parameters<typeof hasIssueDue>[0]), archivedAt: null }, '2027-04-15')).toBe(false);
  });
});
