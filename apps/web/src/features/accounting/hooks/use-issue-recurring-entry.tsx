import { FilePlusIcon } from '@phosphor-icons/react';
import type { RowAction } from '../../../components/actions/ActionsMenu';
import { toastCallbacks } from '../../../components/feedback/notify';
import * as fmt from '../../../lib/format';
import { countOf } from '../../../lib/text';
import { useRecurringMutations, type RecurringInvoice } from '../api/documents';

/**
 * Toast of an issue: « Facture du 1 nov. créée en brouillon. », « 2 factures du 1 nov. créées en brouillon. » (two
 * occurrences issued the same day), with « , datée du 15 nov. » when the drafts are dated later than their occurrence
 * (never before the latest final or imported invoice).
 * @param {string} day Issue date of the occurrence.
 * @param {{ issueDate: string }[]} created Drafts created.
 * @returns {string} Message.
 */
function issuedText(day: string, created: { issueDate: string }[]): string {
  const many = created.length > 1;
  const dated = created[0]?.issueDate;
  const later = dated && dated !== day ? `, ${many ? 'datées' : 'datée'} du ${fmt.dayShort(dated)}` : '';
  return many ? `${countOf(created.length, 'facture')} du ${fmt.dayShort(day)} créées en brouillon${later}.` : `Facture du ${fmt.dayShort(day)} créée en brouillon${later}.`;
}

/**
 * « Émettre » of a recurring invoice whose invoices are to issue (`toIssue`: active, neither archived nor a draft, its next issue date
 * today or past): creates, as drafts, the invoices of its next issue date from its model (`issue`), to be checked and
 * validated like any invoice. Nothing is ever issued on its own.
 * @returns {(recurring: RecurringInvoice, issueDay?: string) => RowAction | null} Entry of a recurring invoice; with the
 * issue date of one of its occurrences, only when that occurrence is the next to issue.
 */
export function useIssueRecurringEntry(): (recurring: RecurringInvoice, issueDay?: string) => RowAction | null {
  const { issue } = useRecurringMutations();
  return (recurring, issueDay) => {
    const next = recurring.nextDate;
    if (!recurring.toIssue || !next || (issueDay !== undefined && issueDay !== next)) return null;
    return {
      label: 'Émettre',
      icon: <FilePlusIcon aria-hidden />,
      disabled: issue.isPending,
      onClick: () => issue.mutate({ id: recurring.id, issueDate: next }, toastCallbacks((created: { issueDate: string }[]) => issuedText(next, created))),
    };
  };
}
