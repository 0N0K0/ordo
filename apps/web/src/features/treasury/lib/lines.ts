import { signedText } from '../../../components/money/signed-text';
import { type SplitTargetKind, type TreasuryLineMode, fromCents, LEVEL, lineCents, round2, splitAmounts } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import { taggedKey } from '../../../lib/tagged-key';
import { ellipsis } from '../../../lib/text';
import { unarchived } from '../../../lib/archive';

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

/** Line of another entry, or entry (a split one: what its lines leave, `label` « Non réparti »), linked to a line. */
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

/** Name of what the lines of a split entry leave, the part a link to that entry links. */
export const REMAINDER_LABEL = 'Non réparti';

/**
 * Link to an entry, as shown: an entry without lines as a whole; a split one by what its lines leave (« Mouvement ›
 * Non réparti », of that amount).
 * @param {{ id: string, date: string, label: string, amount: number, remainder?: number | null }} linked Entry linked; `remainder`: what the lines of a split one leave (signed).
 * @returns {LineLink} Link.
 */
export const linkedEntryLink = (linked: { id: string; date: string; label: string; amount: number; remainder?: number | null }): LineLink => ({
  kind: 'entry',
  id: linked.id,
  entryLabel: linked.label,
  date: linked.date,
  label: linked.remainder == null ? null : REMAINDER_LABEL,
  amount: linked.remainder ?? linked.amount,
});

/**
 * Name of a linked entry, or of a line linked to what the lines of a split entry leave, as a cell lists it.
 * @param {{ label: string, remainder?: number | null }} linked Entry linked; `remainder` given: a split one.
 * @returns {string} « Courses », or « Courses › Non réparti ».
 */
export const linkedEntryName = (linked: { label: string; remainder?: number | null }) => (linked.remainder == null ? linked.label : `${linked.label}${LEVEL}${REMAINDER_LABEL}`);

/**
 * Short description of a linked line or entry.
 * @param {LineLink} link Link.
 * @returns {string} "12 mars 2026 · Courses › Glace · -4,50 €".
 */
export const describeLink = (link: LineLink) => `${fmt.day(link.date)} · ${link.entryLabel}${link.label ? `${LEVEL}${link.label}` : ''} · ${signedText(link.amount)}`;

/**
 * Short text of a linked line or entry, as a badge of a cell shows it.
 * @param {LineLink} link Link.
 * @returns {string} « Courses › Glace · −4,50 € », « Courses › Non réparti · −45,00 € », « Virement · +20,00 € ».
 */
export const shortLink = (link: LineLink) => `${ellipsis(link.entryLabel, 20)}${link.label ? `${LEVEL}${ellipsis(link.label, 20)}` : ''} · ${signedText(link.amount)}`;

/**
 * Value of a line in another unit, keeping its share of the entry.
 * @param {TreasuryLineMode} mode Unit wanted.
 * @param {number} share Amount of the line relative to the entry (positive: its direction).
 * @param {number} entryAmount Amount of the entry, positive.
 * @returns {number} Amount, or percentage of the entry (0 for an entry of 0).
 */
export const valueInMode = (mode: TreasuryLineMode, share: number, entryAmount: number) => (mode === 'PERCENT' ? (entryAmount ? round2((share * 100) / entryAmount) : 0) : share);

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

/** Entry found by the search of a link, with its lines. */
export interface FoundEntry {
  id: string;
  date: string;
  label: string;
  /** Signed amount. */
  amount: number;
  status: string;
  recurrence?: unknown;
  /** Archived: never takes others into its split. */
  archived?: boolean;
  accountLabel: string;
  lines: readonly { id: string; label?: string | null; mode: TreasuryLineMode; value: number }[];
}

/** Options of the candidates to link (`linkCandidates`). */
export interface LinkCandidateOptions {
  entryId: string | null;
  lineId?: string | null;
  links: readonly Pick<LineLink, 'kind' | 'id'>[];
  lines?: boolean;
  remainders?: boolean;
  into?: SplitTargetKind | null;
}

/**
 * Lines and whole entries found by a search, to link: not the entry edited (the other lines of the line edited,
 * `lineId`, yes), nor linked already. A split entry is linked through its lines (when lines may be linked), then
 * through what its lines leave when not nil (« Mouvement › Non réparti », for a line: `remainders`; never the line's
 * own entry), an entry without lines as a whole. To choose the entry others go into the split of (`into`): each as a
 * whole, split or not, not archived, actual entries only (`actual`), or forecasts not repeated too (`notRepeated`:
 * entries copied, or only simple forecasts moved: `splitTargetKind`).
 * @param {readonly FoundEntry[]} found Entries found.
 * @param {object} options Options.
 * @param {string | null} options.entryId Entry edited (its own lines are left out, but for a line edited).
 * @param {string | null} [options.lineId=null] Line edited: the other lines of its entry are offered. Optional. Default = none.
 * @param {readonly Pick<LineLink, 'kind' | 'id'>[]} options.links Links already made (entries left out).
 * @param {boolean} [options.lines=true] Lines of other entries may be linked. Optional. Default = true.
 * @param {boolean} [options.remainders=false] What the lines of other split entries leave may be linked (a line links it). Optional. Default = false.
 * @param {SplitTargetKind | null} [options.into=null] Entries as a whole, split ones too, of this kind. Optional. Default = links.
 * @returns {LinkCandidate[]} Candidates.
 */
export function linkCandidates(found: readonly FoundEntry[], { entryId, lineId = null, links, lines = true, remainders = false, into = null }: LinkCandidateOptions): LinkCandidate[] {
  const linked = new Set(links.map(linkKey));
  // The entry taking others into its split is never archived.
  return (into ? unarchived(found) : found)
    .filter((item) => (item.id !== entryId || lineId !== null) && (!into || item.status === 'ACTUAL' || (into === 'notRepeated' && item.recurrence == null)))
    .flatMap((item): LinkCandidate[] => {
      const base = { entryLabel: item.label, date: item.date, accountLabel: item.accountLabel };
      const own = item.id === entryId;
      if (!own && (!item.lines.length || into)) return [{ ...base, kind: 'entry', id: item.id, label: null, amount: item.amount }];
      const { remainder } = splitAmounts(item.amount, item.lines);
      return [
        ...(lines ? item.lines.filter((other) => other.id !== lineId).map((other) => ({ ...base, kind: 'line' as const, id: other.id, label: other.label ?? null, amount: fromCents(lineCents(item.amount, other)) })) : []),
        ...(remainders && !own && remainder !== 0 ? [{ ...base, kind: 'entry' as const, id: item.id, label: REMAINDER_LABEL, amount: fromCents(remainder) }] : []),
      ];
    })
    .filter((link) => !linked.has(linkKey(link)));
}
