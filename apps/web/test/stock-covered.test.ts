import { describe, expect, it } from 'vitest';
import { leftToBuy, sheetsAddedMessage, sheetSourceText, shoppingProgress, stockCovered } from '../src/features/shopping/lib/shopping-format';

/** A line the stock covers, a line to buy, a line bought, a line at 0 the API does not tell covered. */
const ITEMS = [
  { id: 'covered', covered: true, purchasedAt: null, optional: false },
  { id: 'to-buy', covered: false, purchasedAt: null, optional: false },
  { id: 'bought', covered: true, purchasedAt: '2026-12-10', optional: false },
  { id: 'at-zero', covered: false, purchasedAt: null, optional: false },
];

describe('éléments déjà en stock', () => {
  it('tells a line the API says covered, not bought', () => {
    expect(ITEMS.filter(stockCovered).map((item) => item.id)).toEqual(['covered']);
  });

  it('leaves it out of what is to buy and of the progress', () => {
    expect(leftToBuy(ITEMS).map((item) => item.id)).toEqual(['to-buy', 'at-zero']);
    expect(shoppingProgress(ITEMS)).toEqual({ bought: 1, total: 3 });
  });

  it('says how many items the stock covers once sheets are added', () => {
    expect(sheetsAddedMessage('Fiche ajoutée', { added: 2, covered: 3 })).toBe('Fiche ajoutée : 2 éléments ajoutés, 3 déjà en stock.');
    expect(sheetsAddedMessage('Fiche ajoutée', { added: 2, covered: 0 })).toBe('Fiche ajoutée.');
  });

  it('shows what each sheet asks for, in the unit of the item', () => {
    expect(sheetSourceText({ label: 'Crêpes', quantity: 0, needed: 2 }, 'kg')).toBe('Crêpes · 2 kg');
    expect(sheetSourceText({ label: 'Pique-nique', quantity: 1.5 })).toBe('Pique-nique · 1,5');
    expect(sheetSourceText({ label: 'Valise', quantity: null, needed: null })).toBe('Valise');
  });
});
