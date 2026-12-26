import { CONFIRM_LOSS_DESCRIPTION } from '../occurrence-fields';
import { peopleSettler } from '../../services/routines/routines';
import { done } from '../errors';
import {
  BUDGET_CHART_KINDS,
  DOCUMENT_STATUS_CATEGORIES,
  DOCUMENT_STATUS_SCOPES,
  formatDay,
  fromCents,
  isInvoiceLate,
  lineCents,
  monthOfDate,
  parseDay,
  readEmails,
  readPhones,
  readReminders,
  REMINDER_DELAY_DAYS,
  splitAmounts,
  TREASURY_DIRECTIONS,
  TREASURY_ENTRY_STATUSES,
  TREASURY_LINE_MODES,
  TREASURY_REALIZED_PARTS,
  type TreasuryRealizedPart,
  type TreasuryAccountInput,
  type TreasuryEntryInput,
  type TreasuryEntryLineInput,
} from '@ordo/shared';
import { prisma } from '../../db';
import { reloaded, reloadedAll } from '../reload';
import { type InvoiceCategories, invoiceCategories } from '../../services/accounting/company';
import * as reminders from '../../services/accounting/reminders';
import * as statuses from '../../services/accounting/document-statuses';
import * as tracking from '../../services/accounting/document-tracking';
import * as treasury from '../../services/treasury/treasury';
import * as moves from '../../services/treasury/treasury-moves';
import * as transfers from '../../services/treasury/treasury-line-transfers';
import * as roles from '../../services/treasury/treasury-account-roles';
import * as settings from '../../services/treasury/treasury-settings';
import * as budgets from '../../services/treasury/treasury-budgets';
import * as statements from '../../services/treasury/treasury-import';
import * as loans from '../../services/treasury/treasury-loans';
import * as pointing from '../../services/treasury/treasury-pointing';
import * as team from '../../services/treasury/treasury-team';
import { meContributorId } from '../../services/people/contributors';
import { ReminderRef } from '../reminder-fields';
import { BIRTH_DATE_DESCRIPTION, personDetailsInputFields } from '../person-fields';
import { currentWorkspace, currentWorkspaceId } from '../../workspace-context';
import { iconUrl } from '../../services/core/icons';
import { BY_POSITION, BY_POSITION_NAME } from '../../services/core/ordering';
import type { TreasuryAccount } from '../../generated/prisma/client';
import { batchedBy } from '../batch';
import { builder, type InputFields } from '../builder';
import { LabelColorInput, NEW_DRAFT_DESCRIPTION } from '../label-inputs';
import { parisToday } from '../../today';
import { fromDecimal } from '../../services/core/decimal';
import { attachmentUrl } from '../../services/core/attachments';
import { LINKED_DOCUMENTS_THROUGH_LINKS, LinkedDocumentRef, linkedDocumentsThroughLinks } from '../document-fields';
import { unchecked } from '../unchecked';
import { patchOf } from '../patch-input';
import { relationIds } from '../relation-fields';

// Balances are computed once per request for all documents (lists show many of them).
const documentCache = new WeakMap<object, Promise<Map<string, tracking.DocumentBalance>>>();
const importedCache = new WeakMap<object, Promise<Map<string, tracking.DocumentBalance>>>();

/**
 * Balances of the final documents, shared by the fields of one request.
 * @param {object} ctx Request context.
 * @returns {Promise<Map<string, tracking.DocumentBalance>>} Balances.
 */
function balancesOf(ctx: object): Promise<Map<string, tracking.DocumentBalance>> {
  if (!documentCache.has(ctx)) documentCache.set(ctx, tracking.documentBalances());
  return documentCache.get(ctx) as Promise<Map<string, tracking.DocumentBalance>>;
}

/**
 * Balances of the imported documents, shared by the fields of one request.
 * @param {object} ctx Request context.
 * @returns {Promise<Map<string, tracking.DocumentBalance>>} Balances.
 */
function importedBalancesOf(ctx: object): Promise<Map<string, tracking.DocumentBalance>> {
  if (!importedCache.has(ctx)) importedCache.set(ctx, tracking.importedBalances());
  return importedCache.get(ctx) as Promise<Map<string, tracking.DocumentBalance>>;
}

const ScopeEnum = builder.enumType('DocumentStatusScope', { values: DOCUMENT_STATUS_SCOPES });
const CategoryEnum = builder.enumType('DocumentStatusCategory', { values: DOCUMENT_STATUS_CATEGORIES });
const EntryStatusEnum = builder.enumType('TreasuryEntryStatus', { values: TREASURY_ENTRY_STATUSES });

const LineModeEnum = builder.enumType('TreasuryLineMode', { values: TREASURY_LINE_MODES });
const DirectionEnum = builder.enumType('TreasuryDirection', { values: TREASURY_DIRECTIONS, description: 'Money in or out.' });
const BudgetChartKindEnum = builder.enumType('TreasuryBudgetChartKind', {
  values: BUDGET_CHART_KINDS,
  description: 'A budget, what no budget covers, or the total of a month (every budget and every part counted once).',
});

builder.prismaObject('TreasuryEntryLine', {
  description: 'Part of a split entry: for a member, in categories and a context (none: everyday spending).',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label', { nullable: true }),
    mode: t.field({ type: LineModeEnum, resolve: (line) => line.mode }),
    value: t.float({ description: 'Signed amount, or signed percentage of the entry amount.', resolve: (line) => fromDecimal(line.value) }),
    memberId: t.exposeID('memberId', { nullable: true }),
    relationId: t.exposeID('relationId', { nullable: true, description: 'Relation it is for, instead of a member.' }),
    loan: t.exposeBoolean('loan', { description: 'Loan with the relation: money out lends (or repays), money in borrows (or is repaid).' }),
    pointed: t.exposeBoolean('pointed', { description: 'Line of an actual entry or of a simple forecast: ticked off against a statement, apart from its entry.' }),
    pointedOccurrences: t.field({
      type: ['Date'],
      description: 'Line of a repeated forecast: days of the rule of the occurrences in which its part is ticked off against a statement.',
      select: { pointedOccurrences: { select: { day: true }, orderBy: { day: 'asc' } } },
      resolve: (line) => line.pointedOccurrences.map((row) => row.day),
    }),
    date: t.expose('date', { type: 'Date', nullable: true, description: 'Own day of the line (deferred debit card); none: the day of the entry.' }),
    categoryIds: t.idList(relationIds('categories', { description: 'Its categories, a set.', key: 'categoryId' })),
    contextId: t.exposeID('contextId', { nullable: true }),
  }),
});

builder.prismaObject('TreasuryRelation', {
  description: 'Person out of the team or household (friend, family, partner…) lines and budgets can be for.',
  fields: (t) => ({
    id: t.exposeID('id'),
    name: t.exposeString('name'),
    note: t.exposeString('note', { nullable: true }),
    contributorId: t.exposeID('contributorId', { nullable: true, description: 'Contributor this person also is (its details are the relation\'s).' }),
    birthDate: t.exposeString('birthDate', { nullable: true, description: BIRTH_DATE_DESCRIPTION }),
    birthdayReminders: t.field({ type: [ReminderRef], description: 'Reminders of its birthday.', resolve: (relation) => readReminders(relation.birthdayReminders) }),
    emails: t.field({ type: 'JSON', description: '[{ label, address }]', resolve: (relation) => readEmails(relation.emails) }),
    phones: t.field({ type: 'JSON', description: '[{ label, number }]', resolve: (relation) => readPhones(relation.phones) }),
    lineCount: t.relationCount('lines'),
    loanLineCount: t.relationCount('lines', { where: { loan: true }, description: 'Its lines that are loans (no longer loans once it is made a member).' }),
    budgetCount: t.relationCount('budgets'),
    commentCount: t.relationCount('comments', { description: 'Its comments (deleted with it once it is made a member).' }),
  }),
});

const RelationInput = builder.inputType('TreasuryRelationInput', {
  fields: (t) => ({
    name: t.string({ required: true }),
    note: t.string(),
    contributorId: t.id({ description: 'Contributor this person also is (not a member nor linked to a contact): its details are the relation\'s.' }),
    ...personDetailsInputFields(t),
  }),
});

const RelationPatch = builder.inputType('TreasuryRelationPatch', {
  description: 'Changes of a relation (omitted fields unchanged; null empties its note and its contributor).',
  fields: (t) => ({
    name: t.string(),
    note: t.string(),
    contributorId: t.id({ description: 'Contributor this person also is (not a member nor linked to a contact): its details are the relation\'s.' }),
    ...personDetailsInputFields(t),
  }),
});

const MemberDetailsInput = builder.inputType('TreasuryMemberDetailsInput', {
  description: 'Details of a member of the team or household; omitted fields are left unchanged.',
  fields: (t) => personDetailsInputFields(t),
});

builder.prismaObject('TreasuryContext', {
  description: 'Context of spending (not in a tree; a line without context is everyday spending): a kind of éphémérides « Sert de contexte au budget », whose label, color, image, position and archiving it has.',
  fields: (t) => ({
    id: t.exposeID('id'),
    scheduleTypeId: t.exposeID('scheduleTypeId', { description: 'Kind of éphémérides it is.' }),
    label: t.string({ select: { scheduleType: { select: { label: true } } }, resolve: (context) => context.scheduleType.label }),
    color: t.string({ select: { scheduleType: { select: { color: true } } }, resolve: (context) => context.scheduleType.color }),
    iconUrl: t.string({ nullable: true, description: 'Image of its kind (none: its initials on its color).', select: { scheduleType: { select: { iconId: true } } }, resolve: (context) => iconUrl(context.scheduleType.iconId) }),
    position: t.int({ select: { scheduleType: { select: { position: true } } }, resolve: (context) => context.scheduleType.position }),
    archived: t.boolean({ description: 'Its kind is archived.', select: { scheduleType: { select: { archivedAt: true } } }, resolve: (context) => context.scheduleType.archivedAt !== null }),
    entryCount: t.relationCount('entries', { description: 'Entries (not split) having it.' }),
    lineCount: t.relationCount('lines', { description: 'Lines of split entries having it.' }),
    budgetCount: t.relationCount('budgets', { description: 'Budgets having it.' }),
    workspaceLabel: t.string({
      nullable: true,
      description: 'Workspace of a kind shared by another workspace; none: a kind of this one.',
      select: { scheduleType: { select: { workspaceId: true, workspace: { select: { label: true } } } } },
      resolve: (context) => (context.scheduleType.workspaceId === currentWorkspaceId() ? null : context.scheduleType.workspace.label),
    }),
  }),
});

export const TreasuryBudgetRef = builder.prismaObject('TreasuryBudget', {
  description: 'Budget of a month (possibly repeated) for a member (none: the app user), a context (none: everyday) and a set of categories.',
  fields: (t) => ({
    id: t.exposeID('id'),
    month: t.string({ description: 'First month, YYYY-MM.', resolve: (budget) => monthOfDate(budget.month) }),
    memberId: t.exposeID('memberId', { nullable: true }),
    relationId: t.exposeID('relationId', { nullable: true }),
    contextId: t.exposeID('contextId', { nullable: true }),
    categoryIds: t.idList(relationIds('categories', { description: 'Its categories (at least one): it counts the movements having exactly them (the same set).', key: 'categoryId' })),
    amount: t.float({ description: 'Signed: negative for money out allowed, positive for money in expected.', resolve: (budget) => fromDecimal(budget.amount) }),
    repeatEvery: t.exposeInt('repeatEvery', { nullable: true, description: 'Every n months; none: that month only.' }),
    repeatUntil: t.string({ nullable: true, description: 'Last month, YYYY-MM; none: no end.', resolve: (budget) => (budget.repeatUntil ? monthOfDate(budget.repeatUntil) : null) }),
  }),
});

const BudgetReportRowRef = builder.objectRef<budgets.BudgetReportRow>('TreasuryBudgetReportRow').implement({
  description: 'A budget of a month and the movements it covers, or what is out of budget.',
  fields: (t) => ({
    month: t.exposeString('month'),
    memberId: t.exposeID('memberId', { nullable: true, description: 'None for a relation.' }),
    relationId: t.exposeID('relationId', { nullable: true }),
    contextId: t.exposeID('contextId', { nullable: true }),
    categoryIds: t.exposeIDList('categoryIds', { description: 'Categories of the budget, or of what is out of budget (a set, possibly empty).' }),
    budget: t.float({ description: 'Signed: negative for money out allowed, positive for money in expected (0 out of budget).', resolve: (row) => fromCents(row.budget) }),
    actual: t.float({ description: 'Signed sum of the actual movements.', resolve: (row) => fromCents(row.actual) }),
    forecast: t.float({ description: 'Signed sum of the forecast movements.', resolve: (row) => fromCents(row.forecast) }),
    budgeted: t.exposeBoolean('budgeted', { description: 'False: out of budget.' }),
  }),
});

const BudgetChartRowRef = builder.objectRef<budgets.BudgetChartRow>('TreasuryBudgetChartRow').implement({
  description: 'A row of the budget charts: a budget of a month, what no budget covers, or the total of a month, by beneficiary, context and direction.',
  fields: (t) => ({
    kind: t.field({ type: BudgetChartKindEnum, resolve: (row) => row.kind }),
    month: t.exposeString('month'),
    memberId: t.exposeID('memberId', { nullable: true, description: 'None for a relation.' }),
    relationId: t.exposeID('relationId', { nullable: true }),
    contextId: t.exposeID('contextId', { nullable: true }),
    categoryIds: t.exposeIDList('categoryIds', { description: 'Categories of the budget (none for the other kinds).' }),
    direction: t.field({ type: DirectionEnum, description: 'Sign of the budget; of the parts for the other kinds.', resolve: (row) => row.direction }),
    budget: t.float({ description: 'Signed sum of the budgets.', resolve: (row) => fromCents(row.budget) }),
    actual: t.float({ description: 'Signed sum of the actual movements.', resolve: (row) => fromCents(row.actual) }),
    forecast: t.float({ description: 'Signed sum of the forecast movements (none before the current month).', resolve: (row) => fromCents(row.forecast) }),
  }),
});

const LoanItemRef = builder.objectRef<loans.LoanItem>('TreasuryLoanItem').implement({
  fields: (t) => ({
    lineId: t.exposeID('lineId'),
    entryId: t.exposeID('entryId'),
    status: t.field({ type: EntryStatusEnum, description: 'Line of an actual entry, or of an occurrence of a forecast still expected.', resolve: (row) => row.status }),
    date: t.exposeString('date', { description: 'Own day of the line, or of its entry (actual); day of the occurrence (forecast, overdue ones included).' }),
    label: t.exposeString('label'),
    amount: t.exposeFloat('amount', { description: 'Negative: money out (lent, or a debt repaid). Of a forecast: what is still expected of the line.' }),
  }),
});

const RelationLoansRef = builder.objectRef<loans.RelationLoans>('TreasuryRelationLoans').implement({
  description: 'Loans with a relation, both ways.',
  fields: (t) => ({
    relationId: t.exposeID('relationId'),
    balance: t.exposeFloat('balance', { description: 'What the relation owes (positive) or is owed (negative), of the actual lines.' }),
    forecastBalance: t.exposeFloat('forecastBalance', { description: 'The same, of the forecast lines still expected.' }),
    totalBalance: t.exposeFloat('totalBalance', { description: 'Actual and forecast together.' }),
    out: t.exposeFloat('out', { description: 'Money out to them (lent, or debts repaid), actual and forecast.' }),
    in: t.exposeFloat('in', { description: 'Money in from them (borrowed, or loans repaid back), actual and forecast.' }),
    items: t.field({ type: [LoanItemRef], resolve: (row) => row.items }),
  }),
});

const PointedOccurrenceInput = builder.inputType('TreasuryPointedOccurrenceInput', {
  description: 'An occurrence of a repeated forecast: the forecast and the day of its rule.',
  fields: (t) => ({ entryId: t.id({ required: true }), day: t.field({ type: 'Date', required: true }) }),
});

const PointedLineOccurrenceInput = builder.inputType('TreasuryPointedLineOccurrenceInput', {
  description: 'The part of a line of a repeated forecast in one of its occurrences: the line and the day of the rule.',
  fields: (t) => ({ lineId: t.id({ required: true }), day: t.field({ type: 'Date', required: true }) }),
});

const StatementRowInput = builder.inputType('TreasuryStatementRowInput', {
  fields: (t) => ({
    date: t.field({ type: 'Date', required: true }),
    label: t.string({ required: true }),
    amount: t.float({ required: true }),
    forecastId: t.id({ description: 'Forecast it realizes.' }),
    occurrence: t.field({ type: 'Date', description: 'Occurrence of a repeated forecast it realizes.' }),
    cardId: t.id({ description: 'With month: the debit of a deferred debit card it is (that month ticked « prélèvement effectué » on its day, no entry created).' }),
    month: t.string({ description: 'With cardId: the month debited, YYYY-MM.' }),
  }),
});

const BudgetInput = builder.inputType('TreasuryBudgetInput', {
  fields: (t) => ({
    month: t.string({ required: true, description: 'YYYY-MM.' }),
    memberId: t.id(),
    relationId: t.id(),
    contextId: t.id(),
    categoryIds: t.idList({ required: true }),
    amount: t.float({ required: true, description: 'Signed: negative for money out allowed, positive for money in expected.' }),
    repeatEvery: t.int(),
    repeatUntil: t.string({ description: 'YYYY-MM.' }),
  }),
});

const BudgetPatch = builder.inputType('TreasuryBudgetPatch', {
  description: 'Changes of a budget and of its repetitions (omitted fields unchanged; null empties the fields that may be empty).',
  fields: (t) => ({
    month: t.string({ description: 'YYYY-MM.' }),
    memberId: t.id({ description: 'Null: the app user (unless for a relation).' }),
    relationId: t.id(),
    contextId: t.id({ description: 'Null: everyday spending.' }),
    categoryIds: t.idList({ description: 'At least one.' }),
    amount: t.float({ description: 'Signed.' }),
    repeatEvery: t.int({ description: 'Null: that month only.' }),
    repeatUntil: t.string({ description: 'YYYY-MM; null: no end.' }),
  }),
});

builder.prismaObjectFields('Category', (t) => ({
  treasuryEntryCount: t.relationCount('treasuryEntries', { description: 'Treasury entries having it.' }),
  treasuryLineCount: t.relationCount('treasuryLines', { description: 'Lines of split treasury entries having it.' }),
  treasuryBudgetCount: t.relationCount('treasuryBudgets', { description: 'Budgets having it.' }),
}));

builder.prismaObject('TreasuryPaymentMethod', {
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    incoming: t.exposeBoolean('incoming'),
    outgoing: t.exposeBoolean('outgoing'),
    entryCount: t.relationCount('entries'),
  }),
});

builder.prismaObject('TreasuryCounterparty', {
  fields: (t) => ({
    id: t.exposeID('id'),
    name: t.exposeString('name'),
    note: t.exposeString('note', { nullable: true }),
    entryCount: t.relationCount('entries'),
  }),
});

interface LinkedEntry {
  id: string;
  date: Date;
  label: string;
  amount: number;
  status: 'ACTUAL' | 'FORECAST';
  /** Linked to a line, a split entry: what its lines leave (signed); none: not split, or not read. */
  remainder: number | null;
}

const LinkedEntryRef = builder.objectRef<LinkedEntry>('TreasuryLinkedEntry').implement({
  description: 'Entry linked to another one (both ways).',
  fields: (t) => ({
    id: t.exposeID('id'),
    date: t.expose('date', { type: 'Date' }),
    label: t.exposeString('label'),
    amount: t.exposeFloat('amount'),
    status: t.field({ type: EntryStatusEnum, resolve: (entry) => entry.status }),
    remainder: t.exposeFloat('remainder', {
      nullable: true,
      description: 'Entry linked to a line (`linkedEntries` of a line), split: what its lines leave (signed), the part the line links; null: not split (the line links all of it), or another link.',
    }),
  }),
});

const linkedSelect = { select: { id: true, date: true, label: true, amount: true, status: true } } as const;

/** What is read of an entry linked to a line: with its lines, for what they leave (the part the line links). */
const lineLinkedSelect = { select: { ...linkedSelect.select, lines: { select: { mode: true, value: true } } } } as const;

/**
 * Linked entry as shown: its signed amount, and, read with its lines (linked to a line), what they leave when it is split.
 * @param {object} entry Entry, with its lines when linked to a line.
 * @returns {LinkedEntry} Linked entry.
 */
function linkedEntry(entry: {
  id: string;
  date: Date;
  label: string;
  amount: { toNumber(): number };
  status: 'ACTUAL' | 'FORECAST';
  lines?: { mode: 'AMOUNT' | 'PERCENT'; value: { toNumber(): number } }[];
}): LinkedEntry {
  const amount = fromDecimal(entry.amount);
  const remainder = entry.lines?.length ? fromCents(splitAmounts(amount, entry.lines.map((line) => ({ mode: line.mode, value: fromDecimal(line.value) }))).remainder) : null;
  return { id: entry.id, date: entry.date, label: entry.label, amount, status: entry.status, remainder };
}

/** Actual entry, or line of one, realizing an occurrence of a repeated forecast (or a part of it). */
interface Realization {
  id: string;
  date: Date;
  realizedDate: Date;
  lineId: string | null;
  entryLabel: string;
  part: TreasuryRealizedPart;
  /** Line of the forecast realized (part `LINE`; none: deleted since). */
  partLineId: string | null;
  /** The part in words (`partLabel`); none: all of it. */
  partLabel: string | null;
  /** Part `LINE`: what the line expected when realized (signed). */
  partExpected: number | null;
  /** It settles what the lines of the forecast leave too. */
  partWithRest: boolean;
}

const RealizedPartEnum = builder.enumType('TreasuryRealizedPart', { values: TREASURY_REALIZED_PARTS, description: 'Part of an occurrence realized: all of it, a line of the forecast, or what its lines leave.' });

/** What is read of what realizes an occurrence: its part. */
const realizedPartSelect = { realizedPart: true, realizedLineId: true, realizedExpected: true, realizedWithRest: true, realizedLine: { select: { label: true } } } as const;

const RealizationRef = builder.objectRef<Realization>('TreasuryRealization').implement({
  description: 'Actual entry, or line of one, realizing an occurrence of a repeated forecast: that occurrence took place, it is no longer expected.',
  fields: (t) => ({
    id: t.exposeID('id', { description: 'Actual entry (the one holding the line).' }),
    date: t.expose('date', { type: 'Date', description: 'Day of the actual entry, or own day of the line (else that of its entry).' }),
    occurrence: t.field({ type: 'Date', description: 'Day of the rule of the occurrence realized.', resolve: (entry) => entry.realizedDate }),
    lineId: t.exposeID('lineId', { nullable: true, description: 'Line realizing it; none: the actual entry as a whole.' }),
    entryLabel: t.exposeString('entryLabel', { description: 'Label of the actual entry.' }),
    part: t.field({ type: RealizedPartEnum, description: 'Part of the occurrence realized.', resolve: (realization) => realization.part }),
    partLineId: t.exposeID('partLineId', { nullable: true, description: 'Part `LINE`: the line of the forecast (none: deleted since).' }),
    partWithRest: t.exposeBoolean('partWithRest', { description: 'It settles what the lines of the forecast leave too (paid with nothing left for it).' }),
    partExpected: t.exposeFloat('partExpected', { nullable: true, description: 'Part `LINE`: what the line of the forecast expected when realized (signed): not expected again once that line is deleted.' }),
    partLabel: t.exposeString('partLabel', { nullable: true, description: 'The part in words (the label of the line of the forecast, « Non réparti », « Ligne supprimée »); none: all of it.' }),
  }),
});

/** Line of another entry linked to a line or a whole entry. */
interface LinkedLine {
  id: string;
  entryId: string;
  entryLabel: string;
  date: Date;
  label: string | null;
  /** Signed amount of the line. */
  amount: number;
  status: 'ACTUAL' | 'FORECAST';
}

const LinkedLineRef = builder.objectRef<LinkedLine>('TreasuryLinkedLine').implement({
  description: 'Line of another entry linked to a line or a whole entry.',
  fields: (t) => ({
    id: t.exposeID('id'),
    entryId: t.exposeID('entryId'),
    entryLabel: t.exposeString('entryLabel'),
    date: t.expose('date', { type: 'Date' }),
    label: t.exposeString('label', { nullable: true }),
    amount: t.exposeFloat('amount'),
    status: t.field({ type: EntryStatusEnum, resolve: (line) => line.status }),
  }),
});

/**
 * Part of an occurrence realized, in words: the label of the line of the forecast (« Ligne sans libellé » without; «
 * Ligne supprimée » once deleted; « … et non réparti » when it settles what the lines leave too), « Non réparti » for
 * what its lines leave; none for all of it.
 * @param {TreasuryRealizedPart} part Part.
 * @param {{ label: string | null } | null} line Line of the forecast (part `LINE`).
 * @param {boolean} [withRest] It settles what the lines leave too. Optional. Default = no.
 * @returns {string | null} Words.
 */
function partLabel(part: TreasuryRealizedPart, line: { label: string | null } | null, withRest = false): string | null {
  if (part === 'WHOLE') return null;
  if (part === 'REST') return 'Non réparti';
  const label = line ? (line.label ?? 'Ligne sans libellé') : 'Ligne supprimée';
  return withRest ? `${label} et non réparti` : label;
}

const lineLinkSelect = {
  select: { id: true, label: true, mode: true, value: true, entry: { select: { id: true, label: true, date: true, amount: true, status: true } } },
} as const;

/**
 * Linked line as shown: its entry, and its signed amount (a percentage is of the entry amount).
 * @param {object} line Line with its entry.
 * @returns {LinkedLine} Linked line.
 */
function linkedLine(line: {
  id: string;
  label: string | null;
  mode: 'AMOUNT' | 'PERCENT';
  value: { toNumber(): number };
  entry: { id: string; label: string; date: Date; amount: { toNumber(): number }; status: 'ACTUAL' | 'FORECAST' };
}): LinkedLine {
  const amount = fromCents(lineCents(fromDecimal(line.entry.amount), { mode: line.mode, value: fromDecimal(line.value) }));
  return { id: line.id, entryId: line.entry.id, entryLabel: line.entry.label, date: line.entry.date, label: line.label, amount, status: line.entry.status };
}

builder.prismaObject('DocumentStatus', {
  fields: (t) => ({
    id: t.exposeID('id'),
    scope: t.field({ type: ScopeEnum, resolve: (status) => status.scope }),
    label: t.exposeString('label'),
    color: t.exposeString('color'),
    category: t.field({ type: CategoryEnum, resolve: (status) => status.category }),
    position: t.exposeInt('position'),
    documentCount: t.relationCount('documents'),
  }),
});

builder.prismaObject('DocumentReminder', {
  fields: (t) => ({
    id: t.exposeID('id'),
    date: t.expose('date', { type: 'DateTime' }),
    note: t.exposeString('note', { nullable: true }),
  }),
});

builder.prismaObject('TreasuryAllocation', {
  fields: (t) => ({
    id: t.exposeID('id'),
    amount: t.float({ resolve: (allocation) => fromDecimal(allocation.amount) }),
    documentId: t.exposeID('documentId', { nullable: true }),
    importedDocumentId: t.exposeID('importedDocumentId', { nullable: true }),
    documentLabel: t.string({
      select: { document: { select: { type: true, number: true } }, importedDocument: { select: { number: true } } },
      resolve: (allocation) => allocation.document?.number ?? (allocation.importedDocument ? `${allocation.importedDocument.number} (importé)` : ''),
    }),
    entry: t.relation('entry'),
  }),
});

export const TreasuryEntryRef = builder.prismaObject('TreasuryEntry', {
  fields: (t) => ({
    id: t.exposeID('id'),
    accountId: t.exposeID('accountId'),
    accountLabel: t.string({ select: { account: { select: { label: true } } }, resolve: (entry) => entry.account.label }),
    status: t.field({ type: EntryStatusEnum, resolve: (entry) => entry.status }),
    date: t.expose('date', { type: 'Date', description: 'Execution date.' }),
    valueDate: t.expose('valueDate', { type: 'Date' }),
    label: t.exposeString('label'),
    amount: t.float({ resolve: (entry) => fromDecimal(entry.amount) }),
    cardId: t.exposeID('cardId', { nullable: true, description: 'Deferred debit card it is paid with (none: its account itself).' }),
    debitMonth: t.string({ nullable: true, description: 'On a card: month the card debits it (a repeated forecast: its first occurrence), YYYY-MM.', resolve: (entry) => (entry.debitMonth ? monthOfDate(entry.debitMonth) : null) }),
    pointed: t.exposeBoolean('pointed', { description: 'Actual entry or simple forecast: ticked off against the statement of its account (its lines apart).' }),
    pointedOccurrences: t.field({
      type: ['Date'],
      description: 'Repeated forecast: days of the rule of its occurrences ticked off against the statement of its account, each on its own.',
      select: { pointedOccurrences: { select: { day: true }, orderBy: { day: 'asc' } } },
      resolve: (entry) => entry.pointedOccurrences.map((row) => row.day),
    }),
    categoryIds: t.idList(relationIds('categories', { description: 'Its categories, a set (a split entry has them on its lines).', key: 'categoryId' })),
    contextId: t.exposeID('contextId', { nullable: true, description: 'Its context; none: everyday spending (a split entry has its contexts on its lines).' }),
    methodId: t.exposeID('methodId', { nullable: true }),
    methodLabel: t.string({ nullable: true, select: { method: { select: { label: true } } }, resolve: (entry) => entry.method?.label ?? null }),
    clientId: t.exposeID('clientId', { nullable: true }),
    counterpartyId: t.exposeID('counterpartyId', { nullable: true }),
    payerName: t.string({
      nullable: true,
      description: 'Payer or payee: the client or the counterparty.',
      select: { client: { select: { name: true } }, counterparty: { select: { name: true } } },
      resolve: (entry) => entry.client?.name ?? entry.counterparty?.name ?? null,
    }),
    linkedEntries: t.field({
      type: [LinkedEntryRef],
      select: { links: { select: { to: linkedSelect } }, linkedBy: { select: { from: linkedSelect } } },
      resolve: (entry) =>
        [...entry.links.map((link) => link.to), ...entry.linkedBy.map((link) => link.from)].map(linkedEntry).sort((a, b) => a.date.getTime() - b.date.getTime()),
    }),
    projectId: t.exposeID('projectId', { nullable: true }),
    note: t.exposeString('note', { nullable: true }),
    url: t.exposeString('url', { nullable: true, description: 'Page about it on the internet (an online order…).' }),
    recurrence: t.field({ type: 'JSON', nullable: true, description: 'Forecast: its repetition, its rhythm alone.', resolve: (entry) => entry.recurrence }),
    exceptions: t.field({ type: 'JSON', description: 'Forecast: exceptions of its repetition, kept apart from the rule: [{ date, to?, kind }].', resolve: (entry) => entry.exceptions }),
    realizedForecast: t.field({
      type: LinkedEntryRef,
      nullable: true,
      description: 'Actual entry: the repeated forecast whose occurrence it realizes (null: none, or the forecast deleted).',
      select: { realizedForecast: linkedSelect },
      resolve: (entry) => (entry.realizedForecast ? linkedEntry(entry.realizedForecast) : null),
    }),
    realizedDate: t.expose('realizedDate', { type: 'Date', nullable: true, description: 'Actual entry: day of the rule of the occurrence of its forecast it realizes.' }),
    realizedPart: t.field({ type: RealizedPartEnum, description: 'Actual entry: part of the occurrence it realizes.', resolve: (entry) => entry.realizedPart }),
    realizedPartLabel: t.string({
      nullable: true,
      description: 'Part of the occurrence realized, in words: the label of the line of the forecast (« Non réparti »: what its lines leave; « Ligne supprimée »); none: all of it.',
      select: { realizedLine: { select: { label: true } } },
      resolve: (entry) => partLabel(entry.realizedPart, entry.realizedLine, entry.realizedWithRest),
    }),
    realizations: t.field({
      type: [RealizationRef],
      description: 'Forecast: the actual entries, or lines of actual entries, realizing its occurrences, by the day of the rule realized.',
      select: {
        realizations: { select: { id: true, date: true, label: true, realizedDate: true, ...realizedPartSelect } },
        lineRealizations: { select: { id: true, date: true, realizedDate: true, ...realizedPartSelect, entry: { select: { id: true, date: true, label: true } } } },
      },
      resolve: (entry) =>
        [
          ...entry.realizations.map((realization) => ({
            id: realization.id,
            date: realization.date,
            realizedDate: realization.realizedDate,
            lineId: null,
            entryLabel: realization.label,
            part: realization.realizedPart,
            partLineId: realization.realizedLineId,
            partLabel: partLabel(realization.realizedPart, realization.realizedLine, realization.realizedWithRest),
            partWithRest: realization.realizedWithRest,
            partExpected: fromDecimal(realization.realizedExpected),
          })),
          ...entry.lineRealizations.map((line) => ({
            id: line.entry.id,
            date: line.date ?? line.entry.date,
            realizedDate: line.realizedDate,
            lineId: line.id,
            entryLabel: line.entry.label,
            part: line.realizedPart,
            partLineId: line.realizedLineId,
            partLabel: partLabel(line.realizedPart, line.realizedLine, line.realizedWithRest),
            partWithRest: line.realizedWithRest,
            partExpected: fromDecimal(line.realizedExpected),
          })),
        ]
          .flatMap((realization) => (realization.realizedDate ? [{ ...realization, realizedDate: realization.realizedDate }] : []))
          .sort((a, b) => a.realizedDate.getTime() - b.realizedDate.getTime()),
    }),
    allocations: t.relation('allocations'),
    lines: t.relation('lines', { description: 'Split of the amount; what the lines leave is "not split".', query: { orderBy: BY_POSITION } }),
    documents: t.field({
      type: [LinkedDocumentRef],
      description: 'Supporting documents: of the library, then of projects.',
      select: LINKED_DOCUMENTS_THROUGH_LINKS,
      resolve: (entry) => linkedDocumentsThroughLinks(entry),
    }),
    linkedByLines: t.field({
      type: [LinkedLineRef],
      description: 'Lines of other entries linked to this entry: to all of it, or, split, to what its lines leave.',
      select: { linkedByLines: { select: { line: lineLinkSelect } } },
      resolve: (entry) => entry.linkedByLines.map((link) => linkedLine(link.line)),
    }),
  }),
});

builder.prismaObjectFields('TreasuryEntryLine', (t) => ({
  projectId: t.exposeID('projectId', { nullable: true }),
  counterpartyId: t.exposeID('counterpartyId', { nullable: true, description: 'Payer or payee of the line (a purchase of a deferred debit card): a counterparty.' }),
  url: t.exposeString('url', { nullable: true, description: 'Page about it on the internet (an online order…).' }),
  realizedForecast: t.field({
    type: LinkedEntryRef,
    nullable: true,
    description: 'Line of an actual entry: the repeated forecast whose occurrence it realizes (null: none, or the forecast deleted).',
    select: { realizedForecast: linkedSelect },
    resolve: (line) => (line.realizedForecast ? linkedEntry(line.realizedForecast) : null),
  }),
  realizedDate: t.expose('realizedDate', { type: 'Date', nullable: true, description: 'Line of an actual entry: day of the rule of the occurrence of its forecast it realizes.' }),
  realizedPart: t.field({ type: RealizedPartEnum, description: 'Line of an actual entry: part of the occurrence it realizes.', resolve: (line) => line.realizedPart }),
  realizedPartLabel: t.string({
    nullable: true,
    description: 'Part of the occurrence realized, in words (as that of an entry); none: all of it.',
    select: { realizedLine: { select: { label: true } } },
    resolve: (line) => partLabel(line.realizedPart, line.realizedLine, line.realizedWithRest),
  }),
  documents: t.field({
    type: [LinkedDocumentRef],
    description: 'Supporting documents: of the library, then of projects.',
    select: LINKED_DOCUMENTS_THROUGH_LINKS,
    resolve: (line) => linkedDocumentsThroughLinks(line),
  }),
  linkedLines: t.field({
    type: [LinkedLineRef],
    description: 'Lines linked to this one (both ways): of other entries, or of its own entry.',
    select: { links: { select: { to: lineLinkSelect } }, linkedBy: { select: { from: lineLinkSelect } } },
    resolve: (line) => [...line.links.map((link) => link.to), ...line.linkedBy.map((link) => link.from)].map(linkedLine).sort((a, b) => a.date.getTime() - b.date.getTime()),
  }),
  linkedEntries: t.field({
    type: [LinkedEntryRef],
    description: 'Whole entries linked to this line: an entry without lines as a whole, a split one by what its lines leave (`remainder`).',
    select: { linkedEntries: { select: { entry: lineLinkedSelect } } },
    resolve: (line) => line.linkedEntries.map((link) => linkedEntry(link.entry)),
  }),
}));

/** Recipient of each document of a list, loaded together. */
const billingRecipientOf = batchedBy(reminders.billingRecipients);

/** Balance of each account of a list today, loaded together. */
const balanceToday = batchedBy((accounts: TreasuryAccount[]) => treasury.accountBalances(accounts, parisToday()));

builder.prismaObject('TreasuryAccount', {
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    openingBalance: t.float({ resolve: (account) => fromDecimal(account.openingBalance) }),
    openingDate: t.expose('openingDate', { type: 'Date' }),
    csvMapping: t.field({ type: 'JSON', nullable: true, description: 'Columns of its bank statements (CSV), as last mapped.', resolve: (account) => account.csvMapping }),
    entryCount: t.relationCount('entries'),
    navBadge: t.exposeBoolean('navBadge', { description: 'The account of the treasury badge of the menu (one at most; an archived one is read as none).' }),
    defaultCollection: t.exposeBoolean('defaultCollection', { description: 'The account new invoices and credit notes are collected on (one at most; an archived one is read as none).' }),
    collectionCount: t.int({
      description: 'Documents (made in Ordo or imported) to be collected on it: it cannot be deleted while there are.',
      select: { _count: { select: { collectedDocuments: true, collectedImports: true } } },
      resolve: (account) => account._count.collectedDocuments + account._count.collectedImports,
    }),
    balance: t.float({ description: 'Balance today.', resolve: async (account, _args, ctx) => fromCents(await balanceToday(ctx, account)) }),
  }),
});

builder.prismaObjectFields('AccountingDocument', (t) => ({
  trackingStatus: t.relation('trackingStatus', { nullable: true }),
  sentAt: t.expose('sentAt', { type: 'DateTime', nullable: true }),
  sentVia: t.exposeString('sentVia', { nullable: true, description: 'How it was sent: MAIL, CHORUS, POST, HAND or OTHER.' }),
  acceptedAt: t.expose('acceptedAt', { type: 'Date', nullable: true }),
  signedFileUrl: t.string({
    nullable: true,
    select: { signedAttachment: { select: { id: true, filename: true } } },
    resolve: (document) => (document.signedAttachment ? attachmentUrl(document.signedAttachment) : null),
  }),
  signedFilename: t.string({ nullable: true, select: { signedAttachment: { select: { filename: true } } }, resolve: (document) => document.signedAttachment?.filename ?? null }),
  paid: t.float({
    nullable: true,
    description: 'Final invoices: paid by the client; credit notes: refunded.',
    resolve: async (document, _args, ctx) => {
      const balance = (await balancesOf(ctx)).get(document.id);
      return balance ? fromCents(balance.paid) : null;
    },
  }),
  credited: t.float({
    nullable: true,
    description: 'Final invoices: deducted by credit notes.',
    resolve: async (document, _args, ctx) => {
      const balance = (await balancesOf(ctx)).get(document.id);
      return balance ? fromCents(balance.credited) : null;
    },
  }),
  balance: t.float({
    nullable: true,
    description: 'Final invoices: still due by the client; credit notes: still owed to the client.',
    resolve: async (document, _args, ctx) => {
      const balance = (await balancesOf(ctx)).get(document.id);
      return balance ? fromCents(balance.balance) : null;
    },
  }),
  overdue: t.boolean({
    description: 'Final invoice late (isInvoiceLate: still due, payable before today), or quote waiting after its validity.',
    select: { trackingStatus: { select: { category: true } } },
    resolve: async (document, _args, ctx) => {
      if (document.status !== 'FINAL') return false;
      if (document.type === 'QUOTE') {
        const category = document.trackingStatus?.category;
        return Boolean(document.dueDate && formatDay(document.dueDate) < parisToday()) && (category === 'TO_SEND' || category === 'SENT');
      }
      return isInvoiceLate(tracking.dueDays(document), (await balancesOf(ctx)).get(document.id)?.balance ?? 0, parisToday());
    },
  }),
  reminders: t.relation('reminders', { query: { orderBy: { date: 'desc' } } }),
  reminderCount: t.relationCount('reminders'),
  lastReminderAt: t.field({
    type: 'DateTime',
    nullable: true,
    select: { reminders: { select: { date: true }, orderBy: { date: 'desc' }, take: 1 } },
    resolve: (document) => document.reminders[0]?.date ?? null,
  }),
  billingEmail: t.string({
    nullable: true,
    description: 'Address the document is mailed to: its contact, else its service, else its client.',
    select: { contactId: true, serviceId: true, clientId: true },
    resolve: async (document, _args, ctx) => (await billingRecipientOf(ctx, document)).email,
  }),
  payments: t.relation('allocations', { query: { orderBy: { entry: { date: 'asc' } } } }),
}));

const ReminderResultRef = builder.objectRef<reminders.ReminderResult>('ReminderResult').implement({
  fields: (t) => ({
    documentId: t.exposeID('documentId'),
    number: t.exposeString('number'),
    error: t.exposeString('error', { nullable: true, description: 'Null when sent, else why it was not.' }),
  }),
});

builder.prismaObjectFields('ImportedDocument', (t) => ({
  settled: t.exposeBoolean('settled'),
  paid: t.float({
    nullable: true,
    resolve: async (document, _args, ctx) => {
      const balance = (await importedBalancesOf(ctx)).get(document.id);
      return balance ? fromCents(balance.paid) : null;
    },
  }),
  balance: t.float({
    nullable: true,
    description: 'Still due (by or to the client); 0 once settled.',
    resolve: async (document, _args, ctx) => {
      const balance = (await importedBalancesOf(ctx)).get(document.id);
      return balance ? fromCents(balance.balance) : null;
    },
  }),
  overdue: t.boolean({
    description: 'Imported invoice late (isInvoiceLate: still due, payable before today).',
    resolve: async (document, _args, ctx) => isInvoiceLate(tracking.dueDays(document), (await importedBalancesOf(ctx)).get(document.id)?.balance ?? 0, parisToday()),
  }),
  payments: t.relation('allocations'),
}));

const ProjectionPartRef = builder.objectRef<treasury.ProjectionPart>('TreasuryProjectionPart').implement({
  description: 'Part of an expected movement in a context, as the budgets count it.',
  fields: (t) => ({
    amount: t.float({ description: 'Signed.', resolve: (part) => fromCents(part.amount) }),
    contextId: t.exposeID('contextId', { nullable: true, description: 'None: everyday spending.' }),
  }),
});

const ProjectionItem = builder.objectRef<treasury.ProjectionItem>('TreasuryProjectionItem').implement({
  fields: (t) => ({
    date: t.exposeString('date', { description: 'Expected date, YYYY-MM-DD (overdue items: today).' }),
    dueDate: t.exposeString('dueDate'),
    label: t.exposeString('label'),
    payerName: t.exposeString('payerName', { nullable: true }),
    amount: t.float({ resolve: (item) => fromCents(item.amount) }),
    kind: t.exposeString('kind'),
    overdue: t.exposeBoolean('overdue'),
    entryId: t.exposeID('entryId', { nullable: true }),
    documentId: t.exposeID('documentId', { nullable: true }),
    importedDocumentId: t.exposeID('importedDocumentId', { nullable: true }),
    recurringInvoiceId: t.exposeID('recurringInvoiceId', { nullable: true }),
    occurrenceDate: t.exposeString('occurrenceDate', { nullable: true, description: 'Day of the rule of an occurrence of a forecast or a recurring invoice (what its exception is written on), YYYY-MM-DD.' }),
    accountId: t.exposeID('accountId', { nullable: true }),
    archived: t.exposeBoolean('archived', { description: 'Its entry or document is archived (it still counts in the balances).' }),
    cardId: t.exposeID('cardId', { nullable: true, description: 'Card of an entry on a card (not counted in the balance: the debit of its card is), or of the debit of a card (`CARD_DEBIT`).' }),
    debitMonth: t.exposeString('debitMonth', { nullable: true, description: 'Month the card debits it (an occurrence on a card), or month of the debit of a card, YYYY-MM.' }),
    debitDoneOn: t.exposeString('debitDoneOn', { nullable: true, description: 'Debit of a card ticked « prélèvement effectué »: that day, YYYY-MM-DD (none: still expected).' }),
    draft: t.exposeBoolean('draft', { description: 'A forecast that is a draft: shown, counted nowhere (balances, curves, budgets, charts, totals).' }),
    parts: t.field({ type: [ProjectionPartRef], description: 'Its amount by context: an entry not split in its own, a split one by its lines (what they leave in none), a document in none.', resolve: (item) => item.parts }),
  }),
});

const ProjectionPoint = builder.objectRef<treasury.Projection['series'][number]>('TreasuryBalancePoint').implement({
  fields: (t) => ({
    date: t.exposeString('date'),
    balance: t.float({ resolve: (point) => fromCents(point.balance) }),
    forecast: t.exposeBoolean('forecast'),
  }),
});

const AccountProjectionRef = builder.objectRef<treasury.AccountProjection>('TreasuryAccountProjection').implement({
  description: 'Balance and curve of one account in the forecast: its entries and the documents collected on it.',
  fields: (t) => ({
    accountId: t.exposeID('accountId'),
    balance: t.float({ description: 'Its balance today.', resolve: (account) => fromCents(account.balance) }),
    series: t.field({ type: [ProjectionPoint], resolve: (account) => account.series }),
  }),
});

const Projection = builder.objectRef<treasury.Projection>('TreasuryProjection').implement({
  fields: (t) => ({
    balance: t.float({ resolve: (projection) => fromCents(projection.balance) }),
    series: t.field({ type: [ProjectionPoint], resolve: (projection) => projection.series }),
    items: t.field({ type: [ProjectionItem], resolve: (projection) => projection.items }),
    accounts: t.field({ type: [AccountProjectionRef], description: 'Balance and curve of each account counted, in their order.', resolve: (projection) => projection.accounts }),
  }),
});

const AccountInput = builder.inputType('TreasuryAccountInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    openingBalance: t.float({ required: true }),
    openingDate: t.field({ type: 'Date', required: true }),
  }),
});

const AccountPatch = builder.inputType('TreasuryAccountPatch', {
  description: 'Changes of an account (omitted fields unchanged).',
  fields: (t) => ({ label: t.string(), openingBalance: t.float(), openingDate: t.field({ type: 'Date' }) }),
});

const AllocationInput = builder.inputType('TreasuryAllocationInput', {
  fields: (t) => ({
    documentId: t.id(),
    importedDocumentId: t.id(),
    amount: t.float({ required: true }),
  }),
});

/**
 * Fields of a line of a split: its unit and value required (`required`), or every field optional for a change of some
 * of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the fields a new line needs are required.
 * @returns {object} Fields.
 */
const lineFields = <R extends boolean>(t: InputFields, required: R) => ({
  label: t.string(),
  relationId: t.id({ description: 'Relation it is for, instead of a member.' }),
  loan: t.boolean(),
  date: t.field({ type: 'Date' }),
  mode: t.field({ type: LineModeEnum, required }),
  value: t.float({ required, description: 'Signed: in the direction of the entry, or the other way.' }),
  memberId: t.id(),
  categoryIds: t.idList(),
  contextId: t.id(),
  projectId: t.id(),
  counterpartyId: t.id({ description: 'Payer or payee of the line: a counterparty.' }),
  url: t.string({ description: 'Page about it on the internet (an online order…).' }),
  libraryDocumentIds: t.idList(),
  projectResourceIds: t.idList(),
  linkedLineIds: t.idList({ description: 'Other lines: of other entries, or of the same entry (both ways: a link is stored once).' }),
  linkedEntryIds: t.idList({ description: 'Other entries, without lines.' }),
});

const LineInput = builder.inputType('TreasuryEntryLineInput', {
  fields: (t) => ({
    id: t.id({ description: 'Line kept (its links from other entries stay); none for a new line (left out when a line is added).' }),
    ...lineFields(t, true),
  }),
});

const ListChange = builder.inputType('TreasuryLineListChange', {
  description: 'Ids added to a list of a line and removed from it, the others of the line kept as stored.',
  fields: (t) => ({ added: t.idList({ required: true }), removed: t.idList({ required: true }) }),
});

const LineLists = builder.inputType('TreasuryEntryLineLists', {
  description: 'Lists of a line changed by what is added and removed (applied to the line as stored when saved: a change made from a list not yet refreshed never undoes another one).',
  fields: (t) => ({
    linkedLineIds: t.field({ type: ListChange }),
    linkedEntryIds: t.field({ type: ListChange }),
    libraryDocumentIds: t.field({ type: ListChange }),
    projectResourceIds: t.field({ type: ListChange }),
  }),
});

const LinePatch = builder.inputType('TreasuryEntryLinePatch', {
  description: 'Changes of a line of a split (omitted fields unchanged; null empties the fields that may be empty).',
  fields: (t) => lineFields(t, false),
});

/**
 * Fields of an entry: those a new entry requires are required (`required`), or every field optional for a change of
 * some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the fields a new entry needs are required.
 * @returns {object} Fields.
 */
const entryFields = <R extends boolean>(t: InputFields, required: R) => ({
  accountId: t.id({ required }),
  status: t.field({ type: EntryStatusEnum, required }),
  date: t.field({ type: 'Date', required }),
  valueDate: t.field({ type: 'Date', description: 'The execution date when omitted (null in a change).' }),
  label: t.string({ required }),
  amount: t.float({ required, description: 'Signed: money in positive, money out negative.' }),
  categoryIds: t.idList({ description: 'Its categories, a set (none on a split entry: on its lines).' }),
  contextId: t.id({ description: 'Its context; none: everyday spending (none on a split entry: on its lines).' }),
  methodId: t.id({ description: 'On a card: the card’s (omitted or null: taken from it; another one is refused).' }),
  clientId: t.id(),
  counterpartyId: t.id(),
  projectId: t.id(),
  cardId: t.id({ description: 'Deferred debit card it is paid with (none: its account itself); its account and payment method are the card’s.' }),
  debitMonth: t.string({ description: 'On a card: month the card debits it, YYYY-MM (a repeated forecast: its first occurrence, the same month or the next).' }),
  note: t.string(),
  url: t.string({ description: 'Page about it on the internet (an online order…).' }),
  recurrence: t.field({ type: 'JSON', description: 'Forecast: its repetition, its rhythm alone.' }),
  exceptions: t.field({ type: 'JSON', description: 'Forecast: exceptions of its repetition, [{ date, to?, kind }]; omitted: those it has.' }),
  allocations: t.field({ type: [AllocationInput], required }),
  linkedEntryIds: t.idList(),
  linkedLineIds: t.idList({ description: 'Lines of other entries linked to it as a whole (it has no lines); omitted: those it has.' }),
  libraryDocumentIds: t.idList(),
  projectResourceIds: t.idList(),
  lines: t.field({ type: [LineInput], description: 'Split of the amount (none when omitted from a new entry); one field, replaced as a whole.' }),
});

const EntryInput = builder.inputType('TreasuryEntryInput', { fields: (t) => entryFields(t, true) });

const EntryPatch = builder.inputType('TreasuryEntryPatch', {
  description: 'Changes of an entry (omitted fields unchanged; null empties the fields that may be empty).',
  fields: (t) => entryFields(t, false),
});

const PaymentMethodInput = builder.inputType('TreasuryPaymentMethodInput', {
  fields: (t) => ({
    label: t.string({ required: true }),
    incoming: t.boolean({ required: true }),
    outgoing: t.boolean({ required: true }),
  }),
});

const PaymentMethodPatch = builder.inputType('TreasuryPaymentMethodPatch', {
  description: 'Changes of a payment method (omitted fields unchanged).',
  fields: (t) => ({ label: t.string(), incoming: t.boolean(), outgoing: t.boolean() }),
});

const CounterpartyPatch = builder.inputType('TreasuryCounterpartyPatch', {
  description: 'Changes of a counterparty (omitted fields unchanged; a null note: none).',
  fields: (t) => ({ name: t.string(), note: t.string() }),
});

const CounterpartyInput = builder.inputType('TreasuryCounterpartyInput', {
  fields: (t) => ({
    name: t.string({ required: true }),
    note: t.string(),
  }),
});

/**
 * Documents settled by an entry, as the service reads them.
 * @param {(typeof AllocationInput.$inferInput)[]} allocations GraphQL input.
 * @returns {TreasuryEntryInput['allocations']} Service input.
 */
const allocationInputs = (allocations: (typeof AllocationInput.$inferInput)[]): TreasuryEntryInput['allocations'] =>
  allocations.map((allocation) => ({
    documentId: allocation.documentId ?? null,
    importedDocumentId: allocation.importedDocumentId ?? null,
    amount: allocation.amount,
  }));

/**
 * Changes of a line as the service reads them: omitted fields left undefined (unchanged), null empties those that may
 * be empty; its unit, value, loan and lists unchanged when null.
 * @param {typeof LinePatch.$inferInput} input GraphQL input.
 * @returns {Partial<TreasuryEntryLineInput>} Service input.
 */
const linePatch = (input: typeof LinePatch.$inferInput): Partial<TreasuryEntryLineInput> =>
  patchOf(input, ['label', 'relationId', 'date', 'memberId', 'contextId', 'projectId', 'counterpartyId', 'url']) as Partial<TreasuryEntryLineInput>;

/**
 * Lines of a split entry with their omitted optional fields as null.
 * @param {(typeof LineInput.$inferInput)[]} lines GraphQL input.
 * @returns {TreasuryEntryInput['lines']} Service input.
 */
const lineInputs = (lines: (typeof LineInput.$inferInput)[]): TreasuryEntryInput['lines'] =>
  lines.map((line) => ({
    id: line.id ?? null,
    relationId: line.relationId ?? null,
    loan: line.loan ?? false,
    date: line.date ?? null,
    projectId: line.projectId ?? null,
    counterpartyId: line.counterpartyId ?? null,
    url: line.url ?? null,
    libraryDocumentIds: line.libraryDocumentIds ?? [],
    projectResourceIds: line.projectResourceIds ?? [],
    linkedLineIds: line.linkedLineIds ?? [],
    linkedEntryIds: line.linkedEntryIds ?? [],
    label: line.label ?? null,
    mode: line.mode,
    value: line.value,
    memberId: line.memberId ?? null,
    categoryIds: line.categoryIds ?? [],
    contextId: line.contextId ?? null,
  }));

/**
 * Entry input with omitted optional fields as null.
 * @param {typeof EntryInput.$inferInput} input GraphQL input.
 * @returns {TreasuryEntryInput} Service input.
 */
const entryInput = (input: typeof EntryInput.$inferInput): TreasuryEntryInput => ({
  ...input,
  valueDate: input.valueDate ?? null,
  categoryIds: input.categoryIds ?? [],
  contextId: input.contextId ?? null,
  methodId: input.methodId ?? null,
  clientId: input.clientId ?? null,
  counterpartyId: input.counterpartyId ?? null,
  projectId: input.projectId ?? null,
  cardId: input.cardId ?? null,
  debitMonth: input.debitMonth ?? null,
  linkedEntryIds: input.linkedEntryIds ?? [],
  linkedLineIds: input.linkedLineIds ?? undefined,
  libraryDocumentIds: input.libraryDocumentIds ?? [],
  projectResourceIds: input.projectResourceIds ?? [],
  note: input.note ?? null,
  url: input.url ?? null,
  recurrence: (input.recurrence ?? null) as TreasuryEntryInput['recurrence'],
  exceptions: (input.exceptions ?? undefined) as TreasuryEntryInput['exceptions'],
  allocations: allocationInputs(input.allocations),
  lines: lineInputs(input.lines ?? []),
});

/**
 * Changes of an entry as the service reads them: omitted fields left undefined (unchanged), null empties those that
 * may be empty (a null value date: the execution date), the required ones and the exceptions unchanged when null.
 * @param {typeof EntryPatch.$inferInput} input GraphQL input.
 * @returns {Partial<TreasuryEntryInput>} Service input.
 */
const entryPatch = (input: typeof EntryPatch.$inferInput): Partial<TreasuryEntryInput> => {
  const { allocations, lines, recurrence, exceptions, ...fields } = patchOf(input, ['valueDate', 'contextId', 'methodId', 'clientId', 'counterpartyId', 'projectId', 'cardId', 'debitMonth', 'note', 'url', 'recurrence']);
  return {
    ...fields,
    recurrence: recurrence as TreasuryEntryInput['recurrence'],
    exceptions: exceptions as TreasuryEntryInput['exceptions'],
    allocations: allocations && allocationInputs(allocations),
    lines: lines && lineInputs(lines),
  };
};

const PaymentInput = builder.inputType('DocumentPaymentInput', {
  fields: (t) => ({
    accountId: t.id({ required: true }),
    date: t.field({ type: 'Date', required: true }),
    amount: t.float({ required: true }),
    methodId: t.id(),
  }),
});

const InvoiceCategoriesRef = builder.objectRef<InvoiceCategories>('InvoiceTreasuryCategories').implement({
  fields: (t) => ({
    invoiceCategoryIds: t.exposeIDList('invoiceCategoryIds', { description: 'Money in: payments of invoices (a set).' }),
    creditNoteCategoryIds: t.exposeIDList('creditNoteCategoryIds', { description: 'Money out: refunds of credit notes (a set).' }),
  }),
});

builder.queryFields((t) => ({
  treasuryMembers: t.prismaField({
    type: ['Contributor'],
    description: 'Members of the team or household: the app user first.',
    resolve: (query) => reloadedAll(prisma.contributor, query, team.listMembers()),
  }),
  treasuryBudgets: t.prismaField({
    type: ['TreasuryBudget'],
    resolve: (query) => prisma.treasuryBudget.findMany({ ...query, orderBy: [{ month: 'asc' }, { createdAt: 'asc' }] }),
  }),
  treasuryBudgetReport: t.field({
    type: [BudgetReportRowRef],
    description: 'Budgets of a range of months compared with the actual and forecast movements, and what is out of budget.',
    args: { from: t.arg.string({ required: true }), to: t.arg.string({ required: true }) },
    resolve: async (_root, { from, to }, ctx) => budgets.budgetReport(from, to, ctx.session ? await meContributorId(ctx.session.userId) : null),
  }),
  treasuryBudgetChart: t.field({
    type: [BudgetChartRowRef],
    description: 'Rows of the budget charts over a range of months (YYYY-MM; no first month: from the first budget or movement): the budgets of the report, what no budget covers and the totals.',
    args: { from: t.arg.string(), to: t.arg.string({ required: true }) },
    resolve: async (_root, { from, to }, ctx) => budgets.budgetChart(from ?? null, to, ctx.session ? await meContributorId(ctx.session.userId) : null),
  }),
  treasuryRelations: t.prismaField({
    type: ['TreasuryRelation'],
    description: 'People out of the team or household, by name.',
    resolve: (query) => prisma.treasuryRelation.findMany({ ...query, orderBy: { name: 'asc' } }),
  }),
  treasuryLoans: t.field({
    type: [RelationLoansRef],
    description: 'Loans with the relations, both ways: lines marked as loans of the actual entries, and of the forecasts (archived ones included; of the open accounts) for each occurrence still expected until `until`, overdue ones included, from today in Paris.',
    args: { until: t.arg({ type: 'Date', required: true, description: 'Last day of the forecast occurrences (that of the forecast).' }) },
    resolve: (_root, args) => loans.relationLoans(parisToday(), args.until),
  }),
  treasuryContexts: t.prismaField({
    type: ['TreasuryContext'],
    description: 'Contexts of this workspace (its kinds « Sert de contexte au budget », and those shared by the other workspaces), in the order of their kinds.',
    resolve: (query) => prisma.treasuryContext.findMany({ ...query, orderBy: BY_POSITION.map((order) => ({ scheduleType: order })) }),
  }),
  overdueInvoices: t.prismaField({
    type: ['AccountingDocument'],
    description: `Invoices to remind (reminderRefusal: final invoices and deposit invoices sent, still due, late by more than ${REMINDER_DELAY_DAYS} days, today in Paris), the first payable first.`,
    resolve: async (query, _root, _args, ctx) => {
      return reloadedAll(prisma.accountingDocument, query, tracking.remindableInvoiceIds(parisToday(), await balancesOf(ctx)));
    },
  }),
  invoiceTreasuryCategories: t.field({
    type: InvoiceCategoriesRef,
    description: 'Treasury categories of the payments of invoices and of the refunds of credit notes: the budgets they count in.',
    resolve: () => invoiceCategories(),
  }),
  documentStatuses: t.prismaField({
    type: ['DocumentStatus'],
    resolve: async (query) => {
      // A category added since (credit note to make…) gets its default status.
      if (currentWorkspace().kind === 'PRO') await statuses.ensureDocumentStatuses();
      return prisma.documentStatus.findMany({ ...query, orderBy: [{ scope: 'asc' }, ...BY_POSITION] });
    },
  }),
  treasuryAccounts: t.prismaField({
    type: ['TreasuryAccount'],
    resolve: (query) => prisma.treasuryAccount.findMany({ ...query, orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, ...BY_POSITION] }),
  }),
  treasuryEntries: t.prismaField({
    type: ['TreasuryEntry'],
    description: 'Entries between two dates (included), latest first.',
    args: {
      from: t.arg({ type: 'Date', required: true }),
      to: t.arg({ type: 'Date', required: true }),
      accountId: t.arg.id(),
      onCard: t.arg.boolean({ description: 'True: only those on a deferred debit card; false: none of them. None: all.' }),
    },
    resolve: (query, _root, { from, to, accountId, onCard }) =>
      prisma.treasuryEntry.findMany({
        ...query,
        where: { date: { gte: parseDay(from), lte: parseDay(to) }, ...(accountId ? { accountId } : {}), ...(typeof onCard === 'boolean' && { cardId: onCard ? { not: null } : null }) },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
  }),
  treasuryEntry: t.prismaField({
    type: 'TreasuryEntry',
    nullable: true,
    description: 'One entry (an actual entry or a forecast), to open it from a link.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => prisma.treasuryEntry.findUnique({ ...query, where: { id } }),
  }),
  treasuryPaymentMethods: t.prismaField({
    type: ['TreasuryPaymentMethod'],
    resolve: (query) => prisma.treasuryPaymentMethod.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  treasuryCounterparties: t.prismaField({
    type: ['TreasuryCounterparty'],
    resolve: (query) => prisma.treasuryCounterparty.findMany({ ...query, orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, ...BY_POSITION_NAME] }),
  }),
  treasuryEntrySearch: t.prismaField({
    type: ['TreasuryEntry'],
    description: 'Entries whose label contains a text (to link entries), latest first.',
    args: { text: t.arg.string({ required: true }), limit: t.arg.int() },
    resolve: (query, _root, { text, limit }) =>
      prisma.treasuryEntry.findMany({
        ...query,
        where: { label: { contains: text.trim(), mode: 'insensitive' } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: Math.min(limit ?? 20, 50),
      }),
  }),
  forecastEntries: t.prismaField({
    type: ['TreasuryEntry'],
    description: 'Forecasts (repeated ones once) and actual entries dated after today: the entries of the forecast.',
    resolve: (query) =>
      prisma.treasuryEntry.findMany({
        ...query,
        where: { OR: [{ status: 'FORECAST' }, { status: 'ACTUAL', date: { gt: parseDay(parisToday()) } }] },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
  }),
  treasuryProjection: t.field({
    type: Projection,
    description: 'Forecast of all open accounts, or of one account (its entries and the documents collected on it), from today in Paris.',
    args: {
      from: t.arg({ type: 'Date', required: true }),
      until: t.arg({ type: 'Date', required: true }),
      accountId: t.arg.id({ description: 'One account only (archived or not). None: all open accounts.' }),
      perAccount: t.arg.boolean({ description: 'Makes the balance and the curve of each account (`accounts`). None: `accounts` empty.' }),
    },
    resolve: (_root, args) => treasury.treasuryProjection(parisToday(), args.from, args.until, { accountId: args.accountId ?? null, perAccount: args.perAccount ?? false }),
  }),
}));

builder.mutationFields((t) => ({
  setTreasuryBadgeAccount: t.id({
    nullable: true,
    description: 'Chooses the account of the treasury badge of the menu (null: all open accounts); an archived one is refused.',
    args: { accountId: t.arg.id() },
    resolve: (_root, args) => roles.setAccountRole('navBadge', args.accountId ?? null),
  }),
  setDefaultCollectionAccount: t.id({
    nullable: true,
    description: 'Chooses the account new invoices and credit notes are collected on (null: none); an archived one is refused.',
    args: { accountId: t.arg.id() },
    resolve: (_root, args) => roles.setAccountRole('defaultCollection', args.accountId ?? null),
  }),
  addTreasuryMember: t.prismaField({
    type: 'Contributor',
    description: 'Adds a member: an existing contributor (not linked to a relation nor a contact), or a new contributor of this name; gives it as saved.',
    args: {
      contributorId: t.arg.id(),
      name: t.arg.string(),
      confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its own birthday applies (slot conditions).` }),
    },
    resolve: (query, _root, { confirmLoss, ...args }) => reloaded(prisma.contributor, query, team.addMember(args, peopleSettler(confirmLoss))),
  }),
  removeTreasuryMember: t.boolean({
    description: 'Removes a member from the team or household (they stay a contributor, without details of their own).',
    args: { contributorId: t.arg.id({ required: true }), confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday gone (slot conditions).` }) },
    resolve: (_root, { contributorId, confirmLoss }) => done(team.removeMember(contributorId, peopleSettler(confirmLoss))),
  }),
  updateTreasuryMember: t.prismaField({
    type: 'Contributor',
    description: 'Changes the details of a member of the team or household (omitted: left unchanged); only a member has details of its own.',
    args: {
      contributorId: t.arg.id({ required: true }),
      input: t.arg({ type: MemberDetailsInput, required: true }),
      confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday moved or gone (slot conditions).` }),
    },
    resolve: async (query, _root, { contributorId, input, confirmLoss }) => reloaded(prisma.contributor, query, team.updateMemberDetails(contributorId, input, peopleSettler(confirmLoss))),
  }),
  turnTreasuryMemberIntoRelation: t.prismaField({
    type: 'TreasuryRelation',
    description:
      'Makes a member of the team or household a relation, in one transaction: a relation of its name linked to its contributor (no longer a member), its details, lines and budgets moved to it. Gives the relation.',
    args: { contributorId: t.arg.id({ required: true }), confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday, the same, now the relation's (slot conditions).` }) },
    resolve: (query, _root, { contributorId, confirmLoss }) => reloaded(prisma.treasuryRelation, query, team.memberToRelation(contributorId, peopleSettler(confirmLoss))),
  }),
  turnTreasuryRelationIntoMember: t.prismaField({
    type: 'Contributor',
    description:
      'Makes a relation a member of the team or household, in one transaction: its contributor (a new one when it has none) becomes a member with its details, lines (no longer loans), budgets, events, beneficiaries and people of the shopping; the relation is deleted with its description and comments. Gives the member.',
    args: { id: t.arg.id({ required: true }), confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday, the same, now the member's (slot conditions).` }) },
    resolve: (query, _root, { id, confirmLoss }) => reloaded(prisma.contributor, query, team.relationToMember(id, peopleSettler(confirmLoss))),
  }),
  createTreasuryBudget: t.prismaField({
    type: 'TreasuryBudget',
    description: 'Creates a budget; gives it as saved.',
    args: { input: t.arg({ type: BudgetInput, required: true }), draft: t.arg.boolean({ description: NEW_DRAFT_DESCRIPTION }) },
    resolve: (query, _root, { input, draft }) =>
      reloaded(
        prisma.treasuryBudget,
        query,
        budgets.createBudget(
          {
            ...input,
            memberId: input.memberId ?? null,
            relationId: input.relationId ?? null,
            contextId: input.contextId ?? null,
            repeatEvery: input.repeatEvery ?? null,
            repeatUntil: input.repeatUntil ?? null,
          },
          draft ?? false,
        ),
      ),
  }),
  updateTreasuryBudget: t.prismaField({
    type: 'TreasuryBudget',
    description: 'Changes some fields of a budget and of its repetitions, checked as the whole budget; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: BudgetPatch, required: true }) },
    resolve: (query, _root, { id, input }) =>
      reloaded(
        prisma.treasuryBudget,
        query,
        budgets.updateBudget(id, patchOf(input, ['memberId', 'relationId', 'contextId', 'repeatEvery', 'repeatUntil'])),
      ),
  }),
  deleteTreasuryBudget: t.boolean({
    description: 'Deletes a budget and its repetitions.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(budgets.deleteBudget(id)),
  }),
  createTreasuryRelation: t.prismaField({
    type: 'TreasuryRelation',
    description: 'Creates a relation; gives it as saved.',
    args: {
      input: t.arg({ type: RelationInput, required: true }),
      confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday applies (birth date, contributor; slot conditions); also the details kept by a contributor linked to nothing that the relation already has, erased (extension lost.details).` }),
    },
    resolve: (query, _root, { input, confirmLoss }) =>
      reloaded(prisma.treasuryRelation, query, team.saveRelation(null, { ...input, note: input.note ?? null, contributorId: input.contributorId ?? null }, peopleSettler(confirmLoss), confirmLoss)),
  }),
  updateTreasuryRelation: t.prismaField({
    type: 'TreasuryRelation',
    description: 'Changes some fields of a relation, checked as the whole relation; gives it back as saved.',
    args: {
      id: t.arg.id({ required: true }),
      input: t.arg({ type: RelationPatch, required: true }),
      confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday moved or gone (birth date, contributor; slot conditions); also the details kept by a contributor linked to nothing that the relation already has, erased (extension lost.details).` }),
    },
    resolve: (query, _root, { id, input, confirmLoss }) => reloaded(prisma.treasuryRelation, query, team.saveRelation(id, patchOf(input, ['note', 'contributorId', 'birthDate', 'birthdayReminders', 'emails', 'phones']) as team.RelationChanges, peopleSettler(confirmLoss), confirmLoss)),
  }),
  deleteTreasuryRelation: t.boolean({
    description: "Deletes a relation: its budgets go with it, its lines become the app user's.",
    args: { id: t.arg.id({ required: true }), confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Its birthday gone (slot conditions).` }) },
    resolve: (_root, { id, confirmLoss }) => done(team.deleteRelation(id, peopleSettler(confirmLoss))),
  }),
  importTreasuryStatement: t.field({
    type: 'JSON',
    description: 'Creates the operations of a bank statement in an account (or realizes their forecasts, or ticks the debits of cards they are); keeps the column mapping. Gives { created, realized, debited }.',
    args: { accountId: t.arg.id({ required: true }), mapping: t.arg({ type: 'JSON' }), rows: t.arg({ type: [StatementRowInput], required: true }) },
    resolve: (_root, { accountId, mapping, rows }) =>
      statements.importStatement({
        accountId,
        mapping: unchecked(mapping ?? null),
        rows: rows.map(({ cardId, month, ...row }) => ({ ...row, forecastId: row.forecastId ?? null, occurrence: row.occurrence ?? null, cardDebit: cardId || month ? { cardId: cardId ?? '', month: month ?? '' } : null })),
      }),
  }),
  saveTreasuryContext: t.prismaField({
    type: 'TreasuryContext',
    description: 'Creates a context (without id: a kind of éphémérides « Sert de contexte au budget ») or changes one (its kind, of this workspace); gives it as saved.',
    args: { id: t.arg.id(), input: t.arg({ type: LabelColorInput, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.treasuryContext, query, team.saveContext(id ?? null, input)),
  }),
  createDocumentStatus: t.prismaField({
    type: 'DocumentStatus',
    description: 'Creates a tracking status of documents; gives it as saved.',
    args: {
      scope: t.arg({ type: ScopeEnum, required: true }),
      label: t.arg.string({ required: true }),
      color: t.arg.string({ required: true }),
      category: t.arg({ type: CategoryEnum, required: true }),
    },
    resolve: (query, _root, args) => reloaded(prisma.documentStatus, query, statuses.createDocumentStatus(args)),
  }),
  updateDocumentStatus: t.prismaField({
    type: 'DocumentStatus',
    description: 'Changes some fields of a tracking status; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), label: t.arg.string(), color: t.arg.string(), category: t.arg({ type: CategoryEnum }) },
    resolve: (query, _root, { id, ...input }) => reloaded(prisma.documentStatus, query, statuses.updateDocumentStatus(id, input)),
  }),
  deleteDocumentStatus: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(statuses.deleteDocumentStatus(id)),
  }),
  setDocumentTrackingStatus: t.boolean({
    args: { id: t.arg.id({ required: true }), statusId: t.arg.id({ required: true }) },
    resolve: (_root, { id, statusId }) => done(tracking.setTrackingStatus(id, statusId)),
  }),
  markDocumentSent: t.boolean({
    description: 'Notes that a document was sent, now or on a past day (date), how (MAIL, CHORUS, POST, HAND, OTHER), and with which "sent" status.',
    args: { id: t.arg.id({ required: true }), date: t.arg({ type: 'Date' }), via: t.arg.string(), statusId: t.arg.id() },
    resolve: (_root, { id, date, via, statusId }) => done(tracking.markSent(id, { date: date ?? null, via: via ?? null, statusId: statusId ?? null })),
  }),
  acceptQuote: t.prismaField({
    type: 'AccountingDocument',
    description: 'Marks a quote accepted on a date, with its signed copy when given; gives the quote back as saved.',
    args: { id: t.arg.id({ required: true }), date: t.arg({ type: 'Date', required: true }), file: t.arg({ type: 'File' }) },
    resolve: (query, _root, { id, date, file }) => reloaded(prisma.accountingDocument, query, tracking.acceptQuote(id, date, file ?? null)),
  }),
  removeSignedQuote: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(tracking.removeSignedQuote(id)),
  }),
  sendDocumentReminders: t.field({
    type: [ReminderResultRef],
    description: 'Mails the reminder of several unpaid invoices (one mail each, with the PDF), noted as reminders.',
    args: { accountId: t.arg.id({ required: true }), documentIds: t.arg.idList({ required: true }) },
    resolve: (_root, args) => reminders.sendReminders(args),
  }),
  addDocumentReminder: t.prismaField({
    type: 'DocumentReminder',
    description: 'Notes a reminder of an invoice; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), note: t.arg.string() },
    resolve: (query, _root, { id, note }) => reloaded(prisma.documentReminder, query, tracking.addReminder(id, note ?? null)),
  }),
  deleteDocumentReminder: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(tracking.deleteReminder(id)),
  }),
  recordDocumentPayment: t.prismaField({
    type: 'AccountingDocument',
    description: 'Records a payment of a document; gives the document back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: PaymentInput, required: true }) },
    resolve: async (query, _root, { id, input }) => {
      await tracking.recordPayment(id, { ...input, methodId: input.methodId ?? null });
      return reloaded(prisma.accountingDocument, query, { id });
    },
  }),
  createTreasuryAccount: t.prismaField({
    type: 'TreasuryAccount',
    description: 'Creates an account; gives it as saved.',
    args: { input: t.arg({ type: AccountInput, required: true }) },
    resolve: (query, _root, { input }) => reloaded(prisma.treasuryAccount, query, treasury.createAccount(input as TreasuryAccountInput)),
  }),
  updateTreasuryAccount: t.prismaField({
    type: 'TreasuryAccount',
    description: 'Changes some fields of an account, checked as the whole account; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: AccountPatch, required: true }) },
    resolve: (query, _root, { id, input }) =>
      reloaded(prisma.treasuryAccount, query, treasury.updateAccount(id, patchOf(input, []))),
  }),
  deleteTreasuryAccount: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(treasury.deleteAccount(id)),
  }),
  setInvoiceTreasuryCategories: t.boolean({
    description: 'Treasury categories of the payments of invoices (money in) and of the refunds of credit notes (money out), each a set; omitted: unchanged, empty: none.',
    args: { invoiceCategoryIds: t.arg.idList(), creditNoteCategoryIds: t.arg.idList() },
    resolve: (_root, { invoiceCategoryIds, creditNoteCategoryIds }) =>
      done(settings.setInvoiceCategories({ invoiceCategoryIds: invoiceCategoryIds ?? undefined, creditNoteCategoryIds: creditNoteCategoryIds ?? undefined })),
  }),
  createTreasuryPaymentMethod: t.prismaField({
    type: 'TreasuryPaymentMethod',
    description: 'Creates a payment method; gives it as saved.',
    args: { input: t.arg({ type: PaymentMethodInput, required: true }) },
    resolve: (query, _root, { input }) => reloaded(prisma.treasuryPaymentMethod, query, settings.createPaymentMethod(unchecked(input))),
  }),
  updateTreasuryPaymentMethod: t.prismaField({
    type: 'TreasuryPaymentMethod',
    description: 'Changes some fields of a payment method, checked as the whole method; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: PaymentMethodPatch, required: true }) },
    resolve: (query, _root, { id, input }) =>
      reloaded(prisma.treasuryPaymentMethod, query, settings.updatePaymentMethod(id, patchOf(input, []))),
  }),
  deleteTreasuryPaymentMethod: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(settings.deletePaymentMethod(id)),
  }),
  createTreasuryCounterparty: t.prismaField({
    type: 'TreasuryCounterparty',
    description: 'Creates a counterparty; gives it as saved.',
    args: { input: t.arg({ type: CounterpartyInput, required: true }) },
    resolve: (query, _root, { input }) => reloaded(prisma.treasuryCounterparty, query, settings.createCounterparty(unchecked(input))),
  }),
  updateTreasuryCounterparty: t.prismaField({
    type: 'TreasuryCounterparty',
    description: 'Changes some fields of a counterparty, checked as the whole counterparty; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: CounterpartyPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.treasuryCounterparty, query, settings.updateCounterparty(id, patchOf(input, ['note']))),
  }),
  deleteTreasuryCounterparty: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(settings.deleteCounterparty(id)),
  }),
  createTreasuryEntry: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Creates an entry (actual or forecast); gives it as saved.',
    args: { input: t.arg({ type: EntryInput, required: true }), draft: t.arg.boolean({ description: NEW_DRAFT_DESCRIPTION }) },
    resolve: (query, _root, { input, draft }) => reloaded(prisma.treasuryEntry, query, treasury.createEntry(entryInput(input), draft ?? false)),
  }),
  updateTreasuryEntry: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Changes some fields of an entry (its split is one field), checked as the whole entry; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: EntryPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.treasuryEntry, query, treasury.updateEntry(id, entryPatch(input))),
  }),
  addTreasuryEntryLine: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Adds a line to the split of an entry, after its other lines, checked as a change of its split; gives the entry back as saved.',
    args: { entryId: t.arg.id({ required: true }), input: t.arg({ type: LineInput, required: true }) },
    resolve: (query, _root, { entryId, input }) => {
      const [line] = lineInputs([input]) ?? [];
      return reloaded(prisma.treasuryEntry, query, treasury.addLine(entryId, line));
    },
  }),
  updateTreasuryEntryLine: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Changes some fields of a line of a split (its links and documents also by what is added and removed: lists), checked as the whole line in its split; writes only what changed; gives its entry back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: LinePatch, required: true }), lists: t.arg({ type: LineLists }) },
    resolve: (query, _root, { id, input, lists }) =>
      reloaded(prisma.treasuryEntry, query, treasury.updateLine(id, linePatch(input), Object.fromEntries(Object.entries(lists ?? {}).filter(([, change]) => change)) as treasury.LineListChanges)),
  }),
  removeTreasuryEntryLine: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Removes a line from the split of its entry (its documents and links with it); gives the entry back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.treasuryEntry, query, treasury.removeLine(id)),
  }),
  pointTreasuryItems: t.prismaField({
    type: ['TreasuryEntry'],
    description:
      'Points entries and lines (ticked off against a statement), or no longer, all or nothing: an actual entry or a simple forecast by its id, a repeated forecast occurrence by occurrence; gives the entries changed (those of the lines and occurrences too).',
    args: {
      entryIds: t.arg.idList({ description: 'Actual entries and simple forecasts.' }),
      lineIds: t.arg.idList({ description: 'Lines of actual entries and of simple forecasts.' }),
      occurrences: t.arg({ type: [PointedOccurrenceInput], description: 'Occurrences of repeated forecasts.' }),
      lineOccurrences: t.arg({ type: [PointedLineOccurrenceInput], description: 'Parts of lines of repeated forecasts in their occurrences.' }),
      pointed: t.arg.boolean({ required: true }),
    },
    resolve: (query, _root, { entryIds, lineIds, occurrences, lineOccurrences, pointed }) =>
      reloadedAll(prisma.treasuryEntry, query, pointing.setPointed({ entryIds: entryIds ?? [], lineIds: lineIds ?? [], occurrences: occurrences ?? [], lineOccurrences: lineOccurrences ?? [], pointed })),
  }),
  deleteTreasuryEntry: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(treasury.deleteEntry(id)),
  }),
  realizeTreasuryForecast: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Records a forecast (one date of a repeated one) as an actual entry, or as lines of an actual entry (intoEntryId); gives that actual entry as saved.',
    args: {
      id: t.arg.id({ required: true }),
      occurrence: t.arg({ type: 'Date', required: true }),
      date: t.arg({ type: 'Date', required: true }),
      amount: t.arg.float({ required: true }),
      intoEntryId: t.arg.id({ description: 'Actual entry whose split takes it (its lines); none: a new actual entry.' }),
      partLineIds: t.arg.idList({ description: 'Parts realized: lines of the forecast (with partRest); both omitted: every part still expected.' }),
      partRest: t.arg.boolean({ description: 'Parts realized: what the lines of the forecast leave.' }),
    },
    resolve: (query, _root, { id, occurrence, date, amount, intoEntryId, partLineIds, partRest }) =>
      reloaded(
        prisma.treasuryEntry,
        query,
        treasury.realizeForecast(id, occurrence, { date, amount }, intoEntryId ?? null, partLineIds || partRest ? { lineIds: partLineIds ?? [], rest: partRest ?? false } : null),
      ),
  }),
  moveTreasuryEntriesIntoSplit: t.prismaField({
    type: 'TreasuryEntry',
    description:
      'Puts entries into the split of an actual entry (forecasts not repeated only: of a forecast not repeated too): each becomes lines of it (its documents settled, description, comments and shopping lists and orders go to it), then is deleted; copied (copy), each stays and its copy becomes lines of an actual entry or of a forecast not repeated. Gives that entry.',
    args: { entryIds: t.arg.idList({ required: true }), targetId: t.arg.id({ required: true }), copy: t.arg.boolean({ description: 'The entries stay, copied as lines.' }) },
    resolve: (query, _root, { copy, ...args }) => reloaded(prisma.treasuryEntry, query, moves.moveEntriesIntoSplit({ ...args, copy: copy ?? false })),
  }),
  groupTreasuryEntries: t.prismaField({
    type: 'TreasuryEntry',
    description: 'Groups entries (actual ones, or forecasts: simple ones unless copied) into a new entry whose lines they become (copied: they stay); gives the new entry.',
    args: {
      entryIds: t.arg.idList({ required: true }),
      accountId: t.arg.id({ required: true }),
      date: t.arg({ type: 'Date', required: true }),
      label: t.arg.string({ required: true }),
      amount: t.arg.float({ required: true, description: 'Signed: money in positive, money out negative.' }),
      copy: t.arg.boolean({ description: 'The entries stay, copied as lines.' }),
    },
    resolve: (query, _root, { copy, ...args }) => reloaded(prisma.treasuryEntry, query, moves.groupEntries({ ...args, copy: copy ?? false })),
  }),
  transferTreasuryEntryLines: t.prismaField({
    type: 'TreasuryEntry',
    description:
      'Transfers lines of the split of an entry (an actual entry or a simple forecast) into the split of another one, with all they carry; both keep their amount (what the lines split is not split any more in the entry they leave). Gives the entry taking them.',
    args: { lineIds: t.arg.idList({ required: true }), targetId: t.arg.id({ required: true }) },
    resolve: (query, _root, args) => reloaded(prisma.treasuryEntry, query, transfers.transferLines(args)),
  }),
  duplicateTreasuryEntryLines: t.prismaField({
    type: 'TreasuryEntry',
    description:
      'Duplicates lines of the split of an entry, each copy right after its line (neither its links, nor the occurrence it realizes, nor its pointing); the entry keeps its amount (what is not split shrinks, or the split goes past it). Gives the entry back as saved.',
    args: { lineIds: t.arg.idList({ required: true }) },
    resolve: (query, _root, args) => reloaded(prisma.treasuryEntry, query, transfers.duplicateLines(args)),
  }),
  transferTreasuryEntryLinesToNewEntry: t.prismaField({
    type: 'TreasuryEntry',
    description:
      'Transfers lines of the split of an entry (an actual entry or a simple forecast) to a new entry of the same status whose split they become, with all they carry; its amount is their total, the entry they leave keeps its own. Gives the new entry.',
    args: {
      lineIds: t.arg.idList({ required: true }),
      accountId: t.arg.id({ required: true }),
      date: t.arg({ type: 'Date', required: true }),
      label: t.arg.string({ required: true }),
      cardId: t.arg.id({ description: 'Deferred debit card it is paid with (with debitMonth): its account and payment method are the card’s.' }),
      debitMonth: t.arg.string({ description: 'On a card: the month the card debits it (YYYY-MM).' }),
    },
    resolve: (query, _root, { cardId, debitMonth, ...args }) =>
      reloaded(prisma.treasuryEntry, query, transfers.transferLinesToNewEntry({ ...args, cardId: cardId ?? null, debitMonth: debitMonth ?? null })),
  }),
}));
