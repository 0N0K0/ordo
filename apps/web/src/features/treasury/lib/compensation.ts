import { clipText, directionOf, fromCents, splitAmounts, TREASURY_LINES_MAX } from '@ordo/shared';
import { signedText } from '../../../components/money/signed-text';
import { countOf } from '../../../lib/text';
import type { AnyEntry } from './entry-env';
import type { EntryValues } from './entry-values';
import { linkedEntryLink, newSplitLine, type LineLink, type LineValues } from './lines';

/** What a new entry starts with besides its blank values: some fields, and the links shown already made. */
export interface EntryPrefill {
  values: Partial<EntryValues>;
  links: LineLink[];
}

/** Line of a split compensated: its id, label, signed amount and categories. */
export interface CompensatedLine {
  id: string;
  label: string | null;
  /** Signed amount (€). */
  amount: number;
  categoryIds: string[];
}

/**
 * Lines of the compensation of a split entry, in mirror: one per line of the entry (a line of 0 € left out, a
 * percentage rounding to 0 cents too), in amount, of its opposite amount (a percentage applied to the entry's amount),
 * with its label, beneficiary (member or relation, and its loan: the mirror of a loan is its repayment), categories,
 * context, project and counterparty, linked to it; an archived one of these left out (a new line may not take it; its
 * relation left out, no loan either); neither its own day, its page, its supporting documents nor its other links. What
 * its lines leave (not split), when not nil, gets an opposite line of its own, of the entry's label, without
 * categories, linked to the entry (a line linked to a split entry links what its lines leave), unless the split would
 * pass its limit of lines (it then stays not split: the same amount, unlinked). Values relative to the direction of the
 * compensation, as the form edits them.
 * @param {AnyEntry} entry Split entry compensated.
 * @param {ReadonlySet<string>} archived Ids of the archived categories, contexts, relations, counterparties and projects.
 * @returns {LineValues[]} Lines of the compensation.
 */
export function mirrorLines(entry: AnyEntry, archived: ReadonlySet<string>): LineValues[] {
  const { amounts, remainder } = splitAmounts(entry.amount, entry.lines);
  // The compensation goes the other way: an amount opposite to the entry's is, relative to it, the entry's own sign.
  const relative = (cents: number) => fromCents(entry.amount < 0 ? -cents : cents);
  /**
   * An id kept unless archived.
   * @param {string | null | undefined} id Id.
   * @returns {string | null} Id, or none.
   */
  const active = (id: string | null | undefined) => (id && !archived.has(id) ? id : null);
  const lines = entry.lines.flatMap((line, index) => {
    if (!amounts[index]) return [];
    const relationId = active(line.relationId);
    return [
      newSplitLine({
        label: line.label ?? null,
        value: relative(amounts[index]),
        memberId: line.memberId ?? null,
        relationId,
        loan: line.loan && relationId !== null,
        categoryIds: line.categoryIds.filter((id) => !archived.has(id)),
        contextId: active(line.contextId),
        projectId: active(line.projectId),
        counterpartyId: active(line.counterpartyId),
        linkedLineIds: [line.id],
        links: [{ kind: 'line', id: line.id, entryLabel: entry.label, date: entry.date, label: line.label ?? null, amount: fromCents(amounts[index]) }],
      }),
    ];
  });
  if (!remainder || lines.length >= TREASURY_LINES_MAX) return lines;
  const rest = linkedEntryLink({ ...entry, remainder: fromCents(remainder) });
  return [...lines, newSplitLine({ label: entry.label, value: relative(remainder), linkedEntryIds: [entry.id], links: [rest] })];
}

/**
 * A compensation of an entry, or of a line of its split: a forecast (it may be made actual) of the opposite amount,
 * « Compensation : <label> » (the line's, else the entry's), in the same account and categories, today, linked to the
 * entry (or the line); nothing else. A split entry as a whole: split in mirror (`mirrorLines`), each line linked to its
 * own, what its lines leave to what the entry's lines leave; the compensation itself has neither categories nor links
 * (a split entry has them on its lines). No line of it left to mirror (all of 0 €): a compensation not split, without
 * link.
 * @param {AnyEntry} entry Entry compensated (or holding the line).
 * @param {CompensatedLine | null} line Line compensated; none: the whole entry.
 * @param {string} today Today.
 * @param {ReadonlySet<string>} [archived] Ids of the archived categories, contexts, relations, counterparties and projects (left out of mirror lines). Optional. Default = none.
 * @returns {EntryPrefill} Values and links of the new entry.
 */
export function compensationPrefill(entry: AnyEntry, line: CompensatedLine | null, today: string, archived: ReadonlySet<string> = new Set()): EntryPrefill {
  const compensated = line?.amount ?? entry.amount;
  // A split entry as a whole: compensated by a split in mirror (it is not linked as a whole).
  const split = !line && entry.lines.length > 0;
  const lines = split ? mirrorLines(entry, archived) : [];
  const mirror = lines.some((item) => item.linkedLineIds.length > 0);
  return {
    values: {
      status: 'FORECAST',
      accountId: entry.accountId,
      date: today,
      valueDate: today,
      label: clipText(`Compensation : ${line?.label ?? entry.label}`),
      direction: directionOf(-compensated),
      amount: Math.abs(compensated),
      categoryIds: split ? [] : (line?.categoryIds ?? entry.categoryIds),
      linkedEntryIds: line || split ? [] : [entry.id],
      ...(line && { linkedLineIds: [line.id] }),
      ...(mirror && { lines }),
    },
    links: split ? [] : [{ kind: line ? 'line' : 'entry', id: line?.id ?? entry.id, entryLabel: entry.label, date: entry.date, label: line?.label ?? null, amount: compensated }],
  };
}

/**
 * Text of the form of a new compensation split in mirror: its lines, and what they leave not split once its amount
 * changed (a partial compensation), told as the amount is typed.
 * @param {Pick<EntryValues, 'amount' | 'direction' | 'lines'>} values Values of the form.
 * @returns {string} « Décomposé en miroir du mouvement compensé : 3 lignes de montants opposés, liées à ses lignes ; non réparti : −20,00 € ; à ajuster ensuite… ».
 */
export function mirrorText(values: Pick<EntryValues, 'amount' | 'direction' | 'lines'>): string {
  // Relative to its direction (cents), signed as money in or out.
  const { remainder } = splitAmounts(values.amount, values.lines);
  const left = remainder ? ` ; non réparti : ${signedText(fromCents(values.direction === 'IN' ? remainder : -remainder))}` : '';
  return `Décomposé en miroir du mouvement compensé : ${countOf(values.lines.length, 'ligne')} de montants opposés, liées à ses lignes${left} ; à ajuster ensuite dans sa répartition, dépliée sous le mouvement dans le tableau (« détails »).`;
}
