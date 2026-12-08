import { lineCents, POINTED_ACTUAL_ONLY, toCents, treasuryPointingSchema, type TreasuryLineMode, type TreasuryPointingInput } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { fieldError, notFound, parseInput } from '../../graphql/errors';
import { refuseArchived } from '../core/archive';

/** Refusal of pointing a line of a forecast. */
const LINE_OF_ACTUAL_ONLY = 'Seule une ligne d’un mouvement réel se pointe.';

/**
 * Points entries and lines of entries (ticked off against a statement), or no longer: each of an actual entry not
 * archived (« Seul un mouvement réel se pointe. », « Seule une ligne d’un mouvement réel se pointe. », « Élément
 * archivé… »); the pointing of an entry and those of its lines are apart. All or nothing.
 * @param {TreasuryPointingInput} input Entries, lines, pointed or not.
 * @returns {Promise<string[]>} Entries changed: those given, and those of the lines given.
 */
export async function setPointed(input: TreasuryPointingInput): Promise<string[]> {
  const { entryIds, lineIds, pointed } = parseInput(treasuryPointingSchema, input);
  return inTransaction(async () => {
    const entries = await prisma.treasuryEntry.findMany({ where: { id: { in: entryIds } }, select: { id: true, status: true, archivedAt: true } });
    if (entries.length !== entryIds.length) throw notFound('Mouvement', 'entryIds');
    if (entries.some((entry) => entry.status !== 'ACTUAL')) throw fieldError('entryIds', POINTED_ACTUAL_ONLY);
    entries.forEach((entry) => refuseArchived(entry, 'entryIds'));
    const lines = await prisma.treasuryEntryLine.findMany({ where: { id: { in: lineIds } }, select: { entry: { select: { id: true, status: true, archivedAt: true } } } });
    if (lines.length !== lineIds.length) throw notFound('Ligne', 'lineIds');
    if (lines.some((line) => line.entry.status !== 'ACTUAL')) throw fieldError('lineIds', LINE_OF_ACTUAL_ONLY);
    lines.forEach((line) => refuseArchived(line.entry, 'lineIds'));
    if (entryIds.length) await prisma.treasuryEntry.updateMany({ where: { id: { in: entryIds } }, data: { pointed } });
    if (lineIds.length) await prisma.treasuryEntryLine.updateMany({ where: { id: { in: lineIds } }, data: { pointed } });
    return [...new Set([...entryIds, ...lines.map((line) => line.entry.id)])];
  });
}

/** A line as its pointing is followed: its unit, value and own day (none: that of its entry). */
interface PointedLine {
  id?: string | null;
  mode: TreasuryLineMode;
  value: number;
  date?: string | null;
}

/** An entry as its pointing is followed: what is on a statement (its account, day, amount) and its lines. */
interface PointedEntry {
  status: 'ACTUAL' | 'FORECAST';
  accountId: string;
  /** Execution day. */
  date: string;
  /** Signed amount (€). */
  amount: number;
  lines: readonly PointedLine[];
}

/** An entry as stored: with its pointing and those of its lines. */
interface StoredPointing extends PointedEntry {
  pointed: boolean;
  lines: readonly (PointedLine & { id: string; pointed: boolean })[];
}

/**
 * Day of a line: its own, else that of its entry.
 * @param {PointedLine} line Line.
 * @param {PointedEntry} entry Its entry.
 * @returns {string} Day.
 */
const dayOf = (line: PointedLine, entry: PointedEntry): string => line.date ?? entry.date;

/**
 * What a change of an entry unpoints: no longer what was ticked off on a statement. The entry, when its account, day or
 * amount changes; a line kept, when its amount (a percentage follows the amount of its entry) or its day (its own,
 * else that of its entry) changes; the entry and all its lines when it becomes a forecast.
 * @param {StoredPointing} before Entry as stored.
 * @param {PointedEntry} after Entry as changed (its lines kept by their ids).
 * @returns {{ entry: boolean, lineIds: string[] }} Whether the entry is unpointed, and the lines unpointed.
 */
export function unpointedBy(before: StoredPointing, after: PointedEntry): { entry: boolean; lineIds: string[] } {
  const forecast = after.status !== 'ACTUAL';
  const entry = before.pointed && (forecast || before.accountId !== after.accountId || before.date !== after.date || toCents(before.amount) !== toCents(after.amount));
  const kept = new Map(after.lines.filter((line) => line.id).map((line) => [line.id, line]));
  const lineIds = before.lines
    .filter((line) => {
      const next = kept.get(line.id);
      if (!line.pointed || !next) return false;
      if (forecast) return true;
      return lineCents(before.amount, line) !== lineCents(after.amount, next) || dayOf(line, before) !== dayOf(next, after);
    })
    .map((line) => line.id);
  return { entry, lineIds };
}
