import { birthDateInWords, countOf, readBirthDate, type LostPersonDetails, CARD } from '@ordo/shared';
import type { LostOnDelete } from '../../time/api';
import { lostOnDeleteText, occurrencesLost } from '../../time/lib/lost-on-delete';
import type { LossDialog } from '../../time/components/confirm-loss';

/** What a change of the link of a contributor loses, as the API sends it: occurrences, and the details on its row (a member's, or those one linked to nothing kept) when linked to a relation or a contact. */
export type LinkLoss = Partial<LostOnDelete> & { details?: LostPersonDetails };

/**
 * Details of a contributor listed (those a link erases, those kept on the row of one linked to nothing): birth date, number of birthday reminders, email addresses, phones.
 * @param {LostPersonDetails} details Details lost.
 * @returns {string} List (« date de naissance 1990-03-03 ; 2 rappels d’anniversaire ; paul@x.fr »).
 */
export function lostDetailsText(details: LostPersonDetails): string {
  const birth = readBirthDate(details.birthDate);
  return [
    birth ? `date de naissance ${birthDateInWords(birth)}` : '',
    details.birthdayReminders ? countOf(details.birthdayReminders, 'rappel d’anniversaire', 'rappels d’anniversaire') : '',
    details.emails.join(', '),
    details.phones.join(', '),
  ]
    .filter(Boolean)
    .join(' ; ');
}

/**
 * Question of a change of the link of a contributor refused unconfirmed: the details of the contributor it erases (those
 * the relation or the contact already has, or cannot hold), and the occurrences it makes disappear; only the
 * occurrences when no details are lost.
 * @param {LinkLoss} lost What it loses.
 * @returns {LossDialog} Dialog.
 */
export function linkLossDialog(lost: LinkLoss): LossDialog {
  const occurrences = { times: lost.times ?? 0, comments: lost.comments ?? 0, checklists: lost.checklists ?? 0, links: lost.links ?? 0, shoppingLists: lost.shoppingLists ?? 0 };
  if (!lost.details) return occurrencesLost(occurrences);
  return {
    title: 'Coordonnées effacées',
    risks: [
      `Les coordonnées du contributeur passent à la ${CARD} liée, sauf celles qu’elle a déjà ou ne peut pas tenir, qui seront effacées : ${lostDetailsText(lost.details)}.`,
      lostOnDeleteText(occurrences) ? `Des occurrences disparaissent aussi et ne reviendront pas. ${lostOnDeleteText(occurrences)}` : '',
    ]
      .filter(Boolean)
      .join(' '),
    confirmLabel: 'Effacer et lier',
  };
}
