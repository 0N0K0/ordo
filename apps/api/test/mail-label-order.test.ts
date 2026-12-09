import { describe, expect, it } from 'vitest';
import { inLabelOrder } from '../src/services/mail/organize';

// Flags of a mail in the order of the flags, read from IMAP keywords or from the marks kept in Ordo
// (`docs/business-rules/resources/mail.md`, « Drapeaux et état « traité » »).

describe('ordre des drapeaux d’un mail', () => {
  it('sorts by the rank of the flags, the ids of no flag last in the order given', () => {
    const order = new Map([
      ['urgent', 0],
      ['invoice', 1],
      ['later', 2],
    ]);
    expect(inLabelOrder(['later', 'gone', 'urgent', 'other', 'invoice'], order)).toEqual(['urgent', 'invoice', 'later', 'gone', 'other']);
    expect(inLabelOrder([], order)).toEqual([]);
  });
});
