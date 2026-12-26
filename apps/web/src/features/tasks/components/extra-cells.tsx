import { subtaskProgress } from '../lib/subtask-progress';
import { IconAction } from '../../../components/actions/IconAction';
import { EditablePopoverCell } from '../../../components/data-table/cells/EditableCells';
import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { TaskProgress } from './TaskProgress';
import { CELL_JUSTIFY, stopClick } from '../../../components/data-table/cells/cell-field';
import { Anchor, Badge, Group, Tooltip, type ActionIconProps } from '@mantine/core';
import { formatDuration, readSlotCondition, DRAFT_TIME_MESSAGE } from '@ordo/shared';
import { countOf, plural } from '../../../lib/text';
import { AlarmIcon, BasketIcon, PlusIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { useAlarmPage } from '../../alarms/hooks/use-alarm-page';
import { toastCallbacks } from '../../../components/feedback/notify';
import { useShoppingMutations, type ShoppingList } from '../../shopping/api';
import { openNewShoppingList } from '../../shopping/components/open-new-shopping-list';
import { SlotConditionBuilder } from '../../calendar/components/SlotConditionBuilder';
import { useSlotRules } from '../../calendar/hooks/use-slot-rules';
import { runningOn, useRunningTimers } from '../../time/api';
import { TimerToggle } from '../../time/components/TimerToggle';
import type { Task } from '../api';
import { TaskRef } from './task-ui';
import { useCellEdit } from '../hooks/use-cell-edit';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import type { TaskContext } from '../hooks/use-task-context';
import { ChildrenCell } from '../../../components/data-table/cells/ChildrenCell';
import { shoppingListPath, timePath } from '../../../app/pages';

/**
 * « Créneaux » cell: the slot condition of the task told in words (none: « N’importe quand »), changed in a popover.
 * @param {{ task: Task }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function SlotsCell({ task }: { task: Task }) {
  const { apply } = useCellEdit(task, 'slots');
  const { describe } = useSlotRules();
  const own = readSlotCondition(task.slotCondition);
  return (
    <EditablePopoverCell width={560} empty={!own} readOnly={task.archived} target={describe(own) ?? 'N’importe quand'}>
      <SlotConditionBuilder item="task" value={own} onChange={(slotCondition) => apply({ slotCondition })} />
    </EditablePopoverCell>
  );
}

/**
 * « Chrono » cell: starts a timer on the task (of its project), or stops the one running on it (the others keep running).
 * @param {{ task: Task, size?: ActionIconProps['size'] }} props Component props.
 * @param {Task} props.task Task.
 * @param {ActionIconProps['size']} [props.size] Size of the button (« sm » in a list, as the other chronos of its rows). Optional. Default = that of the buttons of a table.
 * @returns {JSX.Element} Cell.
 */
export function TimerCell({ task, size }: { task: Task; size?: ActionIconProps['size'] }) {
  const running = useRunningTimers();
  const mine = runningOn(running.data, (entry) => entry.taskIds.includes(task.id));
  return <TimerToggle name={task.label} mine={mine} input={{ projectId: task.projectId, taskIds: [task.id] }} disabled={task.archived || task.draft} hint={task.draft ? DRAFT_TIME_MESSAGE : undefined} size={size} />;
}

/**
 * « Temps passé » cell: the time tracked, a link to the times of the task.
 * @param {{ task: Task }} props Component props.
 * @returns {JSX.Element | null} Cell.
 */
export function TrackedCell({ task }: { task: Task }) {
  if (task.trackedSeconds <= 0) return null;
  return (
    <Anchor component={Link} to={timePath(task.id)} size="sm" onClick={stopClick} style={{ display: 'block' }}>
      {formatDuration(task.trackedSeconds)}
    </Anchor>
  );
}

/**
 * « Sous-tâches » cell: the sub-tasks, and a button adding one (not to an archived task).
 * @param {{ task: Task, context: TaskContext, onAdd: () => void }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function SubtasksCell({ task, context, onAdd }: { task: Task; context: TaskContext; onAdd: () => void }) {
  const children = context.childrenOf(task.id);
  return (
    <ChildrenCell add={!task.archived && { label: 'Ajouter une sous-tâche', item: task.label, onClick: onAdd }}>
      {children.map((child) => (
        <TaskRef key={child.id} task={child} blocked={context.isBlocked(child)} />
      ))}
    </ChildrenCell>
  );
}

/**
 * « Avancement » cell: sub-tasks closed among them (the drafts aside).
 * @param {{ task: Task, context: TaskContext }} props Component props.
 * @returns {JSX.Element | null} Cell.
 */
export function ProgressCell({ task, context }: { task: Task; context: TaskContext }) {
  const { done, total } = subtaskProgress(task, context);
  if (total === 0) return null;
  return (
    <Tooltip label={`${done} sur ${countOf(total, 'sous-tâche')} ${plural(total, 'fermée')}`}>
      <div>
        <TaskProgress done={done} total={total} size="sm" unit={false} label="Avancement des sous-tâches" />
      </div>
    </Tooltip>
  );
}

/**
 * « Alarmes » cell: the active alarms of the task (a bell), and a button adding one (not to an archived task), on the
 * page « Alarmes », in a card at the top, its task prefilled (`useAlarmPage`).
 * @param {{ task: Task, count: number }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function AlarmsCell({ task, count }: { task: Task; count: number }) {
  const alarmPage = useAlarmPage();
  return (
    <Group gap={4} wrap="nowrap" justify={CELL_JUSTIFY} onClick={stopClick}>
      {count > 0 && (
        <Badge size="sm" variant="light" color="orange" leftSection={<AlarmIcon aria-hidden />}>
          {count}
        </Badge>
      )}
      {!task.archived && (
        <IconAction label="Nouvelle alarme" size="sm" item={task.label} onClick={() => alarmPage.add(task.id)}>
          <PlusIcon aria-hidden />
        </IconAction>
      )}
    </Group>
  );
}

/**
 * « Achats » cell: the shopping lists of the task, linked to one more or a new one from its menu (not for an archived task).
 * @param {{ task: Task, lists: ShoppingList[] }} props Task and every list.
 * @returns {JSX.Element} Cell.
 */
export function ShoppingCell({ task, lists }: { task: Task; lists: ShoppingList[] }) {
  const { updateShoppingList } = useShoppingMutations();
  // On a selection, the list goes to each selected task.
  const { targets } = useCellEdit(task, 'shopping');
  const own = lists.filter((list) => list.taskIds.includes(task.id));
  const free = lists.filter((list) => !list.taskIds.includes(task.id) && !list.closed);
  return (
    <Group gap={4} wrap="nowrap" align="flex-start" onClick={stopClick} style={{ minWidth: 0 }}>
      <StackedValues>
        {own.map((list) => (
          <Anchor key={list.id} component={Link} to={shoppingListPath(list.id)} size="sm" truncate>
            <BasketIcon aria-hidden style={{ verticalAlign: 'middle' }} /> {list.label}
          </Anchor>
        ))}
      </StackedValues>
      {!task.archived && (
        <ActionsMenu
          name={task.label}
          target={
            <IconAction label="Ajouter une liste d’achats" item={task.label} size="sm" style={{ flex: 'none' }}>
              <PlusIcon aria-hidden />
            </IconAction>
          }
          items={[
            { label: 'Nouvelle liste d’achats', icon: <PlusIcon aria-hidden />, onClick: () => openNewShoppingList({ taskIds: targets }) },
            { section: 'Rattacher une liste d’achats' },
            ...free.map((list) => ({
              label: list.label,
              icon: <BasketIcon aria-hidden />,
              onClick: () =>
                updateShoppingList.mutate(
                  { id: list.id, taskIds: [...new Set([...list.taskIds, ...targets])] },
                  toastCallbacks(targets.length > 1 ? `Liste d’achats rattachée aux ${targets.length} tâches.` : 'Liste d’achats rattachée à la tâche.'),
                ),
            })),
          ]}
        />
      )}
    </Group>
  );
}
