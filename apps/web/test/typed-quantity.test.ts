import { describe, expect, it } from 'vitest';
import { leftToBuy, nothingToBuy, nothingToBuyHint, quantityFieldWords, typedQuantityText } from '../src/features/shopping/lib/shopping-format';

describe('quantité d’un élément tapée à la main', () => {
  it('names the computed quantity on the mark of a quantity typed by hand', () => {
    expect(typedQuantityText({ computedQuantity: 2, unit: 'kg' })).toBe('Quantité modifiée à la main (calculée : 2 kg)');
    expect(typedQuantityText({ computedQuantity: null })).toBe('Quantité modifiée à la main (calculée : aucune)');
  });

  it('shows the computed quantity as placeholder, tells a typed one, and a bought one', () => {
    expect(quantityFieldWords({ typedQuantity: null, computedQuantity: 2, unit: 'kg' })).toEqual({ placeholder: '2 kg', description: expect.stringMatching(/^Vide : la quantité calculée/) });
    expect(quantityFieldWords({ typedQuantity: 3, computedQuantity: 2, unit: 'kg' }).description).toBe('Quantité modifiée à la main (calculée : 2 kg) : videz-la pour revenir à la quantité calculée.');
    expect(quantityFieldWords({ purchasedAt: '2026-12-13', typedQuantity: 3 })).toEqual({ description: expect.stringMatching(/^Achetée/) });
    // A new item: nothing computed yet.
    expect(quantityFieldWords().placeholder).toBeUndefined();
  });

  it('has nothing to buy at 0 typed by hand: left out of what is to buy, « Acheté » locked', () => {
    const typedZero = { purchasedAt: null, covered: false, typedQuantity: 0, optional: false };
    expect(nothingToBuy(typedZero)).toBe(true);
    expect(nothingToBuyHint(typedZero)).toBe('Quantité à 0');
    expect(nothingToBuyHint({ purchasedAt: null, covered: true, typedQuantity: null })).toBe('Déjà en stock');
    expect(nothingToBuy({ purchasedAt: null, covered: false, typedQuantity: 2 })).toBe(false);
    expect(leftToBuy([typedZero, { purchasedAt: null, covered: false, typedQuantity: null, optional: false }])).toHaveLength(1);
  });
});
