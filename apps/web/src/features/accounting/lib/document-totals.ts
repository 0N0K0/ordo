import type { AccountingDocumentType } from '@ordo/shared';

/**
 * What is left to pay of a document: none for a quote (nothing is paid on it) nor for a document without balance (a
 * draft): an empty cell, « est vide ».
 * @param {{ type: AccountingDocumentType, balance?: number | null }} document Document.
 * @returns {number | null} Amount.
 */
export const documentBalance = (document: { type: AccountingDocumentType; balance?: number | null }): number | null => (document.type === 'QUOTE' ? null : (document.balance ?? null));

/**
 * Value a document adds to the totals of an amount column of its table (footer, groups): a table of one type sums its
 * amounts as they are; a table of several types sums what is due: quotes left out, credit notes counted negative.
 * @param {readonly AccountingDocumentType[]} types Types of the documents of the table.
 * @returns {<R>(amount: (row: R) => number | null, typeOf: (row: R) => AccountingDocumentType) => (row: R) => number | null} Total value of an amount column.
 */
export function documentTotalValue(types: readonly AccountingDocumentType[]) {
  const mixed = new Set(types).size > 1;
  return <R>(amount: (row: R) => number | null, typeOf: (row: R) => AccountingDocumentType) =>
    (row: R): number | null => {
      const value = amount(row);
      if (value === null || !mixed) return value;
      const type = typeOf(row);
      return type === 'QUOTE' ? null : type === 'CREDIT_NOTE' ? -value : value;
    };
}
