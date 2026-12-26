import { DRAFT_POINTED_MESSAGE, forecastOccurrences, OCCURRENCE_OF_REPEATED_ONLY, parseDay, POINTED_BY_OCCURRENCE, treasuryPointingSchema, type TreasuryPointingInput } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { fieldError, notFound, parseInput } from '../../graphql/errors';
import { BY_POSITION } from '../core/ordering';
import { refuseArchived } from '../core/archive';
import { NOT_EXPECTED } from './treasury';
import { occurringForecast, REALIZATIONS } from './treasury-occurrences';
import { lockEntries } from './treasury-locks';
import { repeatedRule } from './treasury-unpointed';

/** What is read of an entry to point it, or one of its occurrences or lines: its repetition, and what its occurrences expect. */
const POINTABLE = {
  lines: { select: { id: true, mode: true, value: true }, orderBy: BY_POSITION },
  ...REALIZATIONS,
} as const;

/**
 * Points entries and lines of entries (ticked off against a statement), or no longer, all or nothing: an actual entry or
 * a simple forecast (and their lines) by its id; a repeated forecast (and its lines) occurrence by occurrence, the
 * others untouched. Refused: an unknown entry or line, a repeated forecast (or a line of one) given as a whole
 * (« Une prévision répétée se pointe occurrence par occurrence. »), an occurrence of an actual entry or a simple
 * forecast (« Seule une prévision répétée se pointe par occurrence. »), an occurrence pointed that is not expected
 * (« Cette occurrence n’est pas attendue. »), an archived entry (« Élément archivé… »), a forecast that is a draft
 * pointed (`DRAFT_POINTED_MESSAGE`: a draft counts nowhere; unpointed, it may be). The pointing of an entry and
 * those of its lines are apart.
 * @param {TreasuryPointingInput} input Entries, lines, occurrences, pointed or not.
 * @returns {Promise<string[]>} Entries changed: those given, and those of the lines and occurrences given.
 */
export async function setPointed(input: TreasuryPointingInput): Promise<string[]> {
  const { entryIds, lineIds, occurrences, lineOccurrences, pointed } = parseInput(treasuryPointingSchema, input);
  return inTransaction(async () => {
    const lineRows = await prisma.treasuryEntryLine.findMany({ where: { id: { in: [...lineIds, ...lineOccurrences.map((item) => item.lineId)] } }, select: { id: true, entryId: true } });
    const entryOfLine = new Map(lineRows.map((line) => [line.id, line.entryId]));
    if (lineIds.some((id) => !entryOfLine.has(id))) throw notFound('Ligne', 'lineIds');
    if (lineOccurrences.some((item) => !entryOfLine.has(item.lineId))) throw notFound('Ligne', 'lineOccurrences');
    const ids = [...new Set([...entryIds, ...occurrences.map((item) => item.entryId), ...lineRows.map((line) => line.entryId)])];
    // Locked as every change of them is (a change of their amount, a realization), in the order of their ids: read as
    // the other one left them.
    await lockEntries(ids);
    const entries = new Map((await prisma.treasuryEntry.findMany({ where: { id: { in: ids } }, include: POINTABLE })).map((entry) => [entry.id, entry]));
    if (entryIds.some((id) => !entries.has(id))) throw notFound('Mouvement', 'entryIds');
    if (occurrences.some((item) => !entries.has(item.entryId))) throw notFound('Mouvement', 'occurrences');
    /**
     * An entry given, checked: not archived; not a draft when pointed; repeated or not, as it is given (as a whole, or by occurrence); an
     * occurrence pointed, expected (the part of a line in it: that part still expected).
     * @param {string} id Entry.
     * @param {string} field Field it is given under.
     * @param {string | null} day Day of the rule of its occurrence; none: as a whole.
     * @param {string} [lineId] Line whose part in the occurrence is pointed. Optional. Default = the occurrence itself.
     * @returns {void}
     */
    const check = (id: string, field: string, day: string | null, lineId?: string): void => {
      const entry = entries.get(id) as NonNullable<ReturnType<typeof entries.get>>;
      refuseArchived(entry, field);
      if (pointed && entry.draft) throw fieldError(field, DRAFT_POINTED_MESSAGE);
      const rule = repeatedRule(entry);
      // A repeated forecast by occurrence, anything else as a whole.
      if (Boolean(rule) !== Boolean(day)) throw fieldError(field, rule ? POINTED_BY_OCCURRENCE : OCCURRENCE_OF_REPEATED_ONLY);
      if (!day || !pointed) return;
      const pending = forecastOccurrences(occurringForecast(entry), day, day)[0]?.pending;
      const index = lineId ? entry.lines.findIndex((line) => line.id === lineId) : -1;
      if (!pending || (lineId && pending.lines[index] === null)) throw fieldError(field, NOT_EXPECTED);
    };
    entryIds.forEach((id) => check(id, 'entryIds', null));
    lineIds.forEach((id) => check(entryOfLine.get(id) as string, 'lineIds', null));
    occurrences.forEach((item) => check(item.entryId, 'occurrences', item.day));
    lineOccurrences.forEach((item) => check(entryOfLine.get(item.lineId) as string, 'lineOccurrences', item.day, item.lineId));
    if (entryIds.length) await prisma.treasuryEntry.updateMany({ where: { id: { in: entryIds } }, data: { pointed } });
    if (lineIds.length) await prisma.treasuryEntryLine.updateMany({ where: { id: { in: lineIds } }, data: { pointed } });
    if (pointed) {
      await prisma.treasuryPointedOccurrence.createMany({ data: occurrences.map((item) => ({ entryId: item.entryId, day: parseDay(item.day) })), skipDuplicates: true });
      await prisma.treasuryPointedLineOccurrence.createMany({ data: lineOccurrences.map((item) => ({ lineId: item.lineId, day: parseDay(item.day) })), skipDuplicates: true });
    } else {
      if (occurrences.length) await prisma.treasuryPointedOccurrence.deleteMany({ where: { OR: occurrences.map((item) => ({ entryId: item.entryId, day: parseDay(item.day) })) } });
      if (lineOccurrences.length) await prisma.treasuryPointedLineOccurrence.deleteMany({ where: { OR: lineOccurrences.map((item) => ({ lineId: item.lineId, day: parseDay(item.day) })) } });
    }
    return ids;
  });
}
