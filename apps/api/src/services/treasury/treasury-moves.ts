import {
  DEBIT_MONTH_BEFORE_DATE,
  debitMonthBefore,
  DRAFT_MOVED_MESSAGE,
  formatDay,
  formatOptionalDay,
  fromCents,
  groupEntriesSchema,
  MARKDOWN_MAX,
  MARKDOWN_TOO_LONG,
  monthOfDate,
  monthOfDay,
  moveIntoSplitSchema,
  parseDay,
  parseOptionalDay,
  roundNumber,
  SETTLED_OVER_AMOUNT,
  SMALLEST_DECIMAL,
  splitAmounts,
  splitTargetKind,
  storedRepetition,
  sumOf,
  TOO_MANY_LINES,
  TREASURY_LINES_MAX,
  type GroupEntriesInput,
  type MoveIntoSplitInput,
  type SplitTargetKind,
  type TreasuryEntryLineInput,
  type TreasuryLineMode,
  type TreasuryRealizedPart,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { lockEntries } from './treasury-locks';
import type { Prisma, TreasuryEntry } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, parseInput } from '../../graphql/errors';
import { syncPaymentStatus } from '../accounting/document-tracking';
import { assertActive, refuseArchived } from '../core/archive';
import { BY_POSITION } from '../core/ordering';
import { CATEGORY_ID, categoryIdsOf, connectIds, idsOf, linkedIds, linkRows, orderedPair, relinkRows } from '../core/relations';
import { LINKED_DOCUMENTS_SELECT, linkedDocumentIds } from '../projects/linked-documents';
import { ENTRY_LINKS, LINE_LINKS, lineEntryIds, linkedBothWays, linkingLineIds } from './treasury-links';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { moveEntryLinks } from '../shopping/entry-moves';
import { moveComments } from '../core/comments';
import { cardOfMovement } from './treasury-cards';
import { assertMethodFor, fittingMethod } from './treasury-settings';

/** Refusal of documents settled the wrong way: money in settles invoices, money out refunds credit notes. */
export const WRONG_SETTLEMENT_WAY = 'Une entrée règle des factures, une sortie rembourse des avoirs.';

/** Refusal of a target that is not an actual entry (a forecast, an entry gone). */
const ACTUAL_TARGET = 'Choisissez un mouvement réel.';

/** Refusal of a forecast taking actual entries moved: only an actual entry takes them. */
const ACTUAL_INTO_ACTUAL = 'Un mouvement réel ne va que dans un mouvement réel.';

/** Refusal of a repeated forecast moved: its occurrences are realized one by one. */
export const REPEATED_NOT_MOVED = 'Une prévision répétée se réalise par « Réaliser ».';

/** Refusal of entries of several cards or months of debit, or on a card and off any, put together into a split. */
export const CARD_MIX = 'Choisissez des mouvements d’une même carte et d’un même mois de prélèvement, ou hors de toute carte.';

/** Refusal of entries on a card put into the split of an entry of another card or month of debit. */
export const CARD_MOVE_TARGET = 'Des mouvements sur une carte vont dans un mouvement de la même carte et du même mois de prélèvement.';

/** A deferred debit card and the month it debits (none: repeated forecasts copied only, each occurrence its own month). */
interface CardMonth {
  cardId: string;
  /** YYYY-MM; none for repeated forecasts alone. */
  debitMonth: string | null;
}

/** An entry put into a split, as `commonCard` reads it. */
type CardOfMoved = { cardId: string | null; debitMonth: Date | null; recurrence: Prisma.JsonValue | null; exceptions: Prisma.JsonValue };

/**
 * Card and month of debit of entries put together into a split (moved, or grouped): the same for all, or none when
 * none is on a card; a repeated forecast (copied) on a card has no month of its own (each occurrence its own): only its
 * card counts. A mix (several cards or months, some on a card and others off any) is refused (`CARD_MIX`).
 * @param {readonly CardOfMoved[]} entries Entries.
 * @returns {CardMonth | null} Their card and month, none off any card.
 */
function commonCard(entries: readonly CardOfMoved[]): CardMonth | null {
  const cards = new Set(entries.map((entry) => entry.cardId ?? ''));
  const once = entries.filter((entry) => entry.cardId && entry.debitMonth && !storedRepetition(entry.recurrence, entry.exceptions));
  const months = new Set(once.map((entry) => monthOfDate(entry.debitMonth as Date)));
  if (cards.size > 1 || months.size > 1) throw fieldError('entryIds', CARD_MIX);
  const [first] = entries;
  return first?.cardId ? { cardId: first.cardId, debitMonth: [...months][0] ?? null } : null;
}

/**
 * Whether an entry is on a card for a month (any month of the card when the month is none).
 * @param {{ cardId: string | null, debitMonth: Date | null }} entry Entry.
 * @param {CardMonth} card Card and month.
 * @returns {boolean} On it.
 */
const onCardMonth = (entry: { cardId: string | null; debitMonth: Date | null }, card: CardMonth): boolean =>
  entry.cardId === card.cardId && (card.debitMonth === null || (entry.debitMonth !== null && monthOfDate(entry.debitMonth) === card.debitMonth));

/** Occurrence of a repeated forecast (or a part of it) realized by an entry or a line. */
export interface Realized {
  forecastId: string;
  /** Day of the rule realized. */
  date: string;
  /** Part realized: all of it, a line of the forecast, what its lines leave. */
  part: TreasuryRealizedPart;
  /** Part `LINE`: the line of the forecast. */
  lineId: string | null;
  /** Part `LINE`: what that line expected (signed, cents). */
  expected: number | null;
  /** Also what the lines of the forecast leave (`REST`), paid with nothing left for it. Optional. Default = no. */
  withRest?: boolean;
}

/** Field of a line, given (`TreasuryEntryLineInput` without its optional or empty forms). */
type Given<K extends keyof TreasuryEntryLineInput> = Exclude<TreasuryEntryLineInput[K], undefined>;

/**
 * Fields a line of a split has (its id, unit and amount apart), each given: those of `TreasuryEntryLineInput` (its own
 * day, none: the day of its entry; its links, lines of other entries both ways and whole entries), and the occurrence
 * of a forecast it realizes, and its pointing (ticked off against a statement).
 */
type LineFields = { [K in Exclude<keyof TreasuryEntryLineInput, 'id' | 'mode' | 'value'>]-?: Given<K> } & { realized: Realized | null; pointed: boolean };

/** Line of an entry moved into the split of another one, as read. */
export interface SourceLine extends LineFields {
  id: string;
  mode: TreasuryLineMode;
  value: number;
}

/** Entry moved into the split of another one (or a forecast realized there), as read. */
export interface SourceEntry {
  id: string;
  label: string;
  /** Execution day. */
  date: string;
  /** Signed amount, in euros. */
  amount: number;
  note: string | null;
  categoryIds: string[];
  contextId: string | null;
  projectId: string | null;
  counterpartyId: string | null;
  url: string | null;
  libraryDocumentIds: string[];
  projectResourceIds: string[];
  /** Whole entries linked to it (both ways). */
  linkedEntryIds: string[];
  /** Lines of other entries linked to it as a whole. */
  linkedLineIds: string[];
  realized: Realized | null;
  /** Ticked off against a statement (an actual entry only). */
  pointed: boolean;
  lines: SourceLine[];
}

/** New line of the split of the entry others are moved into. */
export interface MovedLine extends LineFields {
  /** Lines and entries it stands for (now in the target: links between them dropped). */
  from: string[];
  /** An amount (signed, euros), or a percentage of the amount of the target (a line of no amount once rounded). */
  mode: TreasuryLineMode;
  value: number;
}

/**
 * Percentage of an amount (the target) worth what a percentage of another one (the source) is: a line in percent of
 * no amount once rounded keeps its share, not zero (5 decimals; at least 0.00001 in its sign).
 * @param {number} percent Percentage of the source.
 * @param {number} sourceAmount Amount of the source.
 * @param {number} targetAmount Amount of the target.
 * @returns {number} Percentage of the target.
 */
export function relativePercent(percent: number, sourceAmount: number, targetAmount: number): number {
  const share = (percent * sourceAmount) / targetAmount;
  return roundNumber(share) || Math.sign(share) * SMALLEST_DECIMAL;
}

/**
 * Lines an entry becomes in the split of another one, in amounts: not split, one line of its label, amount, categories,
 * context, project, counterparty, link, documents, links and occurrence realized; split, a line for each of its lines
 * (their amount, percentages applied; their own fields, the label, counterparty and link of the entry when they have
 * none), then what they leave (« non réparti ») as a line of its label, without categories. A line takes the day of
 * the entry when it has none of its own and the entry is not of the day of the target. Each line keeps the pointing of
 * what it stands for: the entry not split, its line; what the lines leave, the entry's. The links to the entry as a
 * whole go to its line when not split; split, they link what its lines leave and go to the line of it (none when its
 * lines leave nothing: dropped, they offset nothing); the occurrence it realizes, to its first line realizing none. A line in percent of no amount once rounded is kept, in
 * percent of the target (`relativePercent`); what the lines leave, only when it is not nothing.
 * @param {SourceEntry} source Entry.
 * @param {{ date: string, amount: number }} target Execution day and amount of the target.
 * @returns {MovedLine[]} Lines, in order.
 */
export function movedLines(source: SourceEntry, target: { date: string; amount: number }): MovedLine[] {
  const ownDate = source.date === target.date ? null : source.date;
  const whole: MovedLine = {
    from: [],
    label: source.label,
    mode: 'AMOUNT',
    value: source.amount,
    memberId: null,
    relationId: null,
    loan: false,
    date: ownDate,
    categoryIds: source.categoryIds,
    contextId: source.contextId,
    projectId: source.projectId,
    counterpartyId: source.counterpartyId,
    url: source.url,
    libraryDocumentIds: source.libraryDocumentIds,
    projectResourceIds: source.projectResourceIds,
    linkedLineIds: [],
    linkedEntryIds: [],
    realized: null,
    // Its pointing goes to the line standing for it (and to what its lines leave).
    pointed: source.pointed,
  };
  let lines: MovedLine[] = [whole];
  if (source.lines.length) {
    const { amounts, remainder } = splitAmounts(source.amount, source.lines);
    lines = source.lines.map(({ id, mode, value, ...line }, index) => ({
      ...line,
      from: [id],
      ...(mode === 'PERCENT' && amounts[index] === 0 ? { mode, value: relativePercent(value, source.amount, target.amount) } : { mode: 'AMOUNT' as const, value: fromCents(amounts[index]) }),
      label: line.label ?? source.label,
      date: line.date ?? ownDate,
      counterpartyId: line.counterpartyId ?? source.counterpartyId,
      url: line.url ?? source.url,
    }));
    // What its lines leave: a line of its own, without categories.
    const left = { ...whole, value: fromCents(remainder), categoryIds: [], contextId: null, projectId: null, libraryDocumentIds: [], projectResourceIds: [] };
    if (remainder) lines = [...lines, left];
  }
  if (!lines.length) return [];
  // The entry as a whole (the links to it): the line of the entry not split, or of what the lines of a split one leave;
  // a split one whose lines leave nothing has none (the links to it, which offset nothing, are dropped).
  const holder = !source.lines.length ? 0 : lines.length > source.lines.length ? lines.length - 1 : null;
  if (holder !== null) {
    lines[holder] = {
      ...lines[holder],
      from: [...lines[holder].from, source.id],
      linkedEntryIds: [...lines[holder].linkedEntryIds, ...source.linkedEntryIds],
      linkedLineIds: [...lines[holder].linkedLineIds, ...source.linkedLineIds],
    };
  }
  const free = lines.findIndex((line) => !line.realized);
  // A line realizes one occurrence (or part) at most: refused rather than lost.
  if (source.realized && free < 0) throw fieldError('entryIds', `« ${source.label} » réalise une prévision et chacune de ses lignes aussi : réalisez-la autrement, ou retirez l’une de ces réalisations.`);
  if (source.realized) lines[free] = { ...lines[free], realized: source.realized };
  return lines;
}

/** What an entry not split yet holds of its own that a split entry holds on its lines: its documents and links. */
export interface OwnParts {
  libraryDocumentIds: string[];
  projectResourceIds: string[];
  /** Whole entries linked to it (both ways). */
  linkedEntryIds: string[];
  /** Lines of other entries linked to it as a whole. */
  linkedLineIds: string[];
}

/**
 * First lines of an entry that was not split: its supporting documents and its links, which a split entry holds on its
 * lines only, go to the first; nothing else is given to the lines (they keep their own values).
 * @param {MovedLine[]} lines New lines.
 * @param {OwnParts} own What the entry held.
 * @returns {MovedLine[]} Lines.
 */
export function withOwnParts(lines: MovedLine[], own: OwnParts): MovedLine[] {
  return lines.map((line, index) =>
    index === 0
      ? {
          ...line,
          libraryDocumentIds: [...line.libraryDocumentIds, ...own.libraryDocumentIds],
          projectResourceIds: [...line.projectResourceIds, ...own.projectResourceIds],
          linkedEntryIds: [...line.linkedEntryIds, ...own.linkedEntryIds],
          linkedLineIds: [...line.linkedLineIds, ...own.linkedLineIds],
        }
      : line,
  );
}

/** Links of the new lines once their ids are known: pairs of lines (stored once), and whole entries of each line. */
export interface ResolvedLinks {
  /** Pairs of lines, each once (`orderedPair`). */
  lines: [string, string][];
  /** Whole entries linked to each new line, by its id. */
  entries: Map<string, string[]>;
}

/**
 * Links of the new lines of a split, once created: a link to an entry or a line moved (with them, or the target's own
 * as a whole given to its first line) goes to the new line standing for it, line to line (two lines of an entry may be
 * linked); to an entry moved that no line stands for (split, its lines leaving nothing), it is dropped; to the
 * target's lines, it stays; to the target as a whole, it is dropped (a line does not link its own entry); the others
 * stay.
 * @param {readonly MovedLine[]} lines New lines.
 * @param {readonly string[]} ids Their ids, in the same order.
 * @param {{ id: string }} target Entry they are lines of.
 * @param {readonly string[]} [moved] Entries moved (or realized) into it. Optional. Default = none.
 * @returns {ResolvedLinks} Links.
 */
export function resolvedLinks(lines: readonly MovedLine[], ids: readonly string[], target: { id: string }, moved: readonly string[] = []): ResolvedLinks {
  const standing = new Map(lines.flatMap((line, index) => line.from.map((from) => [from, ids[index]] as const)));
  const pairs = new Map<string, [string, string]>();
  const entries = new Map<string, string[]>();
  lines.forEach((line, index) => {
    const id = ids[index];
    for (const linked of [...line.linkedLineIds, ...line.linkedEntryIds]) {
      const other = standing.get(linked) ?? (line.linkedLineIds.includes(linked) ? linked : null);
      if (linked === target.id || other === id || (!other && moved.includes(linked))) continue;
      if (other) {
        const pair = orderedPair(id, other);
        pairs.set(pair.join(' '), pair);
      } else entries.set(id, [...new Set([...(entries.get(id) ?? []), linked])]);
    }
  });
  return { lines: [...pairs.values()], entries };
}

/** What is read of an entry moved into the split of another one (or whose lines are transferred). */
export const MOVED_ENTRY = {
  categories: CATEGORY_ID,
  ...LINKED_DOCUMENTS_SELECT,
  ...ENTRY_LINKS,
  allocations: { select: { documentId: true, amount: true, document: { select: { type: true } }, importedDocument: { select: { type: true } } } },
  lines: { orderBy: BY_POSITION, include: { categories: CATEGORY_ID, ...LINKED_DOCUMENTS_SELECT, ...LINE_LINKS } },
} as const;

/** An entry as `MOVED_ENTRY` reads it. */
export type MovedEntry = Prisma.TreasuryEntryGetPayload<{ include: typeof MOVED_ENTRY }>;

/**
 * Occurrence of a forecast an entry or a line realizes, as read.
 * @param {{ realizedForecastId: string | null, realizedDate: Date | null }} row Entry or line.
 * @returns {Realized | null} Occurrence, none when it realizes none.
 */
const realizedOf = (row: {
  realizedForecastId: string | null;
  realizedDate: Date | null;
  realizedPart: TreasuryRealizedPart;
  realizedLineId: string | null;
  realizedExpected: Prisma.Decimal | null;
  realizedWithRest: boolean;
}): Realized | null =>
  row.realizedForecastId && row.realizedDate
    ? {
        forecastId: row.realizedForecastId,
        date: formatDay(row.realizedDate),
        part: row.realizedPart,
        lineId: row.realizedLineId,
        expected: row.realizedExpected === null ? null : decimalCents(row.realizedExpected),
        withRest: row.realizedWithRest,
      }
    : null;

/**
 * Columns of the occurrence (or part) an entry or a line realizes.
 * @param {Realized | null} realized Occurrence realized; none: nothing.
 * @returns {object} Columns.
 */
export const realizedColumns = (realized: Realized | null) => ({
  realizedForecastId: realized?.forecastId ?? null,
  realizedDate: parseOptionalDay(realized?.date),
  realizedPart: realized?.part ?? 'WHOLE',
  realizedLineId: realized?.lineId ?? null,
  realizedExpected: realized?.expected == null ? null : toDecimal(fromCents(realized.expected)),
  realizedWithRest: realized?.withRest ?? false,
});

/** A line as read, its links apart. */
type ReadLine = Omit<MovedEntry['lines'][number], 'links' | 'linkedBy' | 'linkedEntries'>;

/**
 * A line as `movedLines` takes it, its links apart (given by the caller).
 * @param {ReadLine} line Line read with its categories and documents.
 * @param {Pick<LineFields, 'linkedLineIds' | 'linkedEntryIds'>} links Its links.
 * @returns {SourceLine} Source line.
 */
export const lineSource = (line: ReadLine, links: Pick<LineFields, 'linkedLineIds' | 'linkedEntryIds'>): SourceLine => ({
  id: line.id,
  ...storedLineFields(line),
  realized: realizedOf(line),
  pointed: line.pointed,
  ...links,
});

/** A line of a forecast as read, with its links. */
type ForecastLineRead = ReadLine & Pick<MovedEntry['lines'][number], 'links' | 'linkedBy' | 'linkedEntries'>;

/**
 * A line of a forecast as realized (`lineSource`): without its own day (that of an occurrence is the one realized),
 * realizing nothing yet, not pointed (its pointing given by the caller when kept, `keepsPointing`); its links when
 * they go with it (a simple forecast: its line leaves it), else none.
 * @param {ForecastLineRead} line Line read with its categories, documents and links.
 * @param {boolean} withLinks Its links go with it.
 * @returns {SourceLine} Source line.
 */
export const forecastLineSource = (line: ForecastLineRead, withLinks: boolean): SourceLine => ({
  ...lineSource(line, withLinks ? { linkedLineIds: linkedBothWays(line), linkedEntryIds: lineEntryIds(line) } : { linkedLineIds: [], linkedEntryIds: [] }),
  date: null,
  realized: null,
  pointed: false,
});

/** A line as stored, with its categories (`CATEGORY_ID`) and documents (`LINKED_DOCUMENTS_SELECT`). */
type StoredLine = Pick<ReadLine, 'label' | 'mode' | 'value' | 'memberId' | 'relationId' | 'loan' | 'date' | 'contextId' | 'projectId' | 'counterpartyId' | 'url'> & {
  categories: readonly { categoryId: string }[];
  libraryDocuments: { id: string }[];
  projectResources: { resourceId: string }[];
};

/**
 * Fields of a stored line as its input gives them (its id, links and occurrence realized apart): what a change of its
 * entry goes over, and what a line moved keeps.
 * @param {StoredLine} line Line.
 * @returns {object} Fields.
 */
export function storedLineFields(line: StoredLine) {
  return {
    label: line.label,
    mode: line.mode,
    value: fromDecimal(line.value),
    memberId: line.memberId,
    relationId: line.relationId,
    loan: line.loan,
    date: formatOptionalDay(line.date),
    categoryIds: categoryIdsOf(line.categories),
    contextId: line.contextId,
    projectId: line.projectId,
    counterpartyId: line.counterpartyId,
    url: line.url,
    ...linkedDocumentIds(line),
  };
}

/**
 * A copy of an entry, as `movedLines` takes it: what « Dupliquer » keeps (label, amount, day, categories, context,
 * project, counterparty, link, supporting documents, lines), neither its links, nor the occurrence it realizes, nor its
 * description, nor its pointing (nor that of its lines).
 * @param {SourceEntry} source Entry.
 * @returns {SourceEntry} Copy.
 */
export function copiedSource(source: SourceEntry): SourceEntry {
  const unlinked = { linkedEntryIds: [], linkedLineIds: [], realized: null, pointed: false };
  return { ...source, ...unlinked, note: null, lines: source.lines.map((line) => ({ ...line, ...unlinked })) };
}

/**
 * An entry read with `MOVED_ENTRY`, as `movedLines` takes it.
 * @param {MovedEntry} entry Entry.
 * @returns {SourceEntry} Source.
 */
export function sourceOf(entry: MovedEntry): SourceEntry {
  return {
    id: entry.id,
    label: entry.label,
    date: formatDay(entry.date),
    amount: fromDecimal(entry.amount),
    note: entry.note,
    categoryIds: categoryIdsOf(entry.categories),
    contextId: entry.contextId,
    projectId: entry.projectId,
    counterpartyId: entry.counterpartyId,
    url: entry.url,
    ...linkedDocumentIds(entry),
    linkedEntryIds: linkedBothWays(entry),
    linkedLineIds: linkingLineIds(entry),
    realized: realizedOf(entry),
    pointed: entry.pointed,
    lines: entry.lines.map((line) => lineSource(line, { linkedLineIds: linkedBothWays(line), linkedEntryIds: lineEntryIds(line) })),
  };
}

/** What is read of the entry others are moved into (or lines appended to, `appendLines`). */
export const TARGET = {
  categories: CATEGORY_ID,
  ...LINKED_DOCUMENTS_SELECT,
  ...ENTRY_LINKS,
  lines: { select: { id: true, position: true, mode: true, value: true } },
  allocations: { select: { amount: true } },
} as const;

/** The entry others are moved into, as `TARGET` reads it. */
export type Target = Prisma.TreasuryEntryGetPayload<{ include: typeof TARGET }>;

/**
 * Entries a target may be: an actual entry; also a forecast not repeated (copies, or forecasts not repeated moved);
 * any (the new entry of a group).
 */
type TargetKind = SplitTargetKind | 'any';


/** Refusal of a target that is neither an actual entry nor a forecast not repeated. */
const COPY_TARGET = 'Choisissez un mouvement réel ou une prévision non répétée.';

/**
 * The entry others go into the split of, locked for the transaction under way (`lockEntries`; locked already with
 * the others by the callers, in the order of their ids): it exists, is neither archived nor a draft
 * (`DRAFT_MOVED_MESSAGE`), is of the kind allowed.
 * @param {string} id Entry.
 * @param {TargetKind} [kind] What it may be. Optional. Default = an actual entry.
 * @param {string} [notActual] Refusal of a forecast when it must be an actual entry. Optional. Default = « Choisissez un mouvement réel. ».
 * @returns {Promise<Target>} Entry.
 */
export async function splitTarget(id: string, kind: TargetKind = 'actual', notActual = ACTUAL_TARGET): Promise<Target> {
  await lockEntries([id]);
  const target = await prisma.treasuryEntry.findUnique({ where: { id }, include: TARGET });
  if (!target || (kind === 'actual' && target.status !== 'ACTUAL')) throw fieldError('targetId', target ? notActual : ACTUAL_TARGET);
  if (kind === 'notRepeated' && storedRepetition(target.recurrence, target.exceptions)) throw fieldError('targetId', COPY_TARGET);
  refuseArchived(target, 'targetId');
  if (target.draft) throw fieldError('targetId', DRAFT_MOVED_MESSAGE);
  return target;
}

/**
 * What is left of a target not split yet once lines come into it, as a line of its own: its label, its categories,
 * context and project, the amount its new lines leave (nothing left: 0, the line kept for them).
 * @param {Target} target Entry.
 * @param {readonly MovedLine[]} lines Lines coming into it.
 * @returns {MovedLine} Line.
 */
function ownLine(target: Target, lines: readonly MovedLine[]): MovedLine {
  const { remainder } = splitAmounts(fromDecimal(target.amount), lines);
  return {
    from: [],
    label: target.label,
    mode: 'AMOUNT',
    value: fromCents(remainder),
    memberId: null,
    relationId: null,
    loan: false,
    date: null,
    categoryIds: categoryIdsOf(target.categories),
    contextId: target.contextId,
    projectId: target.projectId,
    counterpartyId: null,
    url: null,
    libraryDocumentIds: [],
    projectResourceIds: [],
    linkedLineIds: [],
    linkedEntryIds: [],
    realized: null,
    // A new line: the target keeps its own pointing.
    pointed: false,
  };
}

/**
 * Description of the target once the sources are its lines: its own note followed by « label : note » of each.
 * @param {string | null} note Its note.
 * @param {readonly SourceEntry[]} sources Entries going into it.
 * @returns {string | null} Note.
 */
function joinedNote(note: string | null, sources: readonly SourceEntry[]): string | null {
  const joined = [note, ...sources.filter((source) => source.note).map((source) => `${source.label} : ${source.note}`)].filter(Boolean).join('\n');
  if (joined.length > MARKDOWN_MAX) throw fieldError('note', MARKDOWN_TOO_LONG);
  return joined || null;
}

/**
 * Appends entries (moved, or a forecast realized) to the split of a target, in one transaction with what the caller
 * does: their lines after its own (`movedLines`, `appendLines`), the links redirected, their notes after its own.
 * @param {Target} target Entry.
 * @param {readonly SourceEntry[]} sources Entries, in order.
 * @returns {Promise<void>}
 */
async function appendToSplit(target: Target, sources: readonly SourceEntry[]): Promise<void> {
  const lines = sources.flatMap((source) => movedLines(source, { date: formatDay(target.date), amount: fromDecimal(target.amount) }));
  await appendLines(target, lines, { note: joinedNote(target.note, sources), moved: sources.map((source) => source.id) });
}

/** How lines are appended to a split (`appendLines`). */
export interface AppendOptions {
  /** Description of the entry once they are in it. */
  note: string | null;
  /** Entries the lines come from (their links to each other dropped). Optional. Default = none. */
  moved?: readonly string[];
}

/**
 * Appends lines to the split of an entry (locked by the caller, read with `TARGET`), in the transaction of the caller:
 * after its own lines, the links redirected (`resolvedLinks`). A target not split yet with categories, a context or a
 * project of its own keeps them on what is left of it, a line of its label first (`ownLine`, at 0 when nothing is left); its documents and links
 * go to its first line (`withOwnParts`), but the lines linked to it, which stay on it (linked to what its lines leave)
 * when it gets no line of its own. At most `TREASURY_LINES_MAX` lines; the new lines may take its split past its
 * amount (never refused). The one
 * write of new lines into a split: entries moved, a forecast realized, the lines of a shopping list or order. No line:
 * nothing written.
 * @param {Target} target Entry.
 * @param {MovedLine[]} incoming Lines, in order.
 * @param {AppendOptions} options Its description after, entries moved.
 * @returns {Promise<void>}
 */
export async function appendLines(target: Target, incoming: MovedLine[], { note, moved = [] }: AppendOptions): Promise<void> {
  // Nothing coming in: the entry stays as it is (its documents, links, categories, context and project too).
  if (!incoming.length) return;
  const split = target.lines.length > 0;
  let lines = incoming;
  // Not split yet, with categories, a context or a project of its own: they stay on what is left of it, a line.
  const own = !split && (target.categories.length > 0 || target.contextId !== null || target.projectId !== null);
  if (own) lines = [ownLine(target, lines), ...lines];
  if (!split) {
    lines = withOwnParts(lines, {
      libraryDocumentIds: idsOf(target.libraryDocuments),
      projectResourceIds: linkedIds(target.projectResources, 'resourceId'),
      linkedEntryIds: linkedBothWays(target),
      // Lines linked to it: to its own line when it gets one, else they stay on it (linked to what its lines leave).
      linkedLineIds: own ? linkingLineIds(target) : [],
    });
  }
  if (target.lines.length + lines.length > TREASURY_LINES_MAX) throw clientError('BAD_USER_INPUT', TOO_MANY_LINES);
  const start = Math.max(-1, ...target.lines.map((line) => line.position)) + 1;
  const ids: string[] = [];
  for (const [index, line] of lines.entries()) {
    const created = await prisma.treasuryEntryLine.create({
      data: {
        entryId: target.id,
        position: start + index,
        label: line.label,
        mode: line.mode,
        value: toDecimal(line.value),
        memberId: line.memberId,
        relationId: line.relationId,
        loan: line.loan,
        date: parseOptionalDay(line.date),
        contextId: line.contextId,
        projectId: line.projectId,
        counterpartyId: line.counterpartyId,
        url: line.url,
        pointed: line.pointed,
        ...realizedColumns(line.realized),
        categories: linkRows('categoryId', line.categoryIds),
        libraryDocuments: { connect: connectIds(line.libraryDocumentIds) },
        projectResources: linkRows('resourceId', line.projectResourceIds),
      },
      select: { id: true },
    });
    ids.push(created.id);
  }
  const links = resolvedLinks(lines, ids, target, moved);
  for (const [from, to] of links.lines) await prisma.treasuryEntryLine.update({ where: { id: from }, data: { links: linkRows('toId', [to]) } });
  for (const [id, entryIds] of links.entries) await prisma.treasuryEntryLine.update({ where: { id }, data: { linkedEntries: linkRows('entryId', entryIds) } });
  await prisma.treasuryEntry.update({
    where: { id: target.id },
    data: {
      note,
      // Split now: its documents and links are on its first line (its own one, with its categories, context and project).
      ...(own && { categories: relinkRows('categoryId', []), contextId: null, projectId: null }),
      ...(!split && {
        libraryDocuments: { set: [] },
        projectResources: { deleteMany: {} },
        links: { deleteMany: {} },
        linkedBy: { deleteMany: {} },
        ...(own && { linkedByLines: { deleteMany: {} } }),
      }),
    },
  });
}

/**
 * Entries chosen to go into the split of another one, read in their order of date: each exists and none is a draft
 * (`DRAFT_MOVED_MESSAGE`, copied or not); moved, none is archived nor a repeated forecast (copied, any is).
 * @param {readonly string[]} ids Entries.
 * @param {boolean} copy They are copied (they stay).
 * @returns {Promise<MovedEntry[]>} Entries.
 */
async function movedEntries(ids: readonly string[], copy: boolean): Promise<MovedEntry[]> {
  const entries = await prisma.treasuryEntry.findMany({ where: { id: { in: [...ids] } }, include: MOVED_ENTRY, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] });
  if (entries.length !== ids.length) throw notFound('Mouvement', 'entryIds');
  if (entries.some((entry) => entry.draft)) throw fieldError('entryIds', DRAFT_MOVED_MESSAGE);
  for (const entry of copy ? [] : entries) {
    refuseArchived(entry, 'entryIds');
    if (storedRepetition(entry.recurrence, entry.exceptions)) throw fieldError('entryIds', REPEATED_NOT_MOVED);
  }
  return entries;
}

/**
 * Moves entries into the split of a target (`appendToSplit`) and deletes them; what is theirs goes to the target: the
 * documents they settle (the way and the amount of the target checked; their payment status recomputed), their
 * comments, their shopping lists and orders, the returns they refund. Their payment method and client are lost. Copied (`copy`), their copies only are
 * lines of it (`copiedSource`) and they stay as they are.
 * @param {Target} target Entry.
 * @param {readonly MovedEntry[]} entries Entries.
 * @param {boolean} copy They are copied.
 * @returns {Promise<void>}
 */
async function moveInto(target: Target, entries: readonly MovedEntry[], copy: boolean): Promise<void> {
  const ids = entries.map((entry) => entry.id);
  if (copy) return appendToSplit(target, entries.map((entry) => copiedSource(sourceOf(entry))));
  const allocations = entries.flatMap((entry) => entry.allocations);
  const incoming = decimalCents(target.amount) > 0;
  if (allocations.some((allocation) => ((allocation.document ?? allocation.importedDocument)?.type === 'CREDIT_NOTE') === incoming)) throw fieldError('targetId', WRONG_SETTLEMENT_WAY);
  const settled = sumOf([...target.allocations, ...allocations], (allocation) => decimalCents(allocation.amount));
  if (settled > Math.abs(decimalCents(target.amount))) throw fieldError('targetId', SETTLED_OVER_AMOUNT);
  await appendToSplit(target, entries.map(sourceOf));
  const moved = { where: { entryId: { in: ids } }, data: { entryId: target.id } };
  await prisma.treasuryAllocation.updateMany(moved);
  await moveEntryLinks(ids, target.id);
  await moveComments({ treasuryEntryId: { in: ids } }, 'TREASURY_ENTRY', target.id, null);
  await prisma.treasuryEntry.deleteMany({ where: { id: { in: ids } } });
  await syncPaymentStatus(allocations.map((allocation) => allocation.documentId));
}

/**
 * Puts entries into the split of an actual entry (purchases entered one by one become lines of the entry paying them
 * at once, so that they do not count twice): each becomes lines of it (`movedLines`; its payment method and client
 * lost, the target keeping its own; entries on a deferred debit card, all of the same card and month, go into an entry
 * of that card and month only, a mix refused: `commonCard`), its settled documents, description, comments and shopping lists and orders go to it, then it is deleted. Forecasts not repeated
 * only may also go into a forecast not repeated; an actual entry goes into an actual entry only. Copied (`copy`), each
 * stays and its copy becomes lines of an actual entry or of a forecast not repeated. All or nothing.
 * @param {MoveIntoSplitInput} input Entries and target.
 * @returns {Promise<TreasuryEntry>} Target.
 */
export async function moveEntriesIntoSplit(input: MoveIntoSplitInput): Promise<TreasuryEntry> {
  const { entryIds, targetId, copy } = parseInput(moveIntoSplitSchema, input);
  if (entryIds.includes(targetId)) throw fieldError('targetId', 'Choisissez un mouvement qui n’est pas parmi ceux déplacés.');
  return inTransaction(async () => {
    // The target and the entries moved locked first, in the order of their ids.
    await lockEntries([targetId, ...entryIds]);
    const entries = await movedEntries(entryIds, copy);
    const card = commonCard(entries);
    const target = await splitTarget(targetId, splitTargetKind(entries, copy), ACTUAL_INTO_ACTUAL);
    // On a card: they stay in its debit of that month, into an entry of the same card and month.
    if (card && !onCardMonth(target, card)) throw fieldError('targetId', CARD_MOVE_TARGET);
    await moveInto(target, entries, copy);
    return prisma.treasuryEntry.findUniqueOrThrow({ where: { id: targetId } });
  });
}

/**
 * Account of the new entry of a group, and its card: off any card, the account given (existing, not archived) and the
 * payment method the entries share when it fits the direction of the amount (`fittingMethod`; else none); on the
 * card of the entries grouped (all of the same card and month), that card and month, its account and payment method
 * whatever account is given (the card kept, archived or not, when they are moved; copied, not an archived one), the
 * payment method serving the direction of the amount, its day never after the month of debit (repeated forecasts
 * copied alone: the month of its day).
 * @param {{ accountId: string, date: string, amount: number, copy: boolean }} data Account, day and amount given, copied.
 * @param {CardMonth | null} card Card and month of the entries grouped; none off any card.
 * @param {readonly { methodId: string | null }[]} entries Entries grouped (their payment methods).
 * @returns {Promise<{ accountId: string, cardId?: string, debitMonth?: Date, methodId?: string }>} Columns.
 */
async function groupPlace(
  data: { accountId: string; date: string; amount: number; copy: boolean },
  card: CardMonth | null,
  entries: readonly { methodId: string | null }[],
): Promise<{ accountId: string; cardId?: string; debitMonth?: Date; methodId?: string }> {
  if (!card) {
    await assertActive(prisma.treasuryAccount, data.accountId, 'Compte', { field: 'accountId', missingField: 'accountId' });
    // The payment method the entries share, when it fits the direction of the new entry.
    const methods = new Set(entries.map((entry) => entry.methodId));
    const methodId = methods.size === 1 ? await fittingMethod(entries[0].methodId, data.amount > 0) : null;
    return { accountId: data.accountId, ...(methodId && { methodId }) };
  }
  // Repeated forecasts copied alone: debited the month of its day.
  const month = card.debitMonth ?? monthOfDay(data.date);
  if (debitMonthBefore(month, data.date)) throw fieldError('date', DEBIT_MONTH_BEFORE_DATE);
  // Moved, the entries leave the card for it (kept, archived or not); copied, a new movement on it: not an archived one.
  const { accountId, methodId } = await cardOfMovement(card.cardId, data.copy ? null : card.cardId);
  await assertMethodFor(methodId, data.amount > 0);
  return { accountId, cardId: card.cardId, debitMonth: parseDay(`${month}-01`), methodId };
}

/**
 * Groups entries into a new entry of an account, day, label and amount, their lines (`moveEntriesIntoSplit`): an
 * actual entry when they all are, a forecast when they all are forecasts (simple ones, or any when copied); a mix is
 * refused. On a deferred debit card when they all are, of the same card and month (`groupPlace`); a mix of cards,
 * months, or of entries on a card and off any, is refused. Copied (`copy`), they stay. All or nothing.
 * @param {GroupEntriesInput} input Entries and the new entry.
 * @returns {Promise<TreasuryEntry>} New entry.
 */
export async function groupEntries(input: GroupEntriesInput): Promise<TreasuryEntry> {
  const data = parseInput(groupEntriesSchema, input);
  return inTransaction(async () => {
    // The entries grouped locked first, in the order of their ids (the new entry is the transaction's own).
    await lockEntries(data.entryIds);
    const entries = await movedEntries(data.entryIds, data.copy);
    const statuses = new Set(entries.map((entry) => entry.status));
    if (statuses.size > 1) throw fieldError('entryIds', 'Groupez des mouvements réels, ou des prévisions simples.');
    const card = commonCard(entries);
    const date = parseDay(data.date);
    const { id } = await prisma.treasuryEntry.create({
      data: { status: entries[0].status, date, valueDate: date, label: data.label, amount: toDecimal(data.amount), ...(await groupPlace(data, card, entries)) },
      select: { id: true },
    });
    await moveInto(await splitTarget(id, 'any'), entries, data.copy);
    return prisma.treasuryEntry.findUniqueOrThrow({ where: { id } });
  });
}

/**
 * Realizes a forecast (or an occurrence of a repeated one) as lines of an actual entry, in the transaction of the
 * caller: its lines there (`movedLines`, the percentages applied to the amount given), carrying the occurrence realized
 * of a repeated forecast (on the first line), its note after that of the entry.
 * @param {string} targetId Actual entry.
 * @param {SourceEntry} forecast Forecast as realized: the day and amount given, the occurrence for a repeated one.
 * @returns {Promise<TreasuryEntry>} Actual entry.
 */
export async function realizeIntoSplit(targetId: string, forecast: SourceEntry): Promise<TreasuryEntry> {
  await appendToSplit(await splitTarget(targetId), [forecast]);
  return prisma.treasuryEntry.findUniqueOrThrow({ where: { id: targetId } });
}

/** A forecast as `realizedSource` reads it: its fields, categories and lines (with their categories and documents). */
export type ForecastSource = Pick<MovedEntry, 'id' | 'label' | 'note' | 'contextId' | 'projectId' | 'counterpartyId' | 'url' | 'categories' | 'links' | 'linkedBy' | 'linkedByLines' | 'lines'>;

/**
 * A forecast as `movedLines` takes it when realized into an entry: the day and amount of its realization, its fields
 * and lines (its supporting documents as a whole not taken, those of its lines taken), the occurrence it realizes; its
 * links, those of a simple forecast only (deleted: they go with what realizes it; a repeated one keeps them).
 * @param {ForecastSource} forecast Forecast read with its categories, links and lines.
 * @param {{ date: string, amount: number }} actual Day and signed amount.
 * @param {Realized | null} realized Occurrence realized of a repeated forecast; none for a simple one.
 * @param {boolean} withLinks Its links (and those of its lines) go with it.
 * @returns {SourceEntry} Source.
 */
export function realizedSource(forecast: ForecastSource, actual: { date: string; amount: number }, realized: Realized | null, withLinks: boolean): SourceEntry {
  const source: SourceEntry = {
    id: forecast.id,
    label: forecast.label,
    date: actual.date,
    amount: actual.amount,
    note: forecast.note,
    categoryIds: categoryIdsOf(forecast.categories),
    contextId: forecast.contextId,
    projectId: forecast.projectId,
    counterpartyId: forecast.counterpartyId,
    url: forecast.url,
    libraryDocumentIds: [],
    projectResourceIds: [],
    linkedEntryIds: linkedBothWays(forecast),
    linkedLineIds: linkingLineIds(forecast),
    realized: null,
    // Pointed by the caller when it keeps the pointing of what it realizes (`keepsPointing`).
    pointed: false,
    lines: forecast.lines.map((line) => forecastLineSource(line, true)),
  };
  // Without its links: what « Dupliquer » keeps (`copiedSource`), the occurrence realized given.
  return { ...(withLinks ? source : { ...copiedSource(source), note: source.note }), realized };
}
