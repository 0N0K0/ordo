import { describe, expect, it } from 'vitest';
import type { AnyEntry } from '../src/features/treasury/lib/entry-env';
import { entryPayerKeys } from '../src/features/treasury/lib/payers';

/** A card withdrawal of −100 € paid to the bank, split by purchases. */
const CARD = { amount: -100, clientId: null, counterpartyId: 'bank' } as unknown as AnyEntry;

describe('payers or payees of an entry, as the column « Émetteur / destinataire » reads them', () => {
  it('split: the counterparties of its lines, the entry’s for a line without one and for what they leave', () => {
    const lines = [
      { mode: 'AMOUNT', value: -60, counterpartyId: 'shop' },
      { mode: 'AMOUNT', value: -30, counterpartyId: null },
    ];
    expect(entryPayerKeys({ ...CARD, lines } as unknown as AnyEntry)).toEqual(['tiers:shop', 'tiers:bank']);
    expect(entryPayerKeys({ ...CARD, lines: [] } as unknown as AnyEntry)).toEqual(['tiers:bank']);
  });
});
