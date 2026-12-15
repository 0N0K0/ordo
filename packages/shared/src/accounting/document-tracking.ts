import { z } from 'zod';
import { formatMoney } from './accounting-documents';
import { escapeText } from '../core/text';
import { printedDay } from '../dates/days';
import { daySchema } from '../dates/times';

/** Documents a tracking status applies to: quotes or invoices. */
export const DOCUMENT_STATUS_SCOPES = ['QUOTE', 'INVOICE'] as const;
export type DocumentStatusScope = (typeof DOCUMENT_STATUS_SCOPES)[number];
export const DOCUMENT_STATUS_CATEGORIES = ['TO_SEND', 'SENT', 'ACCEPTED', 'REFUSED', 'PAID', 'CREDIT_DUE'] as const;
export type DocumentStatusCategory = (typeof DOCUMENT_STATUS_CATEGORIES)[number];

/** Categories a scope uses, with their meaning. */
export const STATUS_CATEGORIES_BY_SCOPE: Record<DocumentStatusScope, { value: DocumentStatusCategory; label: string }[]> = {
  QUOTE: [
    { value: 'TO_SEND', label: 'À envoyer' },
    { value: 'SENT', label: 'Envoyé' },
    { value: 'ACCEPTED', label: 'Accepté' },
    { value: 'REFUSED', label: 'Refusé' },
  ],
  INVOICE: [
    { value: 'TO_SEND', label: 'À envoyer' },
    { value: 'SENT', label: 'Envoyée' },
    { value: 'PAID', label: 'Payée' },
    { value: 'CREDIT_DUE', label: 'Avoir à créer' },
  ],
};

/** Payment (or refund) of one document, recorded from the document. */
export const documentPaymentSchema = z.object({
  accountId: z.string().min(1, 'Le compte est requis.'),
  date: daySchema(),
  amount: z.number({ error: 'Montant attendu.' }).positive('Montant positif attendu.').max(99_999_999, 'Montant trop grand.'),
  methodId: z.string().nullable(),
});
export type DocumentPaymentInput = z.input<typeof documentPaymentSchema>;

/** What the reminder of an unpaid invoice says. */
interface ReminderMailInput {
  /** Invoice or deposit invoice. */
  deposit: boolean;
  number: string;
  /** Total of the invoice and what is still due, in cents. */
  totalGross: number;
  balance: number;
  currency: string;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  companyName: string;
  firstName: string | null;
}

/**
 * Reminder mail of an unpaid invoice: subject and HTML body (without signature), the invoice joined apart.
 * @param {ReminderMailInput} invoice Invoice.
 * @returns {{ subject: string, html: string }} Mail.
 */
export function reminderMail(invoice: ReminderMailInput): { subject: string; html: string } {
  const label = invoice.deposit ? 'Facture d’acompte' : 'Facture';
  const money = (cents: number) => formatMoney(cents, invoice.currency);
  const date = invoice.dueDate ? printedDay(invoice.dueDate) : null;
  return {
    subject: `Relance — ${label} ${invoice.number}${invoice.companyName ? ` — ${invoice.companyName}` : ''}`,
    html: [
      `<p>Bonjour${invoice.firstName ? ` ${escapeText(invoice.firstName)}` : ''},</p>`,
      `<p>Sauf erreur de notre part, notre ${invoice.deposit ? 'facture d’acompte' : 'facture'} n° ${escapeText(invoice.number)} d’un montant de ${escapeText(money(invoice.totalGross))}${date ? `, échue le ${date},` : ''} n’a pas encore été réglée : il reste ${escapeText(money(invoice.balance))} à payer.</p>`,
      '<p>Merci de bien vouloir procéder à son règlement dans les meilleurs délais. Vous la trouverez de nouveau ci-jointe.</p>',
      '<p>Si votre paiement a été effectué entre-temps, merci de ne pas tenir compte de ce message.</p>',
      '<p>Cordialement,</p>',
    ].join(''),
  };
}

/** Reminders sent at once: the mail account they are sent from. */
export const sendRemindersSchema = z.object({
  accountId: z.string().min(1, 'Choisissez la boîte d’envoi.'),
  documentIds: z.array(z.string()).min(1, 'Aucune facture choisie.').max(100, '100 factures maximum à la fois.'),
});
