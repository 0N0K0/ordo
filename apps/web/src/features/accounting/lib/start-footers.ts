import type { StartFooter } from '../../../components/data-table/views/start-footers';

/** Footer new views of the documents start with (every type, « À envoyer », a project, a client): « Somme » of Total HT, Total TTC, Reste dû. */
export const DOCUMENTS_START_FOOTER: StartFooter = { net: 'sum', gross: 'sum', balance: 'sum' };

/** Footer new views of the invoices to remind start with: « Somme » of « Reste dû ». */
export const OVERDUE_INVOICES_START_FOOTER: StartFooter = { balance: 'sum' };

/** Footer new views of the recurring invoices start with: « Somme » of « Montant ». */
export const RECURRING_INVOICES_START_FOOTER: StartFooter = { amount: 'sum' };

/** Footer new views of the times to bill start with: « Somme » of « Durée ». */
export const TIME_BILLING_START_FOOTER: StartFooter = { duration: 'sum' };
