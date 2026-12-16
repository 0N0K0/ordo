import { CancelledBadge } from '../../../components/feedback/CancelledBadge';
import { Anchor, Badge, ColorSwatch, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { Link } from 'react-router';
import { shoppingOrderPath } from '../../../app/pages';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { DeliveryReceivedButton } from '../../shopping/components/DeliveryReceivedButton';
import { openDeliveryForm } from '../../shopping/components/open-delivery-form';
import { deliveryStateBadge, deliveryTitle, deliveryWindow } from '../../shopping/lib/delivery-format';
import { possibleSlots, windowText, type MyDayRow as Row } from '@ordo/shared';
import { CakeIcon, SparkleIcon } from '@phosphor-icons/react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { FoldButton } from '../../../components/actions/FoldButton';
import { StackedLines } from '../../../components/data-table/cells/StackedValues';
import { ItemKindIcon, type ItemKind } from '../../../components/items/ItemKindIcon';
import type { BlockLine } from '../../calendar/lib/block-fields';
import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { LateBadge } from '../../../components/feedback/LateBadge';
import { TaskDayAlert } from '../../tasks/components/TaskDayAlert';
import { RoutineGroupProgress } from '../../routines/components/RoutineGroupProgress';
import * as fmt from '../../../lib/format';
import { EventTimerToggle } from '../../calendar/components/EventTimerToggle';
import { useEventForm } from '../../calendar/hooks/use-event-form';
import { useEventMenu } from '../../calendar/hooks/use-event-menu';
import { usePersonOpener } from '../../calendar/hooks/use-person-opener';
import { RoutineTickButton } from '../../routines/components/RoutineTick';
import { RoutineTimerToggle } from '../../routines/components/routine-table-cells';
import { useRoutineOccurrenceMenu } from '../../routines/hooks/use-routine-occurrence-menu';
import { openRoutineForm } from '../../routines/components/open-routine-form';
import { ROUTINE_DONE_STATES } from '../../routines/lib/routine-columns';
import { TimerCell } from '../../tasks/components/extra-cells';
import { TaskDoneButton } from '../../tasks/components/TaskDoneButton';
import { useTaskActions } from '../../tasks/hooks/use-task-actions';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { useTaskLink } from '../../tasks/hooks/use-task-link';
import { routineTimer, useRunningTimers } from '../../time/api';
import type { MyDayBirthday, MyDayDelivery, MyDayEntry, MyDayEphemeris, MyDayEvent, MyDayHourSlot, MyDayRoutine, MyDayRoutineGroup, MyDayTask } from '../hooks/use-my-day';
import classes from './MyDay.module.css';

/** What every row of the day reads: the task context, today and the day shown. */
interface RowContext {
  context: TaskContext;
  /** Today in Paris (YYYY-MM-DD). */
  today: string;
  /** Day shown (YYYY-MM-DD). */
  day: string;
}

/** What a row of a kind reads: its row, its item, and the button folding the items under it (none without any). */
type KindRowProps<I> = RowContext & { row: Row<MyDayEntry>; item: I; fold: ReactNode };

interface RowLineProps {
  /** State button (none for an event, an éphéméride, a birthday). Optional. */
  state?: ReactNode;
  /** Time it is placed at (HH:MM). */
  time: string | null;
  /** Its name, opening its panel. */
  label: ReactNode;
  /** Badges and other windows after its name. Optional. */
  details?: ReactNode;
  /** Timer and menu, on the right. Optional. */
  actions?: ReactNode;
  /** Done or cancelled: dimmed; cancelled: struck through. Optional. */
  finished?: 'done' | 'cancelled' | null;
  /**
   * An event, a task or a routine: the icon of its kind before its name and a border of its colour on its left
   * (neutral without colour). Optional (the other rows have neither).
   */
  kind?: { kind: ItemKind; color: string | null; lines: readonly BlockLine[] };
  /** Button folding the items under it, before its name. Optional. */
  fold?: ReactNode;
  /** A parent shown above its items there only (`MyDayRow.context`): toned down, in italics. Optional. Default = false. */
  context?: boolean;
}

/**
 * One line of the day, the same for every kind: its state button, its time, its name (after the icon of its kind for an
 * event, a task or a routine), its badges, the fields chosen under it (« Compléments d’information », a line per value,
 * a dot of the colour of a value that has one), then its timer and its menu on the right; an event, a task or a routine
 * has a border of its colour on its left.
 * @param {RowLineProps} props Component props.
 * @returns {JSX.Element} Line.
 */
function RowLine({ state, time, label, details, actions, finished = null, kind, fold, context = false }: RowLineProps) {
  const style = kind ? ({ '--item-color': kind.color ?? 'var(--mantine-color-default-border)' } as CSSProperties) : undefined;
  const lines = kind?.lines ?? [];
  return (
    <Group
      className={classes.row}
      gap="sm"
      wrap="nowrap"
      // With lines under its name: its state, time and name on its first line.
      align={lines.length ? 'flex-start' : 'center'}
      data-finished={finished ?? undefined}
      data-kind={kind?.kind}
      data-lines={lines.length > 0 || undefined}
      data-context={context || undefined}
      style={style}
    >
      <span className={classes.state}>{state}</span>
      <Text size="sm" ff="monospace" c="dimmed" className={classes.time}>
        {time ?? ''}
      </Text>
      <div className={classes.label}>
        <Group gap="xs" wrap="wrap">
          {fold}
          {kind && <ItemKindIcon kind={kind.kind} />}
          {label}
          {details}
        </Group>
        {lines.length > 0 && (
          <div className={classes.lines}>
            <StackedLines lines={lines.map((line) => line.text)} colors={lines.map((line) => line.color)} fulls={lines.map((line) => line.full)} size="xs" c="dimmed" fold={false} gap={0} />
          </div>
        )}
      </div>
      {actions && (
        <Group gap={4} wrap="nowrap">
          {actions}
        </Group>
      )}
    </Group>
  );
}

/**
 * Name of an item opening its panel (as the event cells of the tasks).
 * @param {{ children: ReactNode, onClick: () => void }} props Component props.
 * @param {ReactNode} props.children Name.
 * @param {() => void} props.onClick Opens its panel.
 * @returns {JSX.Element} Link.
 */
function OpenLabel({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <UnstyledButton className={classes.open} onClick={onClick}>
      <Text size="sm" span>
        {children}
      </Text>
    </UnstyledButton>
  );
}

/**
 * Other windows of a task or a routine that day, after its name.
 * @param {{ row: Row<MyDayEntry> }} props Component props.
 * @param {Row<MyDayEntry>} props.row Row.
 * @returns {JSX.Element | null} Text.
 */
function OtherWindows({ row }: { row: Row<MyDayEntry> }) {
  if (!row.otherWindows.length) return null;
  return (
    <Text size="xs" c="dimmed">
      aussi {row.otherWindows.map(windowText).join(', ')}
    </Text>
  );
}

/**
 * Row of a task: its state button, its name (its panel), late, with no day having time for it, its chrono and its menu;
 * a parent task shown above its items there only (`context`): its name and its menu alone.
 * @param {KindRowProps<MyDayTask>} props Component props.
 * @returns {JSX.Element} Row.
 */
function TaskRow({ row, item, context, today, fold }: KindRowProps<MyDayTask>) {
  const { task } = item;
  const link = useTaskLink();
  const actions = useTaskActions(context);
  return (
    <RowLine
      kind={{ kind: 'task', color: item.color, lines: item.lines }}
      fold={fold}
      context={row.context}
      state={row.context ? undefined : <TaskDoneButton task={task} context={context} />}
      time={row.time}
      finished={item.cancelled ? 'cancelled' : item.done ? 'done' : null}
      label={<OpenLabel onClick={() => link.open(task.id)}>{context.taskLabel(task)}</OpenLabel>}
      details={
        <>
          {!row.context && item.late && task.dueDay && <LateBadge due={task.dueDay} today={today} />}
          {!row.context && item.dayAlert && <TaskDayAlert />}
          <OtherWindows row={row} />
        </>
      }
      actions={
        <>
          {!task.closed && !row.context && <TimerCell task={task} size="sm" />}
          <ActionsMenu name={task.label} items={actions.menu(task)} />
        </>
      }
    />
  );
}

/**
 * Row of a time of the day of a routine: its state button (« Faite le »), its name (its panel, on that occurrence),
 * late (« Depuis … ») or « non faite » on a past day, its chrono and its menu.
 * @param {KindRowProps<MyDayRoutine>} props Component props.
 * @returns {JSX.Element} Row.
 */
function RoutineRow({ row, item, today, day, fold }: KindRowProps<MyDayRoutine>) {
  const { routine, occurrence, slot } = item;
  const menuOf = useRoutineOccurrenceMenu();
  const running = useRunningTimers();
  const menu = menuOf(routine, occurrence);
  const several = possibleSlots(occurrence.slots).length > 1;
  const name = several ? `${routine.label}, ${windowText(slot) || `fois ${slot.index + 1}`}` : routine.label;
  const locked = routine.archived || occurrence.cancelled;
  return (
    <RowLine
      kind={{ kind: 'routine', color: item.color, lines: item.lines }}
      fold={fold}
      state={
        <RoutineTickButton
          tick={{ id: routine.id, date: occurrence.date, slot: slot.index }}
          label={name}
          hint={ROUTINE_DONE_STATES.toggleLabels.yes}
          done={item.done ?? false}
          doneAt={slot.doneAt ?? null}
          optional={slot.optional}
          disabled={locked}
          target={{ dueDate: occurrence.dueDate, fromTime: slot.fromTime, dueTime: slot.dueTime }}
          // A past day: proposed on that day, as it is ticked from there.
          day={day < today ? day : undefined}
        />
      }
      time={row.time}
      finished={item.cancelled ? 'cancelled' : item.done ? 'done' : null}
      label={
        <OpenLabel onClick={() => openRoutineForm({ routine, occurrenceDate: occurrence.date })}>
          {name}
          {slot.optional ? ' (facultatif)' : ''}
        </OpenLabel>
      }
      details={
        <>
          {item.cancelled && <CancelledBadge feminine reason={occurrence.reason} />}
          {item.late && (
            <Badge color={LATE_COLOR} variant="light">
              Depuis {fmt.weekday(occurrence.dueDate)}
            </Badge>
          )}
          {item.missed && (
            <Badge color="red" variant="light">
              Non faite
            </Badge>
          )}
          {item.done && row.time && (
            <Text size="xs" c="dimmed">
              faite à {row.time}
            </Text>
          )}
          <OtherWindows row={row} />
        </>
      }
      actions={
        <>
          {!locked && !item.done && <RoutineTimerToggle routine={routine} mine={routineTimer(running.data, routine)} />}
          <RowActions name={routine.label} primary={menu.primary || null} items={menu.items} />
        </>
      }
    />
  );
}

/**
 * A parent routine above its sub-routines of an hour: no state button (it is never ticked), its name (its panel), its
 * progress « 2/3 » read from its sub-routines that count that day (none when none counts), and its menu. Dimmed once
 * they are all done.
 * @param {KindRowProps<MyDayRoutineGroup>} props Component props.
 * @returns {JSX.Element} Row.
 */
function RoutineGroupRow({ row, item, today, day, fold }: KindRowProps<MyDayRoutineGroup>) {
  const { routine, state, occurrence } = item;
  // Its own occurrence of that day, if any (moving it moves the sub-routines following its exceptions).
  const menu = useRoutineOccurrenceMenu()(routine, occurrence);
  return (
    <RowLine
      kind={{ kind: 'routine', color: item.color, lines: item.lines }}
      fold={fold}
      time={row.time}
      finished={state?.complete ? 'done' : null}
      label={<OpenLabel onClick={() => openRoutineForm(occurrence ? { routine, occurrenceDate: occurrence.date } : { routine })}>{routine.label}</OpenLabel>}
      details={state && <RoutineGroupProgress state={state} when={day === today ? 'aujourd’hui' : 'ce jour-là'} />}
      actions={<RowActions name={routine.label} primary={menu.primary || null} items={menu.items} />}
    />
  );
}

/**
 * Row of an occurrence of an event: no state button (« Annuler » / « Reporter » in its menu), its name (its
 * panel), its chrono and its menu; cancelled, struck through; over several days, its first or last day told.
 * @param {KindRowProps<MyDayEvent>} props Component props.
 * @returns {JSX.Element} Row.
 */
function EventRow({ row, item, context, fold }: KindRowProps<MyDayEvent>) {
  const { occurrence } = item;
  const openEvent = useEventForm(context);
  const menu = useEventMenu(occurrence);
  const end = row.part === 'end' ? 'fin' : row.part === 'start' ? 'début' : null;
  return (
    <RowLine
      kind={{ kind: 'event', color: item.color, lines: item.lines }}
      fold={fold}
      time={row.time}
      finished={occurrence.calledOff ? 'cancelled' : null}
      label={<OpenLabel onClick={() => void openEvent({ occurrence })}>{occurrence.label}</OpenLabel>}
      details={
        <>
          {occurrence.allDay && (
            <Text size="xs" c="dimmed">
              toute la journée
            </Text>
          )}
          {end && (
            <Text size="xs" c="dimmed">
              {end}
            </Text>
          )}
          {occurrence.calledOff && <CancelledBadge reason={occurrence.reason} />}
        </>
      }
      actions={
        <>
          {!occurrence.calledOff && <EventTimerToggle context={context} occurrence={occurrence} size="sm" />}
          <ActionsMenu name={occurrence.label} items={menu} />
        </>
      }
    />
  );
}

/**
 * Row of a delivery or a pickup of an order: its state button « Réceptionnée », its name (its form), the badge of its
 * state (« À retirer avant le … », « En retard »…), its period and its order (a link to its page).
 * @param {{ row: Row<MyDayEntry>, item: MyDayDelivery }} props Component props.
 * @param {Row<MyDayEntry>} props.row Row.
 * @param {MyDayDelivery} props.item Delivery.
 * @returns {JSX.Element} Row.
 */
function DeliveryRow({ row, item }: { row: Row<MyDayEntry>; item: MyDayDelivery }) {
  const { delivery } = item;
  return (
    <RowLine
      state={<DeliveryReceivedButton delivery={delivery} items={delivery.items} />}
      time={row.time}
      finished={item.done ? 'done' : null}
      label={<OpenLabel onClick={() => openDeliveryForm(delivery.order.id, delivery.id)}>{deliveryTitle(delivery)}</OpenLabel>}
      details={
        <>
          <ItemBadge size="sm" variant="light" item={deliveryStateBadge(delivery)} />
          <Text size="xs" c="dimmed">
            {deliveryWindow(delivery)}
          </Text>
          <Anchor component={Link} to={shoppingOrderPath(delivery.order.id)} size="xs">
            {delivery.order.label}
          </Anchor>
        </>
      }
    />
  );
}

/**
 * Row of an éphéméride: its name, in the colour of its kind.
 * @param {{ item: MyDayEphemeris }} props Component props.
 * @param {MyDayEphemeris} props.item Éphéméride.
 * @returns {JSX.Element} Row.
 */
function EphemerisRow({ item }: { item: MyDayEphemeris }) {
  return (
    <RowLine
      state={<SparkleIcon aria-hidden color={item.color ?? 'var(--mantine-color-dimmed)'} />}
      time={null}
      label={
        <Text size="sm" fs="italic">
          {item.label}
        </Text>
      }
    />
  );
}

/**
 * Row of a birthday: its name, opening its person.
 * @param {{ item: MyDayBirthday }} props Component props.
 * @param {MyDayBirthday} props.item Birthday.
 * @returns {JSX.Element} Row.
 */
function BirthdayRow({ item }: { item: MyDayBirthday }) {
  const openPerson = usePersonOpener();
  return <RowLine state={<CakeIcon aria-hidden />} time={null} label={<OpenLabel onClick={() => openPerson(item.birthday)}>{item.label}</OpenLabel>} />;
}

/**
 * Row of a slot of the whole day (at the head of the day): a square of its colour (the working hours in green), its name,
 * « Indisponible » told.
 * @param {{ slot: MyDayHourSlot }} props Component props.
 * @param {MyDayHourSlot} props.slot Slot.
 * @returns {JSX.Element} Row.
 */
export function DaySlotRow({ slot }: { slot: MyDayHourSlot }) {
  return (
    <RowLine
      state={<ColorSwatch aria-hidden size={12} radius="xs" color={slot.color ?? 'var(--mantine-color-green-filled)'} />}
      time={null}
      label={<Text size="sm">{slot.label}</Text>}
      details={
        slot.unavailable && (
          <Text size="xs" c="dimmed" fs="italic">
            Indisponible
          </Text>
        )
      }
    />
  );
}

/**
 * Name of the item of a row, for the button folding the items under it.
 * @param {MyDayEntry} item Item.
 * @param {TaskContext} context Task context.
 * @returns {string} Name.
 */
function itemName(item: MyDayEntry, context: TaskContext): string {
  switch (item.kind) {
    case 'task':
      return context.taskLabel(item.task);
    case 'routine':
    case 'routineGroup':
      return item.routine.label;
    case 'event':
      return item.occurrence.label;
    case 'delivery':
      return deliveryTitle(item.delivery);
    case 'birthday':
    case 'ephemeris':
      return item.label;
  }
}

/**
 * A row of « Ma journée », by the kind of its item, with the items under it (linked to an event, its children):
 * foldable, unfolded at first (the fold is kept nowhere).
 * @param {RowContext & { row: Row<MyDayEntry> }} props Component props.
 * @returns {JSX.Element} Row.
 */
export function MyDayRowView({ row, ...rest }: RowContext & { row: Row<MyDayEntry> }) {
  const { item } = row;
  const [open, setOpen] = useState(true);
  const fold = row.children.length ? <FoldButton expanded={open} onToggle={() => setOpen(!open)} item={itemName(item, rest.context)} /> : null;
  const line =
    item.kind === 'task' ? (
      <TaskRow row={row} item={item} fold={fold} {...rest} />
    ) : item.kind === 'routine' ? (
      <RoutineRow row={row} item={item} fold={fold} {...rest} />
    ) : item.kind === 'routineGroup' ? (
      <RoutineGroupRow row={row} item={item} fold={fold} {...rest} />
    ) : item.kind === 'event' ? (
      <EventRow row={row} item={item} fold={fold} {...rest} />
    ) : item.kind === 'delivery' ? (
      <DeliveryRow row={row} item={item} />
    ) : item.kind === 'ephemeris' ? (
      <EphemerisRow item={item} />
    ) : (
      <BirthdayRow item={item} />
    );
  if (!row.children.length) return line;
  return (
    <Stack gap={0}>
      {line}
      {open && (
        <Stack gap={0} className={classes.children}>
          {row.children.map((child) => (
            <MyDayRowView key={child.item.key} row={child} {...rest} />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
