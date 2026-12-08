import { describe, expect, it } from 'vitest';
import { splitPayers } from '../../src/accounting/treasury';

describe('payers or payees of an entry (`splitPayers`)', () => {
  it('not split: its own; split: those of its lines, the entry’s for a line without one and for what they leave', () => {
    expect(splitPayers('bank', [], 0)).toEqual(['bank']);
    expect(splitPayers('bank', ['shop', null, 'shop'], 0)).toEqual(['shop', 'bank']);
    expect(splitPayers('bank', ['shop'], -500)).toEqual(['shop', 'bank']);
    expect(splitPayers(null, ['shop'], 0)).toEqual(['shop']);
  });
});
