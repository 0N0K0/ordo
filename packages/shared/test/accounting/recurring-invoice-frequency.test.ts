import { describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, type Recurrence } from '../../src/dates/recurrence';
import { RECURRING_INVOICE_FREQUENCY_REFUSAL, recurringInvoiceChangesSchema, recurringInvoiceSchema } from '../../src/accounting/accounting-documents';

// A recurring invoice repeats every month or every year only (`docs/business-rules/finances/accounting.md`,
// « Factures récurrentes »).

/**
 * Schedule of a recurring invoice with a rule of this frequency.
 * @param {Recurrence['frequency']} frequency Frequency.
 * @returns {object} Schedule.
 */
const schedule = (frequency: Recurrence['frequency']) => ({ label: 'Maintenance', recurrence: { ...DEFAULT_RECURRENCE, frequency }, startDate: '2026-12-15', active: true });

describe('recurringInvoiceSchema', () => {
  it.each(['MONTHLY', 'YEARLY'] as const)('accepts a %s rule', (frequency) => {
    expect(recurringInvoiceSchema.safeParse(schedule(frequency)).success).toBe(true);
  });

  it.each(['DAILY', 'WEEKLY'] as const)('refuses a %s rule, on its frequency', (frequency) => {
    const result = recurringInvoiceSchema.safeParse(schedule(frequency));
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([expect.objectContaining({ path: ['recurrence', 'frequency'], message: RECURRING_INVOICE_FREQUENCY_REFUSAL })]);
  });

  it('refuses a weekly rule in a change of its repetition, and lets other fields change alone', () => {
    expect(recurringInvoiceChangesSchema.safeParse({ recurrence: schedule('WEEKLY').recurrence }).success).toBe(false);
    expect(recurringInvoiceChangesSchema.safeParse({ label: 'Hébergement' }).success).toBe(true);
  });
});
