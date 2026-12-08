import {
  addDays,
  clipText,
  daysBetween,
  fitName,
  formatDay,
  exceptionOn,
  exceptionTakenRefusal,
  expectedOccurrences,
  forecastOccurrences,
  type OccurringForecast,
  formatOptionalDay,
  parseDay,
  parseOptionalDay,
  splitAmounts,
  toCents,
  type TreasuryLineMode,
  sumOf,
  type TreasuryAccountInput,
  treasuryAccountSchema,
  type TreasuryEntryInput,
  treasuryEntrySchema,
  type Recurrence,
  storedRepetition,
} from '@ordo/shared';
import { prisma } from '../../db';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { Prisma, type TreasuryAccount, type TreasuryEntry } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { documentBalances, importedBalances, syncPaymentStatus } from '../accounting/document-tracking';
import { recurringPayments } from '../accounting/recurring-invoices';
import { assertMethodFor } from './treasury-settings';
import { assertAllExist, assertExists, deleteOrNotFound } from '../core/lookup';
import { activeIds, assertNoneArchived, assertNotArchived, findActive, refuseArchived } from '../core/archive';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { connectIds, ID_ONLY, idsOf } from '../core/relations';
import { assertContextsActive } from './treasury-contexts';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { repetitionData } from '../core/repetition';

/**
 * Balance of an account at the end of a day: opening balance plus its actual entries since the opening date.
 * @param {TreasuryAccount} account Account.
 * @param {string} date Day (included).
 * @returns {Promise<number>} Balance, in cents.
 */
export async function accountBalance(account: TreasuryAccount, date: string): Promise<number> {
  return (await accountBalances([account], date))[0];
}

/**
 * Balances of several accounts at the end of a day (see `accountBalance`), in one query.
 * @param {TreasuryAccount[]} accounts Accounts.
 * @param {string} date Day (included).
 * @returns {Promise<number[]>} Balances, in cents, in the order of the accounts.
 */
export async function accountBalances(accounts: TreasuryAccount[], date: string): Promise<number[]> {
  const opened = accounts.filter((account) => date >= formatDay(account.openingDate));
  const sums = opened.length
    ? await prisma.treasuryEntry.groupBy({
        by: ['accountId'],
        where: { status: 'ACTUAL', OR: opened.map((account) => ({ accountId: account.id, date: { gte: account.openingDate, lte: parseDay(date) } })) },
        _sum: { amount: true },
      })
    : [];
  const sumOfAccount = new Map(sums.map((sum) => [sum.accountId, sum._sum.amount]));
  return accounts.map((account) => (date < formatDay(account.openingDate) ? 0 : decimalCents(account.openingBalance) + decimalCents(sumOfAccount.get(account.id) ?? null)));
}

/** Refusal of a label another account of the workspace has (archived ones included). */
const ACCOUNT_LABEL_TAKEN = 'Un compte porte déjà ce libellé.';

/**
 * Creates an account at the end of the list; a label another account has is refused (« Un compte porte déjà ce
 * libellé. »).
 * @param {TreasuryAccountInput} input Account.
 * @returns {Promise<TreasuryAccount>} Account.
 */
export async function createAccount(input: TreasuryAccountInput): Promise<TreasuryAccount> {
  const data = parseInput(treasuryAccountSchema, input);
  const position = await nextPositionIn('treasuryAccount');
  return prisma.treasuryAccount
    .create({ data: { label: data.label, openingBalance: toDecimal(data.openingBalance), openingDate: parseDay(data.openingDate), position } })
    .catch((error: unknown) => rethrowUnique(error, ACCOUNT_LABEL_TAKEN));
}

/**
 * Changes some fields of an account (name, opening balance and date; `undefined`: unchanged), checked as the whole
 * account; not an archived one (restore it first). Only the fields given written.
 * @param {string} id Account id.
 * @param {Partial<TreasuryAccountInput>} changes Fields given.
 * @returns {Promise<TreasuryAccount>} Account.
 */
export async function updateAccount(id: string, changes: Partial<TreasuryAccountInput>): Promise<TreasuryAccount> {
  const account = await findActive(prisma.treasuryAccount, id, 'Compte');
  const stored = { label: account.label, openingBalance: fromDecimal(account.openingBalance), openingDate: formatDay(account.openingDate) };
  const { given } = checkedPatch(treasuryAccountSchema, stored, changes);
  return prisma.treasuryAccount
    .update({
      where: { id },
      data: {
        label: given.label,
        openingBalance: given.openingBalance === undefined ? undefined : toDecimal(given.openingBalance),
        openingDate: given.openingDate === undefined ? undefined : parseDay(given.openingDate),
      },
    })
    .catch((error: unknown) => rethrowUnique(error, ACCOUNT_LABEL_TAKEN));
}

/**
 * Deletes an account without entries (an account with entries is archived instead).
 * @param {string} id Account id.
 * @returns {Promise<void>}
 */
export async function deleteAccount(id: string): Promise<void> {
  if (await prisma.treasuryEntry.count({ where: { accountId: id } })) throw clientError('BAD_USER_INPUT', 'Ce compte a des mouvements : archivez-le plutôt.');
  await deleteOrNotFound(prisma.treasuryAccount, id, 'Compte');
}

/**
 * Checks the lines of a split entry: their members, contexts, relations, projects, categories, documents and links
 * exist, the lines kept are of the entry, the links go to other entries.
 * @param {ReturnType<typeof treasuryEntrySchema.parse>['lines']} lines Lines.
 * @param {string | null} entryId Entry changed (none: a new one).
 * @returns {Promise<void>}
 */
async function assertLines(lines: ReturnType<typeof treasuryEntrySchema.parse>['lines'], entryId: string | null): Promise<void> {
  const ids = (key: 'memberId' | 'relationId' | 'contextId' | 'projectId') => [...new Set(lines.map((line) => line[key]).filter((id): id is string => typeof id === 'string'))];
  const all = (key: 'libraryDocumentIds' | 'projectResourceIds' | 'linkedLineIds' | 'linkedEntryIds' | 'categoryIds') => [...new Set(lines.flatMap((line) => line[key]))];
  await assertAllExist(prisma.contributor, ids('memberId'), 'Membre');
  await assertAllExist(prisma.treasuryContext, ids('contextId'), 'Contexte');
  await assertAllExist(prisma.treasuryRelation, ids('relationId'), 'Relation');
  await assertAllExist(prisma.project, ids('projectId'), 'Projet');
  await assertAllExist(prisma.treasuryCategory, all('categoryIds'), 'Catégorie');
  await assertAllExist(prisma.libraryDocument, all('libraryDocumentIds'), 'Document');
  await assertAllExist(prisma.projectResource, all('projectResourceIds'), 'Document du projet');
  // Lines kept are lines of this entry.
  const kept = lines.map((line) => line.id).filter((id): id is string => Boolean(id));
  if (kept.length && (!entryId || (await prisma.treasuryEntryLine.count({ where: { id: { in: kept }, entryId } })) !== new Set(kept).size)) throw notFound('Ligne');
  // Linked lines are of other entries; linked whole entries have no lines.
  const linkedLines = await prisma.treasuryEntryLine.findMany({ where: { id: { in: all('linkedLineIds') } }, select: { entryId: true } });
  if (linkedLines.length !== all('linkedLineIds').length) throw notFound('Ligne liée');
  const otherEntry = 'Une ligne se lie à une ligne ou à un mouvement d’un autre mouvement.';
  if (entryId && (linkedLines.some((line) => line.entryId === entryId) || all('linkedEntryIds').includes(entryId))) throw clientError('BAD_USER_INPUT', otherEntry);
  const linkedEntries = await prisma.treasuryEntry.findMany({ where: { id: { in: all('linkedEntryIds') } }, select: { _count: { select: { lines: true } } } });
  if (linkedEntries.length !== all('linkedEntryIds').length) throw notFound('Mouvement lié');
  if (linkedEntries.some((linked) => linked._count.lines > 0)) throw clientError('BAD_USER_INPUT', 'Ce mouvement est décomposé : liez l’une de ses lignes.');
}

type ParsedLine = ReturnType<typeof treasuryEntrySchema.parse>['lines'][number];

/** Whether a change gives one of some fields of an entry: what a save checks and writes again only then. */
type EntryTouches = (...fields: (keyof TreasuryEntryInput)[]) => boolean;

/** A whole entry given (a new one): every field checked. */
const EVERY_FIELD: EntryTouches = () => true;

/** Settings items, relations and documents an entry points to, as they were before a change. */
interface EntryRefs {
  accountId: string;
  categories: readonly { id: string }[];
  contextId: string | null;
  methodId: string | null;
  counterpartyId: string | null;
  projectId: string | null;
  clientId: string | null;
  lines: { categories: readonly { id: string }[]; contextId: string | null; relationId: string | null; projectId: string | null }[];
  allocations: { documentId: string | null; importedDocumentId: string | null }[];
}

/**
 * Categories an entry or its lines had before a change: they stay valid anywhere in the entry, archived or not.
 * @param {EntryRefs | null} previous What it pointed to, null for a new entry.
 * @returns {string[]} Category ids.
 */
const keptCategories = (previous: EntryRefs | null): string[] => [...idsOf(previous?.categories ?? []), ...(previous?.lines ?? []).flatMap((line) => idsOf(line.categories))];

/**
 * Contexts an entry or its lines had before a change: they stay valid anywhere in the entry, archived or not.
 * @param {EntryRefs | null} previous What it pointed to, null for a new entry.
 * @returns {(string | null)[]} Context ids.
 */
const keptContexts = (previous: EntryRefs | null): (string | null)[] => [previous?.contextId ?? null, ...(previous?.lines ?? []).map((line) => line.contextId)];

/**
 * Refuses an archived account, category, payment method, counterparty, project, client, context, relation or settled document newly given
 * to an entry; those it had already stay valid.
 * @param {ReturnType<typeof treasuryEntrySchema.parse>} entry Validated entry.
 * @param {EntryRefs | null} previous What it pointed to before the change, null for a new entry.
 * @param {EntryTouches} [touches] Fields the change gives (its lines checked only then). Optional. Default = every field.
 * @returns {Promise<void>}
 */
async function assertNoNewArchived(entry: ReturnType<typeof treasuryEntrySchema.parse>, previous: EntryRefs | null, touches: EntryTouches = EVERY_FIELD): Promise<void> {
  const lines = previous?.lines ?? [];
  const allocations = previous?.allocations ?? [];
  const categories = keptCategories(previous);
  await assertNotArchived('TREASURY_ACCOUNT', entry.accountId, { keep: previous?.accountId, field: 'accountId' });
  // The categories of the entry: checked with their existence (`parseEntry`).
  await assertNotArchived('TREASURY_PAYMENT_METHOD', entry.methodId, { keep: previous?.methodId, field: 'methodId' });
  await assertNotArchived('TREASURY_COUNTERPARTY', entry.counterpartyId, { keep: previous?.counterpartyId, field: 'counterpartyId' });
  const projects = [previous?.projectId, ...lines.map((item) => item.projectId)];
  await assertNotArchived('project', entry.projectId, { keep: projects, field: 'projectId' });
  await assertNotArchived('client', entry.clientId, { keep: previous?.clientId, field: 'clientId' });
  for (const [index, line] of touches('lines') ? entry.lines.entries() : []) {
    await assertNotArchived('project', line.projectId, { keep: projects, field: `lines.${index}.projectId` });
    await assertNoneArchived('TREASURY_CATEGORY', line.categoryIds, { keep: categories, field: `lines.${index}.categoryIds` });
    await assertContextsActive([line.contextId], { keep: keptContexts(previous), field: `lines.${index}.contextId` });
    await assertNotArchived('TREASURY_RELATION', line.relationId, { keep: lines.map((item) => item.relationId), field: `lines.${index}.relationId` });
  }
  // Settling an archived document changes it: refused (an allocation it had stays).
  for (const [index, allocation] of entry.allocations.entries()) {
    await assertNotArchived('ACCOUNTING_DOCUMENT', allocation.documentId, { keep: allocations.map((item) => item.documentId), field: `allocations.${index}` });
    await assertNotArchived('IMPORTED_DOCUMENT', allocation.importedDocumentId, { keep: allocations.map((item) => item.importedDocumentId), field: `allocations.${index}` });
  }
}

/** What is read of the actual entries realizing a forecast: the days of its rule they realize. */
export const REALIZED_DAYS = { select: { realizedDate: true } } as const;

/**
 * Days of the rule of a forecast realized by actual entries.
 * @param {{ realizations: readonly { realizedDate: Date | null }[] }} forecast Forecast, with its realizations (`REALIZED_DAYS`).
 * @returns {string[]} Days.
 */
const realizedDays = (forecast: { realizations: readonly { realizedDate: Date | null }[] }): string[] =>
  forecast.realizations.flatMap((entry) => (entry.realizedDate ? [formatDay(entry.realizedDate)] : []));

/**
 * Fields of a line row (relations apart).
 * @param {ParsedLine} line Validated line.
 * @param {number} position Position in the entry.
 * @returns {object} Fields.
 */
function lineFields(line: ParsedLine, position: number) {
  return {
    position,
    label: line.label,
    mode: line.mode,
    value: toDecimal(line.value),
    memberId: line.memberId,
    relationId: line.relationId ?? null,
    loan: line.loan,
    date: parseOptionalDay(line.date),
    contextId: line.contextId,
    projectId: line.projectId ?? null,
  };
}

/**
 * Relations of a line: categories, documents and links, connected on creation or replacing the previous ones. A link
 * is kept once, from the line saved.
 * @param {ParsedLine} line Validated line.
 * @param {'connect' | 'set'} mode Creation or update.
 * @returns {object} Relation data.
 */
function lineRelations(line: ParsedLine, mode: 'connect' | 'set') {
  return {
    categories: { [mode]: connectIds(line.categoryIds) },
    libraryDocuments: { [mode]: connectIds(line.libraryDocumentIds) },
    projectResources: { [mode]: connectIds(line.projectResourceIds) },
    links: { [mode]: connectIds(line.linkedLineIds) },
    linkedEntries: { [mode]: connectIds(line.linkedEntryIds) },
    ...(mode === 'set' ? { linkedBy: { set: [] } } : {}),
  } as Pick<Prisma.TreasuryEntryLineCreateWithoutEntryInput, 'categories' | 'libraryDocuments' | 'projectResources' | 'links' | 'linkedEntries'>;
}

/**
 * Line rows of a new split entry, in their order.
 * @param {ParsedLine[]} lines Validated lines.
 * @returns {Prisma.TreasuryEntryLineUncheckedCreateWithoutEntryInput[]} Rows.
 */
function linesData(lines: readonly ParsedLine[]): Prisma.TreasuryEntryLineUncheckedCreateWithoutEntryInput[] {
  return lines.map((line, position) => ({ ...lineFields(line, position), ...lineRelations(line, 'connect') }));
}

/**
 * Saves the lines of an entry in place: lines kept are updated (their links from other entries stay), the others
 * are deleted, new ones created.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} entryId Entry.
 * @param {ParsedLine[]} lines Validated lines.
 * @returns {Promise<void>}
 */
async function saveLines(tx: Prisma.TransactionClient, entryId: string, lines: readonly ParsedLine[]): Promise<void> {
  const kept = lines.map((line) => line.id).filter((id): id is string => Boolean(id));
  await tx.treasuryEntryLine.deleteMany({ where: { entryId, id: { notIn: kept } } });
  for (const [position, line] of lines.entries()) {
    if (line.id) await tx.treasuryEntryLine.update({ where: { id: line.id }, data: { ...lineFields(line, position), ...lineRelations(line, 'set') } });
    else await tx.treasuryEntryLine.create({ data: { entryId, ...lineFields(line, position), ...lineRelations(line, 'connect') } });
  }
}

/**
 * Validates an entry and the account, project and documents it points to. Money in settles invoices,
 * money out refunds credit notes. Archived items newly given are refused (see `assertNoNewArchived`). The entry is
 * always checked as a whole by its schema; what is read of the database to check a field is read only when the change
 * gives that field (or the amount, whose sign the payment method and the documents settled follow).
 * @param {TreasuryEntryInput} input Entry.
 * @param {string | null} [id] Entry changed. Optional. Default = a new entry.
 * @param {EntryRefs | null} [previous] What the entry (or the forecast it realizes) pointed to. Optional. Default = nothing.
 * @param {EntryTouches} [touches] Fields the change gives. Optional. Default = every field (a new entry).
 * @returns {Promise<ReturnType<typeof treasuryEntrySchema.parse>>} Entry.
 */
async function parseEntry(input: TreasuryEntryInput, id: string | null = null, previous: EntryRefs | null = null, touches: EntryTouches = EVERY_FIELD) {
  const entry = parseInput(treasuryEntrySchema, input);
  await assertNoNewArchived(entry, previous, touches);
  if (touches('accountId')) await assertExists(prisma.treasuryAccount, entry.accountId, 'Compte');
  if (touches('projectId')) await assertExists(prisma.project, entry.projectId, 'Projet');
  if (touches('clientId')) await assertExists(prisma.client, entry.clientId, 'Client');
  if (touches('counterpartyId')) await assertExists(prisma.treasuryCounterparty, entry.counterpartyId, 'Tiers');
  const incoming = entry.amount > 0;
  if (touches('categoryIds')) {
    await activeIds(prisma.treasuryCategory, entry.categoryIds, 'Catégorie', { keep: keptCategories(previous), field: 'categoryIds', missingField: 'categoryIds' });
  }
  // A context of this workspace (« Contexte » introuvable), not newly archived.
  if (touches('contextId')) await assertContextsActive([entry.contextId], { keep: keptContexts(previous), field: 'contextId' });
  if (touches('methodId', 'amount')) await assertMethodFor(entry.methodId, incoming);
  if (touches('libraryDocumentIds')) await assertAllExist(prisma.libraryDocument, [...new Set(entry.libraryDocumentIds)], 'Document');
  if (touches('projectResourceIds')) await assertAllExist(prisma.projectResource, [...new Set(entry.projectResourceIds)], 'Document du projet');
  if (touches('linkedEntryIds')) {
    const linked = [...new Set(entry.linkedEntryIds)];
    const linkedEntries = await prisma.treasuryEntry.findMany({ where: { id: { in: linked } }, select: { _count: { select: { lines: true } } } });
    if (linkedEntries.length !== linked.length) throw notFound('Mouvement lié');
    // A split entry is linked through its lines.
    if (linkedEntries.some((item) => item._count.lines > 0)) {
      const message = 'Un mouvement décomposé se lie par ses lignes.';
      throw fieldError('linkedEntryIds', message);
    }
  }
  if (touches('lines')) await assertLines(entry.lines, id);
  const wrongWay = 'Une entrée règle des factures, une sortie rembourse des avoirs.';
  for (const allocation of touches('allocations', 'amount') ? entry.allocations : []) {
    const document = allocation.documentId
      ? await prisma.accountingDocument.findUnique({ where: { id: allocation.documentId }, select: { type: true, status: true } })
      : await prisma.importedDocument.findUnique({ where: { id: allocation.importedDocumentId ?? '' }, select: { type: true } });
    if (!document || document.type === 'QUOTE' || ('status' in document && document.status !== 'FINAL')) throw notFound('Document');
    if ((document.type === 'CREDIT_NOTE') === incoming) throw fieldError('allocations', wrongWay);
  }
  return entry;
}

/**
 * Prisma data of a validated entry: a forecast's repetition, its rhythm and its exceptions apart (`repetitionData`).
 * @param {Awaited<ReturnType<typeof parseEntry>>} entry Entry.
 * @param {unknown} [storedExceptions] Exceptions it has, kept when none are sent. Optional. Default = none.
 * @returns {object} Data (allocations apart).
 */
function entryData(entry: Awaited<ReturnType<typeof parseEntry>>, storedExceptions: unknown = []) {
  return {
    accountId: entry.accountId,
    status: entry.status,
    date: parseDay(entry.date),
    // Without a value date, the execution date.
    valueDate: parseDay(entry.valueDate ?? entry.date),
    label: entry.label,
    amount: toDecimal(entry.amount),
    contextId: entry.contextId,
    methodId: entry.methodId,
    clientId: entry.clientId,
    counterpartyId: entry.counterpartyId,
    projectId: entry.projectId,
    note: entry.note,
    url: entry.url ?? null,
    ...repetitionData(entry.recurrence, entry.exceptions, storedExceptions, entry.date),
  };
}

/**
 * Categories of a validated entry: connected on creation, replacing the previous ones on update.
 * @param {Awaited<ReturnType<typeof parseEntry>>} entry Entry.
 * @param {'connect' | 'set'} mode Creation or update.
 * @returns {object} Relation data.
 */
function categoriesData(entry: Awaited<ReturnType<typeof parseEntry>>, mode: 'connect' | 'set') {
  return { categories: { [mode]: connectIds(entry.categoryIds) } } as { categories: { connect: { id: string }[] } };
}

/**
 * Supporting documents of a validated entry: connected on creation, replacing the previous ones on update.
 * @param {Awaited<ReturnType<typeof parseEntry>>} entry Entry.
 * @param {'connect' | 'set'} mode Creation or update.
 * @returns {object} Relation data.
 */
function documentsData(entry: Awaited<ReturnType<typeof parseEntry>>, mode: 'connect' | 'set') {
  return {
    libraryDocuments: { [mode]: connectIds(entry.libraryDocumentIds) },
    projectResources: { [mode]: connectIds(entry.projectResourceIds) },
  } as { libraryDocuments: { connect: { id: string }[] }; projectResources: { connect: { id: string }[] } };
}

/**
 * Allocation rows of an entry.
 * @param {Awaited<ReturnType<typeof parseEntry>>} entry Entry.
 * @returns {Prisma.TreasuryAllocationCreateWithoutEntryInput[]} Rows.
 */
function allocationsData(entry: Awaited<ReturnType<typeof parseEntry>>): Prisma.TreasuryAllocationCreateWithoutEntryInput[] {
  return entry.allocations.map((allocation) => ({
    amount: toDecimal(allocation.amount),
    ...(allocation.documentId ? { document: { connect: { id: allocation.documentId } } } : {}),
    ...(allocation.importedDocumentId ? { importedDocument: { connect: { id: allocation.importedDocumentId } } } : {}),
  }));
}

/**
 * Creates an entry with the documents it settles.
 * @param {TreasuryEntryInput} input Entry.
 * @returns {Promise<TreasuryEntry>} Entry.
 */
export async function createEntry(input: TreasuryEntryInput): Promise<TreasuryEntry> {
  const entry = await parseEntry(input);
  const created = await prisma.treasuryEntry.create({
    data: {
      ...entryData(entry),
      ...categoriesData(entry, 'connect'),
      ...documentsData(entry, 'connect'),
      allocations: { create: allocationsData(entry) },
      lines: { create: linesData(entry.lines) },
      links: { connect: connectIds(entry.linkedEntryIds) },
    },
  });
  await syncPaymentStatus(entry.allocations.map((allocation) => allocation.documentId));
  return created;
}

/** What is read of a stored entry to change some of its fields: the whole entry, its relations as ids. */
const STORED_ENTRY = {
  categories: ID_ONLY,
  libraryDocuments: ID_ONLY,
  projectResources: ID_ONLY,
  links: ID_ONLY,
  linkedBy: ID_ONLY,
  allocations: { select: { documentId: true, importedDocumentId: true, amount: true } },
  lines: { orderBy: BY_POSITION, include: { categories: ID_ONLY, libraryDocuments: ID_ONLY, projectResources: ID_ONLY, links: ID_ONLY, linkedBy: ID_ONLY, linkedEntries: ID_ONLY } },
  realizations: REALIZED_DAYS,
} as const;

/** A stored entry as `STORED_ENTRY` reads it. */
type StoredEntry = Prisma.TreasuryEntryGetPayload<{ include: typeof STORED_ENTRY }>;

/**
 * A stored entry as its input: the base a change of some fields goes over (its links both ways, its lines kept by
 * their ids).
 * @param {StoredEntry} entry Entry.
 * @returns {TreasuryEntryInput} Input.
 */
function storedEntryInput(entry: StoredEntry): TreasuryEntryInput {
  return {
    accountId: entry.accountId,
    status: entry.status,
    date: formatDay(entry.date),
    valueDate: formatDay(entry.valueDate),
    label: entry.label,
    amount: fromDecimal(entry.amount),
    categoryIds: idsOf(entry.categories),
    contextId: entry.contextId,
    methodId: entry.methodId,
    clientId: entry.clientId,
    counterpartyId: entry.counterpartyId,
    projectId: entry.projectId,
    note: entry.note,
    url: entry.url,
    recurrence: entry.recurrence as TreasuryEntryInput['recurrence'],
    exceptions: entry.exceptions as TreasuryEntryInput['exceptions'],
    allocations: entry.allocations.map((allocation) => ({ documentId: allocation.documentId, importedDocumentId: allocation.importedDocumentId, amount: fromDecimal(allocation.amount) })),
    linkedEntryIds: idsOf([...entry.links, ...entry.linkedBy]),
    libraryDocumentIds: idsOf(entry.libraryDocuments),
    projectResourceIds: idsOf(entry.projectResources),
    lines: entry.lines.map((line) => ({
      id: line.id,
      label: line.label,
      mode: line.mode,
      value: fromDecimal(line.value),
      memberId: line.memberId,
      relationId: line.relationId,
      loan: line.loan,
      date: formatOptionalDay(line.date),
      categoryIds: idsOf(line.categories),
      contextId: line.contextId,
      projectId: line.projectId,
      libraryDocumentIds: idsOf(line.libraryDocuments),
      projectResourceIds: idsOf(line.projectResources),
      linkedLineIds: idsOf([...line.links, ...line.linkedBy]),
      linkedEntryIds: idsOf(line.linkedEntries),
    })),
  };
}

/**
 * Changes some fields of an entry (`undefined`: unchanged; its split is one field, `lines`), checked as the whole entry
 * (`parseEntry`: what the database tells of a field read only when it is given); writes only what the fields given
 * touch: its columns, its supporting documents, its links, the documents it settles (their payment status follows), its
 * lines, its repetition (status, rule, exceptions, first day).
 * @param {string} id Entry id.
 * @param {Partial<TreasuryEntryInput>} changes Fields given.
 * @returns {Promise<TreasuryEntry>} Entry.
 */
export async function updateEntry(id: string, changes: Partial<TreasuryEntryInput>): Promise<TreasuryEntry> {
  const stored = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id }, include: STORED_ENTRY }), 'Mouvement');
  refuseArchived(stored);
  const previous = storedEntryInput(stored);
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<TreasuryEntryInput>;
  const touches: EntryTouches = (...fields) => patchGives(given, fields);
  const entry = await parseEntry({ ...previous, ...given }, id, { ...stored, allocations: previous.allocations }, touches);
  if (touches('linkedEntryIds') && entry.linkedEntryIds.includes(id)) throw fieldError('linkedEntryIds', 'Un mouvement ne peut pas être lié à lui-même.', 'Retirez ce mouvement de ses liens.');
  const repeats = touches('status', 'recurrence', 'exceptions', 'date');
  // Still a repeated forecast: a day an actual entry realizes takes no new exception (the one it had stays).
  const rule = entry.status === 'FORECAST' ? storedRepetition(entry.recurrence, entry.exceptions ?? stored.exceptions) : null;
  const before = storedRepetition(stored.recurrence, stored.exceptions);
  const taken = repeats && rule ? realizedDays(stored).find((day) => exceptionOn(rule, day) && !exceptionOn(before, day)) : undefined;
  if (taken) throw fieldError('exceptions', exceptionTakenRefusal(taken));
  const { recurrence, exceptions, ...columns } = entryData(entry, stored.exceptions);
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.treasuryEntry.update({
      where: { id },
      data: {
        // Without a value date, the execution date (the one given with it).
        ...givenColumns(columns, given),
        ...(repeats && { recurrence, exceptions }),
        // Only an actual entry realizes an occurrence of a forecast.
        ...(touches('status') && entry.status !== 'ACTUAL' && { realizedForecastId: null, realizedDate: null }),
        ...(touches('categoryIds') && categoriesData(entry, 'set')),
        ...(touches('libraryDocumentIds', 'projectResourceIds') && documentsData(entry, 'set')),
        ...(touches('allocations') && { allocations: { deleteMany: {}, create: allocationsData(entry) } }),
        // A link is kept once, from this side.
        ...(touches('linkedEntryIds') && { links: { set: connectIds(entry.linkedEntryIds) }, linkedBy: { set: [] } }),
        // Split, it is linked through its lines only.
        ...(touches('lines') && entry.lines.length > 0 && { linkedByLines: { set: [] } }),
      },
    });
    if (touches('lines')) await saveLines(tx, id, entry.lines);
    // No longer a repeated forecast: the actual entries that realized its occurrences realize nothing.
    if (repeats && stored.realizations.length && !rule) await tx.treasuryEntry.updateMany({ where: { realizedForecastId: id }, data: { realizedForecastId: null, realizedDate: null } });
    return saved;
  });
  if (touches('allocations')) await syncPaymentStatus([...previous.allocations.map((allocation) => allocation.documentId), ...entry.allocations.map((allocation) => allocation.documentId)]);
  return updated;
}

/**
 * Deletes an entry; the documents it settled are due again.
 * @param {string} id Entry id.
 * @returns {Promise<void>}
 */
export async function deleteEntry(id: string): Promise<void> {
  const previous = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id }, include: { allocations: { select: { documentId: true } } } }), 'Mouvement');
  await prisma.treasuryEntry.delete({ where: { id } });
  await syncPaymentStatus(previous.allocations.map((allocation) => allocation.documentId));
}

/** Refusal of realizing an occurrence of a repeated forecast that is not expected. */
export const NOT_EXPECTED = 'Cette occurrence n’est pas attendue.';

/** What realizing an occurrence of a forecast does to the forecast, and the link the actual entry keeps. */
export interface Realization {
  /** A simple forecast is deleted. */
  deleted: boolean;
  /** Forecast and day of the rule the actual entry realizes; none for a simple forecast (deleted). */
  link: { realizedForecastId: string; realizedDate: Date } | null;
}

/**
 * What realizing an occurrence of a forecast does: a simple forecast is deleted; a repeated one stays as it is, its
 * exceptions untouched (a « modifiée » one that day kept), its occurrence realized kept by the actual entry
 * (`realizedForecastId`, `realizedDate`): it takes place (counted in « N fois ») and is no longer expected while the
 * actual entry exists; deleted, the occurrence is expected again as its exceptions give it.
 * @param {string} forecastId Forecast.
 * @param {Recurrence | null} rule Its rule read with its exceptions (none: a simple forecast).
 * @param {string} occurrence Day of the rule realized.
 * @returns {Realization} Realization.
 */
export function realizationOf(forecastId: string, rule: Recurrence | null, occurrence: string): Realization {
  if (!rule) return { deleted: true, link: null };
  return { deleted: false, link: { realizedForecastId: forecastId, realizedDate: parseDay(occurrence) } };
}

/**
 * Turns a forecast (or one occurrence of a repeated forecast) into an actual entry: a simple forecast is removed, an
 * occurrence of a repeated one is realized by the actual entry (`realizationOf`).
 * @param {string} id Forecast entry id.
 * @param {string} occurrence Day of the rule realized (repeated forecasts).
 * @param {object} actual Actual date and amount.
 * @param {string} actual.date Date.
 * @param {number} actual.amount Signed amount.
 * @returns {Promise<TreasuryEntry>} Actual entry.
 */
export async function realizeForecast(id: string, occurrence: string, actual: { date: string; amount: number }): Promise<TreasuryEntry> {
  const forecast = await prisma.treasuryEntry.findUnique({
    where: { id },
    include: {
      categories: ID_ONLY,
      lines: { orderBy: BY_POSITION, include: { categories: ID_ONLY, libraryDocuments: ID_ONLY, projectResources: ID_ONLY } },
      realizations: REALIZED_DAYS,
    },
  });
  if (!forecast || forecast.status !== 'FORECAST') throw notFound('Prévision');
  refuseArchived(forecast);
  const rule = storedRepetition(forecast.recurrence, forecast.exceptions);
  // Only an occurrence still expected is realized (neither « supprimée », « annulée » nor realized already).
  if (rule && !expectedOccurrences(rule, formatDay(forecast.date), occurrence, occurrence, realizedDays(forecast)).length) throw fieldError('occurrence', NOT_EXPECTED);
  const entry = await parseEntry(
    {
      accountId: forecast.accountId,
      status: 'ACTUAL',
      date: actual.date,
      valueDate: null,
      label: forecast.label,
      amount: actual.amount,
      categoryIds: idsOf(forecast.categories),
      contextId: forecast.contextId,
      methodId: forecast.methodId,
      clientId: forecast.clientId,
      counterpartyId: forecast.counterpartyId,
      projectId: forecast.projectId,
      note: forecast.note,
      url: forecast.url,
      recurrence: null,
      allocations: [],
      linkedEntryIds: [],
      libraryDocumentIds: [],
      projectResourceIds: [],
      // The split follows (percentages apply to the actual amount), with the projects and documents of its lines.
      lines: forecast.lines.map((line) => ({
        label: line.label,
        mode: line.mode,
        value: fromDecimal(line.value),
        memberId: line.memberId,
        categoryIds: idsOf(line.categories),
        contextId: line.contextId,
        relationId: line.relationId,
        loan: line.loan,
        projectId: line.projectId,
        libraryDocumentIds: idsOf(line.libraryDocuments),
        projectResourceIds: idsOf(line.projectResources),
        // The links of the forecast stay with it.
      })),
    },
    null,
    // Its own items stay valid, archived or not.
    { ...forecast, allocations: [] },
  );
  const done = realizationOf(id, rule, occurrence);
  return prisma.$transaction(async (tx) => {
    if (done.deleted) await tx.treasuryEntry.delete({ where: { id } });
    return tx.treasuryEntry.create({ data: { ...entryData(entry), ...categoriesData(entry, 'connect'), ...done.link, lines: { create: linesData(entry.lines) } } });
  });
}

/**
 * A stored forecast as `forecastOccurrences` (@ordo/shared) reads it: its first day, amount, rule read with its
 * exceptions, and the days its actual entries realize.
 * @param {{ date: Date, amount: Prisma.Decimal, recurrence: unknown, exceptions: unknown, realizations: readonly { realizedDate: Date | null }[] }} forecast Forecast, with its realizations (`REALIZED_DAYS`).
 * @returns {OccurringForecast} Forecast.
 */
export const occurringForecast = (forecast: {
  date: Date;
  amount: Prisma.Decimal;
  recurrence: unknown;
  exceptions: unknown;
  realizations: readonly { realizedDate: Date | null }[];
}): OccurringForecast => ({
  date: formatDay(forecast.date),
  amount: fromDecimal(forecast.amount),
  rule: storedRepetition(forecast.recurrence, forecast.exceptions),
  realized: realizedDays(forecast),
});

/** Part of an expected movement in a context: a line of a split entry, what its lines leave, or the whole entry. */
export interface ProjectionPart {
  /** Signed, in cents. */
  amount: number;
  /** Context (none: everyday spending). */
  contextId: string | null;
}

/**
 * An amount of an entry by context, as the budgets count it: not split, in its own context; split, each line in its
 * context (a percentage of the amount given), what they leave in none (everyday spending).
 * @param {number} amount Signed amount (euros) of the entry, or of one of its occurrences.
 * @param {string | null} contextId Context of the entry.
 * @param {readonly { mode: TreasuryLineMode, value: number, contextId: string | null }[]} lines Its lines, in order.
 * @returns {ProjectionPart[]} Parts (in cents).
 */
export function entryParts(amount: number, contextId: string | null, lines: readonly { mode: TreasuryLineMode; value: number; contextId: string | null }[]): ProjectionPart[] {
  if (!lines.length) return [{ amount: toCents(amount), contextId }];
  const { amounts, remainder } = splitAmounts(amount, lines);
  return [...lines.map((line, index) => ({ amount: amounts[index], contextId: line.contextId })), ...(remainder ? [{ amount: remainder, contextId: null }] : [])];
}

/** Expected movement of the forecast. */
export interface ProjectionItem {
  /** Expected date (overdue items are expected today). */
  date: string;
  /** Date it was due. */
  dueDate: string;
  label: string;
  /** Payer or payee: client or counterparty of the entry, client of the document. */
  payerName: string | null;
  /** Signed, in cents. */
  amount: number;
  kind: 'FORECAST' | 'ACTUAL' | 'INVOICE' | 'CREDIT_NOTE' | 'IMPORTED' | 'RECURRING_INVOICE';
  overdue: boolean;
  entryId: string | null;
  documentId: string | null;
  importedDocumentId: string | null;
  recurringInvoiceId: string | null;
  /** Day of the rule of an occurrence of a forecast or a recurring invoice (what its exception is written on). */
  occurrenceDate: string | null;
  accountId: string | null;
  /** Its entry or document is archived: it still counts (real money), its row is hidden unless asked. */
  archived: boolean;
  /**
   * Its amount by context, as the budgets count it: an entry not split, in its context; a split one, each line in its
   * context and what they leave in none; a document, in none.
   */
  parts: ProjectionPart[];
}

export interface Projection {
  /** Balance of all open accounts today, in cents. */
  balance: number;
  /** Day by day balance: actual until today, forecast after. */
  series: { date: string; balance: number; forecast: boolean }[];
  items: ProjectionItem[];
}

/**
 * Treasury forecast: actual balance over the past days, then today's balance plus the expected movements
 * (forecast entries and their repetitions, what is due on final invoices and credit notes, imported ones
 * not settled, and the coming recurring invoices), overdue ones expected today.
 * @param {string} today Today.
 * @param {string} from First day of the series (past).
 * @param {string} until Last day of the forecast.
 * @returns {Promise<Projection>} Forecast.
 */
export async function treasuryProjection(today: string, from: string, until: string): Promise<Projection> {
  const accounts = await prisma.treasuryAccount.findMany({ where: { archivedAt: null } });
  const accountIds = accounts.map((account) => account.id);
  const expected = (date: string) => (date < today ? today : date);
  const items: ProjectionItem[] = [];
  const base = { entryId: null, documentId: null, importedDocumentId: null, recurringInvoiceId: null, occurrenceDate: null, accountId: null, archived: false };
  /**
   * An amount expected of a document or a recurring invoice: in no context (everyday spending).
   * @param {number} amount Signed, in cents.
   * @returns {ProjectionPart[]} Parts.
   */
  const everyday = (amount: number): ProjectionPart[] => [{ amount, contextId: null }];

  // Actual entries dated after today, and forecasts.
  const upcoming = await prisma.treasuryEntry.findMany({
    where: { accountId: { in: accountIds }, OR: [{ status: 'FORECAST' }, { status: 'ACTUAL', date: { gt: parseDay(today), lte: parseDay(until) } }] },
    include: {
      client: { select: { name: true } },
      counterparty: { select: { name: true } },
      realizations: REALIZED_DAYS,
      lines: { orderBy: BY_POSITION, select: { mode: true, value: true, contextId: true } },
    },
  });
  for (const entry of upcoming) {
    // A forecast's occurrences still expected (from today; a simple one overdue too); an actual entry on its date.
    const dates = entry.status === 'FORECAST' ? forecastOccurrences(occurringForecast(entry), today, until, true) : [{ date: formatDay(entry.date), amount: fromDecimal(entry.amount) }];
    const lines = entry.lines.map((line) => ({ ...line, value: fromDecimal(line.value) }));
    for (const { date, amount } of dates) {
      items.push({
        parts: entryParts(amount, entry.contextId, lines),
        ...base,
        date: expected(date),
        dueDate: date,
        label: entry.label,
        payerName: entry.client?.name ?? entry.counterparty?.name ?? null,
        amount: toCents(amount),
        kind: entry.status,
        overdue: date < today,
        entryId: entry.id,
        occurrenceDate: entry.status === 'FORECAST' ? date : null,
        accountId: entry.accountId,
        archived: entry.archivedAt !== null,
      });
    }
  }

  /**
   * Item of a document still due: on its due date (else its issue date), late after today, an invoice or a credit note.
   * @param {{ id: string, type: string, number: string | null, issueDate: Date, dueDate: Date | null, archivedAt: Date | null }} document Document.
   * @param {number} balance What remains due.
   * @param {string} clientName Its client.
   * @param {boolean} importedOne Imported (not made in Ordo).
   * @returns {object} Item, its kind and document link aside.
   */
  const dueItem = (
    document: { id: string; type: string; number: string | null; issueDate: Date; dueDate: Date | null; archivedAt: Date | null },
    balance: number,
    clientName: string,
    importedOne: boolean,
  ) => {
    const date = formatDay(document.dueDate ?? document.issueDate);
    const credit = document.type === 'CREDIT_NOTE';
    return {
      ...base,
      date: expected(date),
      dueDate: date,
      label: fitName(`${credit ? 'Avoir' : 'Facture'} ${document.number}${importedOne ? ' (importé)' : ''} — `, clientName),
      amount: (credit ? -1 : 1) * balance,
      overdue: date < today,
      archived: document.archivedAt !== null,
      credit,
    };
  };

  // What is due on final documents.
  const balances = await documentBalances();
  const due = await prisma.accountingDocument.findMany({
    where: { id: { in: [...balances.entries()].filter(([, item]) => item.balance > 0).map(([id]) => id) } },
    select: { id: true, type: true, number: true, issueDate: true, dueDate: true, archivedAt: true, client: { select: { name: true } } },
  });
  for (const document of due) {
    const { credit, ...item } = dueItem(document, balances.get(document.id)?.balance ?? 0, document.client.name, false);
    items.push({ ...item, parts: everyday(item.amount), payerName: document.client.name, kind: credit ? 'CREDIT_NOTE' : 'INVOICE', documentId: document.id });
  }
  const importedDue = await importedBalances();
  const imported = await prisma.importedDocument.findMany({
    where: { id: { in: [...importedDue.entries()].filter(([, item]) => item.balance > 0).map(([id]) => id) } },
    select: { id: true, type: true, number: true, issueDate: true, dueDate: true, archivedAt: true, clientName: true, client: { select: { name: true } } },
  });
  for (const document of imported) {
    const payerName = document.client?.name ?? document.clientName ?? null;
    const { credit: _credit, ...item } = dueItem(document, importedDue.get(document.id)?.balance ?? 0, payerName ?? '', true);
    items.push({ ...item, parts: everyday(item.amount), payerName, kind: 'IMPORTED', importedDocumentId: document.id });
  }

  // Invoices of recurring invoices not issued yet (those to issue of days past too), paid after the same delay as their model.
  const recurring = await prisma.recurringInvoice.findMany({
    where: { active: true, archivedAt: null, nextDate: { not: null } },
    include: { template: { include: { client: { select: { name: true } } } } },
  });
  for (const schedule of recurring) {
    const rule = storedRepetition(schedule.recurrence, schedule.exceptions);
    if (!rule || !schedule.nextDate) continue;
    const delay = schedule.template.dueDate ? daysBetween(formatDay(schedule.template.issueDate), formatDay(schedule.template.dueDate)) : 0;
    // An issue « annulée » issues nothing; one « modifiée » is issued on its other day.
    for (const { date: occurrenceDate, paidOn } of recurringPayments(rule, formatDay(schedule.startDate), formatDay(schedule.nextDate), until, delay)) {
      items.push({
        ...base,
        date: expected(paidOn),
        dueDate: paidOn,
        label: clipText(`${schedule.label} — ${schedule.template.client.name}`),
        payerName: schedule.template.client.name,
        amount: decimalCents(schedule.template.totalGross),
        parts: everyday(decimalCents(schedule.template.totalGross)),
        kind: 'RECURRING_INVOICE',
        overdue: false,
        recurringInvoiceId: schedule.id,
        occurrenceDate,
      });
    }
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  // Past: actual balance day by day.
  const balance = sumOf(await accountBalances(accounts, today), (value) => value);
  const start = from < today ? from : today;
  const opening = sumOf(await accountBalances(accounts, addDays(start, -1)), (value) => value);
  const past = await prisma.treasuryEntry.findMany({
    where: { accountId: { in: accountIds }, status: 'ACTUAL', date: { gte: parseDay(start), lte: parseDay(today) } },
    select: { date: true, amount: true, accountId: true },
  });
  const openingDates = new Map(accounts.map((account) => [account.id, formatDay(account.openingDate)]));
  const pastByDay = new Map<string, number>();
  for (const entry of past) {
    const day = formatDay(entry.date);
    // Before its opening date, an account is not counted.
    if (day < (openingDates.get(entry.accountId) ?? '')) continue;
    pastByDay.set(day, (pastByDay.get(day) ?? 0) + decimalCents(entry.amount));
  }
  // An account opened during the period adds its opening balance that day.
  for (const account of accounts) {
    const day = formatDay(account.openingDate);
    if (day >= start && day <= today) pastByDay.set(day, (pastByDay.get(day) ?? 0) + decimalCents(account.openingBalance));
  }
  const series: Projection['series'] = [];
  let running = opening;
  // A period over before today has no forecast.
  const lastPast = until < today ? until : today;
  for (let day = start; day <= lastPast; day = addDays(day, 1)) {
    running += pastByDay.get(day) ?? 0;
    series.push({ date: day, balance: running, forecast: false });
  }
  const futureByDay = new Map<string, number>();
  for (const item of items) futureByDay.set(item.date, (futureByDay.get(item.date) ?? 0) + item.amount);
  if (until < today) return { balance, series, items };
  running = balance;
  // Overdue items (expected today) start the forecast.
  running += futureByDay.get(today) ?? 0;
  series.push({ date: today, balance: running, forecast: true });
  for (let day = addDays(today, 1); day <= until; day = addDays(day, 1)) {
    running += futureByDay.get(day) ?? 0;
    series.push({ date: day, balance: running, forecast: true });
  }
  return { balance, series, items };
}
