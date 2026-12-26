import {
  duplicateLinesSchema,
  DRAFT_MOVED_MESSAGE,
  formatDay,
  formatOptionalDay,
  fromCents,
  monthOfDate,
  REPEATED_LINES_KEPT,
  splitAmounts,
  splitTargetKind,
  storedRepetition,
  sumOf,
  transferLinesSchema,
  transferLinesToNewEntrySchema,
  type DuplicateLinesInput,
  type TransferLinesInput,
  type TransferLinesToNewEntryInput,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { TreasuryEntry } from '../../generated/prisma/client';
import { fieldError, notFound, parseInput } from '../../graphql/errors';
import { refuseArchived } from '../core/archive';
import { atPosition, BY_POSITION } from '../core/ordering';
import { fromDecimal } from '../core/decimal';
import { lockEntries } from './treasury-locks';
import { appendLines, MOVED_ENTRY, movedLines, sourceOf, splitTarget, storedLineFields, TARGET, type MovedEntry, type MovedLine, type Target } from './treasury-moves';
import { CARD_SPLIT_TARGET, createEntry, realizedDebitMonth } from './treasury';
import { fittingMethod } from './treasury-settings';
import { cardOfMovement } from './treasury-cards';

/** Refusal of lines of several entries chosen together. */
export const LINES_OF_ONE_ENTRY = 'Choisissez des lignes d’un seul mouvement.';

/** Refusal of the entry of the lines as the one taking them. */
export const SAME_ENTRY = 'Choisissez un autre mouvement que celui des lignes.';

/** Refusal of lines summing to nothing transferred to a new entry: an entry is never nil. */
export const NIL_LINES = 'Ces lignes font 0 € : un mouvement ne peut pas être nul.';

/** Refusal of a forecast taking lines of an actual entry. */
const ACTUAL_LINES = 'Les lignes d’un mouvement réel ne vont que dans un mouvement réel.';

/**
 * The entry the lines chosen belong to, locked with the others given (in the order of their ids) and read with its
 * lines: the lines exist (« Ligne » introuvable) and are all of one entry.
 * @param {readonly string[]} lineIds Lines.
 * @param {readonly (string | null)[]} [others] Entries locked with it. Optional. Default = none.
 * @returns {Promise<MovedEntry>} Entry.
 */
async function entryOfLines(lineIds: readonly string[], others: readonly (string | null)[] = []): Promise<MovedEntry> {
  const rows = await prisma.treasuryEntryLine.findMany({ where: { id: { in: [...lineIds] } }, select: { entryId: true } });
  if (rows.length !== lineIds.length) throw notFound('Ligne', 'lineIds');
  const entryIds = [...new Set(rows.map((row) => row.entryId))];
  if (entryIds.length > 1) throw fieldError('lineIds', LINES_OF_ONE_ENTRY);
  await lockEntries([entryIds[0], ...others]);
  // Read under the lock: its lines as saved.
  const entry = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entryIds[0] }, include: MOVED_ENTRY });
  if (!lineIds.every((id) => entry.lines.some((line) => line.id === id))) throw notFound('Ligne', 'lineIds');
  refuseArchived(entry, 'lineIds');
  return entry;
}

/**
 * The entry whose lines are transferred, as chosen: not archived, not a draft forecast (`DRAFT_MOVED_MESSAGE`), not a
 * repeated forecast (its lines split every occurrence).
 * @param {readonly string[]} lineIds Lines.
 * @param {string | null} targetId Entry taking them (locked with it), none: a new one.
 * @returns {Promise<MovedEntry>} Entry.
 */
async function transferredFrom(lineIds: readonly string[], targetId: string | null): Promise<MovedEntry> {
  const origin = await entryOfLines(lineIds, [targetId]);
  if (origin.draft) throw fieldError('lineIds', DRAFT_MOVED_MESSAGE);
  if (storedRepetition(origin.recurrence, origin.exceptions)) throw fieldError('lineIds', REPEATED_LINES_KEPT);
  return origin;
}

/**
 * Lines realizing an occurrence of a forecast on a deferred debit card go, as a realization does, into an entry of the
 * same card and of the month the occurrence is debited (`realizedDebitMonth`: its own, or that of the day paid when
 * later); else refused (`CARD_SPLIT_TARGET`).
 * @param {MovedEntry} origin Entry of the lines.
 * @param {readonly string[]} lineIds Lines.
 * @param {{ cardId: string | null, debitMonth: string | null }} target Card and month of the entry taking them.
 * @param {string} field Field of the refusal.
 * @returns {Promise<void>}
 */
async function assertRealizedOnCard(origin: MovedEntry, lineIds: readonly string[], target: { cardId: string | null; debitMonth: string | null }, field: string): Promise<void> {
  const realizing = origin.lines.filter((line) => lineIds.includes(line.id) && line.realizedForecastId && line.realizedDate);
  if (!realizing.length) return;
  const forecasts = await prisma.treasuryEntry.findMany({
    where: { id: { in: realizing.map((line) => line.realizedForecastId as string) }, cardId: { not: null } },
    select: { id: true, cardId: true, date: true, debitMonth: true, recurrence: true, exceptions: true },
  });
  for (const line of realizing) {
    const forecast = forecasts.find((item) => item.id === line.realizedForecastId);
    if (!forecast) continue;
    const month = realizedDebitMonth(forecast, formatDay(line.realizedDate as Date), formatOptionalDay(line.date) ?? formatDay(origin.date));
    if (target.cardId !== forecast.cardId || target.debitMonth !== month) throw fieldError(field, CARD_SPLIT_TARGET);
  }
}

/**
 * Moves lines of an entry into the split of another one (locked, read with `TARGET`), in the transaction of the
 * caller: each becomes a line of it with all it carries (`movedLines` on the entry reduced to these lines: in amounts,
 * the percentages applied to the amount of the entry they leave; its label, counterparty and link when they have none;
 * the day of that entry when they have none and it is not the day of the target; their beneficiary, loan, categories,
 * context, project, documents, links, occurrence realized and pointing), written by `appendLines` (the one write of new
 * lines into a split), then the lines left are deleted. The entry they leave keeps its amount: what they split is not
 * split any more.
 * @param {MovedEntry} origin Entry of the lines.
 * @param {readonly string[]} lineIds Lines.
 * @param {Target} target Entry taking them.
 * @returns {Promise<void>}
 */
async function moveLines(origin: MovedEntry, lineIds: readonly string[], target: Target): Promise<void> {
  const source = sourceOf(origin);
  const chosen = source.lines.filter((line) => lineIds.includes(line.id));
  // The entry as a whole stays where it is: its links and occurrence realized are not the lines'.
  const lines = movedLines({ ...source, lines: chosen, linkedEntryIds: [], linkedLineIds: [], realized: null }, { date: formatDay(target.date), amount: fromDecimal(target.amount) }).slice(
    0,
    chosen.length,
  );
  // Their links to the target as a whole dropped (a line does not link its own entry), its own line included.
  const kept = { ...target, linkedByLines: target.linkedByLines.filter((link) => !lineIds.includes(link.lineId)) };
  await appendLines(kept, lines, { note: target.note });
  await prisma.treasuryEntryLine.deleteMany({ where: { id: { in: [...lineIds] } } });
}

/**
 * Transfers lines of the split of an entry (an actual entry or a simple forecast) into the split of another one, with
 * all they carry (`moveLines`); both keep their amount. Lines realizing an occurrence of a forecast on a card go into an entry of
 * its card and month only (`assertRealizedOnCard`). The target exists, is not archived nor a draft, is another entry, an
 * actual entry for lines of an actual entry, an actual entry or a forecast not repeated for lines of a simple forecast.
 * All or nothing, both entries locked.
 * @param {TransferLinesInput} input Lines and target.
 * @returns {Promise<TreasuryEntry>} Target.
 */
export async function transferLines(input: TransferLinesInput): Promise<TreasuryEntry> {
  const { lineIds, targetId } = parseInput(transferLinesSchema, input);
  return inTransaction(async () => {
    const origin = await transferredFrom(lineIds, targetId);
    if (origin.id === targetId) throw fieldError('targetId', SAME_ENTRY);
    const target = await splitTarget(targetId, splitTargetKind([origin], false), ACTUAL_LINES);
    await assertRealizedOnCard(origin, lineIds, { cardId: target.cardId, debitMonth: target.debitMonth && monthOfDate(target.debitMonth) }, 'targetId');
    await moveLines(origin, lineIds, target);
    return prisma.treasuryEntry.findUniqueOrThrow({ where: { id: targetId } });
  });
}

/**
 * Transfers lines of the split of an entry (an actual entry or a simple forecast) to a new entry of the same status,
 * whose split they become (`moveLines`): its account, day, label and, on a deferred debit card, the card and its month
 * of debit (its account and payment method the card's, whatever account is given; off any card, the payment method of
 * the entry of the lines when it fits the direction: `fittingMethod`), checked as any entry created (`createEntry`);
 * its amount the total of the lines (not nil). Lines realizing an occurrence of a forecast on a card go on its card and
 * month only (`assertRealizedOnCard`). The entry they leave keeps its amount. All or nothing, that entry locked.
 * @param {TransferLinesToNewEntryInput} input Lines and the new entry.
 * @returns {Promise<TreasuryEntry>} New entry.
 */
export async function transferLinesToNewEntry(input: TransferLinesToNewEntryInput): Promise<TreasuryEntry> {
  const { lineIds, accountId, date, label, cardId, debitMonth } = parseInput(transferLinesToNewEntrySchema, input);
  return inTransaction(async () => {
    const origin = await transferredFrom(lineIds, null);
    const { amounts } = splitAmounts(fromDecimal(origin.amount), origin.lines.map((line) => ({ mode: line.mode, value: fromDecimal(line.value) })));
    const total = sumOf(origin.lines, (line, index) => (lineIds.includes(line.id) ? amounts[index] : 0));
    if (!total) throw fieldError('lineIds', NIL_LINES);
    await assertRealizedOnCard(origin, lineIds, { cardId, debitMonth }, 'cardId');
    const { id } = await createEntry({
      // On a card: its account (and its payment method, the method left empty).
      accountId: cardId ? (await cardOfMovement(cardId, null)).accountId : accountId,
      status: origin.status,
      date,
      valueDate: null,
      label,
      amount: fromCents(total),
      // On a card: its own; off any card, that of the entry of the lines when it fits the direction.
      methodId: cardId ? null : await fittingMethod(origin.methodId, total > 0),
      clientId: null,
      counterpartyId: null,
      projectId: null,
      note: null,
      url: null,
      recurrence: null,
      cardId,
      debitMonth,
      allocations: [],
      linkedEntryIds: [],
      libraryDocumentIds: [],
      projectResourceIds: [],
    });
    await moveLines(origin, lineIds, await splitTarget(id, 'any'));
    return prisma.treasuryEntry.findUniqueOrThrow({ where: { id } });
  });
}

/**
 * Duplicates lines of the split of an entry (not archived), each copy right after its line, as « Dupliquer » copies a
 * movement: its label, unit and value (a percentage stays one), beneficiary and loan, own day, categories, context,
 * project, counterparty, link and supporting documents; neither its links, nor the occurrence it realizes, nor its
 * pointing. The entry keeps its amount: what is not split shrinks, or the split goes past it (never refused). Written
 * by `appendLines` (the one write of new lines into a split), then the lines put back in order. All or nothing, the
 * entry locked.
 * @param {DuplicateLinesInput} input Lines.
 * @returns {Promise<TreasuryEntry>} Entry.
 */
export async function duplicateLines(input: DuplicateLinesInput): Promise<TreasuryEntry> {
  const { lineIds } = parseInput(duplicateLinesSchema, input);
  return inTransaction(async () => {
    const entry = await entryOfLines(lineIds);
    const chosen = entry.lines.filter((line) => lineIds.includes(line.id));
    const copies: MovedLine[] = chosen.map((line) => ({ from: [], ...storedLineFields(line), linkedLineIds: [], linkedEntryIds: [], realized: null, pointed: false }));
    await appendLines(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry.id }, include: TARGET }), copies, { note: entry.note });
    // The copies, written after the other lines in the order of their lines, each put right after its line.
    const all = await prisma.treasuryEntryLine.findMany({ where: { entryId: entry.id }, orderBy: BY_POSITION, select: { id: true, position: true } });
    const own = new Set(entry.lines.map((line) => line.id));
    const written = all.filter((line) => !own.has(line.id));
    const copyOf = new Map(chosen.map((line, index) => [line.id, written[index].id]));
    const order = entry.lines.flatMap((line) => [line.id, ...(copyOf.has(line.id) ? [copyOf.get(line.id)!] : [])]);
    const positionOf = new Map(all.map((line) => [line.id, line.position]));
    for (const [position, id] of order.entries()) if (positionOf.get(id) !== position) await prisma.treasuryEntryLine.update(atPosition(id, position));
    return prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry.id } });
  });
}
