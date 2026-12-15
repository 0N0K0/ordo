import { describe, expect, it } from 'vitest';
import { typedDiscount, withSavedDiscounts } from '../src/features/accounting/lib/discount';
import { fieldChanges } from '../src/lib/form';

// The type of a discount or a deposit (« % » or « € ») chosen by the user never changes while its amount is typed
// (`docs/ux.md`, « Pas de changement pendant la saisie »), and is never sent without its amount.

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
});

describe('a type without its amount is never sent', () => {
  /** Fields of the deposit and of the overall discount, as every way of saving them compares them (change, leaving them, Enter, panel closed). */
  const FIELDS = ['depositValue', 'depositType', 'globalDiscountValue', 'globalDiscountType'];
  const none = { depositValue: null, depositType: null, globalDiscountValue: null, globalDiscountType: null };

  it('« € » chosen before any amount: nothing to send (the form keeps it)', () => {
    const form = { ...none, depositType: 'AMOUNT' as const, globalDiscountType: 'AMOUNT' as const };
    expect(withSavedDiscounts(form)).toEqual(none);
    expect(fieldChanges(FIELDS, withSavedDiscounts(form), none, false)).toEqual({});
    expect(form.depositType).toBe('AMOUNT');
  });

  it('an amount typed in « € »: its value and its type are sent', () => {
    const form = { ...none, depositValue: 50, depositType: 'AMOUNT' as const };
    expect(fieldChanges(FIELDS, withSavedDiscounts(form), none, false)).toEqual({ depositValue: 50, depositType: 'AMOUNT' });
  });

  it('the type changed on an amount there: the type alone is sent', () => {
    const saved = { ...none, globalDiscountValue: 10, globalDiscountType: 'PERCENT' as const };
    expect(fieldChanges(FIELDS, withSavedDiscounts({ ...saved, globalDiscountType: 'AMOUNT' as const }), saved, false)).toEqual({ globalDiscountType: 'AMOUNT' });
  });

  it('the amount emptied: the discount removed, its type with it', () => {
    const saved = { ...none, depositValue: 50, depositType: 'AMOUNT' as const };
    expect(fieldChanges(FIELDS, withSavedDiscounts({ ...saved, depositValue: null }), saved, false)).toEqual({ depositValue: null, depositType: null });
  });
});
