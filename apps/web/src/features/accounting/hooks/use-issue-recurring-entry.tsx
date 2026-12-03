import { FilePlusIcon } from '@phosphor-icons/react';
import type { RowAction } from '../../../components/actions/ActionsMenu';
import { toastCallbacks } from '../../../lib/notify';
import * as fmt from '../../../lib/format';
import { useRecurringMutations, type RecurringInvoice } from '../api/documents';

/**
 * « Émettre » of a recurring invoice whose invoices are to issue (`toIssue`: active, not archived, its next issue date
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
      onClick: () =>
        issue.mutate(
          { id: recurring.id, issueDate: next },
          // Two occurrences issued the same day: two drafts.
          toastCallbacks((created: string[]) => (created.length > 1 ? `${created.length} factures du ${fmt.dayLong(next)} créées en brouillon.` : `Facture du ${fmt.dayLong(next)} créée en brouillon.`)),
        ),
    };
  };
}
