import { describe, expect, it } from 'vitest';
import { discountTypeSaved, leftDiscount, typedDiscount } from '../src/features/accounting/lib/discount';

// The type of a discount or a deposit (« % » or « € ») chosen by the user never changes while its amount is typed
// (`docs/ux.md`, « Pas de changement pendant la saisie »).

describe('a discount whose amount is typed keeps its type', () => {
  it('an amount typed takes the type chosen, a percentage at first', () => {
    expect(typedDiscount(50, 'AMOUNT')).toEqual({ value: 50, type: 'AMOUNT' });
    expect(typedDiscount(10, null)).toEqual({ value: 10, type: 'PERCENT' });
  });

  it('emptied while typed, then typed again: still in « € », never back to %', () => {
    const emptied = typedDiscount('', 'AMOUNT');
    expect(emptied).toEqual({ value: null, type: 'AMOUNT' });
    expect(typedDiscount(40, emptied.type)).toEqual({ value: 40, type: 'AMOUNT' });
    expect(typedDiscount(0, 'AMOUNT')).toEqual({ value: null, type: 'AMOUNT' });
  });

  it('left empty: no discount, its type removed with it', () => {
    expect(leftDiscount({ value: null, type: 'AMOUNT' })).toEqual({ value: null, type: null });
    expect(leftDiscount({ value: 40, type: 'AMOUNT' })).toEqual({ value: 40, type: 'AMOUNT' });
  });
});

describe('what a change of a discount saves at once', () => {
  it('its type changed on an amount already there', () => {
    expect(discountTypeSaved({ value: 40, type: 'AMOUNT' }, 40)).toBe(true);
  });

  it('not a type chosen before any amount (a type alone is no discount: the API would drop it, back to %)', () => {
    expect(discountTypeSaved({ value: null, type: 'AMOUNT' }, null)).toBe(false);
  });

  it('not an amount being typed (saved on leaving it)', () => {
    expect(discountTypeSaved({ value: 45, type: 'AMOUNT' }, 40)).toBe(false);
  });
});
