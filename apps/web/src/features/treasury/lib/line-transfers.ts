import { agreed, DRAFT_MOVED_MESSAGE, fromCents, REPEATED_LINES_KEPT, splitAmounts, splitTargetKind, sumOf, type SplitTargetKind, type TreasuryLineMode } from '@ordo/shared';
import { ARCHIVED_MESSAGE } from '../../../lib/archive';
import { signedText } from '../../../components/money/signed-text';
import * as fmt from '../../../lib/format';
import { countOf } from '../../../lib/text';

/** What is read of the entry whose lines are transferred. */
export interface TransferOrigin {
  id: string;
  label: string;
  /** Execution day. */
  date: string;
  /** Signed amount. */
  amount: number;
  accountId: string;
  status: string;
  /** Its repetition (a repeated forecast: its lines split every occurrence, never transferred). */
  recurrence?: unknown;
  archived?: boolean;
  /** A draft forecast: neither gives its lines nor takes others. */
  draft?: boolean;
  lines: readonly { id: string; mode: TreasuryLineMode; value: number; date?: string | null }[];
}

/**
 * Entries that may take lines of an entry: an actual entry for lines of an actual entry, an actual entry or a forecast
 * not repeated for lines of a simple forecast (as entries put into a split, `splitTargetKind`).
 * @param {Pick<TransferOrigin, 'status'>} origin Entry of the lines.
 * @returns {SplitTargetKind} Entries offered.
 */
export const transferTargetKind = (origin: Pick<TransferOrigin, 'status'>): SplitTargetKind => splitTargetKind([origin], false);

/**
 * What the new entry of lines transferred starts with: the account of the entry, the day of the first line chosen (its
 * own day, else the day of the entry), and the total of the lines chosen (signed, a percentage of the entry applied):
 * its amount, nil refused.
 * @param {TransferOrigin} origin Entry of the lines.
 * @param {readonly string[]} lineIds Lines chosen.
 * @returns {{ accountId: string, date: string, amount: number }} Account, day, signed amount.
 */
export function transferDefaults(origin: TransferOrigin, lineIds: readonly string[]): { accountId: string; date: string; amount: number } {
  const { amounts } = splitAmounts(origin.amount, origin.lines);
  const first = origin.lines.find((line) => lineIds.includes(line.id));
  return {
    accountId: origin.accountId,
    date: first?.date ?? origin.date,
    amount: fromCents(sumOf(origin.lines, (line, index) => (lineIds.includes(line.id) ? amounts[index] : 0))),
  };
}

/**
 * Toast of lines transferred: « « Glace » transférée dans « Glacier ». », « 3 lignes transférées dans « Glacier ». ».
 * @param {readonly { label: string | null }[]} lines Lines transferred.
 * @param {string} target Label of the entry taking them.
 * @returns {string} Message.
 */
export const transferredText = (lines: readonly { label: string | null }[], target: string): string =>
  lines.length === 1 && lines[0].label ? `« ${lines[0].label} » transférée dans « ${target} ».` : `${countOf(lines.length, 'ligne')} ${agreed('transféré', true, lines.length)} dans « ${target} ».`;

/**
 * What lines transferred keep, and what the entry they leave keeps: « La ligne « Glace » de « Courses » (−30,00 €)
 * garde tout ce qu’elle porte : … « Courses » garde son montant : ce qu’elle répartissait redevient non réparti. ».
 * @param {readonly { label: string | null }[]} lines Lines transferred.
 * @param {string} label Label of the entry.
 * @param {number} amount Total of the lines (signed).
 * @returns {string} Text.
 */
export function keptText(lines: readonly { label: string | null }[], label: string, amount: number): string {
  const one = lines.length === 1;
  const subject = one ? `La ligne${lines[0].label ? ` « ${lines[0].label} »` : ''}` : `Les ${countOf(lines.length, 'ligne')}`;
  return `${subject} de « ${label} » (${signedText(amount, fmt.money)}) ${one ? 'garde tout ce qu’elle porte' : 'gardent tout ce qu’elles portent'} : bénéficiaire et prêt, catégories, contexte, projet, tiers, lien, pièces justificatives, liens, pointage et jour propre. « ${label} » garde son montant : ce qu’${one ? 'elle répartissait' : 'elles répartissaient'} redevient non réparti.`;
}

/**
 * Why the lines of an entry are not transferred (« Transférer… » disabled, with why): archived, a draft forecast, or a
 * repeated forecast (its lines split every occurrence); null when they may be.
 * @param {Pick<TransferOrigin, 'archived' | 'draft' | 'recurrence'>} origin Entry of the lines.
 * @returns {string | null} Why.
 */
export const transferBlocked = (origin: Pick<TransferOrigin, 'archived' | 'draft' | 'recurrence'>): string | null => {
  if (origin.archived) return ARCHIVED_MESSAGE;
  if (origin.draft) return DRAFT_MOVED_MESSAGE;
  return origin.recurrence != null ? REPEATED_LINES_KEPT : null;
};
