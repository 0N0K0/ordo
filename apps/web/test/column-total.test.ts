import { describe, expect, it } from 'vitest';
import type { AccountingDocumentType } from '@ordo/shared';
import { columnTotal } from '../src/components/data-table/table/column-total';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { documentBalance, documentTotalValue } from '../src/features/accounting/lib/document-totals';
import * as fmt from '../src/lib/format';

/** A document of a table: its type, its total, what is left to pay, its currency. */
type Doc = { type: AccountingDocumentType; total: number; balance: number | null; currency: string };

/**
 * Column of the total of the documents, summed as the documents table sums it.
 * @param {readonly Doc[]} rows Documents of the table.
 * @param {(row: Doc) => number | null} [amount] Amount summed. Optional. Default = the total.
 * @returns {DataColumn<Doc>} Column.
 */
const totalColumn = (rows: readonly Doc[], amount: (row: Doc) => number | null = (row) => row.total): DataColumn<Doc> => ({
  id: 'total',
  label: 'Total',
  size: 120,
  numeric: true,
  sortValue: amount,
  totalValue: documentTotalValue(rows.map((row) => row.type))(amount, (row) => row.type),
  currency: (row) => row.currency,
  text: (row) => fmt.money(row.total, row.currency),
});

const INVOICE: Doc = { type: 'INVOICE', total: 1000, balance: 200, currency: 'EUR' };
const CREDIT: Doc = { type: 'CREDIT_NOTE', total: 300, balance: 300, currency: 'EUR' };
const QUOTE: Doc = { type: 'QUOTE', total: 5000, balance: null, currency: 'EUR' };

describe('columnTotal: totals of the documents', () => {
  it('a table of several types: credit notes negative, quotes left out', () => {
    const rows = [INVOICE, CREDIT, QUOTE];
    expect(columnTotal(totalColumn(rows), rows, 'sum').text).toBe(fmt.money(700));
  });

  it('a table of one type sums its amounts as they are', () => {
    expect(columnTotal(totalColumn([CREDIT, CREDIT]), [CREDIT, CREDIT], 'sum').text).toBe(fmt.money(600));
    expect(columnTotal(totalColumn([QUOTE, QUOTE]), [QUOTE, QUOTE], 'sum').text).toBe(fmt.money(10000));
  });

  it('what is left to pay: none for a quote, never summed as 0', () => {
    expect(documentBalance(QUOTE)).toBeNull();
    expect(documentBalance({ type: 'INVOICE', balance: null })).toBeNull();
    expect(documentBalance({ type: 'CREDIT_NOTE', balance: null })).toBeNull();
    expect(documentBalance({ type: 'INVOICE', balance: 0 })).toBe(0);
    const rows = [QUOTE, QUOTE];
    expect(columnTotal(totalColumn(rows, (row) => documentBalance(row)), rows, 'sum').text).toBe('—');
  });

  it('one total per currency, euros first; one currency alone in its own symbol', () => {
    const dollars: Doc = { ...INVOICE, total: 300, currency: 'USD' };
    const rows = [dollars, INVOICE, { ...INVOICE, total: 200 }];
    expect(columnTotal(totalColumn(rows), rows, 'sum').text).toBe(`${fmt.money(1200)} · ${fmt.money(300, 'USD')}`);
    expect(columnTotal(totalColumn([dollars]), [dollars], 'sum').text).toBe(fmt.money(300, 'USD'));
  });

  it('a count counts the rows of every currency; nothing chosen: « — »', () => {
    const rows = [INVOICE, { ...INVOICE, currency: 'USD' }];
    expect(columnTotal(totalColumn(rows), rows, 'count').text).toBe('2');
    expect(columnTotal(totalColumn(rows), rows, undefined).text).toBe('—');
  });

  it('a column without currency: its own format, else euros when its cells show « € », else a number', () => {
    const plain: DataColumn<{ value: number }> = { id: 'v', label: 'V', size: 80, numeric: true, sortValue: (row) => row.value, text: (row) => String(row.value) };
    expect(columnTotal(plain, [{ value: 1.5 }, { value: 2 }], 'sum').text).toBe(fmt.number(3.5, 2));
    // A quantity keeps its decimals, up to 5, not money; an amount is money (exported to the cent).
    expect(columnTotal(plain, [{ value: 0.12345 }, { value: 1 }], 'sum').values).toEqual([{ value: 1.12345, text: '1,12345' }]);
    expect(columnTotal({ ...plain, text: (row) => fmt.money(row.value) }, [{ value: 1.5 }], 'sum').values[0].money).toBe(true);
    expect(columnTotal(totalColumn([INVOICE]), [INVOICE], 'sum').values[0].money).toBe(true);
    expect(columnTotal({ ...plain, text: (row) => fmt.money(row.value) }, [{ value: 1.5 }], 'sum').text).toBe(fmt.money(1.5));
    expect(columnTotal({ ...plain, formatTotal: (total) => `${total} h` }, [{ value: 2 }], 'sum').text).toBe('2 h');
  });

  it('a count counts the rows its cells show, quotes included; the sum leaves them out', () => {
    const rows = [QUOTE, QUOTE, INVOICE, INVOICE, INVOICE];
    expect(columnTotal(totalColumn(rows), rows, 'count').text).toBe('5');
    expect(columnTotal(totalColumn(rows), rows, 'sum').text).toBe(fmt.money(3000));
  });

  it('rows whose total values are all left out: « Somme » still offered (numbers shown), written « — »', () => {
    const rows = [QUOTE, INVOICE];
    const total = columnTotal(totalColumn(rows), [QUOTE, QUOTE], 'sum');
    expect(total).toEqual({ numeric: true, values: [], parts: ['—'], text: '—' });
  });
});
