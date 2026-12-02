import { CalendarDotsIcon, FileTextIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { dayExceptionOn, ruleApart, storedRepetition, withException, type Recurrence, type RuleExceptionKind } from '@ordo/shared';
import type { RowAction, RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { askOccurrenceDeletion } from '../../../components/recurrence/ask-occurrence-deletion';
import { runAction } from '../../../components/data-table/selection/selection-actions';
import { documentPath } from '../../../app/pages';
import { toastCallbacks } from '../../../lib/notify';
import * as fmt from '../../../lib/format';
import { useRecurringMutations, type RecurringInvoice } from '../api/documents';
import { useDeleteRecurringInvoices } from './use-delete-recurring-invoices';
import { openRecurringExceptions } from '../lib/open-recurring-exceptions';
import { openRecurringForm } from '../lib/recurring-form';

/**
 * Actions of an occurrence of a recurring invoice (a row of the forecast), the words of every occurrence: « Modifier la
 * planification » (its panel) as the main one; in its menu « Modifier la date » (this occurrence only: issued on another
 * day, its card « Facture le » in the exceptions modal), « Annuler » (this occurrence only: nothing issued nor
 * expected, its card in the same modal, with its « Motif »), « Ouvrir le modèle », « Supprimer » asking which ones
 * (`askOccurrenceDeletion`: this one, it and the following ones, or all of them: the recurring invoice itself, its usual
 * confirmation). Each change sends its repetition only, with the toasts of every occurrence.
 * @returns {(recurring: RecurringInvoice, date: string) => { primary: RowAction | null, items: RowMenuEntry[] }} Actions of the occurrence of a day of its rule.
 */
export function useRecurringOccurrenceMenu(): (recurring: RecurringInvoice, date: string) => { primary: RowAction | null; items: RowMenuEntry[] } {
  const { update } = useRecurringMutations();
  const deleteRecurring = useDeleteRecurringInvoices();
  return (recurring, date) => {
    const edit: RowAction = { label: 'Modifier la planification', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openRecurringForm({ recurring }) };
    const rule = storedRepetition(recurring.recurrence, recurring.exceptions);
    if (!rule || recurring.archived) return { primary: null, items: [] };
    const start = recurring.startDate;
    const day = fmt.dayLong(date);
    /**
     * Saves another repetition of the recurring invoice (its rule and its exceptions only), then tells it.
     * @param {Recurrence} next Repetition.
     * @param {string} done Toast.
     * @returns {void}
     */
    const save = (next: Recurrence, done: string) => update.mutate({ id: recurring.id, input: ruleApart(next) }, toastCallbacks(done));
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
    return {
      primary: edit,
      items: [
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
