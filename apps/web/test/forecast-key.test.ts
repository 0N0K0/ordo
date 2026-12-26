import { describe, expect, it, vi } from 'vitest';
import type { ProjectionItem } from '../src/features/treasury/api';
import { forecastKey } from '../src/features/treasury/lib/treasury-columns';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** An item of the projection: nothing but what it comes from. */
const NONE = { entryId: null, documentId: null, importedDocumentId: null, recurringInvoiceId: null, cardId: null, occurrenceDate: null, debitMonth: null };

/**
 * Key of the row of an item.
 * @param {Partial<ProjectionItem>} item What differs from an item coming from nothing.
 * @returns {string} Key.
 */
const keyOf = (item: Partial<ProjectionItem>) => forecastKey({ item: { ...NONE, ...item } as ProjectionItem });

describe('key of a row of the forecast', () => {
  it('stays the same when a row is added or removed before it (its split stays unfolded)', () => {
    const origin = { kind: 'FORECAST', entryId: 'origin', occurrenceDate: '2026-12-20', dueDate: '2026-12-20' } as const;
    const before = [{ kind: 'FORECAST', entryId: 'other', occurrenceDate: '2026-12-05' } as const, origin].map(keyOf);
    // A line transferred to a new forecast, dated before it: one row more in front of it.
    const after = [{ kind: 'FORECAST', entryId: 'new', occurrenceDate: '2026-12-01' } as const, { kind: 'FORECAST', entryId: 'other', occurrenceDate: '2026-12-05' } as const, origin].map(keyOf);
    expect(after[2]).toBe(before[1]);
    // Entries put into a split: the rows before it gone.
    expect(keyOf(origin)).toBe(before[1]);
  });

  it('tells apart the occurrences of a forecast, of a recurring invoice and the months of the debit of a card', () => {
    const keys = [
      keyOf({ kind: 'FORECAST', entryId: 'rent', occurrenceDate: '2026-12-05' }),
      keyOf({ kind: 'FORECAST', entryId: 'rent', occurrenceDate: '2027-01-05' }),
      keyOf({ kind: 'RECURRING_INVOICE', recurringInvoiceId: 'hosting', occurrenceDate: '2026-12-05' }),
      keyOf({ kind: 'RECURRING_INVOICE', recurringInvoiceId: 'hosting', occurrenceDate: '2027-01-05' }),
      keyOf({ kind: 'CARD_DEBIT', cardId: 'card', debitMonth: '2026-12' }),
      keyOf({ kind: 'CARD_DEBIT', cardId: 'card', debitMonth: '2027-01' }),
      keyOf({ kind: 'INVOICE', documentId: 'rent' }),
      keyOf({ kind: 'ACTUAL', entryId: 'rent' }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('never reads the place of the row', () => {
    expect(keyOf({ kind: 'INVOICE', documentId: 'invoice' })).toBe('INVOICE-invoice-');
  });
});
