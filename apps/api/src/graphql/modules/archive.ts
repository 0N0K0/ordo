import * as archive from '../../services/core/archive';
import { builder } from '../builder';
import { done } from '../errors';
import { ARCHIVED_DESCRIPTION } from '../label-inputs';
import { CONFIRM_LOSS_DESCRIPTION } from '../occurrence-fields';
import { archiveEdit } from '../../services/calendar/slot-conditions';
import { settleScheduleChange } from '../../services/routines/routines';
import { assertPeopleArchivable, LINKED_PEOPLE_KINDS, linkedPeople } from '../../services/people/contributor-links';
import { automated } from '../../services/tasks/task-automation-engine';
import { archivedUnsubscribed } from '../../services/calendar/calendars';
import { settleRecurringArchive } from '../../services/accounting/recurring-invoices';
import { assertSettledBeforeArchive } from '../../services/accounting/document-tracking';
import { parisToday } from '../../today';
import { setArchived } from '../../services/workspaces/archive';

/** Kinds whose archive changes what tasks go by (the dates of a milestone, the sprints of today): through the rules of the tasks. */
const TASK_FOLLOWED_KINDS = new Set<archive.ArchivableKind>(['MILESTONE', 'SPRINT']);

/** Archive of elements applying the rules of the tasks. */
const automatedSetArchived = automated(setArchived);

const ArchivableKindEnum = builder.enumType('ArchivableKind', {
  description: 'Kind of element archived or restored by `setArchived`: main elements of the features and every settings list (clients, projects, tasks and routines have their own mutations).',
  values: Object.keys(archive.ARCHIVABLE) as archive.ArchivableKind[],
});

/** GraphQL types of the elements archived by their date (the settings lists of `labelObject` and places apart: they expose it themselves). */
const TYPES = [
  'Client',
  'Project',
  'Task',
  'Routine',
  'Milestone',
  'Sprint',
  'Dashboard',
  'WorkSchedule',
  'AccountingDocument',
  'RecurringInvoice',
  'ImportedDocument',
  'TreasuryEntry',
  'TreasuryBudget',
  'TreasuryRelation',
  'ShoppingList',
  'ShoppingOrder',
  'ShoppingProduct',
  'Sheet',
  'Contributor',
  'ClientContact',
  'MailAccount',
  'CatalogItem',
  'TreasuryAccount',
  'TreasuryCounterparty',
  'TaskStatus',
  'DocumentStatus',
  'ShoppingCategory',
  'CalendarCategory',
  'ScheduleType',
  'TreasuryPaymentMethod',
  'TreasuryCategory',
  'RoutineCategory',
  'StockLocation',
] as const;

for (const type of TYPES) {
  builder.prismaObjectField(type as 'Sheet', 'archived', (t) => t.boolean({ description: ARCHIVED_DESCRIPTION, select: { archivedAt: true }, resolve: (item) => item.archivedAt !== null }));
}

builder.mutationFields((t) => ({
  setArchived: t.boolean({
    description: 'Archives (hidden by default, read only) or restores elements of a kind, all at once; people with those they are linked to (a contributor with its relation or its contact); « Moi » is never archived, a contact of an archived client is not restored; an archived calendar or kind of schedules loses the subscriptions of the other workspaces to it, for good; a recurring invoice with invoices to issue is not archived, and restored starts again from today; an invoice or deposit invoice still due (of Ordo or imported) is not archived; an order of a shopping list is not archived on its own (it follows its list).',
    args: {
      kind: t.arg({ type: ArchivableKindEnum, required: true }),
      ids: t.arg.idList({ required: true }),
      archived: t.arg.boolean({ required: true }),
      // Schedules, kinds of schedules and people archived give no moment to the slot conditions.
      confirmLoss: t.arg.boolean({ description: `${CONFIRM_LOSS_DESCRIPTION} Schedules, kinds of schedules, contributors, relations and contacts (with the people linked to them).` }),
    },
    resolve: (_root, { kind, ids, archived, confirmLoss }) =>
      done(
        (TASK_FOLLOWED_KINDS.has(kind) ? automatedSetArchived : setArchived)(kind, ids, archived, {
          // People go with those they are linked to: a contributor with its relation or its contact.
          along: LINKED_PEOPLE_KINDS.has(kind) ? (found) => linkedPeople(kind, found) : undefined,
          settle: async (changing) => {
            await assertPeopleArchivable(changing, archived);
            // An invoice still due is not archived: archived, it could no longer take its payment.
            await assertSettledBeforeArchive(changing, archived);
            // A recurring invoice is archived with nothing to issue; restored, it starts again from today.
            await settleRecurringArchive(changing.RECURRING_INVOICE ?? [], archived, parisToday());
            const edit = archiveEdit(changing, archived);
            // The comments of the occurrences lost go once the change is saved.
            return edit ? settleScheduleChange(edit, confirmLoss ?? false) : undefined;
          },
          // An archived calendar or kind of schedules is never shown elsewhere: the subscriptions of the other workspaces go, for good.
          writes: (changing) => archivedUnsubscribed(changing, archived),
        }),
      ),
  }),
}));
