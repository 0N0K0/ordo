import { deletingFilterValues } from '../workspaces/saved-filters';
import {
  addDays,
  clipText,
  daysBetween,
  fitName,
  formatDay,
  formatOptionalDay,
  POINTED_DRAFT_MESSAGE,
  isInvoiceLate,
  payableOn,
  exceptionKey,
  exceptionOn,
  exceptionTakenRefusal,
  ruleExceptions,
  splitExceeds,
  AMOUNT_NOT_ZERO,
  expectedOccurrences,
  forecastOccurrences,
  parseDay,
  parseOptionalDay,
  fromCents,
  changedAmountOn,
  lineCents,
  splitParts,
  pendingParts,
  type PendingParts,
  toCents,
  type TreasuryLineMode,
  sumOf,
  type TreasuryAccountInput,
  treasuryAccountSchema,
  type TreasuryEntryInput,
  type TreasuryEntryLineInput,
  treasuryEntrySchema,
  type Recurrence,
  storedRepetition,
  monthFromIndex,
  monthIndex,
  debitMonthBefore,
  monthOfDate,
  monthOfDay,
  movesAccount,
  occurrenceDebitMonth,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { usableCategoryIds } from '../categories/usable';
import { lockEntries, lockEntryOfLine } from './treasury-locks';
import type { SettingsListRows } from '../core/settings-lists';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { Prisma, type TreasuryAccount, type TreasuryEntry } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { documentBalances, dueDays, importedBalances, syncPaymentStatus } from '../accounting/document-tracking';
import { recurringPayments } from '../accounting/recurring-invoices';
import { assertMethodFor } from './treasury-settings';
import { allChecked, assertAllExist, assertExists, deleteOrNotFound } from '../core/lookup';
import { activeIds, assertNotArchived, findActive, refuseArchived, archivedRows, type ArchiveWrites } from '../core/archive';
import { draftedRows, type DraftWrites, NOT_DRAFT } from '../core/drafts';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { CATEGORY_ID, changedLinkRows, linkedIds, categoryIdsOf, connectIds, idsChanged, idsOf, linkRows, orderedPair, relinkRows } from '../core/relations';
import { LINKED_DOCUMENTS_SELECT, linkedDocumentIds } from '../projects/linked-documents';
import { ENTRY_LINKS, LINE_LINKS, lineEntryIds, linkedBothWays, linkingLineIds } from './treasury-links';
import { assertContextsActive } from './treasury-contexts';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { repetitionData } from '../core/repetition';
import { unpointedBy, type PointedLineDay, type StoredPointing, type Unpointed } from './treasury-unpointed';
import { forecastLineSource, relativePercent, realizedColumns, realizedSource, realizeIntoSplit, storedLineFields, WRONG_SETTLEMENT_WAY, type Realized, type SourceLine } from './treasury-moves';
import { PERSON_WORDS } from '../people/members';
import { forecastLine, occurringForecast, REALIZATIONS, realizedDays } from './treasury-occurrences';
import { ACCOUNT_OF_CARD, cardDebitLabel, cardDebits, cardOfMovement, METHOD_OF_CARD } from './treasury-cards';

/**
 * Opening days of accounts, by account: from them on, their movements and the debits of their cards count.
 * @param {readonly TreasuryAccount[]} accounts Accounts.
 * @returns {Map<string, string>} Opening days (YYYY-MM-DD).
 */
const openingDays = (accounts: readonly TreasuryAccount[]): Map<string, string> => new Map(accounts.map((account) => [account.id, formatDay(account.openingDate)]));

/**
 * Balance of an account at the end of a day: opening balance plus its actual entries since the opening date (but those
 * on a card) and the debits of its cards ticked « prélèvement effectué » since then.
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
        // A movement on a card: its card's debit counts instead.
        where: { status: 'ACTUAL', cardId: null, OR: opened.map((account) => ({ accountId: account.id, date: { gte: account.openingDate, lte: parseDay(date) } })) },
        _sum: { amount: true },
      })
    : [];
  const sumOfAccount = new Map(sums.map((sum) => [sum.accountId, sum._sum.amount]));
  // The debits of the cards ticked « prélèvement effectué » by that day, from the opening of their account.
  const debits = opened.length ? await cardDebits({ accountIds: opened.map((account) => account.id), toMonth: monthOfDay(date), done: { to: date } }) : [];
  const openingOf = openingDays(opened);
  const debitOf = new Map<string, number>();
  for (const debit of debits) if (debit.date >= (openingOf.get(debit.accountId) ?? '')) debitOf.set(debit.accountId, (debitOf.get(debit.accountId) ?? 0) + debit.amount);
  return accounts.map((account) =>
    date < formatDay(account.openingDate) ? 0 : decimalCents(account.openingBalance) + decimalCents(sumOfAccount.get(account.id) ?? null) + (debitOf.get(account.id) ?? 0),
  );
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
 * Deletes an account without entries nor cards and that no document has as account of collection (such an account is
 * archived instead).
 * @param {string} id Account id.
 * @returns {Promise<void>}
 */
export async function deleteAccount(id: string): Promise<void> {
  if (await prisma.treasuryEntry.count({ where: { accountId: id } })) throw clientError('BAD_USER_INPUT', 'Ce compte a des mouvements : archivez-le plutôt.');
  if (await prisma.treasuryCard.count({ where: { accountId: id } })) throw clientError('BAD_USER_INPUT', 'Ce compte a des cartes : archivez-le plutôt.');
  const collected = (await prisma.accountingDocument.count({ where: { collectionAccountId: id } })) + (await prisma.importedDocument.count({ where: { collectionAccountId: id } }));
  if (collected) throw clientError('BAD_USER_INPUT', 'Des documents ont ce compte d’encaissement : archivez-le plutôt.');
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.treasuryAccount.deleteMany({ where: { id } }), 'Compte'));
}

/** Refusal of a line linked to its own entry as a whole. */
export const OWN_ENTRY_LINK = 'Une ligne ne se lie pas à son propre mouvement : liez l’une de ses lignes.';

type ParsedLine = ReturnType<typeof treasuryEntrySchema.parse>['lines'][number];

/** Whether a change gives one of some fields of an entry: what a save checks and writes again only then. */
type EntryTouches = (...fields: (keyof TreasuryEntryInput)[]) => boolean;

/** A whole entry given (a new one): every field checked. */
const EVERY_FIELD: EntryTouches = () => true;

/** What a line of an entry points to, as it was before a change: its documents and links when read. */
interface StoredLineRefs {
  memberId: string | null;
  categories: readonly { categoryId: string }[];
  contextId: string | null;
  relationId: string | null;
  projectId: string | null;
  counterpartyId: string | null;
  libraryDocuments?: readonly { id: string }[];
  projectResources?: readonly { resourceId: string }[];
}

/** Settings items, relations and documents an entry points to, as they were before a change. */
interface EntryRefs {
  accountId: string;
  /** Card it is on (none: its account itself). Optional. */
  cardId?: string | null;
  categories: readonly { categoryId: string }[];
  contextId: string | null;
  methodId: string | null;
  counterpartyId: string | null;
  projectId: string | null;
  clientId: string | null;
  lines: (StoredLineRefs & { id: string })[];
  allocations: { documentId: string | null; importedDocumentId: string | null }[];
  /** Its supporting documents, when read (what its lines may hold already). Optional. */
  libraryDocuments?: readonly { id: string }[];
  projectResources?: readonly { resourceId: string }[];
}

/**
 * Categories an entry or its lines had before a change: they stay valid anywhere in the entry, archived or not.
 * @param {EntryRefs | null} previous What it pointed to, null for a new entry.
 * @returns {string[]} Category ids.
 */
const keptCategories = (previous: EntryRefs | null): string[] => [...categoryIdsOf(previous?.categories ?? []), ...(previous?.lines ?? []).flatMap((line) => categoryIdsOf(line.categories))];

/**
 * Contexts an entry or its lines had before a change: they stay valid anywhere in the entry, archived or not.
 * @param {EntryRefs | null} previous What it pointed to, null for a new entry.
 * @returns {(string | null)[]} Context ids.
 */
const keptContexts = (previous: EntryRefs | null): (string | null)[] => [previous?.contextId ?? null, ...(previous?.lines ?? []).map((line) => line.contextId)];

/**
 * Values the lines of an entry may hold that it (or the forecast it realizes) already holds, by field of a line: they
 * exist (rows point to them) and stay valid, archived or not, anywhere in the entry; a save never reads them again.
 * @param {EntryRefs | null} previous What it pointed to before the change, null for a new entry.
 * @returns {Record<HeldLineField, ReadonlySet<string | null | undefined>>} Values held, by field.
 */
function heldLineValues(previous: EntryRefs | null): Record<HeldLineField, ReadonlySet<string | null | undefined>> {
  const lines = previous?.lines ?? [];
  /**
   * Ids of the documents of the library read (`LINKED_DOCUMENTS_SELECT`), none when not read.
   * @param {readonly { id: string }[] | undefined} rows Rows.
   * @returns {string[]} Ids.
   */
  const ids = (rows: readonly { id: string }[] | undefined) => idsOf(rows ?? []);
  return {
    memberId: new Set(lines.map((line) => line.memberId)),
    contextId: new Set(keptContexts(previous)),
    relationId: new Set(lines.map((line) => line.relationId)),
    projectId: new Set([previous?.projectId, ...lines.map((line) => line.projectId)]),
    counterpartyId: new Set([previous?.counterpartyId, ...lines.map((line) => line.counterpartyId)]),
    categoryIds: new Set(keptCategories(previous)),
    libraryDocumentIds: new Set([...ids(previous?.libraryDocuments), ...lines.flatMap((line) => ids(line.libraryDocuments))]),
    projectResourceIds: new Set([...linkedIds(previous?.projectResources, 'resourceId'), ...lines.flatMap((line) => linkedIds(line.projectResources, 'resourceId'))]),
    // Its own lines only (locked with it): a line of another entry may be deleted meanwhile, read again.
    linkedLineIds: new Set(lines.map((line) => line.id)),
    // A line links other entries only: each may be deleted meanwhile, read again.
    linkedEntryIds: new Set(),
  };
}

/** Fields of a line pointing to other rows: what a save checks, its new values only. */
type HeldLineField = 'memberId' | 'contextId' | 'relationId' | 'projectId' | 'counterpartyId' | 'categoryIds' | 'libraryDocumentIds' | 'projectResourceIds' | 'linkedLineIds' | 'linkedEntryIds';

/**
 * Checks the lines of a split entry: the lines kept are of the entry, a line links other lines (of its entry too) and
 * other entries (a split one: what its lines leave); their new values only (those the entry, or the forecast it
 * realizes, does not hold yet: `heldLineValues`) are read, each once, all at once (`allChecked`): members, contexts,
 * relations, projects, counterparties, categories, documents and links exist, the contexts, relations, projects,
 * counterparties and categories newly given are not archived (the error under the field of the first line giving it).
 * @param {readonly ParsedLine[]} lines Lines.
 * @param {string | null} entryId Entry changed (none: a new one).
 * @param {EntryRefs | null} previous What the entry (or the forecast it realizes) pointed to: for a change, the entry itself. Null for a new entry.
 * @returns {Promise<void>}
 */
async function assertLines(lines: readonly ParsedLine[], entryId: string | null, previous: EntryRefs | null): Promise<void> {
  // Lines kept are lines of this entry.
  const own = new Set(entryId ? (previous?.lines ?? []).map((line) => line.id) : []);
  if (lines.some((line) => line.id && !own.has(line.id))) throw notFound('Ligne');
  if (lines.some((line) => line.id && line.linkedLineIds.includes(line.id))) throw clientError('BAD_USER_INPUT', 'Une ligne ne se lie pas à elle-même.');
  if (entryId && lines.some((line) => line.linkedEntryIds.includes(entryId))) throw clientError('BAD_USER_INPUT', OWN_ENTRY_LINK);
  const held = heldLineValues(previous);
  const seen = new Map<HeldLineField, Set<string>>();
  /**
   * New values of a field of a line: neither held by the entry nor given by a line before it.
   * @param {HeldLineField} field Field.
   * @param {readonly (string | null | undefined)[]} values Values of the line.
   * @returns {string[]} Values to read.
   */
  const fresh = (field: HeldLineField, values: readonly (string | null | undefined)[]): string[] => {
    const read = seen.get(field) ?? new Set<string>();
    seen.set(field, read);
    const ids = [...new Set(values)].filter((id): id is string => Boolean(id) && !held[field].has(id) && !read.has(id as string));
    ids.forEach((id) => read.add(id));
    return ids;
  };
  // The values of each line whose refusal goes under its field, then those of all lines.
  const byLine = lines.flatMap((line, index) => {
    const field = (name: string) => `lines.${index}.${name}`;
    return [
      assertContextsActive(fresh('contextId', [line.contextId]), { field: field('contextId') }),
      activeIds(prisma.treasuryRelation, fresh('relationId', [line.relationId]), 'Relation', { field: field('relationId') }),
      activeIds(prisma.project, fresh('projectId', [line.projectId]), 'Projet', { field: field('projectId') }),
      activeIds(prisma.treasuryCounterparty, fresh('counterpartyId', [line.counterpartyId]), 'Tiers', { field: field('counterpartyId') }),
      usableCategoryIds('TREASURY', fresh('categoryIds', line.categoryIds), { field: field('categoryIds') }),
    ];
  });
  /**
   * New values of a field over all the lines.
   * @param {HeldLineField} field Field.
   * @returns {string[]} Values to read.
   */
  const allFresh = (field: 'memberId' | 'libraryDocumentIds' | 'projectResourceIds' | 'linkedLineIds' | 'linkedEntryIds') =>
    fresh(
      field,
      lines.flatMap((line) => (field === 'memberId' ? [line.memberId] : line[field])),
    );
  await allChecked<unknown>([
    assertAllExist(prisma.contributor, allFresh('memberId'), PERSON_WORDS.member),
    ...byLine,
    assertAllExist(prisma.libraryDocument, allFresh('libraryDocumentIds'), 'Document'),
    assertAllExist(prisma.projectResource, allFresh('projectResourceIds'), 'Document du projet'),
    // Linked lines exist (of this entry too, but the line itself); linked entries are others (a split one: what its lines leave).
    assertAllExist(prisma.treasuryEntryLine, allFresh('linkedLineIds'), 'Ligne liée'),
    assertAllExist(prisma.treasuryEntry, allFresh('linkedEntryIds'), 'Mouvement lié'),
  ]);
}

/**
 * Refuses an archived account, payment method, counterparty, project, client or settled document newly given to an
 * entry; those it had already stay valid. Its categories and context: `parseEntry`; its lines: `assertLines`.
 * @param {ReturnType<typeof treasuryEntrySchema.parse>} entry Validated entry.
 * @param {EntryRefs | null} previous What it pointed to before the change, null for a new entry.
 * @returns {Promise<void>}
 */
async function assertNoNewArchived(entry: ReturnType<typeof treasuryEntrySchema.parse>, previous: EntryRefs | null): Promise<void> {
  const lines = previous?.lines ?? [];
  const allocations = previous?.allocations ?? [];
  await assertNotArchived('TREASURY_ACCOUNT', entry.accountId, { keep: previous?.accountId, field: 'accountId' });
  // The categories of the entry: checked with their existence (`parseEntry`).
  await assertNotArchived('TREASURY_PAYMENT_METHOD', entry.methodId, { keep: previous?.methodId, field: 'methodId' });
  const counterparties = [previous?.counterpartyId, ...lines.map((item) => item.counterpartyId)];
  await assertNotArchived('TREASURY_COUNTERPARTY', entry.counterpartyId, { keep: counterparties, field: 'counterpartyId' });
  const projects = [previous?.projectId, ...lines.map((item) => item.projectId)];
  await assertNotArchived('project', entry.projectId, { keep: projects, field: 'projectId' });
  await assertNotArchived('client', entry.clientId, { keep: previous?.clientId, field: 'clientId' });
  // Settling an archived document changes it: refused (an allocation it had stays).
  for (const [index, allocation] of entry.allocations.entries()) {
    await assertNotArchived('ACCOUNTING_DOCUMENT', allocation.documentId, { keep: allocations.map((item) => item.documentId), field: `allocations.${index}` });
    await assertNotArchived('IMPORTED_DOCUMENT', allocation.importedDocumentId, { keep: allocations.map((item) => item.importedDocumentId), field: `allocations.${index}` });
  }
}

/** Columns of a line, as given (validated) or as stored (`storedLineFields`). */
type LineColumns = Pick<ParsedLine, 'label' | 'mode' | 'value' | 'memberId' | 'relationId' | 'loan' | 'date' | 'contextId' | 'projectId' | 'counterpartyId' | 'url'>;

/**
 * Fields of a line row (relations apart; the occurrence of a forecast it realizes is never given: kept as it is).
 * @param {LineColumns} line Validated line.
 * @param {number} position Position in the entry.
 * @returns {object} Fields.
 */
function lineFields(line: LineColumns, position: number) {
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
    counterpartyId: line.counterpartyId ?? null,
    url: line.url ?? null,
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
    categories: mode === 'set' ? relinkRows('categoryId', line.categoryIds) : linkRows('categoryId', line.categoryIds),
    libraryDocuments: { [mode]: connectIds(line.libraryDocumentIds) },
    projectResources: mode === 'set' ? relinkRows('resourceId', line.projectResourceIds) : linkRows('resourceId', line.projectResourceIds),
    links: mode === 'set' ? relinkRows('toId', line.linkedLineIds) : linkRows('toId', line.linkedLineIds),
    linkedEntries: mode === 'set' ? relinkRows('entryId', line.linkedEntryIds) : linkRows('entryId', line.linkedEntryIds),
    ...(mode === 'set' ? { linkedBy: { deleteMany: {} } } : {}),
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

/** A line of an entry as `STORED_ENTRY` reads it. */
type StoredEntryLine = StoredEntry['lines'][number];

/** How the links of a line between lines of its entry are written. */
interface OwnLinks {
  /** Lines of the entry whose links to each other are written apart, once all its lines are saved (`saveLines`). */
  own: ReadonlySet<string>;
  /** Lines of the entry removed by the save: their links go with them. */
  removed: ReadonlySet<string>;
}

/** A save of one line alone: all its links written from it. */
const ONE_LINE: OwnLinks = { own: new Set(), removed: new Set() };

/**
 * Whether two values of a column of a line are the same (a day, a decimal, or another value).
 * @param {unknown} a One value.
 * @param {unknown} b The other one.
 * @returns {boolean} Same.
 */
function sameColumn(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (a instanceof Prisma.Decimal || b instanceof Prisma.Decimal) return a instanceof Prisma.Decimal && b instanceof Prisma.Decimal && a.equals(b);
  return a === b;
}

/**
 * What a save of a line kept writes: its columns and relations that differ from those stored, nothing else (its
 * pointing and the occurrence of a forecast it realizes kept). Its links to other lines: only what changes, a link
 * added connected from it unless stored already either way (a link is one row, never both A → B and B → A), a link
 * removed disconnected each way it is stored (both, for old data stored both ways); those to lines of its entry written apart (`own`, `saveLines`).
 * @param {ParsedLine} line Line, validated.
 * @param {number} position Its rank.
 * @param {StoredEntryLine} stored The line as stored.
 * @param {OwnLinks} links How its links between lines of its entry are written.
 * @returns {Prisma.TreasuryEntryLineUpdateInput} What is written (empty: nothing).
 */
function lineChanges(line: ParsedLine, position: number, stored: StoredEntryLine, { own, removed }: OwnLinks): Prisma.TreasuryEntryLineUpdateInput {
  const next = lineFields(line, position);
  const before = lineFields(storedLineFields(stored), stored.position);
  // A column left undefined is left as stored.
  const columns = Object.fromEntries(Object.entries(next).filter(([field, value]) => value !== undefined && !sameColumn(value, before[field as keyof typeof before])));
  const set = (ids: readonly string[]) => ({ set: connectIds(ids) });
  // Links to other lines, those written apart left out: what is added, and what is removed each way it is stored.
  const apart = (id: string) => removed.has(id) || own.has(id);
  const wanted = new Set(line.linkedLineIds.filter((id) => !apart(id)));
  const out = stored.links.map((link) => link.toId).filter((id) => !apart(id));
  const into = stored.linkedBy.map((link) => link.fromId).filter((id) => !apart(id));
  const added = [...wanted].filter((id) => !out.includes(id) && !into.includes(id));
  const unlinkedOut = out.filter((id) => !wanted.has(id));
  const unlinkedInto = into.filter((id) => !wanted.has(id));
  return {
    ...columns,
    ...(idsChanged(categoryIdsOf(stored.categories), line.categoryIds) && { categories: relinkRows('categoryId', line.categoryIds) }),
    ...(idsChanged(idsOf(stored.libraryDocuments), line.libraryDocumentIds) && { libraryDocuments: set(line.libraryDocumentIds) }),
    ...(idsChanged(linkedIds(stored.projectResources, 'resourceId'), line.projectResourceIds) && { projectResources: relinkRows('resourceId', line.projectResourceIds) }),
    ...(idsChanged(lineEntryIds(stored), line.linkedEntryIds) && { linkedEntries: relinkRows('entryId', line.linkedEntryIds) }),
    ...((added.length || unlinkedOut.length) && { links: changedLinkRows('toId', added, unlinkedOut) }),
    ...(unlinkedInto.length && { linkedBy: changedLinkRows('fromId', [], unlinkedInto) }),
  };
}

/**
 * Saves the lines of an entry in place: of the lines kept, only what differs from the stored line is written
 * (`lineChanges`; a line unchanged, nothing), the others are deleted, new ones created. Links between its own lines
 * (either side may give them) are written once all its lines are saved, by what changes: a pair given by neither side
 * any more disconnected each way it is stored (both, for old data stored both ways), a pair given and not stored either way connected once (`orderedPair`).
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} entryId Entry.
 * @param {ParsedLine[]} lines Validated lines.
 * @param {readonly StoredEntryLine[]} stored Its lines as stored.
 * @returns {Promise<void>}
 */
async function saveLines(tx: Prisma.TransactionClient, entryId: string, lines: readonly ParsedLine[], stored: readonly StoredEntryLine[]): Promise<void> {
  const own = new Set(lines.map((line) => line.id).filter((id): id is string => Boolean(id)));
  // Its lines removed: the links its other lines had to them go with them.
  const removed = new Set(stored.filter((line) => !own.has(line.id)).map((line) => line.id));
  if (removed.size) await tx.treasuryEntryLine.deleteMany({ where: { entryId, id: { in: [...removed] } } });
  const storedById = new Map(stored.map((line) => [line.id, line]));
  const wanted = new Map<string, [string, string]>();
  for (const [position, line] of lines.entries()) {
    const before = line.id ? storedById.get(line.id) : undefined;
    let id: string;
    if (before) {
      const data = lineChanges(line, position, before, { own, removed });
      if (Object.keys(data).length) await tx.treasuryEntryLine.update({ where: { id: before.id }, data, select: { id: true } });
      id = before.id;
    } else {
      // Links to lines of other entries now; those to its own lines below.
      const created = { ...line, linkedLineIds: line.linkedLineIds.filter((other) => !removed.has(other) && !own.has(other)) };
      id = (await tx.treasuryEntryLine.create({ data: { entryId, ...lineFields(created, position), ...lineRelations(created, 'connect') }, select: { id: true } })).id;
    }
    for (const other of line.linkedLineIds.filter((linked) => own.has(linked) && linked !== id)) {
      const pair = orderedPair(id, other);
      wanted.set(pair.join(' '), pair);
    }
  }
  // Links between its kept lines as stored, each in the way it is stored (both ways for old data: A → B and B → A).
  const standing = stored.flatMap((line) => (removed.has(line.id) ? [] : line.links.map((link) => link.toId).filter((to) => own.has(to)).map((to) => ({ key: orderedPair(line.id, to).join(' '), from: line.id, to }))));
  // A pair no longer given: every way it is stored disconnected.
  for (const { key, from, to } of standing) if (!wanted.has(key)) await tx.treasuryEntryLine.update({ where: { id: from }, data: { links: changedLinkRows('toId', [], [to]) } });
  const stands = new Set(standing.map((link) => link.key));
  for (const [key, [from, to]] of wanted) if (!stands.has(key)) await tx.treasuryEntryLine.update({ where: { id: from }, data: { links: linkRows('toId', [to]) } });
}

/** An entry as stored, before a change: what the other amounts of its occurrences « modifiées » are compared with. */
export interface StoredSplit {
  /** Signed amount. */
  amount: number;
  /** Repetition of a forecast as stored, and its exceptions (none: not a repeated forecast). */
  recurrence: unknown;
  exceptions: unknown;
}

/** Refusal of the other amount of an occurrence « modifiée » of the other sign than its forecast. */
export const EXCEPTION_AMOUNT_WAY = 'L’autre montant suit le sens de la prévision.';

/**
 * Key of an exception of a forecast with its other amount: the same exception with another amount is another key.
 * @param {{ date: string, to?: string | null, amount?: number | null }} exception Exception.
 * @returns {string} Key.
 */
const exceptionAmountKey = (exception: { date: string; to?: string | null; amount?: number | null }): string => `${exceptionKey(exception)} ${exception.amount ?? ''}`;

/**
 * Exceptions « modifiées » of a repeated forecast with another amount (none: not a repeated forecast).
 * @param {{ status: string, recurrence: unknown, exceptions: unknown }} forecast Entry, its repetition and exceptions (as given, or as stored).
 * @returns {RuleException[]} Exceptions with an amount.
 */
const amountExceptions = (forecast: { status: string; recurrence: unknown; exceptions: unknown }) =>
  forecast.status === 'FORECAST' && forecast.recurrence
    ? ruleExceptions(storedRepetition(forecast.recurrence, forecast.exceptions)).filter((exception) => exception.kind === 'MOVED' && typeof exception.amount === 'number')
    : [];

/**
 * Checks the other amounts of the occurrences « modifiées » of a repeated forecast, those new or of another amount
 * (all of them when its direction changes): never 0 (`AMOUNT_NOT_ZERO`), of the sign of the forecast
 * (`EXCEPTION_AMOUNT_WAY`).
 * @param {ReturnType<typeof treasuryEntrySchema.parse>} entry Entry, validated by its schema.
 * @param {StoredSplit | null} before The entry as stored. None: a new entry.
 * @returns {void}
 */
function assertExceptionAmounts(entry: ReturnType<typeof treasuryEntrySchema.parse>, before: StoredSplit | null): void {
  const stored = new Set(before ? amountExceptions({ status: 'FORECAST', recurrence: before.recurrence, exceptions: before.exceptions }).map(exceptionAmountKey) : []);
  const turned = before !== null && Math.sign(before.amount) !== Math.sign(entry.amount);
  const changed = amountExceptions({ ...entry, exceptions: entry.exceptions ?? before?.exceptions }).filter((exception) => !stored.has(exceptionAmountKey(exception)));
  if (changed.some((exception) => exception.amount === 0)) throw fieldError('exceptions', AMOUNT_NOT_ZERO);
  const checked = turned ? amountExceptions({ ...entry, exceptions: entry.exceptions ?? before?.exceptions }) : changed;
  if (checked.some((exception) => Math.sign(exception.amount as number) !== Math.sign(entry.amount))) throw fieldError('exceptions', EXCEPTION_AMOUNT_WAY);
}

/**
 * Validates an entry and the account, project and documents it points to. Money in settles invoices,
 * money out refunds credit notes. Archived items newly given are refused (see `assertNoNewArchived`). The entry is
 * always checked as a whole by its schema; what is read of the database to check a field is read only when the change
 * gives that field (or the amount, whose sign the payment method and the documents settled follow). Its split may go
 * past its amount: never refused (shown as what goes past it). The other amounts of its occurrences « modifiées »
 * new or changed are checked against `before` (`assertExceptionAmounts`).
 * @param {TreasuryEntryInput} input Entry.
 * @param {string | null} [id] Entry changed. Optional. Default = a new entry.
 * @param {EntryRefs | null} [previous] What the entry (or the forecast it realizes) pointed to. Optional. Default = nothing.
 * @param {EntryTouches} [touches] Fields the change gives. Optional. Default = every field (a new entry).
 * @param {StoredSplit | null} [before] The entry as stored (a change). Optional. Default = none (a new entry).
 * @returns {Promise<ReturnType<typeof treasuryEntrySchema.parse>>} Entry.
 */
async function parseEntry(input: TreasuryEntryInput, id: string | null = null, previous: EntryRefs | null = null, touches: EntryTouches = EVERY_FIELD, before: StoredSplit | null = null) {
  const entry = parseInput(treasuryEntrySchema, input);
  if (entry.cardId && touches('cardId', 'accountId', 'methodId')) {
    // On a card: its account and payment method are the card's; another one given is refused.
    const card = await cardOfMovement(entry.cardId, previous?.cardId);
    if (touches('accountId') && entry.accountId !== card.accountId) throw fieldError('accountId', ACCOUNT_OF_CARD);
    if (touches('methodId') && entry.methodId && entry.methodId !== card.methodId) throw fieldError('methodId', METHOD_OF_CARD);
    entry.accountId = card.accountId;
    entry.methodId = card.methodId;
  }
  await assertNoNewArchived(entry, previous);
  if (touches('accountId')) await assertExists(prisma.treasuryAccount, entry.accountId, 'Compte');
  if (touches('projectId')) await assertExists(prisma.project, entry.projectId, 'Projet');
  if (touches('clientId')) await assertExists(prisma.client, entry.clientId, 'Client');
  if (touches('counterpartyId')) await assertExists(prisma.treasuryCounterparty, entry.counterpartyId, 'Tiers');
  const incoming = entry.amount > 0;
  if (touches('categoryIds')) {
    await usableCategoryIds('TREASURY', entry.categoryIds, { keep: keptCategories(previous), field: 'categoryIds', missingField: 'categoryIds' });
  }
  // A context of this workspace (« Contexte » introuvable), not newly archived.
  if (touches('contextId')) await assertContextsActive([entry.contextId], { keep: keptContexts(previous), field: 'contextId' });
  if (touches('methodId', 'amount', 'cardId')) await assertMethodFor(entry.methodId, incoming);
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
  if (touches('linkedLineIds')) {
    const lineIds = [...new Set(entry.linkedLineIds ?? [])];
    await assertAllExist(prisma.treasuryEntryLine, lineIds, 'Ligne liée', { field: 'linkedLineIds' });
    // A line of the entry itself is never linked to it (as its line side refuses it).
    if (id && lineIds.length && (await prisma.treasuryEntryLine.count({ where: { id: { in: lineIds }, entryId: id } }))) throw fieldError('linkedLineIds', OWN_ENTRY_LINK);
  }
  if (touches('lines')) await assertLines(entry.lines, id, previous);
  assertExceptionAmounts(entry, before);
  for (const allocation of touches('allocations', 'amount') ? entry.allocations : []) {
    const document = allocation.documentId
      ? await prisma.accountingDocument.findUnique({ where: { id: allocation.documentId }, select: { type: true, status: true } })
      : await prisma.importedDocument.findUnique({ where: { id: allocation.importedDocumentId ?? '' }, select: { type: true } });
    if (!document || document.type === 'QUOTE' || ('status' in document && document.status !== 'FINAL')) throw notFound('Document');
    if ((document.type === 'CREDIT_NOTE') === incoming) throw fieldError('allocations', WRONG_SETTLEMENT_WAY);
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
    cardId: entry.cardId,
    debitMonth: parseOptionalDay(entry.debitMonth && `${entry.debitMonth}-01`),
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
  return { categories: mode === 'set' ? relinkRows('categoryId', entry.categoryIds) : linkRows('categoryId', entry.categoryIds) };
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
    projectResources: mode === 'set' ? relinkRows('resourceId', entry.projectResourceIds) : linkRows('resourceId', entry.projectResourceIds),
  } as { libraryDocuments: { connect: { id: string }[] }; projectResources: ReturnType<typeof linkRows<'resourceId'>> | ReturnType<typeof relinkRows<'resourceId'>> };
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
 * Creates an entry with the documents it settles, active or a draft (a forecast only: `FORECAST_DRAFT_MESSAGE`).
 * @param {TreasuryEntryInput} input Entry.
 * @param {boolean} [draft] Created as a draft. Optional. Default = active.
 * @returns {Promise<TreasuryEntry>} Entry.
 */
export async function createEntry(input: TreasuryEntryInput, draft = false): Promise<TreasuryEntry> {
  const entry = await parseEntry(input);
  if (draft) refuseActualDraft(entry.status, 'status');
  const created = await prisma.treasuryEntry.create({
    data: {
      ...entryData(entry),
      draft,
      ...categoriesData(entry, 'connect'),
      ...documentsData(entry, 'connect'),
      allocations: { create: allocationsData(entry) },
      lines: { create: linesData(entry.lines) },
      links: linkRows('toId', entry.linkedEntryIds),
      linkedByLines: linkRows('lineId', entry.linkedLineIds ?? []),
    },
  });
  await syncPaymentStatus(entry.allocations.map((allocation) => allocation.documentId));
  return created;
}

/** Occurrences of a repeated forecast pointed (or the part of a line of one in them): their days. */
const POINTED_DAY = { select: { day: true } } as const;

/**
 * Days of the occurrences pointed.
 * @param {readonly { day: Date }[]} rows Occurrences pointed (`POINTED_DAY`).
 * @returns {string[]} Days of the rule.
 */
const pointedDaysOf = (rows: readonly { day: Date }[]): string[] => rows.map((row) => formatDay(row.day));

/** What is read of a stored entry to change some of its fields: the whole entry, its relations as ids. */
const STORED_ENTRY = {
  categories: CATEGORY_ID,
  ...LINKED_DOCUMENTS_SELECT,
  links: ENTRY_LINKS.links,
  linkedBy: ENTRY_LINKS.linkedBy,
  allocations: { select: { documentId: true, importedDocumentId: true, amount: true } },
  lines: { orderBy: BY_POSITION, include: { categories: CATEGORY_ID, ...LINKED_DOCUMENTS_SELECT, ...LINE_LINKS, pointedOccurrences: POINTED_DAY } },
  pointedOccurrences: POINTED_DAY,
  ...REALIZATIONS,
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
    categoryIds: categoryIdsOf(entry.categories),
    contextId: entry.contextId,
    methodId: entry.methodId,
    clientId: entry.clientId,
    counterpartyId: entry.counterpartyId,
    projectId: entry.projectId,
    note: entry.note,
    url: entry.url,
    recurrence: entry.recurrence as TreasuryEntryInput['recurrence'],
    exceptions: entry.exceptions as TreasuryEntryInput['exceptions'],
    cardId: entry.cardId,
    debitMonth: entry.debitMonth ? monthOfDate(entry.debitMonth) : null,
    allocations: entry.allocations.map((allocation) => ({ documentId: allocation.documentId, importedDocumentId: allocation.importedDocumentId, amount: fromDecimal(allocation.amount) })),
    linkedEntryIds: linkedBothWays(entry),
    ...linkedDocumentIds(entry),
    lines: entry.lines.map((line) => ({
      id: line.id,
      ...storedLineFields(line),
      linkedLineIds: linkedBothWays(line),
      linkedEntryIds: lineEntryIds(line),
    })),
  };
}

/**
 * An entry as stored: what a change of the other amounts of its occurrences « modifiées » is compared with
 * (`assertExceptionAmounts`).
 * @param {StoredEntry} stored Entry as stored.
 * @returns {StoredSplit} Its amount, repetition and exceptions.
 */
const storedSplitOf = (stored: StoredEntry): StoredSplit => ({
  amount: fromDecimal(stored.amount),
  recurrence: stored.recurrence,
  exceptions: stored.exceptions,
});

/**
 * An entry as stored with its pointing and that of its lines: what a change unpoints is compared with (`unpointedBy`).
 * @param {StoredEntry} stored Entry as stored.
 * @param {TreasuryEntryInput} previous The same, as its input (`storedEntryInput`).
 * @returns {StoredPointing} Entry and its lines, with their pointing (as a whole, and occurrence by occurrence).
 */
const storedPointing = (stored: StoredEntry, previous: TreasuryEntryInput): StoredPointing => ({
  ...previous,
  pointed: stored.pointed,
  pointedDays: pointedDaysOf(stored.pointedOccurrences),
  lines: stored.lines.map((line) => ({
    id: line.id,
    mode: line.mode,
    value: fromDecimal(line.value),
    date: formatOptionalDay(line.date),
    pointed: line.pointed,
    pointedDays: pointedDaysOf(line.pointedOccurrences),
  })),
});

/**
 * Removes the pointing of occurrences of a repeated forecast that a change unpoints (`unpointedBy`), and the part of
 * its lines in them.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} entryId Forecast.
 * @param {Pick<Unpointed, 'days' | 'lineDays'>} unpointed Occurrences and parts of lines unpointed.
 * @returns {Promise<void>}
 */
async function unpointOccurrences(tx: Prisma.TransactionClient, entryId: string, { days, lineDays }: Pick<Unpointed, 'days' | 'lineDays'>): Promise<void> {
  if (days.length) await tx.treasuryPointedOccurrence.deleteMany({ where: { entryId, day: { in: days.map(parseDay) } } });
  if (lineDays.length) await tx.treasuryPointedLineOccurrence.deleteMany({ where: { OR: lineDays.map((item: PointedLineDay) => ({ lineId: item.lineId, day: parseDay(item.day) })) } });
}

/** No occurrence of a forecast realized: what an entry or a line keeps once it realizes nothing. */
const NO_REALIZATION = { realizedForecastId: null, realizedDate: null, realizedPart: 'WHOLE', realizedLineId: null, realizedExpected: null, realizedWithRest: false } as const;

/**
 * Changes some fields of an entry (`undefined`: unchanged; its split is one field, `lines`), checked as the whole entry
 * (`parseEntry`: what the database tells of a field read only when it is given); writes only what the fields given
 * touch: its columns, its supporting documents, its links, the documents it settles (their payment status follows), its
 * lines, its repetition (status, rule, exceptions, first day). What is no longer as ticked off on a statement is
 * unpointed (`unpointedBy`): the entry whose account, day or amount changes, a line whose amount or day changes, all of
 * them once a repeated forecast; an occurrence of a repeated forecast (and the part of its lines in it) whose account
 * or amount changes or whose day is no longer an occurrence, all of them once it no longer repeats.
 * @param {string} id Entry id.
 * @param {Partial<TreasuryEntryInput>} changes Fields given.
 * @returns {Promise<TreasuryEntry>} Entry.
 */
export async function updateEntry(id: string, changes: Partial<TreasuryEntryInput>): Promise<TreasuryEntry> {
  const { updated, settled } = await inTransaction(() => changeEntry(id, changes));
  if (settled) await syncPaymentStatus(settled);
  return updated;
}

/**
 * Changes some fields of an entry (`updateEntry`), in the transaction under way, the entry locked first
 * (`lockedEntry`).
 * @param {string} id Entry id.
 * @param {Partial<TreasuryEntryInput>} changes Fields given.
 * @returns {Promise<{ updated: TreasuryEntry, settled: (string | null)[] | null }>} Entry, and the documents whose payment status follows (none: its allocations not given).
 */
async function changeEntry(id: string, changes: Partial<TreasuryEntryInput>): Promise<{ updated: TreasuryEntry; settled: (string | null)[] | null }> {
  const stored = await lockedEntry({ entryId: id }, 'Mouvement');
  const previous = storedEntryInput(stored);
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<TreasuryEntryInput>;
  // A repeated forecast on a card whose first day moves keeps being debited the same month, or the next one.
  if (given.date && given.debitMonth === undefined && previous.cardId && previous.debitMonth && previous.recurrence) {
    given.debitMonth = monthFromIndex(monthIndex(given.date) + monthIndex(previous.debitMonth) - monthIndex(previous.date));
  } else if (given.date && given.debitMonth === undefined && previous.cardId && previous.debitMonth && debitMonthBefore(previous.debitMonth, given.date)) {
    // Any other movement on a card whose day moves past its month of debit: debited the month of its new day.
    given.debitMonth = monthOfDay(given.date);
  }
  const touches: EntryTouches = (...fields) => patchGives(given, fields);
  const entry = await parseEntry({ ...previous, ...given }, id, { ...stored, allocations: previous.allocations }, touches, storedSplitOf(stored));
  if (stored.draft) refuseActualDraft(entry.status, 'status');
  if (touches('linkedEntryIds') && entry.linkedEntryIds.includes(id)) throw fieldError('linkedEntryIds', 'Un mouvement ne peut pas être lié à lui-même.', 'Retirez ce mouvement de ses liens.');
  const repeats = touches('status', 'recurrence', 'exceptions', 'date');
  // Still a repeated forecast: a day an actual entry realizes takes no new exception (the one it had stays).
  const rule = entry.status === 'FORECAST' ? storedRepetition(entry.recurrence, entry.exceptions ?? stored.exceptions) : null;
  const before = storedRepetition(stored.recurrence, stored.exceptions);
  const taken = repeats && rule ? realizedDays(stored).find((day) => exceptionOn(rule, day) && !exceptionOn(before, day)) : undefined;
  if (taken) throw fieldError('exceptions', exceptionTakenRefusal(taken));
  const { recurrence, exceptions, ...columns } = entryData(entry, stored.exceptions);
  // No longer what was ticked off on a statement: its account, day or amount changed (a line, its amount or day; an
  // occurrence, its amount or its day no longer one), or it repeats now (or no longer).
  const unpointed = unpointedBy(storedPointing(stored, previous), { ...entry, exceptions: entry.exceptions ?? stored.exceptions });
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.treasuryEntry.update({
      where: { id },
      data: {
        // Without a value date, the execution date (the one given with it).
        // On a card or off it: its account and payment method (the card's) with it.
        ...givenColumns(columns, given, [['cardId', 'debitMonth', 'accountId', 'methodId']]),
        ...(repeats && { recurrence, exceptions }),
        // Only an actual entry realizes an occurrence of a forecast.
        ...(touches('status') && entry.status !== 'ACTUAL' && NO_REALIZATION),
        ...(unpointed.entry && { pointed: false }),
        ...(touches('categoryIds') && categoriesData(entry, 'set')),
        ...(touches('libraryDocumentIds', 'projectResourceIds') && documentsData(entry, 'set')),
        ...(touches('allocations') && { allocations: { deleteMany: {}, create: allocationsData(entry) } }),
        // A link is kept once, from this side.
        ...(touches('linkedEntryIds') && { links: relinkRows('toId', entry.linkedEntryIds), linkedBy: { deleteMany: {} } }),
        // Lines of other entries linked to it: to all of it, or, split, to what its lines leave.
        ...(touches('linkedLineIds') && { linkedByLines: relinkRows('lineId', entry.linkedLineIds ?? []) }),
      },
    });
    if (touches('lines')) await saveLines(tx, id, entry.lines, stored.lines);
    if (unpointed.lineIds.length) await tx.treasuryEntryLine.updateMany({ where: { id: { in: unpointed.lineIds } }, data: { pointed: false } });
    await unpointOccurrences(tx, id, unpointed);
    // A forecast: its lines realize nothing either.
    if (touches('status') && entry.status !== 'ACTUAL') await tx.treasuryEntryLine.updateMany({ where: { entryId: id }, data: NO_REALIZATION });
    // No longer a repeated forecast: the actual entries (and lines) that realized its occurrences realize nothing.
    if (repeats && stored.realizations.length + stored.lineRealizations.length > 0 && !rule) {
      await tx.treasuryEntry.updateMany({ where: { realizedForecastId: id }, data: NO_REALIZATION });
      await tx.treasuryEntryLine.updateMany({ where: { realizedForecastId: id }, data: NO_REALIZATION });
    }
    return saved;
  });
  return { updated, settled: touches('allocations') ? [...previous.allocations.map((allocation) => allocation.documentId), ...entry.allocations.map((allocation) => allocation.documentId)] : null };
}

/**
 * An entry locked for the transaction under way (`lockEntries`, `lockEntryOfLine`: `FOR NO KEY UPDATE`, in its
 * workspace), then read as a change of its fields reads it (`STORED_ENTRY`); refused when archived. Two saves of the
 * same entry at once (two of its lines, or a line and the entry) wait for each other: the second one checks the split
 * as the first one saved it.
 * @param {{ entryId: string } | { lineId: string }} target The entry, or a line of it.
 * @param {string} what What is not found (« Mouvement », « Ligne »).
 * @returns {Promise<StoredEntry>} Entry.
 */
async function lockedEntry(target: { entryId: string } | { lineId: string }, what: string): Promise<StoredEntry> {
  let id: string | undefined;
  if ('entryId' in target) {
    id = target.entryId;
    await lockEntries([id]);
  } else id = await lockEntryOfLine(target.lineId);
  if (!id) throw notFound(what);
  const stored = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id }, include: STORED_ENTRY }), what);
  refuseArchived(stored);
  return stored;
}

/**
 * Checks the split of an entry once one of its lines is added, changed or removed, as a change of its split
 * (`parseEntry` with its lines given: the whole entry by its schema, the split may go past its amount; the new values
 * of its lines only read, `assertLines`).
 * @param {StoredEntry} stored Entry as stored.
 * @param {(lines: TreasuryEntryLineInput[]) => TreasuryEntryLineInput[]} change Its lines once changed, from those stored.
 * @returns {Promise<{ entry: Awaited<ReturnType<typeof parseEntry>>, previous: TreasuryEntryInput }>} Entry checked, and as it was.
 */
async function checkedSplit(stored: StoredEntry, change: (lines: TreasuryEntryLineInput[]) => TreasuryEntryLineInput[]) {
  const previous = storedEntryInput(stored);
  const entry = await parseEntry({ ...previous, lines: change(previous.lines ?? []) }, stored.id, { ...stored, allocations: previous.allocations }, (...fields) => fields.includes('lines'), storedSplitOf(stored));
  return { entry, previous };
}

/**
 * Adds a line to the split of an entry, after its other lines, checked as a change of its split (`checkedSplit`); its
 * links all written from it. In one transaction, the entry locked first (`lockedEntry`): its position read under the
 * lock.
 * @param {string} entryId Entry.
 * @param {TreasuryEntryLineInput} input Line (its id, if any, left out: a new line).
 * @returns {Promise<TreasuryEntry>} Entry.
 */
export async function addLine(entryId: string, input: TreasuryEntryLineInput): Promise<TreasuryEntry> {
  return inTransaction(async () => {
    const stored = await lockedEntry({ entryId }, 'Mouvement');
    const { entry } = await checkedSplit(stored, (lines) => [...lines, { ...input, id: null }]);
    const line = entry.lines[entry.lines.length - 1];
    // After its other lines, as read under the lock.
    const position = Math.max(-1, ...stored.lines.map((item) => item.position)) + 1;
    await prisma.treasuryEntryLine.create({ data: { entryId, ...lineFields(line, position), ...lineRelations(line, 'connect') }, select: { id: true } });
    return stored;
  });
}

/** Lists of a line changed by what is added and removed (`LineListChanges`): the others of the line kept. */
type LineListField = 'linkedLineIds' | 'linkedEntryIds' | 'libraryDocumentIds' | 'projectResourceIds';

/** Ids added to some lists of a line and removed from them, applied to the line as stored when it is saved. */
export type LineListChanges = Partial<Record<LineListField, { added: readonly string[]; removed: readonly string[] }>>;

/**
 * A list of a line with ids added and removed (each id once), the others kept as they are.
 * @param {readonly string[]} ids List as stored (or given).
 * @param {{ added: readonly string[], removed: readonly string[] }} change Ids added and removed.
 * @returns {string[]} List.
 */
const changedList = (ids: readonly string[], { added, removed }: { added: readonly string[]; removed: readonly string[] }): string[] => {
  const gone = new Set(removed);
  return [...new Set([...ids.filter((id) => !gone.has(id)), ...added])];
};

/**
 * Changes some fields of a line (`undefined`: unchanged), checked as the whole line in its split (`checkedSplit`);
 * writes only what differs from the stored line (`lineChanges`: its columns, its categories, documents and links,
 * those written from it; a link to another line of its entry is one row, seen from both lines). Its links and
 * supporting documents may be changed by what is added and removed (`lists`), applied to the line as stored under the
 * lock: a change made from a list not yet refreshed never undoes another one. Its amount or day changed, it is no
 * longer pointed (`unpointedBy`). In one transaction, its entry locked first (`lockedEntry`).
 * @param {string} lineId Line.
 * @param {Partial<TreasuryEntryLineInput>} changes Fields given.
 * @param {LineListChanges} [lists] Ids added to its lists and removed from them. Optional. Default = none.
 * @returns {Promise<TreasuryEntry>} Its entry.
 */
export async function updateLine(lineId: string, changes: Partial<TreasuryEntryLineInput>, lists: LineListChanges = {}): Promise<TreasuryEntry> {
  return inTransaction(async () => {
    const stored = await lockedEntry({ lineId }, 'Ligne');
    const index = stored.lines.findIndex((line) => line.id === lineId);
    if (index < 0) throw notFound('Ligne');
    const given: Partial<TreasuryEntryLineInput> = Object.fromEntries(Object.entries(changes).filter(([field, value]) => value !== undefined && field !== 'id'));
    const { entry, previous } = await checkedSplit(stored, (lines) =>
      lines.map((line, position) => {
        if (position !== index) return line;
        const changed = { ...line, ...given };
        for (const [field, change] of Object.entries(lists) as [LineListField, { added: string[]; removed: string[] }][]) changed[field] = changedList(changed[field] ?? [], change);
        return changed;
      }),
    );
    const data = lineChanges(entry.lines[index], stored.lines[index].position, stored.lines[index], ONE_LINE);
    const unpointedLines = unpointedBy(storedPointing(stored, previous), entry);
    const unpointed = unpointedLines.lineIds.includes(lineId);
    if (Object.keys(data).length || unpointed) await prisma.treasuryEntryLine.update({ where: { id: lineId }, data: { ...data, ...(unpointed && { pointed: false }) }, select: { id: true } });
    await unpointOccurrences(prisma, stored.id, { days: [], lineDays: unpointedLines.lineDays.filter((item) => item.lineId === lineId) });
    return stored;
  });
}

/**
 * Removes a line from the split of its entry, checked as a change of its split (`checkedSplit`: the lines left may
 * go past its amount); its documents and links go with it, the occurrence of a forecast it realized is expected
 * again. In one transaction, its entry locked first (`lockedEntry`).
 * @param {string} lineId Line.
 * @returns {Promise<TreasuryEntry>} Its entry.
 */
export async function removeLine(lineId: string): Promise<TreasuryEntry> {
  return inTransaction(async () => {
    const stored = await lockedEntry({ lineId }, 'Ligne');
    await checkedSplit(stored, (lines) => lines.filter((line) => line.id !== lineId));
    await prisma.treasuryEntryLine.delete({ where: { id: lineId }, select: { id: true } });
    return stored;
  });
}

/**
 * Deletes an entry; the documents it settled are due again.
 * @param {string} id Entry id.
 * @returns {Promise<void>}
 */
export async function deleteEntry(id: string): Promise<void> {
  const previous = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id }, include: { allocations: { select: { documentId: true } } } }), 'Mouvement');
  // A forecast deleted: the entries and lines realizing its occurrences keep nothing of their realization.
  await prisma.$transaction([
    prisma.treasuryEntry.updateMany({ where: { realizedForecastId: id }, data: NO_REALIZATION }),
    prisma.treasuryEntryLine.updateMany({ where: { realizedForecastId: id }, data: NO_REALIZATION }),
    prisma.treasuryEntry.delete({ where: { id } }),
  ]);
  await syncPaymentStatus(previous.allocations.map((allocation) => allocation.documentId));
}

/** Message of the error refusing to realize a forecast that is a draft. */
export const DRAFT_REALIZED_MESSAGE = 'Prévision en brouillon : rendez-la active pour la réaliser.';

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

/** Refusal of realizing an occurrence of a forecast on a card into an entry of another card or month of debit. */
export const CARD_SPLIT_TARGET = 'Une prévision sur une carte se réalise dans un mouvement de la même carte et du même mois de prélèvement.';

/**
 * Month of debit of an occurrence of a forecast on a card (`occurrenceDebitMonth`); none off a card.
 * @param {{ date: Date, debitMonth: Date | null, recurrence: unknown, exceptions: unknown }} forecast Forecast.
 * @param {string} occurrence Day of the rule (a simple forecast: any).
 * @returns {string | null} Month, YYYY-MM.
 */
const forecastDebitMonth = (forecast: { date: Date; debitMonth: Date | null; recurrence: unknown; exceptions: unknown }, occurrence: string): string | null => {
  if (!forecast.debitMonth) return null;
  const rule = storedRepetition(forecast.recurrence, forecast.exceptions);
  return occurrenceDebitMonth({ date: formatDay(forecast.date), debitMonth: monthOfDate(forecast.debitMonth), rule }, rule ? occurrence : formatDay(forecast.date));
};

/**
 * Month of debit of the actual entry realizing an occurrence of a forecast on a card: that of the occurrence, or the
 * month of the day paid when later (a card never debits a purchase before it is made); none off a card.
 * @param {{ date: Date, debitMonth: Date | null, recurrence: unknown, exceptions: unknown }} forecast Forecast.
 * @param {string} occurrence Day of the rule realized (a simple forecast: any).
 * @param {string} paid Day paid.
 * @returns {string | null} Month, YYYY-MM.
 */
export const realizedDebitMonth = (forecast: { date: Date; debitMonth: Date | null; recurrence: unknown; exceptions: unknown }, occurrence: string, paid: string): string | null => {
  const month = forecastDebitMonth(forecast, occurrence);
  return month && debitMonthBefore(month, paid) ? monthOfDay(paid) : month;
};

/**
 * Fields of the actual entry realizing a forecast (its categories, context, project, links and lines apart): its
 * account, label, payment method, payer or payee, description and link, the day and amount given; on a card, the
 * same card and the month of debit of the occurrence realized (`realizedDebitMonth`).
 * @param {ForecastToRealize} forecast Forecast.
 * @param {{ date: string, amount: number }} actual Day and signed amount.
 * @param {string} occurrence Day of the rule realized (a simple forecast: any).
 * @returns {object} Fields.
 */
const forecastFields = (forecast: ForecastToRealize, actual: { date: string; amount: number }, occurrence: string) => ({
  accountId: forecast.accountId,
  cardId: forecast.cardId,
  debitMonth: realizedDebitMonth(forecast, occurrence, actual.date),
  status: 'ACTUAL' as const,
  date: actual.date,
  valueDate: null,
  label: forecast.label,
  amount: actual.amount,
  methodId: forecast.methodId,
  clientId: forecast.clientId,
  counterpartyId: forecast.counterpartyId,
  note: forecast.note,
  url: forecast.url,
  recurrence: null,
  allocations: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
});

/**
 * What the lines of a forecast leave, as a part realized: a line of its label, without categories, context nor
 * project, its counterparty and link, linked to the lines linked to what its lines leave.
 * @param {ForecastToRealize} forecast Forecast.
 * @param {number} cents What its lines leave that day.
 * @param {Realized | null} realized Its link.
 * @param {string[]} linkedLineIds Lines of other entries linked to what its lines leave (those of a simple forecast).
 * @returns {SourceLine} Part.
 */
const restSource = (forecast: ForecastToRealize, cents: number, realized: Realized | null, linkedLineIds: string[]): SourceLine => ({
  id: `rest-${forecast.id}`,
  label: forecast.label,
  mode: 'AMOUNT',
  value: fromCents(cents),
  memberId: null,
  relationId: null,
  loan: false,
  date: null,
  categoryIds: [],
  contextId: null,
  projectId: null,
  counterpartyId: forecast.counterpartyId,
  url: forecast.url,
  libraryDocumentIds: [],
  projectResourceIds: [],
  linkedLineIds,
  linkedEntryIds: [],
  realized,
  pointed: false,
});

/** Parts of an occurrence realized: lines of the forecast, and what they leave. */
export interface ChosenParts {
  lineIds: readonly string[];
  rest: boolean;
}

/** Refusal of parts of an occurrence not expected (realized already, or none chosen). */
export const PART_NOT_EXPECTED = 'Choisissez des parts encore attendues.';

/** What is read of a forecast to realize it. */
const FORECAST_TO_REALIZE = {
  categories: CATEGORY_ID,
  ...ENTRY_LINKS,
  lines: { orderBy: BY_POSITION, include: { categories: CATEGORY_ID, ...LINKED_DOCUMENTS_SELECT, ...LINE_LINKS, pointedOccurrences: POINTED_DAY } },
  pointedOccurrences: POINTED_DAY,
  ...REALIZATIONS,
} as const;

/** A forecast as `FORECAST_TO_REALIZE` reads it. */
type ForecastToRealize = Prisma.TreasuryEntryGetPayload<{ include: typeof FORECAST_TO_REALIZE }>;

/**
 * Whether what realizes a part of an occurrence of a forecast keeps its pointing: the part pointed (a simple forecast
 * or a line of one: its own pointing; a repeated one: that of the occurrence, or of the part of the line in it), paid
 * on the day expected and for the amount it expected (otherwise it is no longer what was ticked off on the statement).
 * @param {{ pointed: boolean, pointedOccurrences: readonly { day: Date }[] }} part The forecast, or one of its lines.
 * @param {string | null} occurrence Day of the rule (a repeated forecast); none: a simple one.
 * @param {{ day: string, cents: number }} expected Day and amount (cents) expected.
 * @param {{ day: string, cents: number }} paid Day and amount (cents) paid.
 * @returns {boolean} Pointed.
 */
const keepsPointing = (
  part: { pointed: boolean; pointedOccurrences: readonly { day: Date }[] },
  occurrence: string | null,
  expected: { day: string; cents: number },
  paid: { day: string; cents: number },
): boolean => (occurrence ? pointedDaysOf(part.pointedOccurrences).includes(occurrence) : part.pointed) && expected.day === paid.day && expected.cents === paid.cents;

/**
 * Turns a forecast (or one occurrence of a repeated forecast) into an actual entry: a simple forecast is removed, an
 * occurrence of a repeated one is realized by the actual entry (`realizationOf`). With `intoEntryId`, it is realized as
 * lines of that actual entry instead (`realizeIntoSplit`), which carry the occurrence realized. A split forecast may be
 * realized part by part (`parts`: some of its lines, what they leave): see `realizeParts`; without `parts`, every part
 * still expected. A draft is not realized (`DRAFT_REALIZED_MESSAGE`): made active first.
 * @param {string} id Forecast entry id.
 * @param {string} occurrence Day of the rule realized (repeated forecasts).
 * @param {object} actual Actual date and amount.
 * @param {string} actual.date Date.
 * @param {number} actual.amount Signed amount.
 * @param {string | null} [intoEntryId] Actual entry whose split takes it. Optional. Default = a new actual entry.
 * @param {ChosenParts | null} [parts] Parts realized. Optional. Default = every part still expected.
 * @returns {Promise<TreasuryEntry>} Actual entry (the new one, or the one taking it).
 */
export async function realizeForecast(
  id: string,
  occurrence: string,
  actual: { date: string; amount: number },
  intoEntryId: string | null = null,
  parts: ChosenParts | null = null,
): Promise<TreasuryEntry> {
  // The forecast and the entry taking it locked first (in the order of their ids), then read.
  return inTransaction(async () => {
    await lockEntries([id, intoEntryId]);
    return realizeLocked(id, occurrence, actual, intoEntryId, parts);
  });
}

/**
 * Realizes a forecast (`realizeForecast`), in its transaction, the forecast and the entry taking it locked.
 * @param {string} id Forecast entry id.
 * @param {string} occurrence Day of the rule realized (repeated forecasts).
 * @param {{ date: string, amount: number }} actual Actual date and signed amount.
 * @param {string | null} intoEntryId Actual entry whose split takes it; none: a new actual entry.
 * @param {ChosenParts | null} parts Parts realized; none: every part still expected.
 * @returns {Promise<TreasuryEntry>} Actual entry.
 */
async function realizeLocked(id: string, occurrence: string, actual: { date: string; amount: number }, intoEntryId: string | null, parts: ChosenParts | null): Promise<TreasuryEntry> {
  const forecast = await prisma.treasuryEntry.findUnique({ where: { id }, include: FORECAST_TO_REALIZE });
  if (!forecast || forecast.status !== 'FORECAST') throw notFound('Prévision');
  refuseArchived(forecast);
  if (forecast.draft) throw clientError('BAD_USER_INPUT', DRAFT_REALIZED_MESSAGE);
  const rule = storedRepetition(forecast.recurrence, forecast.exceptions);
  // Only an occurrence still expected is realized (neither « supprimée », « annulée » nor realized already): its parts
  // still expected (a simple forecast: all of them, its parts realized having left it; a line of 0 € is none).
  const pending = rule ? forecastOccurrences(occurringForecast(forecast), occurrence, occurrence)[0]?.pending : pendingParts(fromDecimal(forecast.amount), forecast.lines.map(forecastLine), []);
  if (rule && (!pending || !expectedOccurrences(rule, formatDay(forecast.date), occurrence, occurrence, []).length)) throw fieldError('occurrence', NOT_EXPECTED);
  const expected = pending as PendingParts;
  const chosen = parts ?? { lineIds: forecast.lines.filter((_, index) => expected.lines[index] !== null).map((line) => line.id), rest: expected.rest !== 0 };
  const lineChosen = forecast.lines.map((line) => chosen.lineIds.includes(line.id));
  if (chosen.lineIds.some((lineId) => !forecast.lines.some((line, index) => line.id === lineId && expected.lines[index] !== null)) || (chosen.rest && !expected.rest) || (!chosen.lineIds.length && !chosen.rest)) {
    throw fieldError('parts', PART_NOT_EXPECTED);
  }
  // On a card: into an entry of the same card and month of debit only (it stays in the debit of that month).
  if (intoEntryId && forecast.cardId) {
    const target = await prisma.treasuryEntry.findUnique({ where: { id: intoEntryId }, select: { cardId: true, debitMonth: true } });
    if (target && (target.cardId !== forecast.cardId || (target.debitMonth && monthOfDate(target.debitMonth)) !== realizedDebitMonth(forecast, occurrence, actual.date))) throw fieldError('intoEntryId', CARD_SPLIT_TARGET);
  }
  // A split forecast is realized by its parts (all of them: the whole occurrence), each keeping its link: an occurrence
  // is realized when all its parts are.
  if (forecast.lines.length) return realizeParts(forecast, rule, occurrence, actual, intoEntryId, { expected, lineChosen, rest: chosen.rest });
  // Not split. A simple forecast (deleted) gives its links to what realizes it; a repeated one keeps them. Pointed, paid
  // on its day and for its amount: what realizes it is pointed (the occurrence pointed no longer, realized).
  const keepsLinks = !rule;
  const pointed = keepsPointing(forecast, rule ? occurrence : null, { day: rule ? occurrence : formatDay(forecast.date), cents: expected.rest }, { day: actual.date, cents: toCents(actual.amount) });
  if (rule) await prisma.treasuryPointedOccurrence.deleteMany({ where: { entryId: id, day: parseDay(occurrence) } });
  if (intoEntryId) {
    const source = realizedSource(forecast, actual, rule ? { forecastId: id, date: occurrence, part: 'WHOLE', lineId: null, expected: null } : null, keepsLinks);
    return inTransaction(async () => {
      if (!rule) await prisma.treasuryEntry.delete({ where: { id } });
      return realizeIntoSplit(intoEntryId, { ...source, pointed });
    });
  }
  const entry = await parseEntry(
    {
      ...forecastFields(forecast, actual, occurrence),
      categoryIds: categoryIdsOf(forecast.categories),
      contextId: forecast.contextId,
      projectId: forecast.projectId,
      linkedEntryIds: keepsLinks ? linkedBothWays(forecast) : [],
      linkedLineIds: keepsLinks ? linkingLineIds(forecast) : [],
    },
    null,
    // Its own items stay valid, archived or not.
    { ...forecast, allocations: [] },
  );
  const done = realizationOf(id, rule, occurrence);
  return prisma.$transaction(async (tx) => {
    if (done.deleted) await tx.treasuryEntry.delete({ where: { id } });
    return tx.treasuryEntry.create({
      data: {
        ...entryData(entry),
        ...categoriesData(entry, 'connect'),
        ...done.link,
        pointed,
        lines: { create: linesData(entry.lines) },
        links: linkRows('toId', entry.linkedEntryIds),
        linkedByLines: linkRows('lineId', entry.linkedLineIds ?? []),
      },
    });
  });
}

/**
 * Realizes some parts of an occurrence of a split forecast (its lines, what they leave): a line in amount takes the
 * one it expects, a line in percent its percentage of the occurrence as paid (its amount moved by the difference
 * between the amount given and what these parts expected: all of them, the amount given); what they leave of it goes to
 * what the forecast's lines leave when realized too (nothing left for it: settled all the same, carried by the last
 * line realized, `realizedWithRest`), else stays not split (a
 * new entry: its own; into an entry: a line of the forecast's label, without categories nor link); paid for less than
 * these parts, the gap is a line of the forecast's label, without categories nor link, in both (the split never goes
 * past the amount paid). Each part realized carries its link (`LINE` or `REST`):
 * into an actual entry (`intoEntryId`), a line each; else a new actual entry: one part without beneficiary, an entry of
 * its fields; otherwise an entry split by them. A repeated forecast stays (the parts not realized still expected); a
 * simple one keeps its parts not realized: its lines realized are removed (their links go with them), its amount
 * reduced by them, its lines in percent made amounts (so that they keep theirs); all of it realized, it is deleted.
 * The lines linked to what the lines of a simple forecast leave go with it, realized: to the line standing for it, or
 * to the line settling it (`realizedWithRest`), or to the new entry when it is its only part.
 * @param {ForecastToRealize} forecast Forecast.
 * @param {Recurrence | null} rule Its rule (none: a simple forecast).
 * @param {string} occurrence Day of the rule.
 * @param {{ date: string, amount: number }} actual Day and signed amount.
 * @param {string | null} intoEntryId Actual entry whose split takes them; none: a new one.
 * @param {{ expected: PendingParts, lineChosen: boolean[], rest: boolean }} parts Parts expected, and those realized.
 * @returns {Promise<TreasuryEntry>} Actual entry.
 */
async function realizeParts(
  forecast: ForecastToRealize,
  rule: Recurrence | null,
  occurrence: string,
  actual: { date: string; amount: number },
  intoEntryId: string | null,
  parts: { expected: PendingParts; lineChosen: boolean[]; rest: boolean },
): Promise<TreasuryEntry> {
  /**
   * Link of a part realized to the occurrence of a repeated forecast; none for a simple one (deleted or shrunk).
   * @param {Realized['part']} part Part.
   * @param {string | null} lineId Line of the forecast realized (part `LINE`).
   * @param {number | null} expected What that line expected (cents).
   * @returns {Realized | null} Link.
   */
  const linked = (part: Realized['part'], lineId: string | null, expected: number | null): Realized | null =>
    rule ? { forecastId: forecast.id, date: occurrence, part, lineId, expected } : null;
  const day = rule ? occurrence : formatDay(forecast.date);
  /**
   * Whether what realizes a part keeps its pointing (`keepsPointing`).
   * @param {{ pointed: boolean, pointedOccurrences: readonly { day: Date }[], date?: Date | null }} part The forecast, or one of its lines (its own day, if any).
   * @param {number} expected Amount (cents) the part expected.
   * @param {number} paid Amount (cents) paid for it.
   * @returns {boolean} Pointed.
   */
  const pointedPart = (part: { pointed: boolean; pointedOccurrences: readonly { day: Date }[]; date?: Date | null }, expected: number, paid: number): boolean =>
    // A line of a simple forecast with a day of its own: expected that day.
    keepsPointing(part, rule ? occurrence : null, { day: (!rule && part.date && formatDay(part.date)) || day, cents: expected }, { day: actual.date, cents: paid });
  const realizedForecastLines = forecast.lines.filter((_, index) => parts.lineChosen[index]);
  const expectedOf = forecast.lines.flatMap((_, index) => (parts.lineChosen[index] ? [parts.expected.lines[index] ?? 0] : []));
  // The lines realized, each a line of its fields (its links: those of a simple forecast, whose line leaves it): an
  // amount, the one it expects; a percentage, of the amount given (`splitAmounts`).
  const parted: SourceLine[] = forecast.lines.flatMap((line, index) =>
    parts.lineChosen[index] ? [{ ...forecastLineSource(line, !rule), label: line.label ?? forecast.label, realized: linked('LINE', line.id, parts.expected.lines[index]) }] : [],
  );
  // Percentages of the occurrence as paid: its amount moved by the difference between the amount given and what these
  // parts expected (all of them realized: the amount given).
  const occurrenceAmount = rule ? (changedAmountOn(rule, occurrence) ?? fromDecimal(forecast.amount)) : fromDecimal(forecast.amount);
  const expectedHere = sumOf(parts.expected.lines, (cents, index) => (parts.lineChosen[index] ? (cents ?? 0) : 0)) + (parts.rest ? parts.expected.rest : 0);
  const base = fromCents(toCents(occurrenceAmount) + toCents(actual.amount) - expectedHere);
  const amounts = parted.map((line) => lineCents(base, line));
  // What they leave of the amount given: to what the lines of the forecast leave when realized too (none left: still
  // expected); else not split.
  const gap = toCents(actual.amount) - sumOf(amounts, (cents) => cents);
  // What the lines leave realized with nothing left for it: settled, carried by the last line realized (no line of its
  // own for nothing).
  const restSettled = parts.rest && !gap;
  // The lines linked to what the lines of a simple forecast leave go with it, realized: to the line standing for it
  // (none: to the line settling it).
  const restLinks = parts.rest && !rule ? linkingLineIds(forecast) : [];
  const realizedLines: SourceLine[] = parted.map((line, index) => ({
    ...line,
    pointed: pointedPart(realizedForecastLines[index], expectedOf[index], amounts[index]),
    ...(amounts[index] ? { mode: 'AMOUNT' as const, value: fromCents(amounts[index]) } : { value: relativePercent(line.value, base, actual.amount) }),
    ...(restSettled && index === parted.length - 1 && { linkedLineIds: [...line.linkedLineIds, ...restLinks], ...(line.realized && { realized: { ...line.realized, withRest: true } }) }),
  }));
  // Paid for less than these parts, what the forecast's lines leave not realized with them: the gap is one more line
  // of its label, without categories nor link (as what lines leave in a split, `movedLines`), so that the split is the
  // amount paid, the parts kept as expected (a new entry, or into an entry alike).
  const short = !parts.rest && gap !== 0 && splitExceeds(actual.amount, realizedLines);
  const lines: SourceLine[] = [
    ...realizedLines,
    ...(parts.rest && gap ? [{ ...restSource(forecast, gap, linked('REST', null, null), restLinks), pointed: pointedPart(forecast, parts.expected.rest, gap) }] : []),
    ...(short ? [restSource(forecast, gap, null, [])] : []),
  ];
  const restRealized = parts.rest;
  const restLeft = parts.expected.rest !== 0 && !restRealized;
  const allDone = !restLeft && parts.expected.lines.every((amount, index) => amount === null || parts.lineChosen[index]);
  // The whole occurrence, none of it realized before, paid on its day and for its amount: the new entry keeps its pointing.
  const entryPointed = allDone && expectedHere === toCents(occurrenceAmount) && pointedPart(forecast, expectedHere, toCents(actual.amount));
  return inTransaction(async () => {
    // A simple forecast keeps what is not realized.
    if (!rule) await shrinkForecast(forecast, { ...parts, rest: restRealized }, allDone);
    // A repeated one: the parts realized are no longer pointed in the occurrence (what realizes them is), nor the
    // occurrence once realized.
    else {
      await prisma.treasuryPointedLineOccurrence.deleteMany({ where: { lineId: { in: realizedForecastLines.map((line) => line.id) }, day: parseDay(occurrence) } });
      if (allDone) await prisma.treasuryPointedOccurrence.deleteMany({ where: { entryId: forecast.id, day: parseDay(occurrence) } });
    }
    if (intoEntryId) {
      // Links between its lines realized together: to the lines standing for them (`resolvedLinks`); what they leave
      // of the amount given not realizing what the forecast's lines leave: a line of its label, without categories.
      return realizeIntoSplit(intoEntryId, { ...realizedSource(forecast, actual, null, false), note: allDone ? forecast.note : null, lines });
    }
    // One part taking the whole amount, without beneficiary: an entry of its fields.
    const one = lines.length === 1 && !lines[0].memberId && !lines[0].relationId && (restRealized || !gap) ? lines[0] : null;
    // Links between its lines realized together (deleted with a simple forecast): written between the new lines.
    const together = new Set(lines.map((line) => line.id));
    const entry = await parseEntry(
      {
        ...forecastFields(forecast, actual, occurrence),
        ...(one
          ? { label: one.label ?? forecast.label, categoryIds: one.categoryIds, contextId: one.contextId, projectId: one.projectId, counterpartyId: one.counterpartyId ?? forecast.counterpartyId, url: one.url ?? forecast.url }
          : { categoryIds: [], contextId: null, projectId: null }),
        ...(one && { clientId: one.counterpartyId ? null : forecast.clientId, libraryDocumentIds: one.libraryDocumentIds, projectResourceIds: one.projectResourceIds }),
        linkedEntryIds: one ? one.linkedEntryIds : [],
        linkedLineIds: one ? one.linkedLineIds : [],
        lines: one ? [] : lines.map(({ realized: _realized, ...line }) => ({ ...line, id: null, linkedLineIds: line.linkedLineIds.filter((other) => !together.has(other)) })),
      },
      null,
      { ...forecast, allocations: [] },
    );
    const created = await prisma.treasuryEntry.create({
      data: {
        ...entryData(entry),
        ...categoriesData(entry, 'connect'),
        ...documentsData(entry, 'connect'),
        ...(one && realizedColumns(one.realized)),
        pointed: entryPointed,
        lines: { create: entry.lines.map((line, position) => ({ ...lineFields(line, position), ...lineRelations(line, 'connect'), ...realizedColumns(lines[position].realized), pointed: lines[position].pointed })) },
        links: linkRows('toId', entry.linkedEntryIds),
        linkedByLines: linkRows('lineId', entry.linkedLineIds ?? []),
      },
      include: { lines: { orderBy: BY_POSITION, select: { id: true } } },
    });
    const newIds = new Map(lines.map((line, index) => [line.id, created.lines[index]?.id]));
    for (const line of one ? [] : lines) {
      for (const other of line.linkedLineIds.filter((id) => together.has(id) && line.id < id)) {
        await prisma.treasuryEntryLine.update({ where: { id: newIds.get(line.id) }, data: { links: linkRows('toId', [newIds.get(other) as string]) } });
      }
    }
    return created;
  });
}

/**
 * A simple forecast once some of its parts are realized: its lines realized removed, its amount reduced by the parts
 * realized, its lines in percent made amounts (they keep theirs), the lines linked to what its lines leave unlinked when
 * that is realized (they went with it); all of it realized, or what is left summing to
 * nothing, deleted.
 * @param {ForecastToRealize} forecast Forecast.
 * @param {{ expected: PendingParts, lineChosen: boolean[], rest: boolean }} parts Parts, and those realized.
 * @param {boolean} allDone Every part is realized.
 * @returns {Promise<void>}
 */
async function shrinkForecast(forecast: ForecastToRealize, parts: { expected: PendingParts; lineChosen: boolean[]; rest: boolean }, allDone: boolean): Promise<void> {
  // Locked already by `realizeForecast` (the same transaction): taken again, as every path writing lines does.
  await lockEntries([forecast.id]);
  const realized = sumOf(forecast.lines, (_, index) => (parts.lineChosen[index] ? (parts.expected.lines[index] ?? 0) : 0)) + (parts.rest ? parts.expected.rest : 0);
  // Nothing left (or what is left sums to nothing: an amount cannot be nil): realized.
  if (allDone || decimalCents(forecast.amount) === realized) {
    await prisma.treasuryEntry.delete({ where: { id: forecast.id } });
    return;
  }
  await prisma.treasuryEntryLine.deleteMany({ where: { id: { in: forecast.lines.filter((_, index) => parts.lineChosen[index]).map((line) => line.id) } } });
  for (const [index, line] of forecast.lines.entries()) {
    if (!parts.lineChosen[index] && line.mode === 'PERCENT') await prisma.treasuryEntryLine.update({ where: { id: line.id }, data: { mode: 'AMOUNT', value: toDecimal(fromCents(parts.expected.lines[index] ?? 0)) } });
  }
  // What its lines leave realized: the lines linked to it went with it. Its amount changed: no longer pointed.
  await prisma.treasuryEntry.update({
    where: { id: forecast.id },
    data: { amount: toDecimal(fromCents(decimalCents(forecast.amount) - realized)), pointed: false, ...(parts.rest && { linkedByLines: { deleteMany: {} } }) },
  });
}

/** Part of an expected movement in a context: a line of a split entry, what its lines leave, or the whole entry. */
export interface ProjectionPart {
  /** Signed, in cents. */
  amount: number;
  /** Context (none: everyday spending). */
  contextId: string | null;
}

/**
 * An amount of an entry by context, as the budgets count it: not split, in its own context; split, each line in its
 * context (a percentage of the amount given), what they leave in none (everyday spending); of an occurrence of a
 * forecast, its parts still expected only (`pending`).
 * @param {number} amount Signed amount (euros) of the entry, or of one of its occurrences.
 * @param {string | null} contextId Context of the entry.
 * @param {readonly { mode: TreasuryLineMode, value: number, contextId: string | null }[]} lines Its lines, in order.
 * @param {PendingParts} [pending] Parts still expected. Optional. Default = every part of the amount.
 * @returns {ProjectionPart[]} Parts (in cents).
 */
export function entryParts(
  amount: number,
  contextId: string | null,
  lines: readonly { mode: TreasuryLineMode; value: number; contextId: string | null }[],
  pending: PendingParts = splitParts(amount, lines),
): ProjectionPart[] {
  if (!lines.length) return [{ amount: pending.rest, contextId }];
  return [...lines.flatMap((line, index) => (pending.lines[index] === null ? [] : [{ amount: pending.lines[index], contextId: line.contextId }])), ...(pending.rest ? [{ amount: pending.rest, contextId: null }] : [])];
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
  kind: 'FORECAST' | 'ACTUAL' | 'INVOICE' | 'CREDIT_NOTE' | 'IMPORTED' | 'RECURRING_INVOICE' | 'CARD_DEBIT';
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
  /** A forecast that is a draft: shown in the forecast, counted nowhere (balances, curves, budgets, charts, totals). */
  draft: boolean;
  /**
   * Card of an entry on a card (it does not count in the balance: the debit of its card does, `movesAccount`), or of
   * the debit of a card (`CARD_DEBIT`).
   */
  cardId: string | null;
  /** Month the card debits it (an occurrence of a forecast on a card: its own), or month of the debit, YYYY-MM. */
  debitMonth: string | null;
  /** Debit of a card ticked « prélèvement effectué »: that day (none: still expected). */
  debitDoneOn: string | null;
  /**
   * Its amount by context, as the budgets count it: an entry not split, in its context; a split one, each line in its
   * context and what they leave in none; a document, in none.
   */
  parts: ProjectionPart[];
}

/** Balance at the end of a day: actual until today, forecast from today (today has both). */
export interface BalancePoint {
  date: string;
  /** In cents. */
  balance: number;
  forecast: boolean;
}

/** Balance and curve of one account in the forecast. */
export interface AccountProjection {
  accountId: string;
  /** Its balance today, in cents. */
  balance: number;
  /** Its balance day by day: actual until today, forecast after (its entries and the documents collected on it). */
  series: BalancePoint[];
}

export interface Projection {
  /** Balance of the accounts counted today, in cents. */
  balance: number;
  /** Day by day balance of the accounts counted: actual until today, forecast after (documents included). */
  series: BalancePoint[];
  items: ProjectionItem[];
  /** Balance and curve of each account counted, in the order of the accounts (when asked; else none). */
  accounts: AccountProjection[];
}

/** An account counted in the balance curves: its opening, its balance the day before the curve starts and today. */
export interface SeriesAccount {
  id: string;
  openingDate: string;
  /** In cents. */
  openingBalance: number;
  /** Balance the day before the first day of the curve, in cents. */
  before: number;
  /** Balance today, in cents. */
  balance: number;
}

/**
 * Balance curves of the forecast, of each account and of them all: the actual balance day by day from `start` to today
 * (an entry dated before the opening of its account is not counted; an account opened during the period adds its
 * opening balance that day), then from today the balance of the day plus the movements expected each day until
 * `until` (none when `until` is before today). An expected movement counts in the curve of its account (an entry's
 * account, a document's account of collection) and in the curve of all accounts; one without account counted (none,
 * or archived) in the curve of all accounts only.
 * @param {{ start: string, today: string, until: string, accounts: SeriesAccount[], past: { date: string, amount: number, accountId: string }[], expected: { date: string, amount: number, accountId: string | null }[], perAccount?: boolean }} input Days, accounts, actual entries from `start` to today and expected movements (cents); the curve of each account made or not (optional, default = made).
 * @returns {{ series: BalancePoint[], accounts: AccountProjection[] }} Curve of all accounts, and of each (none when not asked).
 */
export function balanceSeries(input: {
  start: string;
  today: string;
  until: string;
  perAccount?: boolean;
  accounts: readonly SeriesAccount[];
  past: readonly { date: string; amount: number; accountId: string }[];
  expected: readonly { date: string; amount: number; accountId: string | null }[];
}): { series: BalancePoint[]; accounts: AccountProjection[] } {
  const { start, today, until, accounts } = input;
  /**
   * Amounts by day of a key (an account; '' for the movements without account), created when missing.
   * @param {Map<string, Map<string, number>>} byKey Amounts by key and day.
   * @param {string} key Key.
   * @returns {Map<string, number>} Amounts by day.
   */
  const daysOf = (byKey: Map<string, Map<string, number>>, key: string) => {
    const days = byKey.get(key) ?? new Map<string, number>();
    byKey.set(key, days);
    return days;
  };
  /**
   * Adds an amount to a day.
   * @param {Map<string, number>} days Amounts by day.
   * @param {string} day Day.
   * @param {number} amount Amount, in cents.
   * @returns {void}
   */
  const add = (days: Map<string, number>, day: string, amount: number) => days.set(day, (days.get(day) ?? 0) + amount);
  const openingDates = new Map(accounts.map((account) => [account.id, account.openingDate]));
  const pastOf = new Map<string, Map<string, number>>();
  for (const entry of input.past) {
    // Before its opening date, an account is not counted.
    if (entry.date < (openingDates.get(entry.accountId) ?? '')) continue;
    add(daysOf(pastOf, entry.accountId), entry.date, entry.amount);
  }
  // An account opened during the period adds its opening balance that day.
  for (const account of accounts) if (account.openingDate >= start && account.openingDate <= today) add(daysOf(pastOf, account.id), account.openingDate, account.openingBalance);
  const expectedOf = new Map<string, Map<string, number>>();
  for (const item of input.expected) add(daysOf(expectedOf, item.accountId ?? ''), item.date, item.amount);
  /**
   * One curve: from the balance before `start`, the actual amounts until today; then from the balance of today, the
   * expected amounts.
   * @param {number} before Balance the day before `start`.
   * @param {number} balance Balance today.
   * @param {Map<string, number>[]} past Actual amounts by day.
   * @param {Map<string, number>[]} future Expected amounts by day.
   * @returns {BalancePoint[]} Curve.
   */
  const curve = (before: number, balance: number, past: Map<string, number>[], future: Map<string, number>[]): BalancePoint[] => {
    const on = (days: Map<string, number>[], day: string) => sumOf(days, (amounts) => amounts.get(day) ?? 0);
    const points: BalancePoint[] = [];
    let running = before;
    // A period over before today has no forecast.
    const lastPast = until < today ? until : today;
    for (let day = start; day <= lastPast; day = addDays(day, 1)) {
      running += on(past, day);
      points.push({ date: day, balance: running, forecast: false });
    }
    if (until < today) return points;
    // Overdue items (expected today) start the forecast.
    running = balance;
    for (let day = today; day <= until; day = addDays(day, 1)) {
      running += on(future, day);
      points.push({ date: day, balance: running, forecast: true });
    }
    return points;
  };
  const none = new Map<string, number>();
  return {
    series: curve(
      sumOf(accounts, (account) => account.before),
      sumOf(accounts, (account) => account.balance),
      [...pastOf.values()],
      [...expectedOf.values()],
    ),
    accounts: (input.perAccount === false ? [] : accounts).map((account) => ({
      accountId: account.id,
      balance: account.balance,
      series: curve(account.before, account.balance, [pastOf.get(account.id) ?? none], [expectedOf.get(account.id) ?? none]),
    })),
  };
}

/**
 * Treasury forecast: actual balance over the past days, then today's balance plus the expected movements
 * (forecast entries and their repetitions, what is due on final invoices and credit notes, imported ones
 * not settled, and the coming recurring invoices), overdue ones expected today; with, when asked, the balance and the
 * curve of each account. Of one account (archived or not): its entries, and the documents and recurring invoices
 * collected on it (their account of collection); else of all open accounts, and all documents and recurring invoices.
 * @param {string} today Today.
 * @param {string} from First day of the series (past).
 * @param {string} until Last day of the forecast.
 * @param {{ accountId?: string | null, perAccount?: boolean }} [options] One account only (default: all open accounts); the
 * balance and curve of each account made (default: not, `accounts` empty). Optional.
 * @returns {Promise<Projection>} Forecast.
 */
export async function treasuryProjection(today: string, from: string, until: string, options: { accountId?: string | null; perAccount?: boolean } = {}): Promise<Projection> {
  const accountId = options.accountId ?? null;
  const accounts = await prisma.treasuryAccount.findMany({ where: accountId ? { id: accountId } : { archivedAt: null }, orderBy: BY_POSITION });
  const accountIds = accounts.map((account) => account.id);
  const expected = (date: string) => (date < today ? today : date);
  const items: ProjectionItem[] = [];
  const base = { entryId: null, documentId: null, importedDocumentId: null, recurringInvoiceId: null, occurrenceDate: null, accountId: null, archived: false, cardId: null, debitMonth: null, debitDoneOn: null, ...NOT_DRAFT };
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
      ...REALIZATIONS,
      lines: { orderBy: BY_POSITION, select: { id: true, mode: true, value: true, contextId: true } },
    },
  });
  for (const entry of upcoming) {
    // A forecast's occurrences still expected, their parts not realized (from today; a simple one overdue too); an
    // actual entry on its date.
    const lines = entry.lines.map((line) => ({ ...line, value: fromDecimal(line.value) }));
    const read = occurringForecast(entry);
    const dates = entry.status === 'FORECAST' ? forecastOccurrences(read, today, until, true) : [{ date: formatDay(entry.date), amount: fromDecimal(entry.amount), pending: splitParts(fromDecimal(entry.amount), lines) }];
    const onCard = entry.debitMonth ? { date: read.date, debitMonth: monthOfDate(entry.debitMonth), rule: entry.status === 'FORECAST' ? read.rule : null } : null;
    for (const { date, amount, pending } of dates) {
      items.push({
        parts: entryParts(amount, entry.contextId, lines, pending),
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
        cardId: entry.cardId,
        debitMonth: onCard && occurrenceDebitMonth(onCard, date),
        draft: entry.draft,
      });
    }
  }

  // Debits of the cards: still expected on their day in theory (overdue: today), or ticked « prélèvement effectué » on
  // a day after today (on or before it: in the actual balance). Never in the budgets: no part.
  const debits = await cardDebits({ accountIds, toMonth: monthOfDay(until) });
  for (const debit of debits) {
    if (debit.doneOn ? debit.doneOn <= today || debit.doneOn > until : debit.day > until) continue;
    items.push({
      ...base,
      date: expected(debit.date),
      dueDate: debit.date,
      label: cardDebitLabel(debit.label),
      payerName: null,
      amount: debit.amount,
      kind: 'CARD_DEBIT',
      overdue: !debit.doneOn && debit.day < today,
      accountId: debit.accountId,
      archived: debit.archived,
      parts: [],
      cardId: debit.cardId,
      debitMonth: debit.month,
      debitDoneOn: debit.doneOn,
    });
  }

  /**
   * Item of a document still due: on the day it is payable (`payableOn`: its due date, else its issue date), expected
   * today once passed; an invoice late as `isInvoiceLate` says, a credit note past due expected today too.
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
    const days = dueDays(document);
    const date = payableOn(days);
    const credit = document.type === 'CREDIT_NOTE';
    return {
      ...base,
      date: expected(date),
      dueDate: date,
      label: fitName(`${credit ? 'Avoir' : 'Facture'} ${document.number}${importedOne ? ' (importé)' : ''} — `, clientName),
      amount: (credit ? -1 : 1) * balance,
      // Money out owed to the client is not late, only expected today.
      overdue: credit ? date < today : isInvoiceLate(days, balance, today),
      archived: document.archivedAt !== null,
      credit,
    };
  };

  // Documents and recurring invoices: of the account asked for (their account of collection), or all of them.
  const ofAccount = accountId ? { collectionAccountId: accountId } : {};
  // What is due on final documents.
  const documentDue = await documentBalances();
  const due = await prisma.accountingDocument.findMany({
    where: { id: { in: [...documentDue.entries()].filter(([, item]) => item.balance > 0).map(([id]) => id) }, ...ofAccount },
    select: { id: true, type: true, number: true, issueDate: true, dueDate: true, archivedAt: true, collectionAccountId: true, client: { select: { name: true } } },
  });
  for (const document of due) {
    const { credit, ...item } = dueItem(document, documentDue.get(document.id)?.balance ?? 0, document.client.name, false);
    items.push({ ...item, parts: everyday(item.amount), payerName: document.client.name, kind: credit ? 'CREDIT_NOTE' : 'INVOICE', documentId: document.id, accountId: document.collectionAccountId });
  }
  const importedDue = await importedBalances();
  const imported = await prisma.importedDocument.findMany({
    where: { id: { in: [...importedDue.entries()].filter(([, item]) => item.balance > 0).map(([id]) => id) }, ...ofAccount },
    select: { id: true, type: true, number: true, issueDate: true, dueDate: true, archivedAt: true, collectionAccountId: true, clientName: true, client: { select: { name: true } } },
  });
  for (const document of imported) {
    const payerName = document.client?.name ?? document.clientName ?? null;
    const { credit: _credit, ...item } = dueItem(document, importedDue.get(document.id)?.balance ?? 0, payerName ?? '', true);
    items.push({ ...item, parts: everyday(item.amount), payerName, kind: 'IMPORTED', importedDocumentId: document.id, accountId: document.collectionAccountId });
  }

  // Invoices of recurring invoices not issued yet (those to issue of days past too), paid after the same delay as their
  // model; none of a paused one, nor of a draft.
  const recurring = await prisma.recurringInvoice.findMany({
    where: { active: true, archivedAt: null, ...NOT_DRAFT, nextDate: { not: null }, ...(accountId && { template: ofAccount }) },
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
        accountId: schedule.template.collectionAccountId,
      });
    }
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

  // Past: actual balance day by day, then the forecast, of each account and of them all.
  const start = from < today ? from : today;
  const [balances, before] = await Promise.all([accountBalances(accounts, today), accountBalances(accounts, addDays(start, -1))]);
  // A movement on a card: the debit of its card counts instead, on the day it was ticked « prélèvement effectué ».
  const past = await prisma.treasuryEntry.findMany({
    where: { accountId: { in: accountIds }, status: 'ACTUAL', cardId: null, date: { gte: parseDay(start), lte: parseDay(today) } },
    select: { date: true, amount: true, accountId: true },
  });
  // As the balance counts them: from the opening of their account.
  const openingOf = openingDays(accounts);
  const pastDebits = debits.filter((debit) => debit.doneOn && debit.doneOn >= start && debit.doneOn <= today && debit.doneOn >= (openingOf.get(debit.accountId) ?? ''));
  const curves = balanceSeries({
    perAccount: options.perAccount ?? false,
    start,
    today,
    until,
    accounts: accounts.map((account, index) => ({
      id: account.id,
      openingDate: formatDay(account.openingDate),
      openingBalance: decimalCents(account.openingBalance),
      before: before[index],
      balance: balances[index],
    })),
    past: [
      ...past.map((entry) => ({ date: formatDay(entry.date), amount: decimalCents(entry.amount), accountId: entry.accountId })),
      ...pastDebits.map((debit) => ({ date: debit.date, amount: debit.amount, accountId: debit.accountId })),
    ],
    // A document collected on an account not counted (archived) counts as one without account; a movement on a card
    // does not count (the debit of its card does); a draft counts nowhere.
    expected: items.filter((item) => movesAccount(item) && !item.draft).map((item) => ({ date: item.date, amount: item.amount, accountId: item.accountId && accountIds.includes(item.accountId) ? item.accountId : null })),
  });
  return { balance: sumOf(balances, (value) => value), series: curves.series, items, accounts: curves.accounts };
}

/**
 * Deletes every move of the current workspace and its settlements, settlements first (they hold the moves and the
 * documents), then its cards (they hold the accounts and the payment methods): the deletion of the workspace, inside
 * its transaction, before the cascade takes the rest.
 * @returns {Promise<void>}
 */
export async function deleteAllTreasuryMoves(): Promise<void> {
  await prisma.treasuryAllocation.deleteMany();
  await prisma.treasuryEntry.deleteMany();
  await prisma.treasuryCard.deleteMany();
}

/** Message of the error refusing an actual entry as a draft: only a forecast is one. */
export const FORECAST_DRAFT_MESSAGE = 'Seule une prévision peut être un brouillon.';

/**
 * Refuses an actual entry as a draft (BAD_USER_INPUT `FORECAST_DRAFT_MESSAGE`): created as one, made one, or a draft
 * made actual.
 * @param {string} status Status of the entry.
 * @param {string} [field] Field of the error. Optional. Default = a toast.
 * @returns {void}
 */
function refuseActualDraft(status: string, field?: string): void {
  if (status !== 'FORECAST') throw field ? fieldError(field, FORECAST_DRAFT_MESSAGE) : clientError('BAD_USER_INPUT', FORECAST_DRAFT_MESSAGE);
}

/** What tells whether an entry is pointed: itself, one of its occurrences, one of its lines or of their parts in its occurrences. */
const ANY_POINTING = {
  pointed: true,
  pointedOccurrences: { select: { day: true }, take: 1 },
  lines: { where: { OR: [{ pointed: true }, { pointedOccurrences: { some: {} } }] }, select: { id: true }, take: 1 },
} satisfies Prisma.TreasuryEntrySelect;

/**
 * Refuses entries made drafts when one is an actual entry (`FORECAST_DRAFT_MESSAGE`), or a forecast pointed: itself,
 * one of its occurrences or lines, or the part of a line in an occurrence (`POINTED_DRAFT_MESSAGE`: a draft counts
 * nowhere, a statement neither) (`setDraft`).
 * @param {string[]} ids Entries changing state.
 * @param {boolean} draft Made drafts (else active: nothing checked).
 * @returns {Promise<void>}
 */
export async function assertEntriesDraftable(ids: string[], draft: boolean): Promise<void> {
  if (!draft) return;
  for (const entry of await prisma.treasuryEntry.findMany({ where: { id: { in: ids } }, select: { status: true, ...ANY_POINTING } })) {
    refuseActualDraft(entry.status);
    if (entry.pointed || entry.pointedOccurrences.length || entry.lines.length) throw clientError('BAD_USER_INPUT', POINTED_DRAFT_MESSAGE);
  }
}

/** Writes of the draft state of the forecasts and budgets of the treasury. */
export const TREASURY_DRAFT_WRITES = {
  TREASURY_ENTRY: (ids, draft) => prisma.treasuryEntry.updateMany(draftedRows(ids, draft)),
  TREASURY_BUDGET: (ids, draft) => prisma.treasuryBudget.updateMany(draftedRows(ids, draft)),
} satisfies Partial<DraftWrites>;

/** Writes of the archive of the elements of the treasury archived through the generic mutation (`setArchived`). */
export const TREASURY_ARCHIVE_WRITES = {
  TREASURY_ENTRY: (ids, archivedAt) => prisma.treasuryEntry.updateMany(archivedRows(ids, archivedAt)),
  TREASURY_BUDGET: (ids, archivedAt) => prisma.treasuryBudget.updateMany(archivedRows(ids, archivedAt)),
  TREASURY_RELATION: (ids, archivedAt) => prisma.treasuryRelation.updateMany(archivedRows(ids, archivedAt)),
  TREASURY_ACCOUNT: (ids, archivedAt) => prisma.treasuryAccount.updateMany(archivedRows(ids, archivedAt)),
  TREASURY_PAYMENT_METHOD: (ids, archivedAt) => prisma.treasuryPaymentMethod.updateMany(archivedRows(ids, archivedAt)),
  TREASURY_COUNTERPARTY: (ids, archivedAt) => prisma.treasuryCounterparty.updateMany(archivedRows(ids, archivedAt)),
  TREASURY_CARD: (ids, archivedAt) => prisma.treasuryCard.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;

/** Writes of the accounts as a settings list (their look and order). */
export const TREASURY_ACCOUNT_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.treasuryAccount.update({ where: { id }, data }),
};
