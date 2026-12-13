import { describe, expect, it } from 'vitest';
import { quantityFieldWords, typedQuantityText } from '../src/features/shopping/lib/shopping-format';

describe('quantité d’un élément tapée à la main', () => {
  it('names the computed quantity on the mark of a quantity typed by hand', () => {
    expect(typedQuantityText({ computedQuantity: 2, unit: 'kg' })).toBe('Quantité modifiée à la main (calculée : 2 kg)');
    expect(typedQuantityText({ computedQuantity: null })).toBe('Quantité modifiée à la main (calculée : aucune)');
  });

  it('shows the computed quantity as placeholder, tells a typed one, and a bought one', () => {
    expect(quantityFieldWords({ wanted: null, computedQuantity: 2, unit: 'kg' })).toEqual({ placeholder: '2 kg', description: expect.stringMatching(/^Vide : la quantité calculée/) });
    expect(quantityFieldWords({ wanted: 3, computedQuantity: 2, unit: 'kg' }).description).toBe('Quantité modifiée à la main (calculée : 2 kg) : videz-la pour revenir à la quantité calculée.');
    expect(quantityFieldWords({ purchasedAt: '2026-12-13', wanted: 3 })).toEqual({ description: expect.stringMatching(/^Achetée/) });
    // A new item: nothing computed yet.
    expect(quantityFieldWords().placeholder).toBeUndefined();
  });
});
