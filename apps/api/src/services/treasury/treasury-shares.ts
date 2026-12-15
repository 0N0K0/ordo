import { fromCents } from '@ordo/shared';
import { prisma } from '../../db';
import { orNotFound } from '../../graphql/errors';
import { refuseArchived } from '../core/archive';
import { decimalCents } from '../core/decimal';
import { lockEntries } from './treasury-locks';
import { lockRowsForShare } from '../core/locks';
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
 * Project a treasury entry paying a shopping list or an order takes from it: the project given, when the entry has none
 * (neither its own nor one of its lines) and the project is not archived; else none.
 * @param {{ id: string, projectId: string | null }} entry Entry.
 * @param {string | null} projectId Project of what it pays.
 * @returns {Promise<string | null>} Project taken.
 */
async function projectTaken(entry: { id: string; projectId: string | null }, projectId: string | null): Promise<string | null> {
  if (!projectId || entry.projectId) return null;
  if (await prisma.treasuryEntryLine.count({ where: { entryId: entry.id, projectId: { not: null } } })) return null;
  // Locked first: archived meanwhile, its archiving waits for the lines, or they see it archived.
  await lockRowsForShare(prisma, 'Project', [projectId]);
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { archivedAt: true } });
  return project && !project.archivedAt ? projectId : null;
}

/**
 * Appends to the split of an entry one line by person of what it pays for others (the items of a shopping list or
 * order), named after what pays, in amounts (`shareLine`). In the transaction of the caller: the entry locked and read
 * again (« Mouvement introuvable. », archived refused), the lines appended as entries moved are (`appendLines`: an
 * entry not split yet keeps its categories, context and project on what is left of it; at most `TREASURY_LINES_MAX`
 * lines; its split may go past its amount, never refused). An entry without project (neither its own nor one of its
 * lines) takes the project of what it pays (not archived, `projectTaken`): on the new lines, or, without any, on itself
 * when it is not split.
 * @param {string} entryId Entry.
 * @param {string} label Label of the lines.
 * @param {readonly PersonShare[]} shares Shares, in order.
 * @param {string | null} [projectId] Project of what it pays. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function appendShareLines(entryId: string, label: string, shares: readonly PersonShare[], projectId: string | null = null): Promise<void> {
  await lockEntries([entryId]);
  const entry = await orNotFound(prisma.treasuryEntry.findUnique({ where: { id: entryId }, include: TARGET }), 'Mouvement');
  refuseArchived(entry);
  const project = await projectTaken(entry, projectId);
  if (!shares.length) {
    if (project && !entry.lines.length) await prisma.treasuryEntry.update({ where: { id: entryId }, data: { projectId: project } });
    return;
  }
  const sign = Math.sign(decimalCents(entry.amount)) || -1;
  await appendLines(
    entry,
    shares.map((share) => ({ ...shareLine(share, label, sign), projectId: project })),
    { note: entry.note },
  );
}
