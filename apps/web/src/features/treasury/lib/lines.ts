import { signedText } from '../../../components/money/signed-text';
import { type TreasuryLineMode, LEVEL, round2 } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import { taggedKey } from '../../../lib/tagged-key';

/**
 * Line of a split entry as edited: its value is relative to the entry (positive: in the direction of the entry,
 * negative: the other way), signed when saved.
 */
export interface LineValues {
  /** Line saved already (kept, with the links other entries have to it). */
  id: string | null;
  label: string | null;
  mode: TreasuryLineMode;
  value: number;
  memberId: string | null;
  /** Relation it is for, instead of a member. */
  relationId: string | null;
  /** Loan with the relation (money out lends or repays, money in borrows or is repaid). */
  loan: boolean;
  /** Own day (a purchase paid by a deferred debit card); none: the day of the entry. */
  date: string | null;
  /** Its categories, a set. */
  categoryIds: string[];
  contextId: string | null;
  projectId: string | null;
  /** Payer or payee of the line: a counterparty. */
  counterpartyId: string | null;
  /** Page about it on the internet (an online order…); empty: none. */
  url: string;
  libraryDocumentIds: string[];
  projectResourceIds: string[];
  linkedLineIds: string[];
  linkedEntryIds: string[];
  /** Links as shown (not saved). */
  links: LineLink[];
}

/** Line of another entry, or whole entry without lines, linked to a line. */
export interface LineLink {
  kind: 'line' | 'entry';
  id: string;
  entryLabel: string;
  date: string;
  label: string | null;
  /** Signed amount. */
  amount: number;
}

/**
 * New line.
 * @param {Partial<LineValues>} fields Its fields.
 * @returns {LineValues} Line.
 */
export function newSplitLine(fields: Partial<LineValues>): LineValues {
  return {
    id: null,
    label: null,
    mode: 'AMOUNT',
    value: 0,
    memberId: null,
    relationId: null,
    loan: false,
    date: null,
    categoryIds: [],
    contextId: null,
    projectId: null,
    counterpartyId: null,
    url: '',
    libraryDocumentIds: [],
    projectResourceIds: [],
    linkedLineIds: [],
    linkedEntryIds: [],
    links: [],
    ...fields,
  };
}

/**
 * Short description of a linked line or entry.
 * @param {LineLink} link Link.
 * @returns {string} "12 mars 2026 · Courses › Glace · -4,50 €".
 */
export const describeLink = (link: LineLink) => `${fmt.day(link.date)} · ${link.entryLabel}${link.label ? `${LEVEL}${link.label}` : ''} · ${signedText(link.amount)}`;

/**
 * Value of a line in another unit, keeping its share of the entry.
 * @param {TreasuryLineMode} mode Unit wanted.
 * @param {number} share Amount of the line relative to the entry (positive: its direction).
 * @param {number} entryAmount Amount of the entry, positive.
 * @returns {number} Amount, or percentage of the entry (0 for an entry of 0).
 */
export const valueInMode = (mode: TreasuryLineMode, share: number, entryAmount: number) => (mode === 'PERCENT' ? (entryAmount ? round2((share * 100) / entryAmount) : 0) : share);

/** Entries that may take others into their split: actual ones (moved), or forecasts not repeated too (copied). */
export type SplitTargetKind = 'actual' | 'notRepeated';

/** Line or whole entry found to link, with the account of its entry. */
export type LinkCandidate = LineLink & { accountLabel: string };

/**
 * Key of a link, unique among lines and entries.
 * @param {Pick<LineLink, 'kind' | 'id'>} link Link.
 * @returns {string} "line:<id>" or "entry:<id>".
 */
export const linkKey = (link: Pick<LineLink, 'kind' | 'id'>) => taggedKey(link.kind, link.id);

/**
 * Lines splitting an entry equally between the members: one line in % each, the last one taking what rounding leaves.
 * @param {readonly { id: string }[]} members Members.
 * @param {string | null} contextId Context of the lines.
 * @returns {LineValues[]} Lines.
 */
export function equalShares(members: readonly { id: string }[], contextId: string | null): LineValues[] {
  const share = round2(100 / members.length);
  return members.map((member, index) =>
    newSplitLine({
      mode: 'PERCENT',
      value: index === members.length - 1 ? round2(100 - share * (members.length - 1)) : share,
      memberId: member.id,
      contextId,
    }),
  );
}

/**
 * Lines of an entry once some changed, links between them made the same on both sides: a line of the entry linked
 * (or unlinked) from another one gets (or loses) that link too, so that the split sent says it once and the same way
 * (a link between two lines of an entry is stored once, from either side: kept on one side only, it would come back).
 * @param {readonly LineValues[]} before Lines before the change.
 * @param {readonly LineValues[]} after Lines after it.
 * @returns {LineValues[]} Lines after it, their links between them on both sides.
 */
export function symmetricLinks(before: readonly LineValues[], after: readonly LineValues[]): LineValues[] {
  const own = new Set(after.map((line) => line.id).filter((id): id is string => id !== null));
  const added = new Map<string, Set<string>>();
  const removed = new Map<string, Set<string>>();
  /**
   * Notes a change of a link of another line of the entry.
   * @param {Map<string, Set<string>>} changes Changes, by line.
   * @param {string} line Line changed.
   * @param {string} other Line linked or unlinked.
   * @returns {void}
   */
  const note = (changes: Map<string, Set<string>>, line: string, other: string) => changes.set(line, new Set([...(changes.get(line) ?? []), other]));
  // Read by id: a split may have hundreds of lines.
  const beforeById = new Map(before.flatMap((item) => (item.id ? [[item.id, item] as const] : [])));
  for (const line of after) {
    if (!line.id) continue;
    const previous = new Set((beforeById.get(line.id)?.linkedLineIds ?? []).filter((id) => own.has(id)));
    const next = new Set(line.linkedLineIds.filter((id) => own.has(id)));
    for (const id of next) if (!previous.has(id)) note(added, id, line.id);
    for (const id of previous) if (!next.has(id)) note(removed, id, line.id);
  }
  return after.map((line) => {
    if (!line.id || (!added.has(line.id) && !removed.has(line.id))) return line;
    const gone = removed.get(line.id) ?? new Set<string>();
    const linkedLineIds = [...new Set([...line.linkedLineIds.filter((id) => !gone.has(id)), ...(added.get(line.id) ?? [])])];
    return { ...line, linkedLineIds, links: line.links.filter((link) => link.kind !== 'line' || !gone.has(link.id)) };
  });
}

/**
 * Lines of an entry whose direction changes: those of its former direction follow it (their values, relative to it,
 * kept), those it had the other way keep theirs (a refund in a purchase stays money in): their relative value turns
 * round.
 * @param {readonly LineValues[]} lines Lines, values relative to the former direction.
 * @returns {LineValues[]} Lines, values relative to the new one.
 */
export const linesForNewDirection = (lines: readonly LineValues[]): LineValues[] => lines.map((line) => (line.value < 0 ? { ...line, value: -line.value } : line));
