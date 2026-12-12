import { fromCents } from '@ordo/shared';
import { prisma } from '../../db';
import { orNotFound } from '../../graphql/errors';
import { refuseArchived } from '../core/archive';
import { decimalCents } from '../core/decimal';
import { lockEntries } from './treasury-locks';
import { appendLines, TARGET, type MovedLine } from './treasury-moves';

/** Share of a person in what an entry pays (cents, positive): a member or a relation. */
export interface PersonShare {
  memberId: string | null;
  relationId: string | null;
  cents: number;
}

/**
 * A line of split of a person's share, in amount: in the sign of the entry (negative for an entry of 0), even when
 * what is shared costs more than the entry (its split then goes past it).
 * @param {PersonShare} share Share.
 * @param {string} label Label of the line.
 * @param {number} sign Sign of the entry (-1 for an entry of 0).
 * @returns {MovedLine} Line.
 */
const shareLine = (share: PersonShare, label: string, sign: number): MovedLine => ({
    from: [],
    label,
    mode: 'AMOUNT',
    value: sign * fromCents(share.cents),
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
});

/**
 * Appends to the split of an entry one line by person of what it pays for others (the items of a shopping list or
 * order), named after what pays, in amounts (`shareLine`). In the transaction of the caller: the entry locked and read
 * again (« Mouvement introuvable. », archived refused), the lines appended as entries moved are (`appendLines`: an
 * entry not split yet keeps its categories, context and project on what is left of it; at most `TREASURY_LINES_MAX`
 * lines; its split may go past its amount, never refused).
 * @param {string} entryId Entry.
 * @param {string} label Label of the lines.
 * @param {readonly PersonShare[]} shares Shares, in order.
 * @returns {Promise<void>}
 */
export async function appendShareLines(entryId: string, label: string, shares: readonly PersonShare[]): Promise<void> {
  await lockEntries([entryId]);
  const entry = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id: entryId }, include: TARGET }), 'Mouvement');
  refuseArchived(entry);
  const sign = Math.sign(decimalCents(entry.amount)) || -1;
  await appendLines(
    entry,
    shares.map((share) => shareLine(share, label, sign)),
    { note: entry.note },
  );
}
