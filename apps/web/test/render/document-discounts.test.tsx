import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { AccountingLineInput, DiscountType } from '@ordo/shared';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { DiscountInput, type Discount } from '../../src/features/accounting/components/DiscountInput';
import { DocumentLinesEditor } from '../../src/features/accounting/components/DocumentLinesEditor';
import { withSavedDiscounts } from '../../src/features/accounting/lib/discount';
import { useAppForm } from '../../src/hooks/use-app-form';
import { useFieldSave } from '../../src/hooks/use-field-save';
import { sidePanel } from './helpers';
import { Themed } from './themed';

// The type of a discount or a deposit (« % » or « € ») of a document (`DocumentEditor`): never sent without its amount,
// whatever the way (its change, Enter, the panel closed), kept while its amount is typed; on a line, sent with the
// lines (`docs/ux.md`, « Pas de changement pendant la saisie »).

vi.mock('../../src/features/accounting/api/catalog', () => ({ useCatalogItems: () => ({ data: [] }) }));

/** Discounts of a document, and its lines. */
type Values = {
  globalDiscountValue: number | null;
  globalDiscountType: DiscountType | null;
  depositValue: number | null;
  depositType: DiscountType | null;
  lines: AccountingLineInput[];
};

const schema = z.object({
  globalDiscountValue: z.number().nullable(),
  globalDiscountType: z.string().nullable(),
  depositValue: z.number().nullable(),
  depositType: z.string().nullable(),
  lines: z.array(z.object({ label: z.string() }).passthrough()),
});

/** A line of an item, without discount. */
const LINE: AccountingLineInput = { kind: 'ITEM', label: 'Conseil', description: null, quantity: 1, unit: 'UNIT', unitPrice: 100, vatRate: 20, discountType: null, discountValue: null };

/** Values as saved: no discount. */
const SAVED: Values = { globalDiscountValue: null, globalDiscountType: null, depositValue: null, depositType: null, lines: [LINE] };

/**
 * The fields of the document saved as `DocumentEditor` saves them: discounts and lines on leaving them, a type without
 * its amount as none (`withSavedDiscounts`).
 * @param {(changes: Partial<Values>) => Promise<unknown>} save Save.
 * @returns {ReturnType<typeof useFieldSave<Values>>} Saves.
 */
function useDocument(save: (changes: Partial<Values>) => Promise<unknown>) {
  const base = useAppForm<Values>({ initialValues: SAVED, schema });
  return useFieldSave(base, { save: (changes) => save(changes), schema, onBlur: ['lines', 'depositType', 'depositValue', 'globalDiscountType', 'globalDiscountValue'], toSaved: withSavedDiscounts });
}

describe('a discount type without its amount is never sent', () => {
  it('neither by its change, Enter nor the panel closed', async () => {
    const save = vi.fn<(changes: Partial<Values>) => Promise<void>>(() => Promise.resolve());
    const panel = sidePanel();
    const { result } = renderHook(() => useDocument(save), { wrapper: panel.wrapper });
    act(() => {
      result.current.form.setValues({ globalDiscountType: 'AMOUNT', depositType: 'AMOUNT' });
      result.current.commit(['globalDiscountValue', 'globalDiscountType']);
    });
    act(() => result.current.form.onSubmit(() => undefined)());
    act(() => {
      expect(panel.close()).toBe(true);
    });
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
    // The form keeps the type chosen.
    expect(result.current.form.getValues().globalDiscountType).toBe('AMOUNT');
  });

  it('its amount typed: sent with its type', async () => {
    const save = vi.fn<(changes: Partial<Values>) => Promise<void>>(() => Promise.resolve());
    const { result } = renderHook(() => useDocument(save), { wrapper: sidePanel().wrapper });
    act(() => {
      result.current.form.setValues({ globalDiscountType: 'AMOUNT', globalDiscountValue: 50 });
      result.current.commit(['globalDiscountValue', 'globalDiscountType']);
    });
    await act(async () => {});
    expect(save).toHaveBeenCalledWith({ globalDiscountValue: 50, globalDiscountType: 'AMOUNT' });
  });
});

/**
 * A discount field holding its own value, as the document holds it.
 * @param {{ onChange: (discount: Discount) => void }} props What each change gives.
 * @returns {JSX.Element} Field.
 */
function HeldDiscount({ onChange }: { onChange: (discount: Discount) => void }) {
  const [discount, setDiscount] = useState<Discount>({ value: null, type: null });
  return (
    <DiscountInput
      label="Remise générale"
      typeLabel="Type de remise"
      currency="EUR"
      value={discount.value}
      type={discount.type}
      onChange={(next) => {
        setDiscount(next);
        onChange(next);
      }}
    />
  );
}

describe('DiscountInput keeps its type while its amount is typed', () => {
  it('« € » chosen, typed, emptied, typed again: still « € »', () => {
    const onChange = vi.fn();
    render(<HeldDiscount onChange={onChange} />, { wrapper: Themed });
    fireEvent.click(screen.getByLabelText('€'));
    expect(onChange).toHaveBeenLastCalledWith({ value: null, type: 'AMOUNT' });
    const amount = screen.getByLabelText('Remise générale');
    fireEvent.change(amount, { target: { value: '50' } });
    expect(onChange).toHaveBeenLastCalledWith({ value: 50, type: 'AMOUNT' });
    fireEvent.change(amount, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ value: null, type: 'AMOUNT' });
    fireEvent.change(amount, { target: { value: '40' } });
    expect(onChange).toHaveBeenLastCalledWith({ value: 40, type: 'AMOUNT' });
  });
});

/**
 * The lines of a document saved on leaving a line, as `DocumentEditor` binds them.
 * @param {{ save: (changes: Partial<Values>) => Promise<unknown> }} props Save.
 * @returns {JSX.Element} Lines.
 */
function Lines({ save }: { save: (changes: Partial<Values>) => Promise<unknown> }) {
  const { form, commit } = useDocument(save);
  return (
    <DocumentLinesEditor
      lines={form.values.lines}
      totals={[]}
      readOnly={false}
      vatApplicable
      currency="EUR"
      errors={form.errors}
      onChange={(lines) => form.setFieldValue('lines', lines)}
      onCommit={() => commit(['lines'])}
    />
  );
}

describe('the discount of a line', () => {
  it('keeps its type and is sent with the lines once the line is left', async () => {
    const save = vi.fn<(changes: Partial<Values>) => Promise<void>>(() => Promise.resolve());
    render(<Lines save={save} />, { wrapper: sidePanel().wrapper });
    fireEvent.click(screen.getByLabelText('€'));
    const amount = screen.getByLabelText('Remise');
    fireEvent.change(amount, { target: { value: '10' } });
    fireEvent.change(amount, { target: { value: '' } });
    fireEvent.change(amount, { target: { value: '15' } });
    fireEvent.blur(amount, { relatedTarget: null });
    await act(async () => {});
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toEqual({ lines: [{ ...LINE, discountType: 'AMOUNT', discountValue: 15 }] });
  });
});
