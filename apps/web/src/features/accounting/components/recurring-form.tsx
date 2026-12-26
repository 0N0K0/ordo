import { draftTitle } from '../../../lib/drafts';
import { openFormPanel } from '../../../components/panels/panels';
import type { RecurringInvoice } from '../api/documents';
import { RecurringForm } from './RecurringForm';

/**
 * Opens the schedule form of a recurring invoice (from an invoice, or to edit a schedule).
 * @param {{ documentId?: string, recurring?: RecurringInvoice, draft?: boolean }} options Invoice made recurring (as a draft or not), or schedule edited.
 * @returns {void}
 */
export function openRecurringForm(options: { documentId?: string; recurring?: RecurringInvoice; draft?: boolean }): void {
  openFormPanel(options.recurring ? 'Facture récurrente' : draftTitle('Rendre la facture récurrente', options.draft), (close) => <RecurringForm {...options} onDone={close} />);
}
