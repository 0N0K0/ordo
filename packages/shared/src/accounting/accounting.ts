import { z } from 'zod';
import { legalTextSchema, optionalLegalText, optionalText, personNameSchema, plainTextSchema, requiredText, shortTextSchema } from '../core/rules';
import { twoDigits } from '../core/numbers';
import { addDays } from '../dates/days';
import { optionalEmailSchema, PHONE_MAX, phonesSchema } from '../people/contact';

/** Most characters of a postal code (a format, not a free text). */
const POSTAL_CODE_MAX = 20;
/** Most characters of a VAT number (a format). */
const VAT_NUMBER_MAX = 20;
/** Most characters of an activity code (NAF / APE, a format). */
const ACTIVITY_CODE_MAX = 20;

/** Postal address, in the order of international postal conventions (ISO 19160 / UPU). */
const addressSchema = z.object({
  /** Street lines: number and street, building, floor, PO box… */
  lines: z.array(shortTextSchema).max(4),
  postalCode: z.string().trim().max(POSTAL_CODE_MAX),
  city: shortTextSchema,
  /** Region, state or province, when the country uses it. */
  region: shortTextSchema,
  /** ISO 3166-1 alpha-2 code. */
  country: z.string().regex(/^[A-Z]{2}$/, 'Pays invalide.'),
});
export type Address = z.infer<typeof addressSchema>;

export const EMPTY_ADDRESS: Address = {
  lines: [''],
  postalCode: '',
  city: '',
  region: '',
  country: 'FR',
};

/**
 * Whether an address has content.
 * @param {Address | null | undefined} address Address.
 * @returns {boolean} True when something is filled in.
 */
export function hasAddress(address: Address | null | undefined): boolean {
  return Boolean(address && (address.lines.some((line) => line.trim()) || address.city.trim() || address.postalCode.trim()));
}

/**
 * Address as printed lines: street lines, then postal code and city, region, country (omitted for France).
 * @param {Address} address Address.
 * @param {(code: string) => string} countryName Country name of a code.
 * @returns {string[]} Lines.
 */
export function addressLines(address: Address, countryName: (code: string) => string): string[] {
  return [
    ...address.lines.filter((line) => line.trim()),
    [address.postalCode, address.city].filter(Boolean).join(' '),
    address.region,
    address.country === 'FR' ? '' : countryName(address.country).toUpperCase(),
  ].filter((line) => line.trim());
}

const websiteSchema = z
  .union([z.url({ protocol: /^https?$/, error: 'Adresse invalide (http ou https).' }), z.literal('')])
  .transform((value) => value || null)
  .nullable();

/**
 * Luhn check (SIREN, SIRET).
 * @param {string} digits Digits.
 * @returns {boolean} True when valid.
 */
function luhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

const sirenSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, ''))
  .refine((value) => value === '' || (/^\d{9}$/.test(value) && luhn(value)), 'SIREN invalide (9 chiffres).')
  .transform((value) => value || null)
  .nullable();
const siretSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, ''))
  // La Poste's establishments do not follow the Luhn key.
  .refine((value) => value === '' || (/^\d{14}$/.test(value) && (luhn(value) || value.startsWith('356000000'))), 'SIRET invalide (14 chiffres).')
  .transform((value) => value || null)
  .nullable();

/**
 * IBAN check (ISO 13616, mod 97).
 * @param {string} iban IBAN without spaces.
 * @returns {boolean} True when valid.
 */
function isValidIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of rearranged) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

/** Kinds of client: a company or a person. */
export const CLIENT_KINDS = ['COMPANY', 'INDIVIDUAL'] as const;

/** Client details used on accounting documents. */
export const clientDetailsSchema = z.object({
  kind: z.enum(CLIENT_KINDS),
  firstName: optionalText(),
  lastName: optionalText(),
  address: addressSchema.nullable(),
  email: optionalEmailSchema,
  phones: phonesSchema,
  website: websiteSchema,
  vatNumber: optionalText(VAT_NUMBER_MAX),
  siren: sirenSchema,
  siret: siretSchema,
  activityCode: optionalText(ACTIVITY_CODE_MAX),
});
export type ClientDetailsInput = z.input<typeof clientDetailsSchema>;

export const clientServiceSchema = z.object({
  label: requiredText(),
  address: addressSchema.nullable(),
  email: optionalEmailSchema,
  phones: phonesSchema,
});
export type ClientServiceInput = z.input<typeof clientServiceSchema>;

export const clientContactSchema = z.object({
  serviceId: z.string().nullable(),
  firstName: requiredText('Le prénom est requis.'),
  lastName: personNameSchema,
  email: optionalEmailSchema,
  jobTitle: optionalText(),
  phones: phonesSchema,
});
export type ClientContactInput = z.input<typeof clientContactSchema>;

/**
 * Name of a contact of a client: « Prénom Nom ».
 * @param {{ firstName: string, lastName: string }} contact Contact.
 * @returns {string} Name.
 */
export function contactName(contact: { firstName: string; lastName: string }): string {
  return `${contact.firstName} ${contact.lastName}`;
}

/** The user's business. */
export const companyProfileSchema = z.object({
  name: requiredText('Le nom de la société est requis.'),
  contact: optionalText(),
  legalForm: optionalText(),
  capital: optionalText(),
  registration: optionalLegalText(),
  siren: sirenSchema,
  siret: siretSchema,
  activityCode: optionalText(ACTIVITY_CODE_MAX),
  vatNumber: optionalText(VAT_NUMBER_MAX),
  vatApplicable: z.boolean(),
  vatExemptionText: legalTextSchema.min(1, 'La mention est requise.'),
  address: addressSchema.nullable(),
  email: optionalEmailSchema,
  phone: optionalText(PHONE_MAX),
  website: websiteSchema,
  bankName: optionalText(),
  accountHolder: optionalText(),
  iban: z
    .string()
    .transform((value) => value.replace(/\s/g, '').toUpperCase())
    .refine((value) => value === '' || isValidIban(value), 'IBAN invalide.')
    .transform((value) => value || null)
    .nullable(),
  bic: z
    .string()
    .transform((value) => value.replace(/\s/g, '').toUpperCase())
    .refine((value) => value === '' || /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value), 'BIC invalide (8 ou 11 caractères).')
    .transform((value) => value || null)
    .nullable(),
  paymentTerms: legalTextSchema,
  paymentDays: z.number().int().min(0, 'Au moins 0.').max(365, '365 maximum.'),
  paymentMethods: shortTextSchema,
  lateInterest: legalTextSchema,
  otherMentions: plainTextSchema,
  referenceLabel: requiredText(),
  quoteValidityDays: z.number().int().min(1, 'Au moins 1 jour.').max(365, '365 maximum.'),
});
export type CompanyProfileInput = z.input<typeof companyProfileSchema>;

/** States of a document of Ordo: draft, final (numbered) or model of a recurring invoice. */
export const ACCOUNTING_DOCUMENT_STATUSES = ['DRAFT', 'FINAL', 'TEMPLATE'] as const;

// eslint-disable-next-line no-restricted-syntax -- the types themselves.
export const ACCOUNTING_DOCUMENT_TYPES = ['QUOTE', 'INVOICE', 'DEPOSIT_INVOICE', 'CREDIT_NOTE'] as const;
export type AccountingDocumentType = (typeof ACCOUNTING_DOCUMENT_TYPES)[number];

/** Types of the documents that are invoices (paid, reminded, receipted). */
// eslint-disable-next-line no-restricted-syntax -- the types themselves.
export const INVOICE_TYPES = ['INVOICE', 'DEPOSIT_INVOICE'] as const satisfies readonly AccountingDocumentType[];

/**
 * Whether a document type is an invoice (an invoice or a deposit invoice).
 * @param {string} type Document type.
 * @returns {boolean} An invoice.
 */
export const isInvoice = (type: string): boolean => (INVOICE_TYPES as readonly string[]).includes(type);

/** Dates of a document still due (YYYY-MM-DD): its due date, none when it has none. */
export interface DueDates {
  issueDate: string;
  dueDate: string | null;
}

/**
 * Day a document is payable: its due date, else its issue date (payable on receipt).
 * @param {DueDates} document Document (of Ordo or imported).
 * @returns {string} Day, YYYY-MM-DD.
 */
export const payableOn = (document: DueDates): string => document.dueDate ?? document.issueDate;

/**
 * Order of documents to follow up: the first payable first (`payableOn`), then by number.
 * @param {DueDates & { number: string | null }} a A document.
 * @param {DueDates & { number: string | null }} b Another.
 * @returns {number} Comparison.
 */
export const byPayableDay = (a: DueDates & { number: string | null }, b: DueDates & { number: string | null }): number =>
  payableOn(a).localeCompare(payableOn(b)) || (a.number ?? '').localeCompare(b.number ?? '');

/**
 * Whether an invoice is late: an invoice or a deposit invoice (of Ordo or imported) with an amount still due, payable
 * before today (`payableOn`). A credit note or a quote is never late.
 * @param {DueDates & { type: string }} document Document.
 * @param {number} balance What remains due by the client.
 * @param {string} today Today in Paris, YYYY-MM-DD.
 * @returns {boolean} Late.
 */
export const isInvoiceLate = (document: DueDates & { type: string }, balance: number, today: string): boolean => isInvoice(document.type) && balance > 0 && payableOn(document) < today;

/** Days after the day an invoice was payable (`payableOn`) before it may be reminded. */
export const REMINDER_DELAY_DAYS = 15;
/** Refusal of a reminder of an invoice never sent. */
export const NOT_SENT_MESSAGE = 'Pas encore envoyée.';
/** Refusal of a reminder of an invoice paid. */
export const SETTLED_MESSAGE = 'Déjà réglée.';
/** Refusal of a reminder of an invoice late by `REMINDER_DELAY_DAYS` days or less. */
export const REMINDER_TOO_EARLY_MESSAGE = `Pas encore à relancer : ${REMINDER_DELAY_DAYS} jours après l’échéance.`;

/**
 * Why an invoice of Ordo cannot be reminded yet, or null when it can: sent, still due, and late by more than
 * `REMINDER_DELAY_DAYS` (its payable day plus that many days before today).
 * @param {DueDates & { sentAt: string | null }} document Invoice (its sending, YYYY-MM-DD or a date-time).
 * @param {number} balance What remains due by the client.
 * @param {string} today Today in Paris, YYYY-MM-DD.
 * @returns {string | null} Refusal, null when it may be reminded.
 */
export function reminderRefusal(document: DueDates & { sentAt: string | null }, balance: number, today: string): string | null {
  if (!document.sentAt) return NOT_SENT_MESSAGE;
  if (balance <= 0) return SETTLED_MESSAGE;
  if (addDays(payableOn(document), REMINDER_DELAY_DAYS) >= today) return REMINDER_TOO_EARLY_MESSAGE;
  return null;
}

/** Name of each document type (« Facture »). */
export const DOCUMENT_TYPE_LABELS: Record<AccountingDocumentType, string> = {
  QUOTE: 'Devis',
  INVOICE: 'Facture',
  DEPOSIT_INVOICE: 'Facture d’acompte',
  CREDIT_NOTE: 'Avoir',
};

/** Name of a document without number: « Brouillon », the same everywhere. */
// eslint-disable-next-line no-restricted-syntax -- the name itself.
export const DRAFT_NAME = 'Brouillon';

/**
 * Name of a document: its number, else its label (a template), else « Brouillon ».
 * @param {string | null | undefined} number Number. Optional.
 * @param {string | null} [label] Label. Optional. Default = none.
 * @returns {string} Name.
 */
export function documentName(number: string | null | undefined, label?: string | null): string {
  return number ?? label ?? DRAFT_NAME;
}

/**
 * Title of a document (preview, PDF, file name, links): « Facture F-2026-001 », « Facture Brouillon ».
 * @param {{ type: AccountingDocumentType, number?: string | null }} document Document.
 * @returns {string} Title.
 */
export function documentTitle(document: { type: AccountingDocumentType; number?: string | null }): string {
  return `${DOCUMENT_TYPE_LABELS[document.type]} ${documentName(document.number)}`;
}

/** Number prefix of each document type. */
export const DOCUMENT_PREFIXES: Record<AccountingDocumentType, string> = {
  QUOTE: 'D',
  INVOICE: 'F',
  DEPOSIT_INVOICE: 'FA',
  CREDIT_NOTE: 'A',
};

/**
 * Number of a document: prefix, two-digit year, five-digit counter ("F2600042").
 * @param {AccountingDocumentType} type Document type.
 * @param {number} year Full year.
 * @param {number} counter Counter in the year.
 * @returns {string} Number.
 */
export function documentNumber(type: AccountingDocumentType, year: number, counter: number): string {
  return `${DOCUMENT_PREFIXES[type]}${twoDigits(year % 100)}${String(counter).padStart(5, '0')}`;
}
