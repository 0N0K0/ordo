import { joinedKey, sumOf } from '../core/collections';
import { normalize } from '../core/text';
import { ACCOUNTING_DOCUMENT_TYPES } from './accounting';
import { lastDayOfMonth } from '../dates/months';
import { z } from 'zod';
import { END_AFTER_START, endsAfter, markdownSchema, optionalLegalText, optionalPlainText, optionalText, requiredText, shortTextSchema } from '../core/rules';
import { addDays } from '../dates/days';
import { fromCents, LOCALE, NUMBER_DECIMALS, toCents } from '../core/numbers';
import { daySchema, startDaySchema } from '../dates/times';
import { recurrenceSchema, type RecurrenceFrequency } from '../dates/recurrence';
import { itemExceptionsSchema } from '../dates/rule-exceptions';

export const ACCOUNTING_UNITS = ['UNIT', 'HOUR', 'DAY', 'MONTH', 'FLAT', 'DEPOSIT'] as const;
export type AccountingUnit = (typeof ACCOUNTING_UNITS)[number];
/** Kinds of line of an accounting document. */
export const LINE_KINDS = ['ITEM', 'DISBURSEMENT', 'TEXT', 'DEDUCTION'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
/** Kinds of discount (and of deposit): a percentage or an amount. */
export const DISCOUNT_TYPES = ['PERCENT', 'AMOUNT'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

/** Usual French VAT rates. */
export const VAT_RATES = [20, 10, 5.5, 2.1, 0];

const amount = z.number({ error: 'Montant attendu.' }).min(-99_999_999, 'Montant trop grand.').max(99_999_999, 'Montant trop grand.');

const accountingLineSchema = z.object({
  kind: z.enum(LINE_KINDS),
  label: shortTextSchema,
  description: markdownSchema,
  quantity: z.number({ error: 'Quantité attendue.' }).min(-999_999).max(999_999),
  unit: z.enum(ACCOUNTING_UNITS),
  unitPrice: amount,
  vatRate: z.number().min(0, 'Taux invalide.').max(100, 'Taux invalide.'),
  discountType: z.enum(DISCOUNT_TYPES).nullable(),
  discountValue: z.number().min(0, 'La remise ne peut pas être négative.').max(99_999_999).nullable(),
  /** Deductions: deposit invoice whose amount the line takes off. */
  deductedDocumentId: z.string().nullish(),
});
export type AccountingLineInput = z.infer<typeof accountingLineSchema>;

/**
 * Line left as it was added: no label, description, price, discount nor deduction, a quantity of 1 (its kind, unit
 * and VAT rate are only defaults). Ignored: not saved, it blocks nothing (no error on its label).
 * @param {AccountingLineInput} line Line.
 * @returns {boolean} Whether it is blank.
 */
export function isBlankLine(line: Pick<AccountingLineInput, 'label' | 'description' | 'quantity' | 'unitPrice' | 'discountValue' | 'deductedDocumentId'>): boolean {
  return !line.label.trim() && !line.description?.trim() && line.quantity === 1 && line.unitPrice === 0 && !line.discountValue && !line.deductedDocumentId;
}

/**
 * Lines of a document as saved: the blank ones dropped (`isBlankLine`).
 * @param {T[]} lines Lines.
 * @returns {T[]} Lines saved.
 */
export function withoutBlankLines<T extends AccountingLineInput>(lines: readonly T[]): T[] {
  return lines.filter((line) => !isBlankLine(line));
}

/** Editable fields of a draft document. */
export const accountingDocumentInputSchema = z
  .object({
    clientId: z.string().min(1, 'Le client est requis.'),
    serviceId: z.string().nullable(),
    contactId: z.string().nullable(),
    projectId: z.string().nullable(),
    issueDate: daySchema('La date est requise.'),
    dueDate: daySchema().nullable(),
    serviceStart: daySchema().nullable(),
    serviceEnd: daySchema().nullable(),
    label: optionalText(),
    introduction: markdownSchema,
    referenceLabel: optionalText(),
    referenceValue: optionalText(),
    conclusion: markdownSchema,
    paymentTerms: optionalLegalText(),
    paymentMethods: optionalText(),
    depositType: z.enum(DISCOUNT_TYPES).nullable(),
    depositValue: z.number().min(0, 'L’acompte ne peut pas être négatif.').max(99_999_999).nullable(),
    lateInterest: optionalLegalText(),
    billingSchedule: optionalText(),
    otherMentions: optionalPlainText(),
    showBankDetails: z.boolean(),
    vatApplicable: z.boolean(),
    globalDiscountType: z.enum(DISCOUNT_TYPES).nullable(),
    globalDiscountValue: z.number().min(0).max(99_999_999).nullable(),
    lines: z.array(accountingLineSchema).max(500, '500 lignes maximum.'),
    /** Tracked time billed on the document (replaces the previous ones); left unchanged when omitted. */
    timeEntryIds: z.array(z.string()).max(5000).optional(),
  })
  .superRefine((document, context) => {
    if (document.dueDate && document.dueDate < document.issueDate) {
      context.addIssue({ code: 'custom', path: ['dueDate'], message: 'L’échéance doit suivre la date du document.' });
    }
    if (!endsAfter(document.serviceStart, document.serviceEnd)) context.addIssue({ code: 'custom', path: ['serviceEnd'], message: END_AFTER_START });
    if (document.depositType === 'PERCENT' && (document.depositValue ?? 0) > 100) {
      context.addIssue({ code: 'custom', path: ['depositValue'], message: '100 % maximum.' });
    }
    if (document.globalDiscountType === 'PERCENT' && (document.globalDiscountValue ?? 0) > 100) {
      context.addIssue({ code: 'custom', path: ['globalDiscountValue'], message: '100 % maximum.' });
    }
    document.lines.forEach((line, index) => {
      // A blank line is ignored (dropped when saved).
      if (line.kind !== 'TEXT' && !line.label.trim() && !isBlankLine(line)) {
        context.addIssue({ code: 'custom', path: ['lines', index, 'label'], message: 'Le libellé est requis.' });
      }
      if (line.discountType === 'PERCENT' && (line.discountValue ?? 0) > 100) {
        context.addIssue({ code: 'custom', path: ['lines', index, 'discountValue'], message: '100 % maximum.' });
      }
    });
  });
export type AccountingDocumentInput = z.input<typeof accountingDocumentInputSchema>;

/**
 * Gross of a line in cents: its quantity times its unit price, each with its 5 decimals, worked out exactly (on whole
 * numbers, never on floating numbers: 1 × 1,005 € = 1,01 €, 3 × 0,725 € = 2,18 €) and rounded to the cent, a half away
 * from zero. The one product of a line of the editor, the API, the PDF and Factur-X.
 * @param {number} quantity Quantity.
 * @param {number} unitPrice Unit price.
 * @returns {number} Cents (integer).
 */
export function lineGross(quantity: number, unitPrice: number): number {
  const scale = 10 ** NUMBER_DECIMALS;
  const product = BigInt(Math.round(quantity * scale)) * BigInt(Math.round(unitPrice * scale));
  // The product has twice the decimals; a cent is 10 ^ (2 × decimals − 2) of it.
  const cent = 10n ** BigInt(2 * NUMBER_DECIMALS - 2);
  const size = product < 0n ? -product : product;
  const cents = (size + cent / 2n) / cent;
  return Number(product < 0n ? -cents : cents);
}

/**
 * Percentage of an amount in cents, rounded to the cent.
 * @param {number} cents Amount in cents.
 * @param {number} percent Percentage (20 for 20 %).
 * @returns {number} Cents (integer).
 */
export function percentOf(cents: number, percent: number): number {
  return Math.round((cents * percent) / 100);
}

/**
 * Percentage of an amount shared between its parts (the bases of a quote per VAT rate): each part its percentage, the
 * largest one taking the cent rounding leaves, so that the parts add up to the percentage of the whole amount (what a
 * deposit invoice shows before it is made).
 * @param {number} total Whole amount (cents).
 * @param {readonly { rate: number, base: number }[]} parts Parts (cents).
 * @param {number} percent Percentage (30 for 30 %).
 * @returns {{ rate: number, amount: number }[]} Amount of each part (cents), in the order given.
 */
export function percentSplit(total: number, parts: readonly { rate: number; base: number }[], percent: number): { rate: number; amount: number }[] {
  const amounts = parts.map((part) => ({ rate: part.rate, amount: percentOf(part.base, percent) }));
  if (!amounts.length) return amounts;
  const largest = parts.reduce((best, part, index) => (part.base > parts[best].base ? index : best), 0);
  amounts[largest].amount += percentOf(total, percent) - sumOf(amounts, (part) => part.amount);
  return amounts;
}

/**
 * Discount in cents on a base.
 * @param {number} base Base, in cents.
 * @param {DiscountType | null} type Discount type.
 * @param {number | null} value Percent, or amount in currency units.
 * @returns {number} Discount, in cents (never more than the base).
 */
function discountOn(base: number, type: DiscountType | null, value: number | null): number {
  if (!type || !value || base <= 0) return 0;
  const discount = type === 'PERCENT' ? percentOf(base, value) : toCents(value);
  return Math.min(discount, base);
}

export interface LineTotal {
  /** Quantity × unit price, in cents. */
  gross: number;
  discount: number;
  /** After the line discount (deductions: negative). */
  net: number;
}

interface VatBreakdown {
  rate: number;
  /** Taxable base after discounts and deductions, in cents. */
  base: number;
  vat: number;
}

export interface DocumentTotals {
  lines: LineTotal[];
  /** Items after their own discounts, before the overall discount. */
  itemsNet: number;
  globalDiscount: number;
  /** Already invoiced on the same quote (positive amount, deducted). */
  deductions: number;
  /** Total excluding VAT (items after discounts, minus deductions). */
  totalNet: number;
  vat: VatBreakdown[];
  totalVat: number;
  /** Disbursements, outside VAT. */
  disbursements: number;
  /** Total due: excluding VAT + VAT + disbursements. */
  totalGross: number;
}

/**
 * Totals of a document, in cents: line totals, overall discount spread over the VAT rates in proportion
 * of their bases, deductions per rate, VAT per rate (none when VAT does not apply), disbursements outside VAT.
 * @param {object} document Document fields.
 * @param {Pick<AccountingLineInput, 'kind' | 'quantity' | 'unitPrice' | 'vatRate' | 'discountType' | 'discountValue'>[]} document.lines Lines.
 * @param {DiscountType | null} document.globalDiscountType Overall discount type.
 * @param {number | null} document.globalDiscountValue Overall discount value.
 * @param {boolean} document.vatApplicable Whether VAT applies.
 * @returns {DocumentTotals} Totals.
 */
export function computeTotals(document: {
  lines: Pick<AccountingLineInput, 'kind' | 'quantity' | 'unitPrice' | 'vatRate' | 'discountType' | 'discountValue'>[];
  globalDiscountType: DiscountType | null;
  globalDiscountValue: number | null;
  vatApplicable: boolean;
}): DocumentTotals {
  const items = new Map<number, number>();
  const deductionsByRate = new Map<number, number>();
  let disbursements = 0;
  const lines = document.lines.map((line) => {
    if (line.kind === 'TEXT') return { gross: 0, discount: 0, net: 0 };
    // The quantity and the unit price keep their decimals (1,879 €): rounded to the cent once multiplied.
    const gross = lineGross(line.quantity, line.unitPrice);
    const rate = document.vatApplicable ? line.vatRate : 0;
    if (line.kind === 'DEDUCTION') {
      deductionsByRate.set(rate, (deductionsByRate.get(rate) ?? 0) + gross);
      return { gross, discount: 0, net: -gross };
    }
    if (line.kind === 'DISBURSEMENT') {
      disbursements += gross;
      return { gross, discount: 0, net: gross };
    }
    const discount = discountOn(gross, line.discountType, line.discountValue);
    const net = gross - discount;
    items.set(rate, (items.get(rate) ?? 0) + net);
    return { gross, discount, net };
  });

  const itemsNet = sumOf([...items.values()], (value) => value);
  const globalDiscount = discountOn(itemsNet, document.globalDiscountType, document.globalDiscountValue);
  // The overall discount is spread over the rates in proportion of their bases; the last rate gets the rest.
  const rates = [...new Set([...items.keys(), ...deductionsByRate.keys()])].sort((a, b) => b - a);
  let spread = 0;
  const vat = rates.map((rate, index) => {
    const itemBase = items.get(rate) ?? 0;
    const share = index === rates.length - 1 ? globalDiscount - spread : itemsNet ? Math.round((globalDiscount * itemBase) / itemsNet) : 0;
    spread += share;
    const base = itemBase - share - (deductionsByRate.get(rate) ?? 0);
    return { rate, base, vat: percentOf(base, rate) };
  });
  const deductions = sumOf([...deductionsByRate.values()], (value) => value);
  const totalNet = itemsNet - globalDiscount - deductions;
  const totalVat = sumOf(vat, (item) => item.vat);
  return {
    lines,
    itemsNet,
    globalDiscount,
    deductions,
    totalNet,
    vat: vat.filter((item) => item.base !== 0 || item.vat !== 0),
    totalVat,
    disbursements,
    totalGross: totalNet + totalVat + disbursements,
  };
}

/** Formats of the amounts made so far, by currency and style (making one is slow). */
const moneyFormats = new Map<string, Intl.NumberFormat>();

/**
 * Format of the amounts of a currency, made once per style: "1 234,50 €" (compact, rounded… with options).
 * @param {string} currency ISO currency.
 * @param {Intl.NumberFormatOptions} [options] Style beyond the currency (notation, digits). Optional.
 * @returns {Intl.NumberFormat} Format.
 */
export function moneyFormat(currency: string, options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = joinedKey(currency, JSON.stringify(options));
  let format = moneyFormats.get(key);
  if (!format) {
    // eslint-disable-next-line no-restricted-syntax -- the money format itself.
    format = new Intl.NumberFormat(LOCALE, { style: 'currency', currency, ...options });
    moneyFormats.set(key, format);
  }
  return format;
}

/**
 * Formats cents as an amount: "1 234,50 €".
 * @param {number} cents Cents.
 * @param {string} [currency] ISO currency. Optional. Default = EUR.
 * @param {Intl.NumberFormat} [format] Format to use instead of the currency's (a cached one of the caller). Optional. Default = the currency's, cached.
 * @returns {string} Amount.
 */
export function formatMoney(cents: number, currency = 'EUR', format: Intl.NumberFormat = moneyFormat(currency)): string {
  return format.format(fromCents(cents));
}

/**
 * Formats a price (a unit price, a budget…) typed with up to 5 decimals: the cents always, the other decimals it has
 * (« 1,50 € », « 0,12345 € »).
 * @param {number} amount Amount in units of its currency.
 * @param {string} [currency] ISO currency. Optional. Default = EUR.
 * @returns {string} Amount.
 */
export function formatPrice(amount: number, currency = 'EUR'): string {
  return moneyFormat(currency, { maximumFractionDigits: NUMBER_DECIMALS }).format(amount);
}

export const UNIT_LABELS: Record<AccountingUnit, { label: string; short: string }> = {
  UNIT: { label: 'Unité', short: 'u.' },
  HOUR: { label: 'Heure', short: 'h' },
  DAY: { label: 'Jour', short: 'j' },
  MONTH: { label: 'Mois', short: 'mois' },
  FLAT: { label: 'Forfait', short: 'forfait' },
  DEPOSIT: { label: 'Acompte', short: 'acompte' },
};

/** Usual payment terms, offered in the forms (any other text can be typed). */
export const PAYMENT_TERMS_PRESETS = ['À réception', 'À 15 jours', 'À 30 jours', 'À 30 jours fin de mois', 'À 45 jours fin de mois', 'À 60 jours'];
/** Usual payment methods. */
export const PAYMENT_METHOD_PRESETS = ['Virement bancaire', 'Chèque', 'Carte bancaire', 'Prélèvement', 'Espèces', 'Virement bancaire ou chèque'];
/** Usual late payment interests. */
export const LATE_INTEREST_PRESETS = ['Taux d’intérêt légal en vigueur', 'Trois fois le taux d’intérêt légal', 'Taux de la BCE majoré de 10 points'];
/** Usual billing schedules of a quote. */
export const BILLING_SCHEDULE_PRESETS = ['En une fois, à la livraison', 'À la commande', 'Au mois, en fin de mois', 'Tous les 1er du mois', 'Tous les 15 du mois', 'À l’avancement', 'Par jalon'];

/**
 * Payment terms as compared with the presets: trimmed, case and accents aside.
 * @param {string | null | undefined} terms Payment terms.
 * @returns {string} Folded text.
 */
const foldedTerms = (terms: string | null | undefined): string => normalize(terms?.trim() ?? '');

/**
 * Whether payment terms ask to pay on receipt ("À réception", "Comptant"): the due date is then the issue date,
 * printed as "À réception".
 * @param {string | null} terms Payment terms.
 * @returns {boolean} Paid on receipt.
 */
export function paidOnReceipt(terms: string | null | undefined): boolean {
  const text = foldedTerms(terms);
  return text === 'a reception' || text === 'comptant';
}

/**
 * Due date given by payment terms written like the presets ("À réception", "À 30 jours", "À 45 jours fin de mois").
 * @param {string | null} terms Payment terms.
 * @param {string} issueDate Date of the document (YYYY-MM-DD).
 * @returns {string | null} Due date, or null when the terms do not give one.
 */
export function dueDateForTerms(terms: string | null, issueDate: string): string | null {
  if (paidOnReceipt(terms)) return issueDate;
  const match = /^a (\d{1,3}) jours( fin de mois)?$/.exec(foldedTerms(terms));
  if (!match) return null;
  const due = addDays(issueDate, Number(match[1]));
  if (!match[2]) return due;
  return lastDayOfMonth(due);
}

/**
 * Deposit asked by a quote, in cents.
 * @param {DiscountType | null} type Percent of the total, or amount.
 * @param {number | null} value Percent, or amount in currency units.
 * @param {number} totalGross Total of the document, in cents.
 * @returns {number} Deposit, in cents (0 when none).
 */
export function depositAmount(type: DiscountType | null, value: number | null, totalGross: number): number {
  if (!type || !value) return 0;
  return type === 'PERCENT' ? percentOf(totalGross, value) : toCents(value);
}

/** Quote or invoice issued before Ordo: main information (its file is sent apart). */
export const importedDocumentSchema = z
  .object({
    type: z.enum(ACCOUNTING_DOCUMENT_TYPES),
    number: requiredText('Le numéro est requis.'),
    issueDate: daySchema('La date est requise.'),
    dueDate: daySchema().nullable(),
    clientId: z.string().nullable(),
    clientName: optionalText(),
    projectId: z.string().nullable(),
    label: optionalText(),
    totalNet: z.number({ error: 'Montant attendu.' }).min(-99_999_999).max(99_999_999),
    totalVat: z.number({ error: 'Montant attendu.' }).min(-99_999_999).max(99_999_999),
    totalGross: z.number({ error: 'Montant attendu.' }).min(-99_999_999).max(99_999_999),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Devise invalide.'),
    note: markdownSchema,
    /** Paid or refunded outside the treasury of Ordo: not expected any more. */
    settled: z.boolean(),
  })
  .superRefine((document, context) => {
    if (!document.clientId && !document.clientName) context.addIssue({ code: 'custom', path: ['clientId'], message: 'Choisissez un client ou saisissez son nom.' });
    if (document.dueDate && document.dueDate < document.issueDate) {
      context.addIssue({ code: 'custom', path: ['dueDate'], message: 'L’échéance doit suivre la date du document.' });
    }
  });
export type ImportedDocumentInput = z.input<typeof importedDocumentSchema>;

/** Item or service of the catalogue: default fields of a line. */
export const catalogItemSchema = z.object({
  kind: z.enum(['ITEM', 'DISBURSEMENT']),
  label: requiredText(),
  description: markdownSchema,
  unit: z.enum(ACCOUNTING_UNITS),
  unitPrice: amount,
  vatRate: z.number().min(0, 'Taux invalide.').max(100, 'Taux invalide.'),
});
export type CatalogItemInput = z.input<typeof catalogItemSchema>;

/** Ways a document reaches its client. */
export const SENDING_CHANNELS = ['MAIL', 'CHORUS', 'POST', 'HAND', 'OTHER'] as const;
export type SendingChannel = (typeof SENDING_CHANNELS)[number];
/** Name of each way, to choose it. */
export const SENDING_CHANNEL_LABELS: Record<SendingChannel, string> = { MAIL: 'Mail', CHORUS: 'Chorus Pro', POST: 'Courrier', HAND: 'En main propre', OTHER: 'Autre' };
/** Sending told: "Déposé sur Chorus Pro" (then "le 12/11/2026"). */
export const SENT_VIA_LABELS: Record<SendingChannel, string> = {
  MAIL: 'Envoyé par mail',
  CHORUS: 'Déposé sur Chorus Pro',
  POST: 'Envoyé par courrier',
  HAND: 'Remis en main propre',
  OTHER: 'Envoyé',
};

/** Frequencies of a recurring invoice: every month or every year (never every day nor every week). */
export const RECURRING_INVOICE_FREQUENCIES: readonly RecurrenceFrequency[] = ['MONTHLY', 'YEARLY'];

/** Refusal of a recurring invoice repeated every day or every week. */
export const RECURRING_INVOICE_FREQUENCY_REFUSAL = 'Une facture récurrente se répète chaque mois ou chaque année.';

/** Schedule of a recurring invoice: its label, repetition, first issue date, active. */
export const recurringInvoiceSchema = z.object({
  label: requiredText(),
  /** Its repetition, its rhythm alone: monthly or yearly. */
  recurrence: recurrenceSchema.refine((rule) => RECURRING_INVOICE_FREQUENCIES.includes(rule.frequency), { message: RECURRING_INVOICE_FREQUENCY_REFUSAL, path: ['frequency'] }),
  /**
   * Exceptions of its repetition, kept with it (never in its rule): « supprimée », « annulée » (nothing issued that day)
   * or « modifiée » (issued on another day, `startDate`); omitted: those it has.
   */
  exceptions: itemExceptionsSchema.optional(),
  startDate: startDaySchema,
  active: z.boolean(),
});
export type RecurringInvoiceInput = z.input<typeof recurringInvoiceSchema>;

/** Change of a recurring invoice saved field by field: only the fields changed (its repetition with its exceptions). */
export const recurringInvoiceChangesSchema = recurringInvoiceSchema.partial();
export type RecurringInvoiceChanges = z.input<typeof recurringInvoiceChangesSchema>;
