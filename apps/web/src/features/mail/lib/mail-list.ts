import { normalize } from '../../../lib/text';
/** Done state a list of mails shows: all, those to process, those processed. */
export type DoneFilter = 'all' | 'todo' | 'done';

/** Choices of the done state. */
export const DONE_FILTERS: { value: DoneFilter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'todo', label: 'À traiter' },
  { value: 'done', label: 'Traités' },
];

/** Orders of a list of mails (by size: only within a folder, where the size is known). */
export const MAIL_SORTS = [
  { value: 'date-desc', label: 'Plus récents' },
  { value: 'date-asc', label: 'Plus anciens' },
  { value: 'correspondent-asc', label: 'Expéditeur (A → Z)' },
  { value: 'correspondent-desc', label: 'Expéditeur (Z → A)' },
  { value: 'subject-asc', label: 'Objet (A → Z)' },
  { value: 'subject-desc', label: 'Objet (Z → A)' },
  { value: 'size-desc', label: 'Plus lourds' },
  { value: 'size-asc', label: 'Plus légers' },
];

/** Orders of the mails read across folders (no size). */
export const MAIL_SORTS_ACROSS = MAIL_SORTS.filter((sort) => !sort.value.startsWith('size'));

/** A mail as the quick search of a list reads it: subject and correspondents. */
interface SearchedMail {
  subject: string;
  from: readonly { name?: string | null; address: string }[];
  to: readonly { name?: string | null; address: string }[];
}

/**
 * Mails kept in Ordo only shown under the live list of a project, as it is narrowed: by the quick search (in the
 * subject and the correspondents, without case nor accents); none during an advanced search or with a done filter
 * (a copy has no done state, nor what the advanced criteria read).
 * @param {readonly T[]} copies Copies kept.
 * @param {{ text: string, advanced: boolean, done: DoneFilter }} list What narrows the list.
 * @returns {T[]} Copies shown.
 */
export function shownKeptMails<T extends SearchedMail>(copies: readonly T[], { text, advanced, done }: { text: string; advanced: boolean; done: DoneFilter }): T[] {
  if (advanced || done !== 'all') return [];
  const wanted = normalize(text.trim());
  if (!wanted) return [...copies];
  return copies.filter((copy) => [copy.subject, ...[...copy.from, ...copy.to].flatMap((address) => [address.name ?? '', address.address])].some((value) => normalize(value).includes(wanted)));
}
