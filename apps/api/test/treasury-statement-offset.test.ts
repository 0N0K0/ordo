import { linkedEntryTotals } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { linkableEntry } from '../src/services/treasury/treasury-pdf';

// The note of the PDF statement: linked money in and out offsetting each other, line by line for a split entry
// (`docs/business-rules/finances/treasury.md`, « Liens entre mouvements » and « Relevé »).

/**
 * A stored decimal.
 * @param {number} value Value.
 * @returns {{ toNumber(): number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** No link. */
const none = [] as const;

describe('offset of the PDF statement', () => {
  it('reads the links of either side, of the entries and of their lines', () => {
    // Courses −100 € with a line « Pour Paul » −60 € compensated by a line of a refund, and a line −30 € linked to a whole entry.
    const shopping = linkableEntry({
      id: 'a',
      date: new Date('2026-11-03T00:00:00Z'),
      amount: decimal(-100),
      links: none,
      linkedBy: none,
      linkedByLines: none,
      lines: [
        { id: 'paul', mode: 'AMOUNT', value: decimal(-60), date: null, links: none, linkedBy: [{ fromId: 'paul2' }], linkedEntries: none },
        { id: 'card', mode: 'AMOUNT', value: decimal(-30), date: new Date('2026-11-05T00:00:00Z'), links: none, linkedBy: none, linkedEntries: [{ entryId: 'c' }] },
      ],
    });
    const refund = linkableEntry({
      id: 'b',
      date: new Date('2026-11-10T00:00:00Z'),
      amount: decimal(60),
      links: none,
      linkedBy: none,
      linkedByLines: none,
      lines: [{ id: 'paul2', mode: 'AMOUNT', value: decimal(60), date: null, links: [{ toId: 'paul' }], linkedBy: none, linkedEntries: none }],
    });
    const card = linkableEntry({ id: 'c', date: new Date('2026-11-12T00:00:00Z'), amount: decimal(30), links: none, linkedBy: none, linkedByLines: [{ lineId: 'card' }], lines: [] });
    expect(shopping.lines[1].date).toBe('2026-11-05');
    expect(linkedEntryTotals([shopping, refund, card])).toEqual({ incoming: 0, outgoing: 10, offset: 90 });
  });

  it('whole entries linked one way only offset each other', () => {
    const out = linkableEntry({ id: 'a', date: new Date('2026-11-03T00:00:00Z'), amount: decimal(-50), links: [{ toId: 'b' }], linkedBy: none, linkedByLines: none, lines: [] });
    const back = linkableEntry({ id: 'b', date: new Date('2026-11-04T00:00:00Z'), amount: decimal(50), links: none, linkedBy: [{ fromId: 'a' }], linkedByLines: none, lines: [] });
    expect(linkedEntryTotals([out, back])).toEqual({ incoming: 0, outgoing: 0, offset: 50 });
  });
});
