import { fromCents, sumOf, toCents } from '@ordo/shared';
import { countOf } from '../../../lib/text';
import type { AnyEntry } from './entry-env';

/** What is read of an entry put into a split, or grouped. */
export type MovedEntry = Pick<AnyEntry, 'id' | 'label' | 'date' | 'amount' | 'accountId' | 'methodLabel' | 'clientId' | 'payerName' | 'archived' | 'recurrence' | 'status' | 'cardId' | 'debitMonth'>;

/**
 * Whether entries can only be copied into a split, not moved: one of them is archived, or a repeated forecast.
 * @param {readonly MovedEntry[]} entries Entries.
 * @returns {boolean} Copy only.
 */
export const copyOnly = (entries: readonly MovedEntry[]): boolean => entries.some((entry) => entry.archived || entry.recurrence != null);

/**
 * What entries lose once they are lines of a split (a line has neither): their payment method (not on a card: they
 * stay on it, with its payment method) and their client, one sentence per entry losing something: « « Courses » :
 * moyen de paiement « Carte », client « Martin » ».
 * @param {readonly MovedEntry[]} entries Entries.
 * @returns {string[]} Sentences.
 */
export function lostOnMove(entries: readonly MovedEntry[]): string[] {
  return entries.flatMap((entry) => {
    const lost = [!entry.cardId && entry.methodLabel && `moyen de paiement « ${entry.methodLabel} »`, entry.clientId && `client « ${entry.payerName ?? ''} »`].filter(Boolean);
    return lost.length ? [`« ${entry.label} » : ${lost.join(', ')}`] : [];
  });
}

/**
 * Toast of entries put into the split of another one: « « Livre » mis dans la répartition de « Carte ». », « 3
 * mouvements mis dans la répartition de « Carte ». »; copied: « « Livre » copié… », « 3 mouvements copiés… ».
 * @param {readonly Pick<MovedEntry, 'label'>[]} entries Entries.
 * @param {string} target Label of the entry taking them.
 * @param {boolean} [copy] Copied. Optional. Default = moved.
 * @returns {string} Message.
 */
export const movedIntoText = (entries: readonly Pick<MovedEntry, 'label'>[], target: string, copy = false): string => {
  const one = entries.length === 1;
  return `${one ? `« ${entries[0].label} »` : countOf(entries.length, 'mouvement')} ${copy ? (one ? 'copié' : 'copiés') : 'mis'} dans la répartition de « ${target} ».`;
};

/**
 * Toast of entries grouped: « 3 mouvements groupés dans « Carte ». »; copied: « 3 mouvements copiés dans « Carte ». ».
 * @param {number} count Entries grouped.
 * @param {string} label Label of the new entry.
 * @param {boolean} [copy] Copied. Optional. Default = moved.
 * @returns {string} Message.
 */
export const groupedText = (count: number, label: string, copy = false): string => `${countOf(count, 'mouvement')} ${copy ? 'copiés' : 'groupés'} dans « ${label} ».`;

/**
 * What the new entry of a group starts with: the account of the entries when they share one (else none, to choose),
 * their latest day, the sum of their amounts.
 * @param {readonly MovedEntry[]} entries Entries grouped.
 * @returns {{ accountId: string | null, date: string, amount: number }} Account, day, signed amount.
 */
export function groupDefaults(entries: readonly MovedEntry[]): { accountId: string | null; date: string; amount: number } {
  const accounts = new Set(entries.map((entry) => entry.accountId));
  return {
    accountId: accounts.size === 1 ? entries[0].accountId : null,
    date: entries.reduce((latest, entry) => (entry.date > latest ? entry.date : latest), entries[0]?.date ?? ''),
    amount: fromCents(sumOf(entries, (entry) => toCents(entry.amount))),
  };
}

/**
 * Whether entries grouped stay on a deferred debit card: all on the same card, of the same month of debit (repeated
 * forecasts, copied, of any month); the new entry is then on it, on its account.
 * @param {readonly MovedEntry[]} entries Entries grouped.
 * @returns {boolean} On a card.
 */
export function groupOnCard(entries: readonly MovedEntry[]): boolean {
  const months = new Set(entries.filter((entry) => entry.recurrence == null).map((entry) => entry.debitMonth));
  return entries[0]?.cardId != null && entries.every((entry) => entry.cardId === entries[0].cardId) && months.size <= 1;
}
