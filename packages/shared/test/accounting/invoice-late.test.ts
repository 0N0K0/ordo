import { describe, expect, it } from 'vitest';
import { isInvoiceLate, NOT_SENT_MESSAGE, payableOn, REMINDER_TOO_EARLY_MESSAGE, reminderRefusal, SETTLED_MESSAGE } from '../../src/accounting/accounting';

const TODAY = '2026-12-10';

describe('payableOn', () => {
  it('is the due date, else the issue date (payable on receipt)', () => {
    expect(payableOn({ issueDate: '2026-11-01', dueDate: '2026-12-01' })).toBe('2026-12-01');
    expect(payableOn({ issueDate: '2026-11-01', dueDate: null })).toBe('2026-11-01');
  });
});

describe('isInvoiceLate', () => {
  it('is late once its due date is past, with an amount still due', () => {
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: '2026-11-01', dueDate: '2026-12-09' }, 100, TODAY)).toBe(true);
    // Due today: not late yet.
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: '2026-11-01', dueDate: TODAY }, 100, TODAY)).toBe(false);
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: '2026-11-01', dueDate: '2026-12-20' }, 100, TODAY)).toBe(false);
  });

  it('without due date, is late once its issue date is past', () => {
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: '2026-12-09', dueDate: null }, 100, TODAY)).toBe(true);
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: TODAY, dueDate: null }, 100, TODAY)).toBe(false);
  });

  it('counts a deposit invoice, and an imported invoice (the same dates and balance)', () => {
    expect(isInvoiceLate({ type: 'DEPOSIT_INVOICE', issueDate: '2026-11-01', dueDate: '2026-11-15' }, 30, TODAY)).toBe(true);
    const imported = { type: 'INVOICE', issueDate: '2026-10-01', dueDate: null };
    expect(isInvoiceLate(imported, 50, TODAY)).toBe(true);
  });

  it('is not late once fully paid, or overpaid', () => {
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: '2026-11-01', dueDate: '2026-11-15' }, 0, TODAY)).toBe(false);
    expect(isInvoiceLate({ type: 'INVOICE', issueDate: '2026-11-01', dueDate: '2026-11-15' }, -10, TODAY)).toBe(false);
  });

  it('never counts a credit note nor a quote', () => {
    expect(isInvoiceLate({ type: 'CREDIT_NOTE', issueDate: '2026-11-01', dueDate: null }, 40, TODAY)).toBe(false);
    expect(isInvoiceLate({ type: 'QUOTE', issueDate: '2026-11-01', dueDate: '2026-11-15' }, 40, TODAY)).toBe(false);
  });
});

describe('reminderRefusal', () => {
  const sent = '2026-11-02T10:00:00Z';

  it('lets remind an invoice sent, still due, late by more than 15 days', () => {
    // Payable on the 24th of November: 24 + 15 = 9 December, before the 10th.
    expect(reminderRefusal({ issueDate: '2026-11-01', dueDate: '2026-11-24', sentAt: sent }, 100, TODAY)).toBeNull();
    // Without due date: from its issue date.
    expect(reminderRefusal({ issueDate: '2026-11-20', dueDate: null, sentAt: sent }, 100, TODAY)).toBeNull();
  });

  it('refuses one late by less than 15 days', () => {
    expect(reminderRefusal({ issueDate: '2026-11-01', dueDate: '2026-11-25', sentAt: sent }, 100, TODAY)).toBe(REMINDER_TOO_EARLY_MESSAGE);
  });

  it('refuses one never sent, or paid', () => {
    expect(reminderRefusal({ issueDate: '2026-10-01', dueDate: null, sentAt: null }, 100, TODAY)).toBe(NOT_SENT_MESSAGE);
    expect(reminderRefusal({ issueDate: '2026-10-01', dueDate: null, sentAt: sent }, 0, TODAY)).toBe(SETTLED_MESSAGE);
  });
});
