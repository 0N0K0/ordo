import { Anchor, Badge, Group, Text } from '@mantine/core';
import type { ItemLink } from '@ordo/shared';
import { ArrowSquareOutIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { FormActions } from '../../../components/dialogs/FormActions';
import { ItemPreview } from '../../../components/dialogs/ItemPreview';
import { commentsShown, previewLine, withLines } from '../../../components/dialogs/item-preview';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { countOf } from '../../../lib/text';
import { useCachedItem } from '../../../api/mutation';
import { expectedDeliveriesKey } from '../../../api/query-keys';
import { notifyError } from '../../../components/feedback/notify';
import type { ExpectedDelivery } from '../../shopping/api/orders';
import { DeliveryReceivedButton } from '../../shopping/components/DeliveryReceivedButton';
import { DELIVERY_NOT_FOUND, deliveryStateBadge, deliveryWindow, receptionSummary } from '../../shopping/lib/delivery-format';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { CancelledBadge } from '../../../components/feedback/CancelledBadge';
import { PostponedBadge } from '../../../components/feedback/PostponedBadge';
import { NO_TARGETS } from '../../../components/markdown/remark-references';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { calendarPath, shoppingOrderPath } from '../../../app/pages';
import * as fmt from '../../../lib/format';
import { archivedIds } from '../../../lib/archive';
import { useComments } from '../../comments/api';
import { Comments } from '../../comments/components/Comments';
import { useRoutinesData } from '../../routines/api';
import { routineRepetitionWords } from '../../routines/lib/routine-format';
import { TaskDoneButton } from '../../tasks/components/TaskDoneButton';
import { taskNumber, useTaskContext, type TaskContext } from '../../tasks/hooks/use-task-context';
import { switchWorkspace } from '../../workspaces/api/switch';
import { useCalendars } from '../api';
import { useCachedOccurrence } from '../hooks/use-cached-occurrence';
import { usePreviewResources } from '../hooks/use-preview-resources';
import { useSlotChoices } from '../hooks/use-slot-sources';
import type { BlockFieldColumns } from '../lib/block-fields';
import { isArchivedOccurrence } from '../lib/calendar-events';
import { eventRow } from '../lib/event-filter-columns';
import { taskRow } from '../../tasks/lib/task-columns';
import { eventPreviewGroups, routineCancelReason, routinePreviewGroups, subscribedPreviewGroups, taskPreviewGroups, type PreviewTarget } from '../lib/item-preview';
import { RoutineOccurrenceTick } from './RoutineOccurrenceTick';

interface CalendarItemPreviewProps {
  target: PreviewTarget;
  /** Columns of the events, routines and tasks: the values shown, as their tables write them. */
  columns: BlockFieldColumns;
  /** Closes the preview and opens the panel of the item (none for an event of another workspace). */
  onEdit: () => void;
  onClose: () => void;
}

/**
 * Comments of an occurrence, by its day for one of a repetition (« Commentaires du 3 nov. »).
 * @param {string | null} day Day of the occurrence; null: a one-off item.
 * @returns {string} Title.
 */
const commentsTitle = (day: string | null): string => (day ? `${PANEL_GROUPS.comments} du ${fmt.day(day)}` : PANEL_GROUPS.comments);

/**
 * Footer of a preview: « Fermer », then « Modifier » (closes it and opens the panel of the item).
 * @param {{ onEdit: () => void, onClose: () => void }} props Opening of the panel, closing.
 * @returns {JSX.Element} Buttons.
 */
function EditActions({ onEdit, onClose }: { onEdit: () => void; onClose: () => void }) {
  return <FormActions onCancel={onClose} cancelLabel="Fermer" submitLabel="Modifier" submitIcon={<PencilSimpleIcon aria-hidden />} onSubmit={onEdit} />;
}

/**
 * Read preview of an occurrence of an event of the workspace: « Annulé », « Reporté », « Archivé », its lines grouped as
 * its form (its documents, lists as links), its description, its comments when it has some (read only), « Modifier ».
 * @param {{ target: Extract<PreviewTarget, { kind: 'event' }>, columns: BlockFieldColumns, context: TaskContext | null, actions: ReactNode }} props Event, columns, task context, footer.
 * @returns {JSX.Element} Preview.
 */
function EventPreview({ target, columns, context, actions }: { target: Extract<PreviewTarget, { kind: 'event' }>; columns: BlockFieldColumns; context: TaskContext | null; actions: ReactNode }) {
  const { occurrence } = target;
  const { data: calendars } = useCalendars();
  const { data: routines } = useRoutinesData();
  const archived = isArchivedOccurrence(occurrence, archivedIds(calendars?.calendars ?? []));
  const routineLabel = (id: string) => routines?.routines.find((routine) => routine.id === id)?.label;
  const resources = usePreviewResources({ documents: occurrence, lists: { eventId: occurrence.eventId } });
  const { data: comments } = useComments('EVENT', occurrence.eventId, occurrence.occurrenceDate ?? null);
  return (
    <ItemPreview
      badges={[occurrence.calledOff && <CancelledBadge reason={occurrence.reason} />, occurrence.postponedTo.length > 0 && <PostponedBadge />, archived && <ArchivedBadge />]}
      groups={withLines(eventPreviewGroups(eventRow(occurrence), columns.events, routineLabel), PANEL_GROUPS.resources, resources)}
      description={occurrence.description}
      targets={context?.targetsFor(occurrence.projectId ?? null) ?? NO_TARGETS}
      // No comment: no section.
      comments={
        commentsShown(comments)
          ? {
              title: commentsTitle(occurrence.occurrenceDate ?? null),
              thread: <Comments target="EVENT" id={occurrence.eventId} occurrenceDate={occurrence.occurrenceDate ?? null} projectId={occurrence.projectId ?? null} title={null} readOnly />,
            }
          : undefined
      }
      actions={actions}
    />
  );
}

/**
 * Read preview of an occurrence of a routine: its state button (« Faite le », its time changed, unticked; not on a
 * cancelled occurrence nor one of an archived routine), « Annulée » with its reason, « Archivée », its lines grouped as
 * the routine form (its repetition in words, its documents and lists), its description, the comments of the occurrence
 * when it has some (read only), « Modifier ».
 * @param {{ target: Extract<PreviewTarget, { kind: 'routine' }>, columns: BlockFieldColumns, context: TaskContext | null, actions: ReactNode }} props Occurrence, columns, task context, footer.
 * @returns {JSX.Element} Preview.
 */
function RoutinePreview({ target, columns, context, actions }: { target: Extract<PreviewTarget, { kind: 'routine' }>; columns: BlockFieldColumns; context: TaskContext | null; actions: ReactNode }) {
  const { occurrence, movedFrom } = target;
  const { current, currentSlot, cachedRoutine } = useCachedOccurrence(occurrence, movedFrom);
  const routine = cachedRoutine ?? occurrence.routine;
  const archived = Boolean(occurrence.archived) || routine.archived;
  const { names } = useSlotChoices();
  const resources = usePreviewResources({ documents: routine, lists: { routineId: routine.id }, routineOccurrence: { routineId: routine.id, date: occurrence.date } });
  const { data: comments } = useComments('ROUTINE', routine.id, occurrence.date);
  return (
    <ItemPreview
      status={!occurrence.cancelled && !archived && <RoutineOccurrenceTick occurrence={occurrence} movedFrom={movedFrom} />}
      badges={[occurrence.cancelled && <CancelledBadge feminine reason={routineCancelReason(occurrence, current)} />, archived && <ArchivedBadge feminine />]}
      groups={withLines(routinePreviewGroups({ ...occurrence, routine }, columns.routines, { optional: Boolean(currentSlot?.optional), repetition: routineRepetitionWords(routine, names) }), PANEL_GROUPS.resources, resources)}
      description={routine.description}
      targets={context?.targetsFor(routine.projectId ?? null) ?? NO_TARGETS}
      // No comment: no section.
      comments={
        commentsShown(comments)
          ? { title: commentsTitle(occurrence.date), thread: <Comments target="ROUTINE" id={routine.id} occurrenceDate={occurrence.date} projectId={routine.projectId ?? null} title={null} readOnly /> }
          : undefined
      }
      actions={actions}
    />
  );
}

/**
 * Read preview of a task, read from the tasks loaded (its state changed here shows at once): its state button (closed
 * as done or reopened, as in its rows), its number, « Archivée », its lines grouped as its panel (its documents, lists and
 * shopping lists), its description, its comments when it has some (read only), « Modifier ».
 * @param {{ target: Extract<PreviewTarget, { kind: 'task' }>, columns: BlockFieldColumns, context: TaskContext | null, actions: ReactNode }} props Task, columns, task context, footer.
 * @returns {JSX.Element} Preview.
 */
function TaskPreview({ target, columns, context, actions }: { target: Extract<PreviewTarget, { kind: 'task' }>; columns: BlockFieldColumns; context: TaskContext | null; actions: ReactNode }) {
  const task = context?.taskById.get(target.task.id) ?? target.task;
  const resources = usePreviewResources({ documents: task, lists: { taskId: task.id }, taskId: task.id });
  const { data: comments } = useComments('TASK', task.id);
  return (
    <ItemPreview
      status={
        <Group gap={6} wrap="nowrap">
          <TaskDoneButton task={task} context={context} />
          <Text c="dimmed" fw={600}>
            {taskNumber(task)}
          </Text>
        </Group>
      }
      badges={[task.archived && <ArchivedBadge feminine />]}
      groups={withLines(taskPreviewGroups(taskRow(task), columns.tasks), PANEL_GROUPS.resources, resources)}
      description={task.description}
      targets={context?.targetsFor(task.projectId ?? null) ?? NO_TARGETS}
      // No comment: no section.
      comments={commentsShown(comments) ? { title: PANEL_GROUPS.comments, thread: <Comments target="TASK" id={task.id} projectId={task.projectId ?? null} title={null} readOnly /> } : undefined}
      actions={actions}
    />
  );
}

/**
 * Read preview of a delivery of an order, followed in the cache (its state changed here shows at once): its state
 * button « Réceptionnée » (disabled once its order is archived), the badge of its state, « Archivée », its order (a
 * link to its page) and its period under its title, its place, its items (how many and how they were received, their
 * names; nothing without), its tracking and the page of the order on the site of the store, « Modifier » (its form;
 * archived: « Fermer » alone).
 * Deleted since (no longer in the cache): the preview closes, « Livraison introuvable. ».
 * @param {{ target: Extract<PreviewTarget, { kind: 'delivery' }>, actions: ReactNode, onClose: () => void }} props Delivery, footer, closing.
 * @returns {JSX.Element | null} Preview.
 */
function DeliveryPreview({ target, actions, onClose }: { target: Extract<PreviewTarget, { kind: 'delivery' }>; actions: ReactNode; onClose: () => void }) {
  const delivery = useCachedItem<ExpectedDelivery[], ExpectedDelivery>(expectedDeliveriesKey, (data) => data, (item) => item.id === target.delivery.id, { active: true });
  useEffect(() => {
    if (delivery) return;
    onClose();
    notifyError(DELIVERY_NOT_FOUND);
  }, [delivery, onClose]);
  if (!delivery) return null;
  const { order, items } = delivery;
  const links = [delivery.trackingUrl && { label: 'Suivi', url: delivery.trackingUrl }, order.url && { label: 'Commande sur le site', url: order.url }].filter((link): link is ItemLink => Boolean(link));
  return (
    <ItemPreview
      status={<DeliveryReceivedButton delivery={delivery} items={items} readOnly={delivery.archived} />}
      badges={[<ItemBadge size="sm" variant="light" item={deliveryStateBadge(delivery)} />, delivery.archived && <ArchivedBadge feminine />]}
      groups={[
        {
          title: null,
          lines: [
            {
              label: null,
              values: [order.label],
              content: (
                <Anchor component={Link} to={shoppingOrderPath(order.id)} size="sm">
                  {order.label}
                </Anchor>
              ),
            },
            previewLine(null, [deliveryWindow(delivery)]),
          ],
        },
        { title: PANEL_GROUPS.place, lines: [previewLine(delivery.pickup ? 'Lieu de retrait' : 'Lieu de livraison', [delivery.address])] },
        { title: 'Éléments', lines: items.length ? [previewLine(null, [[countOf(items.length, 'élément'), receptionSummary(items)].filter(Boolean).join(', ')]), previewLine(null, items.map((item) => item.label))] : [] },
        { title: PANEL_GROUPS.resources, lines: [{ label: 'Liens', values: [], links }] },
      ]}
      targets={NO_TARGETS}
      // Archived (its order, or its list): read only, « Fermer » alone.
      actions={delivery.archived ? <FormActions onCancel={onClose} cancelLabel="Fermer" submitLabel={null} /> : actions}
    />
  );
}

/**
 * Read preview of an item of the calendar opened by a click (`previewTarget`): an event of the workspace, an occurrence
 * of a routine, a task, a delivery of an order, with « Fermer » and « Modifier »; an event of a calendar of another workspace, read only
 * (« Lecture seule », its calendar, its day and hours, place, description whose references are not followed, links),
 * with « Fermer » and « Ouvrir dans « Espace » » (switches to that workspace on its day) instead of « Modifier ». A link
 * followed from it (a reference of its description or of a comment) closes it.
 * @param {CalendarItemPreviewProps} props Component props.
 * @returns {JSX.Element} Preview.
 */
export function CalendarItemPreview({ target, columns, onEdit, onClose }: CalendarItemPreviewProps) {
  const { context } = useTaskContext();
  // A link followed from it (a reference « #12 » of its description or of a comment opens that task): it closes, so
  // that what the link opens is not under it.
  const { key } = useLocation();
  const openedAt = useRef(key);
  useEffect(() => {
    if (key !== openedAt.current) onClose();
  }, [key, onClose]);
  const actions = <EditActions onEdit={onEdit} onClose={onClose} />;
  switch (target.kind) {
    case 'event':
      return <EventPreview target={target} columns={columns} context={context} actions={actions} />;
    case 'routine':
      return <RoutinePreview target={target} columns={columns} context={context} actions={actions} />;
    case 'task':
      return <TaskPreview target={target} columns={columns} context={context} actions={actions} />;
    case 'delivery':
      return <DeliveryPreview target={target} actions={actions} onClose={onClose} />;
    case 'subscribed': {
      const { occurrence, subscription } = target;
      return (
        <ItemPreview
          badges={[
            <Badge size="sm" variant="light" color="gray">
              Lecture seule
            </Badge>,
            occurrence.calledOff && <CancelledBadge reason={occurrence.reason} />,
          ]}
          groups={subscribedPreviewGroups(occurrence, subscription)}
          // Of another workspace: its references to tasks or projects are not followed.
          description={occurrence.description}
          targets={NO_TARGETS}
          actions={
            <FormActions
              onCancel={onClose}
              cancelLabel="Fermer"
              submitIcon={<ArrowSquareOutIcon aria-hidden />}
              submitLabel={`Ouvrir dans « ${subscription.workspace.label} »`}
              onSubmit={() => switchWorkspace(subscription.workspace.id, calendarPath(occurrence.startDate))}
            />
          }
        />
      );
    }
  }
}
