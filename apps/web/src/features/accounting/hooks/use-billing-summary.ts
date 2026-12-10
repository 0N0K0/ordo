import { useMemo } from 'react';
import { useAccountingDocuments, useImportedDocuments } from '../api/documents';
import { billingSummary, type BillingSummary } from '../lib/billing-summary';

/**
 * Invoicing at a glance (`billingSummary`) from the accounting documents and the imported ones.
 * @param {string} today Today.
 * @param {boolean} [enabled] Whether the documents are read (not where the figures are hidden). Optional. Default = true.
 * @returns {{ summary: BillingSummary | null, isError: boolean }} Summary (null while loading), and whether the documents could not be read.
 */
export function useBillingSummary(today: string, enabled = true): { summary: BillingSummary | null; isError: boolean } {
  const documents = useAccountingDocuments({}, enabled);
  const imported = useImportedDocuments({}, enabled);
  const summary = useMemo(() => (documents.data && imported.data ? billingSummary(documents.data, today, imported.data) : null), [documents.data, imported.data, today]);
  return { summary, isError: (documents.isError && !documents.data) || (imported.isError && !imported.data) };
}
