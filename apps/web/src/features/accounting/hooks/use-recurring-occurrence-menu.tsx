import { CalendarDotsIcon, FileTextIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { dayExceptionOn, ruleApart, storedRepetition, withException, type RuleExceptionKind } from '@ordo/shared';
import type { RowAction, RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { askOccurrenceDeletion } from '../../../components/recurrence/ask-occurrence-deletion';
import { runAction } from '../../../components/data-table/selection/selection-actions';
import { documentPath } from '../../../app/pages';
import { undoableRepetitionSave } from '../../../components/recurrence/undoable-save';
import * as fmt from '../../../lib/format';
import { useRecurringMutations, type RecurringInvoice } from '../api/documents';
import { useDeleteRecurringInvoices } from './use-delete-recurring-invoices';
import { openRecurringExceptions } from '../components/open-recurring-exceptions';
import { openRecurringForm } from '../components/recurring-form';
import { useIssueRecurringEntry } from './use-issue-recurring-entry';

/**
 * Actions of an occurrence of a recurring invoice (a row of the forecast), the words of every occurrence: « Modifier la
 * planification » (its panel) as the main one, or « Émettre » when it is the next one to issue (`useIssueRecurringEntry`),
 * « Modifier la planification » then first in its menu; in its menu « Modifier la date » (this occurrence only: issued on another
 * day, its card « Facture le » in the exceptions modal), « Annuler » (this occurrence only: nothing issued nor
 * expected, its card in the same modal, with its « Motif »), « Ouvrir le modèle », « Supprimer » asking which ones
 * (`askOccurrenceDeletion`: this one, it and the following ones, or all of them: the recurring invoice itself, its usual
 * confirmation). Each change sends its repetition only, with the toasts of every occurrence and their « Annuler » (`undoableRepetitionSave`).
 * @returns {(recurring: RecurringInvoice, date: string) => { primary: RowAction | null, items: RowMenuEntry[] }} Actions of the occurrence of a day of its rule.
 */
export function useRecurringOccurrenceMenu(): (recurring: RecurringInvoice, date: string) => { primary: RowAction | null; items: RowMenuEntry[] } {
  const { update } = useRecurringMutations();
  const deleteRecurring = useDeleteRecurringInvoices();
  const issueEntry = useIssueRecurringEntry();
  return (recurring, date) => {
    const edit: RowAction = { label: 'Modifier la planification', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openRecurringForm({ recurring }) };
    const rule = storedRepetition(recurring.recurrence, recurring.exceptions);
    if (!rule || recurring.archived) return { primary: null, items: [] };
    const start = recurring.startDate;
    const day = fmt.dayLong(date);
    // Its rule and its exceptions only, told with « Annuler » back to the repetition it had.
    const save = undoableRepetitionSave((next, callbacks) => update.mutate({ id: recurring.id, input: ruleApart(next) }, callbacks), rule);
    // Its exception, if any (another issue date; that of a period read as that day's).
    const found = dayExceptionOn(rule, date);
    const own = found && found.kind !== 'NONE' ? found : undefined;
    /**
     * Opens the exceptions modal on the exception of this occurrence, of a kind (cancelled, it is issued on no day), its
     * card unfolded.
     * @param {RuleExceptionKind} kind « annulée » or « modifiée ».
     * @param {string} done Toast once applied.
     * @returns {void}
     */
    const openOwn = (kind: RuleExceptionKind, done: string) => {
      openRecurringExceptions({ rule: withException(rule, { ...own, date, kind, startDate: kind === 'MOVED' ? own?.startDate : null }), start, opened: date, onApply: (next) => save(next, done) });
    };
    // « Émettre » is the main action of the occurrence to issue (issued on its own day, or on the other day of its
    // exception « modifiée »).
    const issue = issueEntry(recurring, own?.kind === 'MOVED' && own.startDate ? own.startDate : date);
    return {
      primary: issue ?? edit,
      items: [
        issue && edit,
        { label: 'Modifier la date', icon: <CalendarDotsIcon aria-hidden />, onClick: () => openOwn('MOVED', `Occurrence du ${day} modifiée.`), disabled: update.isPending },
        occurrenceEntry('cancel', () => openOwn('CANCELLED', `Occurrence du ${day} annulée.`), update.isPending),
        { label: 'Ouvrir le modèle', icon: <FileTextIcon aria-hidden />, to: documentPath(recurring.templateId) },
        occurrenceEntry(
          'delete',
          () =>
            void askOccurrenceDeletion({
              rule,
              start,
              date,
              title: 'Supprimer une facture récurrente',
              label: recurring.label,
              save,
              removeAll: () => runAction(deleteRecurring([recurring])),
            }),
          update.isPending,
        ),
      ],
    };
  };
}
