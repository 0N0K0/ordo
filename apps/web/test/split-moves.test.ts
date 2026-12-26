import { describe, expect, it } from 'vitest';
import { copyOnly, groupDefaults, groupedText, lostOnMove, movedIntoText, type MovedEntry } from '../src/features/treasury/lib/split-moves';

/**
 * An actual entry put into a split.
 * @param {Partial<MovedEntry>} fields Its fields.
 * @returns {MovedEntry} Entry.
 */
const entry = (fields: Partial<MovedEntry>): MovedEntry => ({
  id: 'e',
  label: 'Livre',
  date: '2026-11-03',
  amount: -12.5,
  accountId: 'current',
  methodLabel: null,
  clientId: null,
  payerName: null,
  archived: false,
  recurrence: null,
  status: 'ACTUAL',
  cardId: null,
  debitMonth: null,
  ...fields,
});

describe('entries put into a split', () => {
  it('tells what each entry loses: its payment method and its client', () => {
    expect(lostOnMove([entry({}), entry({ label: 'Courses', methodLabel: 'Carte', clientId: 'c', payerName: 'Martin' }), entry({ label: 'Vente', clientId: 'c', payerName: 'Durand' })])).toEqual([
      '« Courses » : moyen de paiement « Carte », client « Martin »',
      '« Vente » : client « Durand »',
    ]);
  });

  it('toasts one entry by its label, several by their count', () => {
    expect(movedIntoText([entry({})], 'Prélèvement carte')).toBe('« Livre » mis dans la répartition de « Prélèvement carte ».');
    expect(movedIntoText([entry({}), entry({})], 'Prélèvement carte')).toBe('2 mouvements mis dans la répartition de « Prélèvement carte ».');
    expect(groupedText(3, 'Carte')).toBe('3 mouvements groupés dans « Carte ».');
  });

  it('copied: its own toasts; archived entries and repeated forecasts are copied only', () => {
    expect(movedIntoText([entry({})], 'Carte', true)).toBe('« Livre » copié dans la répartition de « Carte ».');
    expect(movedIntoText([entry({}), entry({})], 'Carte', true)).toBe('2 mouvements copiés dans la répartition de « Carte ».');
    expect(groupedText(2, 'Carte', true)).toBe('2 mouvements copiés dans « Carte ».');
    expect(copyOnly([entry({})])).toBe(false);
    expect(copyOnly([entry({}), entry({ archived: true })])).toBe(true);
    expect(copyOnly([entry({ recurrence: { frequency: 'MONTHLY' } })])).toBe(true);
  });

  it('a group starts with the common account, the latest day and the sum of the amounts (in cents)', () => {
    expect(groupDefaults([entry({ amount: -0.1 }), entry({ amount: -0.2, date: '2026-11-20' })])).toEqual({ accountId: 'current', date: '2026-11-20', amount: -0.3 });
    expect(groupDefaults([entry({}), entry({ accountId: 'savings' })]).accountId).toBeNull();
  });
});
