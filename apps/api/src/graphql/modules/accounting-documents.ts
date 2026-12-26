import { type DocumentTotals, type LineTotal, type VatBreakdown, ACCOUNTING_DOCUMENT_STATUSES, ACCOUNTING_UNITS, DISCOUNT_TYPES, formatDay, fromCents, LINE_KINDS, type AccountingDocumentInput, type AccountingLineInput } from '@ordo/shared';
import { prisma } from '../../db';
import * as docs from '../../services/accounting/accounting-documents';
import * as imported from '../../services/accounting/imported-documents';
import * as recurring from '../../services/accounting/recurring-invoices';
import { BY_POSITION } from '../../services/core/ordering';
import { NEW_DRAFT_DESCRIPTION } from '../label-inputs';
import { builder, type InputFields } from '../builder';
import { clientError, done } from '../errors';
import { AccountingDocumentTypeEnum } from './accounting';
import { parisToday } from '../../today';
import { batchedBy } from '../batch';
import { reloaded, reloadedAll } from '../reload';
import { patchOf } from '../patch-input';
import { fromDecimal } from '../../services/core/decimal';
import { attachmentUrl } from '../../services/core/attachments';

/** Totals of a document, as stored (decimals). */
interface StoredTotals {
  totalNet: { toNumber(): number };
  totalVat: { toNumber(): number };
  totalGross: { toNumber(): number };
}

/**
 * Total fields of a document (issued or imported): excluding VAT, VAT, including VAT.
 * @param {{ float: Function }} t Field builder of the document type.
 * @returns {object} Fields.
 */
function documentTotalFields<Field>(t: { float: (options: { resolve: (document: StoredTotals) => number }) => Field }) {
  return {
    totalNet: t.float({ resolve: (document) => fromDecimal(document.totalNet) }),
    totalVat: t.float({ resolve: (document) => fromDecimal(document.totalVat) }),
    totalGross: t.float({ resolve: (document) => fromDecimal(document.totalGross) }),
  };
}
const StatusEnum = builder.enumType('AccountingDocumentStatus', { values: ACCOUNTING_DOCUMENT_STATUSES });
export const LineKindEnum = builder.enumType('AccountingLineKind', { values: LINE_KINDS });
export const UnitEnum = builder.enumType('AccountingUnit', { values: ACCOUNTING_UNITS });
const DiscountTypeEnum = builder.enumType('DiscountType', { values: DISCOUNT_TYPES });

builder.prismaObject('AccountingLine', {
  fields: (t) => ({
    id: t.exposeID('id'),
    position: t.exposeInt('position'),
    kind: t.field({ type: LineKindEnum, resolve: (line) => line.kind }),
    label: t.exposeString('label'),
    description: t.exposeString('description', { nullable: true }),
    quantity: t.float({ resolve: (line) => fromDecimal(line.quantity) }),
    unit: t.field({ type: UnitEnum, resolve: (line) => line.unit }),
    unitPrice: t.float({ resolve: (line) => fromDecimal(line.unitPrice) }),
    vatRate: t.float({ resolve: (line) => fromDecimal(line.vatRate) }),
    discountType: t.field({ type: DiscountTypeEnum, nullable: true, resolve: (line) => line.discountType }),
    discountValue: t.float({ nullable: true, resolve: (line) => fromDecimal(line.discountValue) }),
    deductedDocumentId: t.exposeID('deductedDocumentId', { nullable: true, description: 'Deductions: deposit invoice whose amount the line takes off.' }),
  }),
});

const DocumentAttachment = builder.objectRef<{ id: string; filename: string; size: number }>('AccountingAttachment').implement({
  fields: (t) => ({
    id: t.exposeID('id'),
    filename: t.exposeString('filename'),
    size: t.exposeInt('size'),
    url: t.string({ resolve: (attachment) => attachmentUrl(attachment) }),
  }),
});

const LineTotalRef = builder.objectRef<LineTotal>('AccountingLineTotal').implement({
  description: 'Amounts of a line, in cents (whole numbers, as floats: beyond 32 bits).',
  fields: (t) => ({
    gross: t.exposeFloat('gross', { description: 'Quantity × unit price.' }),
    discount: t.exposeFloat('discount'),
    net: t.exposeFloat('net', { description: 'After the line discount (a deduction: negative).' }),
  }),
});

const VatTotalRef = builder.objectRef<VatBreakdown>('AccountingVatTotal').implement({
  description: 'VAT at one rate, base and VAT in cents.',
  fields: (t) => ({
    rate: t.exposeFloat('rate'),
    base: t.exposeFloat('base'),
    vat: t.exposeFloat('vat'),
  }),
});

const DocumentTotalsRef = builder.objectRef<DocumentTotals>('AccountingDocumentTotals').implement({
  description: 'Totals of a document, in cents (whole numbers, as floats: beyond 32 bits), as computeTotals gives them.',
  fields: (t) => ({
    lines: t.field({ type: [LineTotalRef], description: 'Amounts of each line, in the order of the lines.', resolve: (totals) => totals.lines }),
    itemsNet: t.exposeFloat('itemsNet'),
    globalDiscount: t.exposeFloat('globalDiscount'),
    deductions: t.exposeFloat('deductions'),
    totalNet: t.exposeFloat('totalNet'),
    vat: t.field({ type: [VatTotalRef], resolve: (totals) => totals.vat }),
    totalVat: t.exposeFloat('totalVat'),
    disbursements: t.exposeFloat('disbursements'),
    totalGross: t.exposeFloat('totalGross'),
  }),
});

/** Amount invoiced on each quote of a list, loaded together. */
const invoicedOn = batchedBy(docs.invoicedAmounts);

builder.prismaObject('AccountingDocument', {
  fields: (t) => ({
    id: t.exposeID('id'),
    type: t.field({ type: AccountingDocumentTypeEnum, resolve: (document) => document.type }),
    status: t.field({ type: StatusEnum, resolve: (document) => document.status }),
    number: t.exposeString('number', { nullable: true }),
    issueDate: t.expose('issueDate', { type: 'Date' }),
    dueDate: t.expose('dueDate', { type: 'Date', nullable: true }),
    serviceStart: t.expose('serviceStart', { type: 'Date', nullable: true }),
    serviceEnd: t.expose('serviceEnd', { type: 'Date', nullable: true }),
    clientId: t.exposeID('clientId'),
    clientName: t.string({ select: { client: { select: { name: true } } }, resolve: (document) => document.client.name }),
    serviceId: t.exposeID('serviceId', { nullable: true }),
    contactId: t.exposeID('contactId', { nullable: true }),
    projectId: t.exposeID('projectId', { nullable: true }),
    collectionAccountId: t.exposeID('collectionAccountId', { nullable: true, description: 'Account it is to be collected on (invoices and credit notes; not printed).' }),
    sourceId: t.exposeID('sourceId', { nullable: true }),
    sourceNumber: t.string({ nullable: true, select: { source: { select: { number: true } } }, resolve: (document) => document.source?.number ?? null }),
    importedSourceId: t.exposeID('importedSourceId', { nullable: true, description: 'Imported quote a deposit invoice was made from.' }),
    importedSourceNumber: t.string({ nullable: true, select: { importedSource: { select: { number: true } } }, resolve: (document) => document.importedSource?.number ?? null }),
    derived: t.relation('derived', { query: { where: { status: { not: 'TEMPLATE' } }, orderBy: { issueDate: 'asc' } } }),
    seller: t.field({ type: 'JSON', nullable: true, resolve: (document) => document.seller }),
    buyer: t.field({ type: 'JSON', nullable: true, resolve: (document) => document.buyer }),
    label: t.exposeString('label', { nullable: true }),
    introduction: t.exposeString('introduction', { nullable: true }),
    referenceLabel: t.exposeString('referenceLabel', { nullable: true }),
    referenceValue: t.exposeString('referenceValue', { nullable: true }),
    conclusion: t.exposeString('conclusion', { nullable: true }),
    paymentTerms: t.exposeString('paymentTerms', { nullable: true }),
    paymentMethods: t.exposeString('paymentMethods', { nullable: true }),
    lateInterest: t.exposeString('lateInterest', { nullable: true }),
    depositType: t.field({ type: DiscountTypeEnum, nullable: true, resolve: (document) => document.depositType }),
    depositValue: t.float({ nullable: true, resolve: (document) => fromDecimal(document.depositValue) }),
    billingSchedule: t.exposeString('billingSchedule', { nullable: true }),
    timeEntries: t.relation('timeEntries', { description: 'Tracked time billed on the document.', query: { orderBy: { startedAt: 'asc' } } }),
    otherMentions: t.exposeString('otherMentions', { nullable: true }),
    showBankDetails: t.exposeBoolean('showBankDetails'),
    vatApplicable: t.exposeBoolean('vatApplicable'),
    vatExemptionText: t.exposeString('vatExemptionText', { nullable: true }),
    globalDiscountType: t.field({ type: DiscountTypeEnum, nullable: true, resolve: (document) => document.globalDiscountType }),
    globalDiscountValue: t.float({ nullable: true, resolve: (document) => fromDecimal(document.globalDiscountValue) }),
    currency: t.exposeString('currency'),
    ...documentTotalFields(t),
    frozenTotals: t.field({
      type: DocumentTotalsRef,
      nullable: true,
      description: 'Final documents: their totals frozen at validation (null for a draft or a model, whose totals follow its lines).',
      select: { lines: true },
      resolve: (document) => (document.status === 'FINAL' ? docs.documentTotals(document) : null),
    }),
    invoicedNet: t.float({
      nullable: true,
      description: 'Quotes: amount excluding VAT already invoiced on it (final invoices minus credit notes).',
      resolve: async (document, _args, ctx) => (document.type === 'QUOTE' && document.status === 'FINAL' ? fromCents(await invoicedOn(ctx, document.id)) : null),
    }),
    recurringId: t.exposeID('recurringId', { nullable: true }),
    lines: t.relation('lines', { query: { orderBy: BY_POSITION } }),
    attachments: t.field({
      type: [DocumentAttachment],
      select: { attachments: { select: { id: true, filename: true, size: true }, orderBy: { createdAt: 'asc' } } },
      resolve: (document) => document.attachments,
    }),
    finalizedAt: t.expose('finalizedAt', { type: 'DateTime', nullable: true }),
    updatedAt: t.expose('updatedAt', { type: 'DateTime' }),
  }),
});

export const RecurringInvoiceRef = builder.prismaObject('RecurringInvoice', {
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    templateId: t.exposeID('templateId'),
    template: t.relation('template'),
    recurrence: t.field({ type: 'JSON', description: 'Its repetition, its rhythm alone.', resolve: (item) => item.recurrence }),
    exceptions: t.field({ type: 'JSON', description: 'Exceptions of its repetition, kept apart from the rule: [{ date, to?, kind }].', resolve: (item) => item.exceptions }),
    startDate: t.expose('startDate', { type: 'Date' }),
    nextDate: t.expose('nextDate', { type: 'Date', nullable: true, description: 'Next issue date (the first day whose invoices are not issued yet), null when the schedule is over.' }),
    toIssue: t.boolean({ description: 'Invoices to issue: active (not paused), neither archived nor a draft, its next issue date today (Paris) or past.', resolve: (item) => recurring.hasIssueDue(item, parisToday()) }),
    active: t.exposeBoolean('active'),
    issuedCount: t.relationCount('generated'),
  }),
});

builder.prismaObject('ImportedDocument', {
  description: 'Quote or invoice issued before Ordo: main information and file.',
  fields: (t) => ({
    id: t.exposeID('id'),
    trackingStatus: t.relation('trackingStatus', { nullable: true, description: 'Tracking status, set by hand.' }),
    sentAt: t.expose('sentAt', { type: 'DateTime', nullable: true }),
    sentVia: t.exposeString('sentVia', { nullable: true, description: 'How it was sent: MAIL, CHORUS, POST, HAND or OTHER.' }),
    type: t.field({ type: AccountingDocumentTypeEnum, resolve: (document) => document.type }),
    number: t.exposeString('number'),
    issueDate: t.expose('issueDate', { type: 'Date' }),
    dueDate: t.expose('dueDate', { type: 'Date', nullable: true }),
    clientId: t.exposeID('clientId', { nullable: true }),
    clientName: t.string({
      select: { clientName: true, client: { select: { name: true } } },
      resolve: (document) => document.client?.name ?? document.clientName ?? '',
    }),
    projectId: t.exposeID('projectId', { nullable: true }),
    collectionAccountId: t.exposeID('collectionAccountId', { nullable: true, description: 'Account an imported invoice or credit note is to be collected on.' }),
    label: t.exposeString('label', { nullable: true }),
    ...documentTotalFields(t),
    currency: t.exposeString('currency'),
    note: t.exposeString('note', { nullable: true }),
    fileUrl: t.string({
      nullable: true,
      select: { attachment: { select: { id: true, filename: true } } },
      resolve: (document) => (document.attachment ? attachmentUrl(document.attachment) : null),
    }),
    filename: t.string({ nullable: true, select: { attachment: { select: { filename: true } } }, resolve: (document) => document.attachment?.filename ?? null }),
    fileMimeType: t.string({ nullable: true, select: { attachment: { select: { mimeType: true } } }, resolve: (document) => document.attachment?.mimeType ?? null }),
  }),
});

/**
 * Fields of an imported document: those a new one requires are required (`required`), or every field optional for a
 * change of some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the fields a new imported document needs are required.
 * @returns {object} Fields.
 */
const importedFields = <R extends boolean>(t: InputFields, required: R) => ({
  type: t.field({ type: AccountingDocumentTypeEnum, required }),
  number: t.string({ required }),
  issueDate: t.field({ type: 'Date', required }),
  dueDate: t.field({ type: 'Date' }),
  clientId: t.id(),
  clientName: t.string(),
  projectId: t.id(),
  label: t.string(),
  totalNet: t.float({ required }),
  totalVat: t.float({ required }),
  totalGross: t.float({ required }),
  currency: t.string({ required }),
  note: t.string(),
  settled: t.boolean({ required }),
});

const ImportedDocumentInput = builder.inputType('ImportedDocumentInput', { fields: (t) => importedFields(t, true) });

const ImportedDocumentPatch = builder.inputType('ImportedDocumentPatch', {
  description: 'Changes of an imported document (omitted fields unchanged; null empties the fields that may be empty).',
  fields: (t) => importedFields(t, false),
});

/**
 * Imported document input with omitted optional fields as null.
 * @param {typeof ImportedDocumentInput.$inferInput} input GraphQL input.
 * @returns {imported.ImportedDocumentInput} Service input.
 */
const importedInput = (input: typeof ImportedDocumentInput.$inferInput): imported.ImportedDocumentInput => ({
  ...input,
  dueDate: input.dueDate ?? null,
  clientId: input.clientId ?? null,
  clientName: input.clientName ?? null,
  projectId: input.projectId ?? null,
  label: input.label ?? null,
  note: input.note ?? null,
});

/**
 * Changes of an imported document as the service reads them: omitted fields left undefined (unchanged), null empties
 * those that may be empty, the required ones unchanged when null.
 * @param {typeof ImportedDocumentPatch.$inferInput} input GraphQL input.
 * @returns {Partial<imported.ImportedDocumentInput>} Service input.
 */
const importedPatch = (input: typeof ImportedDocumentPatch.$inferInput): Partial<imported.ImportedDocumentInput> =>
  patchOf(input, ['dueDate', 'clientId', 'clientName', 'projectId', 'label', 'note']);

const LineInput = builder.inputType('AccountingLineInput', {
  fields: (t) => ({
    kind: t.field({ type: LineKindEnum, required: true }),
    label: t.string({ required: true }),
    description: t.string(),
    quantity: t.float({ required: true }),
    unit: t.field({ type: UnitEnum, required: true }),
    unitPrice: t.float({ required: true }),
    vatRate: t.float({ required: true }),
    discountType: t.field({ type: DiscountTypeEnum }),
    discountValue: t.float(),
    deductedDocumentId: t.id({ description: 'Deductions: deposit invoice whose amount the line takes off.' }),
  }),
});

/**
 * Fields of a document: those a new document requires are required (`required`), or every field optional for a change
 * of some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the fields a new document needs are required.
 * @returns {object} Fields.
 */
const documentFields = <R extends boolean>(t: InputFields, required: R) => ({
  clientId: t.id({ required }),
  serviceId: t.id(),
  contactId: t.id(),
  projectId: t.id(),
  issueDate: t.field({ type: 'Date', required }),
  dueDate: t.field({ type: 'Date' }),
  serviceStart: t.field({ type: 'Date' }),
  serviceEnd: t.field({ type: 'Date' }),
  label: t.string(),
  introduction: t.string(),
  referenceLabel: t.string(),
  referenceValue: t.string(),
  conclusion: t.string(),
  paymentTerms: t.string(),
  paymentMethods: t.string(),
  lateInterest: t.string(),
  depositType: t.field({ type: DiscountTypeEnum }),
  depositValue: t.float(),
  billingSchedule: t.string(),
  otherMentions: t.string(),
  showBankDetails: t.boolean({ required }),
  vatApplicable: t.boolean({ required }),
  globalDiscountType: t.field({ type: DiscountTypeEnum }),
  globalDiscountValue: t.float(),
  lines: t.field({ type: [LineInput], required, description: 'One field: replaced as a whole.' }),
  timeEntryIds: t.idList({ description: 'Tracked time billed on the document (replaces the previous ones); unchanged when omitted.' }),
});

const DocumentInput = builder.inputType('AccountingDocumentInput', { fields: (t) => documentFields(t, true) });

const DocumentPatch = builder.inputType('AccountingDocumentPatch', {
  description: 'Changes of a draft or of a recurring model (omitted fields unchanged; null empties the fields that may be empty).',
  fields: (t) => documentFields(t, false),
});

const RecurringInput = builder.inputType('RecurringInvoiceInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    recurrence: t.field({ type: 'JSON', required: true, description: 'Its repetition, its rhythm alone.' }),
    exceptions: t.field({ type: 'JSON', description: 'Exceptions of its repetition, [{ date, to?, kind, reason?, startDate? }]; omitted: those it has.' }),
    startDate: t.field({ type: 'Date', required: true }),
    active: t.boolean({ required: true }),
  }),
});

const RecurringChangesInput = builder.inputType('RecurringInvoiceChanges', {
  description: 'Fields of a recurring invoice changed, the others kept.',
  fields: (t) => ({
    label: t.string(),
    recurrence: t.field({ type: 'JSON', description: 'Its repetition, its rhythm alone.' }),
    exceptions: t.field({ type: 'JSON', description: 'Exceptions of its repetition, [{ date, to?, kind, reason?, startDate? }]; omitted: those it has.' }),
    startDate: t.field({ type: 'Date' }),
    active: t.boolean(),
  }),
});

/**
 * Document input with omitted optional fields as null.
 * @param {typeof DocumentInput.$inferInput} input GraphQL input.
 * @returns {import('@ordo/shared').AccountingDocumentInput} Service input.
 */
const documentInput = (input: typeof DocumentInput.$inferInput) => ({
  ...input,
  serviceId: input.serviceId ?? null,
  contactId: input.contactId ?? null,
  projectId: input.projectId ?? null,
  dueDate: input.dueDate ?? null,
  serviceStart: input.serviceStart ?? null,
  serviceEnd: input.serviceEnd ?? null,
  label: input.label ?? null,
  introduction: input.introduction ?? null,
  referenceLabel: input.referenceLabel ?? null,
  referenceValue: input.referenceValue ?? null,
  conclusion: input.conclusion ?? null,
  paymentTerms: input.paymentTerms ?? null,
  paymentMethods: input.paymentMethods ?? null,
  lateInterest: input.lateInterest ?? null,
  depositType: input.depositType ?? null,
  depositValue: input.depositValue ?? null,
  billingSchedule: input.billingSchedule ?? null,
  timeEntryIds: input.timeEntryIds ?? undefined,
  otherMentions: input.otherMentions ?? null,
  globalDiscountType: input.globalDiscountType ?? null,
  globalDiscountValue: input.globalDiscountValue ?? null,
  lines: documentLines(input.lines),
});

/**
 * Lines of a document with their omitted optional fields as null.
 * @param {(typeof LineInput.$inferInput)[]} lines GraphQL input.
 * @returns {AccountingLineInput[]} Service input.
 */
function documentLines(lines: (typeof LineInput.$inferInput)[]): AccountingLineInput[] {
  return lines.map((line) => ({
    ...line,
    description: line.description ?? null,
    discountType: line.discountType ?? null,
    discountValue: line.discountValue ?? null,
    deductedDocumentId: line.deductedDocumentId ?? null,
  }));
}

/** Fields of a document a null empties in a change (the others, a null leaves unchanged). */
const DOCUMENT_EMPTIED = [
  'serviceId',
  'contactId',
  'projectId',
  'dueDate',
  'serviceStart',
  'serviceEnd',
  'label',
  'introduction',
  'referenceLabel',
  'referenceValue',
  'conclusion',
  'paymentTerms',
  'paymentMethods',
  'lateInterest',
  'depositType',
  'depositValue',
  'billingSchedule',
  'otherMentions',
  'globalDiscountType',
  'globalDiscountValue',
] as const;

/**
 * Changes of a document as the service reads them: omitted fields left undefined (unchanged), null empties those that
 * may be empty, the required ones unchanged when null.
 * @param {typeof DocumentPatch.$inferInput} input GraphQL input.
 * @returns {Partial<AccountingDocumentInput>} Service input.
 */
const documentPatch = (input: typeof DocumentPatch.$inferInput): Partial<AccountingDocumentInput> => {
  const { lines, ...fields } = patchOf(input, DOCUMENT_EMPTIED);
  return { ...fields, lines: lines && documentLines(lines) };
};

const DeductibleRateRef = builder.objectRef<{ rate: number; base: number }>('DeductibleRate').implement({
  fields: (t) => ({ rate: t.exposeFloat('rate'), amount: t.float({ description: 'Excluding VAT.', resolve: (item) => fromCents(item.base) }) }),
});

const DeductibleDepositRef = builder.objectRef<docs.DeductibleDeposit>('DeductibleDeposit').implement({
  description: 'Final deposit invoice of a client with what is left to deduct from it.',
  fields: (t) => ({
    id: t.exposeID('id'),
    number: t.exposeString('number'),
    issueDate: t.string({ resolve: (deposit) => formatDay(deposit.issueDate) }),
    totalGross: t.float({ description: 'Total including VAT.', resolve: (deposit) => fromCents(deposit.totalGross) }),
    remaining: t.field({
      type: [DeductibleRateRef],
      description: 'Amounts excluding VAT left to deduct, per VAT rate.',
      resolve: (deposit) => deposit.remaining,
    }),
  }),
});

builder.queryFields((t) => ({
  deductibleDeposits: t.field({
    type: [DeductibleDepositRef],
    description: 'Final deposit invoices of a client not deducted in full yet (the deductions of `documentId` left out).',
    args: { clientId: t.arg.id({ required: true }), documentId: t.arg.id() },
    resolve: (_root, { clientId, documentId }) => docs.deductibleDeposits(clientId, documentId ?? null),
  }),
  latestDocumentDate: t.string({
    nullable: true,
    description: 'Date (YYYY-MM-DD) of the latest document of a type, final or imported, `documentId` left out: none can be dated before.',
    args: { type: t.arg({ type: AccountingDocumentTypeEnum, required: true }), documentId: t.arg.id() },
    resolve: (_root, { type, documentId }) => docs.latestIssueDate(type, documentId ?? null),
  }),
}));

builder.queryFields((t) => ({
  accountingDocuments: t.prismaField({
    type: ['AccountingDocument'],
    description: 'Documents (recurring models excluded), latest first, optionally of a client or a project.',
    args: { clientId: t.arg.id(), projectId: t.arg.id() },
    resolve: (query, _root, { clientId, projectId }) =>
      prisma.accountingDocument.findMany({
        ...query,
        where: { status: { not: 'TEMPLATE' }, ...(clientId && { clientId }), ...(projectId && { projectId }) },
        orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      }),
  }),
  accountingDocument: t.prismaField({
    type: 'AccountingDocument',
    nullable: true,
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => prisma.accountingDocument.findUnique({ ...query, where: { id } }),
  }),
  newDocumentDefaults: t.field({
    type: 'JSON',
    description: 'Fields of a new document of a client (company terms and mentions, dates).',
    args: { type: t.arg({ type: AccountingDocumentTypeEnum, required: true }), clientId: t.arg.id({ required: true }), issueDate: t.arg({ type: 'Date', required: true }) },
    resolve: (_root, { type, clientId, issueDate }) => docs.defaultFields(type, clientId, issueDate),
  }),
  recurringInvoices: t.prismaField({
    type: ['RecurringInvoice'],
    resolve: (query) => prisma.recurringInvoice.findMany({ ...query, orderBy: { createdAt: 'asc' } }),
  }),
  importedDocument: t.prismaField({
    type: 'ImportedDocument',
    nullable: true,
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => prisma.importedDocument.findUnique({ ...query, where: { id } }),
  }),
  importedDocuments: t.prismaField({
    type: ['ImportedDocument'],
    description: 'Imported quotes and invoices, latest first, optionally of a client or a project.',
    args: { clientId: t.arg.id(), projectId: t.arg.id() },
    resolve: (query, _root, { clientId, projectId }) =>
      prisma.importedDocument.findMany({
        ...query,
        where: { ...(clientId && { clientId }), ...(projectId && { projectId }) },
        orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      }),
  }),
}));

builder.mutationFields((t) => ({
  createAccountingDocument: t.prismaField({
    type: 'AccountingDocument',
    description: 'Creates a draft document (a deposit invoice is made from a quote); gives it back as saved.',
    args: { type: t.arg({ type: AccountingDocumentTypeEnum, required: true }), input: t.arg({ type: DocumentInput, required: true }) },
    resolve: (query, _root, { type, input }) => {
      if (type === 'DEPOSIT_INVOICE') throw clientError('BAD_USER_INPUT', 'Une facture d’acompte s’établit à partir d’un devis.');
      return reloaded(prisma.accountingDocument, query, docs.createDocument(type, documentInput(input)));
    },
  }),
  createDepositInvoice: t.prismaField({
    type: 'AccountingDocument',
    description: 'Deposit invoice from a quote of Ordo or an imported quote: a percentage of its total excluding VAT; gives it back as saved.',
    args: {
      quoteId: t.arg.id(),
      importedQuoteId: t.arg.id(),
      percent: t.arg.float({ required: true }),
      issueDate: t.arg({ type: 'Date', required: true }),
    },
    resolve: (query, _root, { quoteId, importedQuoteId, percent, issueDate }) => reloaded(prisma.accountingDocument, query, docs.createDepositInvoice({ quoteId, importedQuoteId, percent, issueDate })),
  }),
  updateAccountingDocument: t.prismaField({
    type: 'AccountingDocument',
    description: 'Changes some fields of a draft or of a recurring model (its lines are one field), checked as the whole document; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: DocumentPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.accountingDocument, query, docs.updateDocument(id, documentPatch(input))),
  }),
  deleteAccountingDocument: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(docs.deleteDocument(id)),
  }),
  finalizeAccountingDocument: t.prismaField({
    type: 'AccountingDocument',
    description: 'Makes a draft final (it gets its number); gives it back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.accountingDocument, query, docs.finalizeDocument(id)),
  }),
  createDocumentFrom: t.prismaField({
    type: 'AccountingDocument',
    description: 'Invoice or deposit invoice from a quote, credit note from an invoice; gives it back as saved.',
    args: {
      sourceId: t.arg.id({ required: true }),
      type: t.arg({ type: AccountingDocumentTypeEnum, required: true }),
      depositPercent: t.arg.float(),
      issueDate: t.arg({ type: 'Date', required: true }),
    },
    resolve: (query, _root, { sourceId, type, depositPercent, issueDate }) => reloaded(prisma.accountingDocument, query, docs.createFromDocument(sourceId, type, { depositPercent, issueDate })),
  }),
  duplicateAccountingDocument: t.prismaField({
    type: 'AccountingDocument',
    description: 'Copies a document as a new draft, dated issueDate; gives the copy back as saved.',
    args: { id: t.arg.id({ required: true }), issueDate: t.arg({ type: 'Date', required: true }) },
    resolve: (query, _root, { id, issueDate }) => reloaded(prisma.accountingDocument, query, docs.duplicateDocument(id, issueDate)),
  }),
  addAccountingAttachments: t.prismaField({
    type: ['Attachment'],
    description: 'Attaches files to a document; gives the attachments created back as saved, in their order.',
    args: { id: t.arg.id({ required: true }), files: t.arg({ type: ['File'], required: true }) },
    resolve: (query, _root, { id, files }) => reloadedAll(prisma.attachment, query, docs.addDocumentAttachments(id, files)),
  }),
  setAccountingDocumentProject: t.boolean({
    description: 'Moves a document (draft or final) to a project, or out of any.',
    args: { id: t.arg.id({ required: true }), projectId: t.arg.id() },
    resolve: (_root, { id, projectId }) => done(docs.setDocumentProject(id, projectId ?? null)),
  }),
  setAccountingDocumentCollectionAccount: t.boolean({
    description: 'Chooses the account an invoice or a credit note (draft, model or final) is collected on, or none.',
    args: { id: t.arg.id({ required: true }), accountId: t.arg.id() },
    resolve: (_root, { id, accountId }) => done(docs.setDocumentCollectionAccount(id, accountId ?? null)),
  }),
  setImportedDocumentCollectionAccount: t.boolean({
    description: 'Chooses the account an imported invoice or credit note is collected on, or none.',
    args: { id: t.arg.id({ required: true }), accountId: t.arg.id() },
    resolve: (_root, { id, accountId }) => done(imported.setImportedCollectionAccount(id, accountId ?? null)),
  }),
  setImportedDocumentProject: t.boolean({
    description: 'Moves an imported document to a project, or out of any.',
    args: { id: t.arg.id({ required: true }), projectId: t.arg.id() },
    resolve: (_root, { id, projectId }) => done(imported.setImportedProject(id, projectId ?? null)),
  }),
  removeAccountingAttachment: t.boolean({
    args: { attachmentId: t.arg.id({ required: true }) },
    resolve: (_root, { attachmentId }) => done(docs.removeDocumentAttachment(attachmentId)),
  }),
  createRecurringInvoice: t.prismaField({
    type: 'RecurringInvoice',
    description: 'Makes a document the model of an invoice issued on a repetition; gives the repetition back as saved.',
    args: { documentId: t.arg.id({ required: true }), input: t.arg({ type: RecurringInput, required: true }), draft: t.arg.boolean({ description: NEW_DRAFT_DESCRIPTION }) },
    resolve: (query, _root, { documentId, input, draft }) =>
      reloaded(prisma.recurringInvoice, query, recurring.createRecurringInvoice(documentId, { ...input, exceptions: input.exceptions ?? undefined } as recurring.RecurringSettings, draft ?? false)),
  }),
  updateRecurringInvoice: t.prismaField({
    type: 'RecurringInvoice',
    description: 'Changes the fields sent of a recurring invoice, the others kept; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: RecurringChangesInput, required: true }) },
    resolve: (query, _root, { id, input }) => {
      // A field sent as null is one left as it is.
      const changes = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null && value !== undefined));
      return reloaded(prisma.recurringInvoice, query, recurring.updateRecurringInvoice(id, changes as recurring.RecurringChanges, parisToday()));
    },
  }),
  deleteRecurringInvoice: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(recurring.deleteRecurringInvoice(id)),
  }),
  issueRecurringInvoice: t.prismaField({
    type: ['AccountingDocument'],
    description:
      'Issues, as drafts, the invoices of the next issue date of a recurring invoice, due today (Paris) or past, dated no earlier than the latest final or imported invoice; gives the drafts created.',
    args: { id: t.arg.id({ required: true }), issueDate: t.arg({ type: 'Date', required: true }) },
    resolve: (query, _root, { id, issueDate }) => reloadedAll(prisma.accountingDocument, query, recurring.issueRecurringInvoice(id, issueDate, parisToday())),
  }),
  importDocument: t.prismaField({
    type: 'ImportedDocument',
    description: 'Records a document made outside Ordo, with its file; gives it back as saved.',
    args: { input: t.arg({ type: ImportedDocumentInput, required: true }), file: t.arg({ type: 'File' }) },
    resolve: (query, _root, { input, file }) => reloaded(prisma.importedDocument, query, imported.importDocument(importedInput(input), file ?? null)),
  }),
  updateImportedDocument: t.prismaField({
    type: 'ImportedDocument',
    description: 'Changes some fields of an imported document (and replaces its file when one is given), checked as the whole document; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ImportedDocumentPatch, required: true }), file: t.arg({ type: 'File' }) },
    resolve: (query, _root, { id, input, file }) => reloaded(prisma.importedDocument, query, imported.updateImportedDocument(id, importedPatch(input), file ?? null)),
  }),
  markImportedDocumentSent: t.boolean({
    description: 'Notes that an imported document was sent, on a day (none: now) and how, with a "sent" status.',
    args: { id: t.arg.id({ required: true }), date: t.arg({ type: 'Date' }), via: t.arg.string(), statusId: t.arg.id({ required: true }) },
    resolve: (_root, { id, date, via, statusId }) => done(imported.markImportedSent(id, { date: date ?? null, via: via ?? null, statusId })),
  }),
  setImportedDocumentTrackingStatus: t.boolean({
    description: 'Sets the tracking status of an imported document by hand (none: clears it).',
    args: { id: t.arg.id({ required: true }), statusId: t.arg.id() },
    resolve: (_root, { id, statusId }) => done(imported.setImportedTrackingStatus(id, statusId ?? null)),
  }),
  deleteImportedDocument: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(imported.deleteImportedDocument(id)),
  }),
}));
