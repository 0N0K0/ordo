import { fromCents } from '@ordo/shared';
import { prisma } from '../../db';
import { orNotFound } from '../../graphql/errors';
import { refuseArchived } from '../core/archive';
import { decimalCents } from '../core/decimal';
import { fullyRealizedDays, REALIZATIONS, splitPastOccurrences } from './treasury';
import { lockEntries } from './treasury-locks';
import { appendLines, TARGET, type MovedLine } from './treasury-moves';

/** Share of a person in what an entry pays (cents, positive): a member or a relation. */
export interface PersonShare {
  memberId: string | null;
  relationId: string | null;
  cents: number;
}

/**
 * A line of split of a person's share: in amount (in the sign of the entry; negative for an entry of 0), or in
 * percentage of the entry (rounded to 4 decimals) when what is shared costs more than it.
 * @param {PersonShare} share Share.
 * @param {string} label Label of the line.
 * @param {{ amount: number, total: number }} sums Amount of the entry and total shared (cents).
 * @returns {MovedLine} Line.
 */
const shareLine = (share: PersonShare, label: string, { amount, total }: { amount: number; total: number }): MovedLine => {
  const percent = total > Math.abs(amount);
  return {
    from: [],
    label,
    mode: percent ? 'PERCENT' : 'AMOUNT',
    value: percent ? Math.round((share.cents / total) * 1_000_000) / 10_000 : (Math.sign(amount) || -1) * fromCents(share.cents),
    memberId: share.memberId,
    relationId: share.relationId,
    loan: false,
    date: null,
    categoryIds: [],
    contextId: null,
    projectId: null,
    counterpartyId: null,
    url: null,
    libraryDocumentIds: [],
    projectResourceIds: [],
    linkedLineIds: [],
    linkedEntryIds: [],
    realized: null,
    pointed: false,
  };
};

/**
 * Appends to the split of an entry one line by person of what it pays for others (the items of a shopping list or
 * order), named after what pays: in amounts, or in percentages of the entry when the total costs more than it. In the
 * transaction of the caller: the entry locked and read again (« Mouvement introuvable. », archived refused), the lines
 * appended as entries moved are (`appendLines`: an entry not split yet keeps its categories, context and project on
 * what is left of it; at most `TREASURY_LINES_MAX` lines; never past its amount, nor that of an occurrence « modifiée »
 * still to come of a repeated forecast, nor further past it).
 * @param {string} entryId Entry.
 * @param {string} label Label of the lines.
 * @param {readonly PersonShare[]} shares Shares, in order.
 * @param {number} total Total shared (cents; the items for nobody included).
 * @returns {Promise<void>}
 */
export async function appendShareLines(entryId: string, label: string, shares: readonly PersonShare[], total: number): Promise<void> {
  await lockEntries([entryId]);
  const entry = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id: entryId }, include: { ...TARGET, ...REALIZATIONS } }), 'Mouvement');
  refuseArchived(entry);
  const sums = { amount: decimalCents(entry.amount), total };
  const realized = fullyRealizedDays(entry);
  await appendLines(
    entry,
    shares.map((share) => shareLine(share, label, sums)),
    { note: entry.note, field: null, exceeds: (stored, all) => splitPastOccurrences(all, entry, { realized, before: stored }) },
  );
}
