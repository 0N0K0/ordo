import { Text } from '@mantine/core';
import { useNavigate } from 'react-router';
import { openModal } from '../../../components/panels/open-modal';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { useTaskLink } from '../../tasks/hooks/use-task-link';
import { deliveryOrderTitle } from '../../shopping/lib/delivery-format';
import { openDeliveryForm } from '../../shopping/components/open-delivery-form';
import type { EventOccurrence } from '../api';
import { CalendarItemPreview } from '../components/CalendarItemPreview';
import type { BlockFieldColumns } from '../lib/block-fields';
import type { PreviewTarget } from '../lib/item-preview';
import type { RoutineOccurrenceRef } from './calendar-edits';

interface ItemPreviewOpeners {
  /** Opens the panel of an occurrence of an event (asking first, for a recurring one, which occurrences it changes). */
  openEvent: (options: { occurrence: EventOccurrence }) => void;
  /** Opens the panel of an occurrence of a routine (asking first which occurrences it changes). */
  openRoutine: (occurrence: RoutineOccurrenceRef, movedFrom: string | null) => void | Promise<void>;
}

/**
 * Name of the item previewed, the title of its modal: its label (a task: its path), struck through when cancelled.
 * @param {PreviewTarget} target Item.
 * @param {TaskContext | null} context Task context (the path of a task).
 * @returns {JSX.Element} Title.
 */
function previewTitle(target: PreviewTarget, context: TaskContext | null) {
  const [label, cancelled] =
    target.kind === 'task'
      ? [context ? context.taskLabel(target.task) : target.task.label, target.task.cancelled]
      : target.kind === 'routine'
        ? [target.occurrence.routine.label, Boolean(target.occurrence.cancelled)]
        : target.kind === 'delivery'
          ? [deliveryOrderTitle(target.delivery), false]
          : [target.occurrence.label, target.occurrence.calledOff];
  return (
    <Text inherit td={cancelled ? 'line-through' : undefined}>
      {label}
    </Text>
  );
}

/**
 * Opener of the read preview of an item clicked in the calendar (`CalendarItemPreview`, in a modal): « Modifier » closes
 * it and opens the panel of the item as a click did before (an event: `useEventForm`; an occurrence of a routine:
 * `openRoutine`, the scope asked then; a task: its panel by its address; a delivery: its form, `openDeliveryForm`).
 * @param {TaskContext | null} context Task context.
 * @param {BlockFieldColumns} columns Columns of the events, routines and tasks (the values shown).
 * @param {ItemPreviewOpeners} openers Panels of the events and routines.
 * @returns {(target: PreviewTarget) => void} Opens the preview of an item.
 */
export function useItemPreview(context: TaskContext | null, columns: BlockFieldColumns, { openEvent, openRoutine }: ItemPreviewOpeners): (target: PreviewTarget) => void {
  const navigate = useNavigate();
  const taskLink = useTaskLink();
  /**
   * Opens the panel of the item previewed.
   * @param {PreviewTarget} target Item.
   * @returns {void}
   */
  const edit = (target: PreviewTarget): void => {
    if (target.kind === 'event') openEvent({ occurrence: target.occurrence });
    else if (target.kind === 'routine') void openRoutine(target.occurrence, target.movedFrom);
    else if (target.kind === 'task') void navigate(taskLink.to(target.task.id));
    else if (target.kind === 'delivery') openDeliveryForm(target.delivery.order.id, target.delivery.id);
  };
  return (target) => {
    openModal(
      previewTitle(target, context),
      (close) => (
        <CalendarItemPreview
          target={target}
          columns={columns}
          onClose={close}
          onEdit={() => {
            close();
            edit(target);
          }}
        />
      ),
      { size: 'lg' },
    );
  };
}
