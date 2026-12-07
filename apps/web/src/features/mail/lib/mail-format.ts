import * as fmt from '../../../lib/format';
import { countOf, plural } from '../../../lib/text';
import { lostOnDeleteText } from '../../time/lib/lost-on-delete';
import { parisDay, parisToday, yearOfDay } from '../../../lib/dates';
import type { YesNoStates } from '../../../components/data-table/table/data-table';

/** States of « Traité » of mails: on the state button of their toolbar, and the mark of a row of a list. */
export const MAIL_DONE_STATES: YesNoStates = {
  labels: { yes: 'Traité', no: 'À traiter' },
  toggleLabels: { yes: 'Marquer comme traité', no: 'Marquer comme à traiter' },
};

/** Address of a mail, as returned by the API. */
export interface Address {
  name?: string | null;
  address: string;
}

/**
 * "Name <address>", or the address alone.
 * @param {Address} address Address.
 * @returns {string} Label.
 */
export function addressLabel(address: Address): string {
  return address.name ? `${address.name} <${address.address}>` : address.address;
}

/**
 * A mail account as shown everywhere: « Name <address> », or the address alone.
 * @param {{ displayName?: string | null, email: string }} account Account.
 * @returns {string} Label.
 */
export function accountLabel(account: { displayName?: string | null; email: string }): string {
  return addressLabel({ name: account.displayName, address: account.email });
}

/**
 * Short name of a sender: its name, or its address.
 * @param {Address[]} addresses Addresses.
 * @returns {string} Label.
 */
export function senderName(addresses: Address[]): string {
  const first = addresses[0];
  return first ? first.name || first.address : '(inconnu)';
}

/**
 * Correspondent shown in a list: the recipients ("À : …") of a mail sent from one of the user's addresses,
 * else its sender; whatever the folder (folders mix sent and received mails).
 * @param {{ from: Address[], to: Address[] }} mail Mail.
 * @param {ReadonlySet<string>} own The user's addresses, in lower case.
 * @returns {string} Label.
 */
export function correspondent(mail: { from: Address[]; to: Address[] }, own: ReadonlySet<string>): string {
  const sent = mail.from.some((address) => own.has(address.address.toLowerCase()));
  return sent && mail.to.length ? `À : ${senderName(mail.to)}` : senderName(mail.from);
}

/**
 * Date of a mail in a list: time today, day this year, full date before.
 * @param {string} iso Date.
 * @returns {string} Label.
 */
export function listDate(iso: string): string {
  const day = parisDay(iso);
  const today = parisToday();
  if (day === today) return fmt.time(iso);
  if (yearOfDay(day) === yearOfDay(today)) return fmt.dayShort(iso);
  return fmt.day(iso);
}

/**
 * Escapes text for HTML.
 * @param {string} text Text.
 * @returns {string} Escaped text.
 */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Subject with a prefix ("Re :", "Tr :"), without stacking it.
 * @param {string} subject Subject.
 * @param {'Re' | 'Tr'} prefix Prefix.
 * @returns {string} Subject.
 */
export function prefixedSubject(subject: string, prefix: 'Re' | 'Tr'): string {
  const pattern = prefix === 'Re' ? /^(re|ré|aw)\s*:/i : /^(tr|fwd?)\s*:/i;
  return pattern.test(subject.trim()) ? subject : `${prefix} : ${subject}`;
}

/**
 * Message of mails moved to a folder: « Mail déplacé dans « Factures ». », « 3 mails déplacés dans « Factures ». ».
 * @param {number} count Mails moved.
 * @param {string} folder Folder.
 * @returns {string} Message.
 */
export function movedMailsMessage(count: number, folder: string): string {
  // eslint-disable-next-line no-restricted-syntax -- movedMailsMessage itself.
  return `${count > 1 ? `${count} mails déplacés` : 'Mail déplacé'} dans « ${folder} ».`;
}

/**
 * Risks of a deletion of mails for good: those deleted for good (already in the trash, or an account without trash),
 * the others moved to the trash, and the comments lost.
 * @param {number} count Mails deleted.
 * @param {number} forGood Those deleted for good.
 * @param {number} comments Comments lost with them.
 * @returns {string} Sentences.
 */
export function mailsForGoodRisks(count: number, forGood: number, comments: number): string {
  const others = count - forGood;
  return [
    `${countOf(forGood, 'mail')} ${plural(forGood, 'sera supprimé', 'seront supprimés')} définitivement du serveur (déjà dans la corbeille, ou boîte sans corbeille). Les copies rattachées à des projets sont conservées.`,
    others ? `${plural(others, 'L’autre sera placé', `Les ${others} autres seront placés`)} dans la corbeille.` : '',
    lostOnDeleteText({ times: 0, comments }),
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Toast of mails moved to the trash: how many, and those « Annuler » cannot put back (without Message-ID, on a server
 * that does not tell their place in the trash).
 * @param {number} count Mails moved to the trash.
 * @param {number} restorable Those « Annuler » can put back.
 * @returns {string} Message.
 */
export function trashedMailsMessage(count: number, restorable: number): string {
  const base = count === 1 ? 'Mail mis à la corbeille.' : `${count} mails mis à la corbeille.`;
  const lost = count - restorable;
  return lost > 0 ? `${base} ${countOf(lost, 'mail')} sans identifiant ne ${plural(lost, 'peut', 'peuvent')} pas être remis par « Annuler ».` : base;
}

/**
 * Toast of mails put back from the trash, or of a partial put back (some no longer in the trash).
 * @param {number} restored Mails put back.
 * @param {number} expected Mails asked for.
 * @returns {{ complete: boolean, message: string }} Message, and whether every mail was put back.
 */
export function restoredMailsMessage(restored: number, expected: number): { complete: boolean; message: string } {
  if (restored >= expected) return { complete: true, message: restored === 1 ? 'Mail remis dans son dossier.' : `${restored} mails remis dans leur dossier.` };
  const missing = expected - restored;
  return { complete: false, message: `${countOf(restored, 'mail')} ${plural(restored, 'remis', 'remis')} dans ${plural(restored, 'son', 'leur')} dossier ; ${countOf(missing, 'mail')} ${plural(missing, 'n’était', 'n’étaient')} plus dans la corbeille.` };
}
