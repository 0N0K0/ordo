import {
  addDays,
  birthdayLabel,
  birthdaysBetween,
  deliveryDay,
  freeWindows,
  itemWindowsOn,
  joinedKey,
  mapById,
  myDayRows,
  plannedSlots,
  readBirthDate,
  readSlotCondition,
  readTaskHours,
  openOn,
  routineDayEntries,
  routineLateAt,
  routineGroupStatesOn,
  taskDayReasons,
  type DayLoad,
  type MyDayItem,
  type MyDayLayout,
  type MyDaySettings,
  type MyDaySlot,
  type RoutineGroupState,
  type TaskStatusCategory,
  type TimeWindow,
} from '@ordo/shared';
import { useMemo } from 'react';
import { useExpectedDeliveries, type ExpectedDelivery } from '../../shopping/api/orders';
import { unarchived, unarchivedParent } from '../../../lib/archive';
import { parisMidnight, parisParts, parisToday } from '../../../lib/dates';
import { useNow } from '../../../hooks/use-now';
import { useBirthdays, useCalendarCategories, useCalendarEvents, useCalendars, useScheduleSources, type EventOccurrence, type PersonBirthday } from '../../calendar/api';
import { useCalendarFilters, type CalendarFilterSection } from '../../calendar/hooks/use-calendar-filters';
import { useDayBlocks } from '../../calendar/hooks/use-day-blocks';
import { useSlotRules } from '../../calendar/hooks/use-slot-rules';
import { blockLineReaders, type BlockFieldColumns, type BlockLine } from '../../calendar/lib/block-fields';
import { scheduleSources } from '../../calendar/lib/calendar-events';
import { eventRow } from '../../calendar/lib/event-filter-columns';
import { priorityRanks } from '../../calendar/lib/day-block-items';
import { momentRow, momentsWithoutHours, routineColor } from '../../routines/lib/routine-format';
import { taskRow } from '../../tasks/lib/task-columns';
import { useRoutineOccurrences, useRoutinesData, type Routine, type RoutineOccurrence } from '../../routines/api';
import type { RoutineMenuOccurrence } from '../../routines/hooks/use-routine-occurrence-menu';
import type { Task } from '../../tasks/api';
import { useTaskContext, type TaskContext } from '../../tasks/hooks/use-task-context';
import { useTimeEntriesSince } from '../../time/api';
import { useActiveWorkspace } from '../../workspaces/api';
import { useMyDaySettingsState, type MyDaySettingsChange } from '../api';

/** Time of the day of an occurrence of a routine, as the routines give it. */
type RoutineSlot = RoutineOccurrence['slots'][number];

/**
 * An event, a task or a routine of the day: the colour on its left (its calendar, its project, its category) and the
 * fields chosen under its label (« Compléments d’information »).
 */
interface MyDayKindItem extends MyDayItem {
  /** Colour of the item: of its calendar (an event), of its project (a task), of its first category with one, else of its project (a routine); null: none. */
  color: string | null;
  /** Fields chosen by the settings, a line each (`blockLineReaders`); none by default. */
  lines: BlockLine[];
}

/** An event of the day: one of its occurrences. */
export interface MyDayEvent extends MyDayKindItem {
  kind: 'event';
  occurrence: EventOccurrence;
}

/** A task of the day. */
export interface MyDayTask extends MyDayKindItem {
  kind: 'task';
  task: Task;
  /** None of its days up to its « Échéance » has time for it (`useDayBlocks`, `alerts`). */
  dayAlert: boolean;
}

/** A time of the day of an occurrence of a routine. */
export interface MyDayRoutine extends MyDayKindItem {
  kind: 'routine';
  routine: Routine;
  /** Its occurrence (the day that identifies it, its due day, cancelled, archived, its times of the day). */
  occurrence: RoutineMenuOccurrence;
  slot: RoutineSlot;
  /** Not done, on a day already past (« non faite »). */
  missed: boolean;
}

/** A parent routine, above its sub-routines of the day at each hour where they are; never ticked. */
export interface MyDayRoutineGroup extends MyDayKindItem {
  kind: 'routineGroup';
  routine: Routine;
  /** Its state that day, read from its sub-routines that count that day (`routineGroupStatesOn`); null: none counts (no progress). */
  state: RoutineGroupState | null;
  /**
   * Its own occurrence open that day (`openOn`): the one of that day (from its first day to its due day) before the end
   * of a night started the day before (its menu moves it, with the sub-routines following its exceptions); null: none.
   */
  occurrence: RoutineOccurrence | null;
}

/** An éphéméride of the day (of the workspace, or of a kind of another workspace it subscribes to). */
export interface MyDayEphemeris extends MyDayItem {
  kind: 'ephemeris';
  label: string;
  /** Colour of its kind; null: none. */
  color: string | null;
}

/** A birthday of the day. */
export interface MyDayBirthday extends MyDayItem {
  kind: 'birthday';
  birthday: PersonBirthday;
  /** « Anniversaire de … (n ans) ». */
  label: string;
}

/** A delivery or a pickup of an order of the day (`deliveryDay`), with its order and its items. */
export interface MyDayDelivery extends MyDayItem {
  kind: 'delivery';
  delivery: ExpectedDelivery;
}

/** What « Ma journée » lists. */
export type MyDayEntry = MyDayEvent | MyDayTask | MyDayRoutineGroup | MyDayRoutine | MyDayEphemeris | MyDayBirthday | MyDayDelivery;

/** A slot of the day on the hours: its schedule, its name and colour. */
export interface MyDayHourSlot extends MyDaySlot {
  label: string;
  /** Colour of its kind; null: the working hours. */
  color: string | null;
}

/** The day of « Ma journée »: its blocks, read with the settings, and what its rows need. */
export interface MyDay {
  /** Blocks of the day (`myDayRows`); null while loading. */
  layout: MyDayLayout<MyDayEntry, MyDayHourSlot> | null;
  /** Settings of the page as shown (the defaults while loading, a change shown at once). */
  settings: MyDaySettings;
  /** The saved settings are loaded: they can be changed. */
  settingsReady: boolean;
  /** Changes the settings and saves them (`useMyDaySettingsState`). */
  changeSettings: (change: MyDaySettingsChange) => void;
  /** Sections of « Filtrer », one per kind of items the settings show (`useCalendarFilters`). */
  filterSections: CalendarFilterSection[];
  /** Columns of the tables of the events, routines and tasks: the fields offered under their label. */
  fieldColumns: BlockFieldColumns;
  context: TaskContext | null;
  /** Busy time of the day for « Moi » and how overloaded it is, as in the agenda (`useDayBlocks`); null while loading. */
  load: DayLoad | null;
  /** Today in Paris. */
  today: string;
  loading: boolean;
  /** One of the data of the day could not be loaded. */
  error: boolean;
  /** The deliveries of the day could not be loaded (the rest of the day is shown without them). */
  deliveriesFailed: boolean;
}

/** Nothing loaded yet. */
const NONE: never[] = [];

/**
 * Event occurrences linked to an item, in the order of the day.
 * @param {readonly EventOccurrence[]} occurrences Occurrences of the day.
 * @param {(occurrence: EventOccurrence) => boolean} linked Whether an occurrence is linked to the item.
 * @returns {string[]} Keys.
 */
const linkedKeys = (occurrences: readonly EventOccurrence[], linked: (occurrence: EventOccurrence) => boolean): string[] => occurrences.filter(linked).map((occurrence) => occurrence.key);

/**
 * Time in Paris (HH:MM) of an instant; null: none.
 * @param {string | null | undefined} instant ISO instant.
 * @returns {string | null} Time.
 */
const parisTime = (instant: string | null | undefined): string | null => (instant ? parisParts(instant).time : null);

/**
 * Windows a time of the day of a routine is placed by: several when slots cut it (the next one, its others told with
 * it), none of its own otherwise (placed at its « dès », else its « jusqu’à »).
 * @param {RoutineSlot} slot Time of the day.
 * @returns {TimeWindow[] | null} Windows.
 */
function routineWindows(slot: RoutineSlot): TimeWindow[] | null {
  const windows = Array.isArray(slot.windows) ? (slot.windows as TimeWindow[]) : [];
  return windows.length > 1 ? windows : null;
}

/**
 * Everything « Ma journée » shows on a day, gathered from the data of the agenda, the routines and the tasks, and
 * placed as one timeline (`myDayRows`); the settings of the page (kinds shown, calendars and schedules left out, the
 * filter of each kind by `useCalendarFilters`; what comes from another workspace is not filtered) hide items without
 * changing where the others go (`hidden`: placed all the same):
 * - tasks: those `taskDayReasons` gives a reason that day (their times of that day loaded on a past day, for « en
 *   cours »), by their windows (`itemWindowsOn`: their hours, their condition, the slots « Indisponible »): with
 *   « Horaires » at fixed hours, else in the free zones (« Durée », rank of their priority, real « Échéance »); the
 *   parent tasks not in the day above them only (`parentOnly`);
 * - routines: each time of the day of an occurrence open that day, within the hours its condition allows that day (none
 *   that day: not in the day) (done: on the day it was done; on a past day, not done: « non faite »), cancelled on its
 *   due day, and today the late ones (their current occurrence past due) (`routineDayEntries`): with hours at them, a
 *   routine without hours of its own (`momentsWithoutHours`) in the free zones; each parent routine above its
 *   sub-routines (`parentOnly`, its progress read from those that count that day, `routineGroupStatesOn`); archived
 *   ones left out;
 * - event occurrences of the workspace (cancelled ones struck through, those over several days on each of their
 *   days; those « Occupé(e) » keep their hours busy), éphémérides and birthdays of the day;
 * - the slots of the hours: the créneaux of the workspace and of the kinds of other workspaces it subscribes to,
 *   neither archived nor left out by the settings; the free zones are out of every slot « Indisponible » (`freeWindows`).
 * Linked tasks and routines go under their event. An event, a task or a routine carries its colour (its calendar, its
 * project, its first category with one else its project) and the fields the settings chose under its label. With it,
 * the busy time of the day for « Moi » (`useDayBlocks`, whatever the settings show).
 * @param {string} day Day shown (YYYY-MM-DD).
 * @returns {MyDay} Day.
 */
export function useMyDay(day: string): MyDay {
  const now = useNow(true, 60_000);
  const today = parisToday();
  const past = day < today;
  const { context } = useTaskContext();
  const { query: storedSettings, ready: settingsReady, settings, change: changeSettings } = useMyDaySettingsState();
  const events = useCalendarEvents({ from: day, to: day });
  const routinesData = useRoutinesData();
  const occurrences = useRoutineOccurrences({ from: day, to: day, dayList: true });
  const { schedules, foreign, types, defaultKind } = useScheduleSources();
  const { data: birthdays } = useBirthdays();
  const { data: calendarsData } = useCalendars();
  const { data: categories } = useCalendarCategories();
  const { perso } = useActiveWorkspace();
  const { slotsOn } = useSlotRules();
  // Busy time of the day, the same as the head of the day in the agenda; the tasks with no day having time for them.
  const dayBlocks = useDayBlocks({ from: day, to: day });
  const taskAlerts = dayBlocks?.alerts;
  // Times of that day, for the tasks « en cours » a past day (today, their status is enough).
  const entries = useTimeEntriesSince(parisMidnight(day), past, parisMidnight(addDays(day, 1)));
  // Deliveries and pickups of the orders not archived, with « Livraisons »: those of the day and those received that
  // day. A secondary source: never holding the page back nor failing it.
  const expected = useExpectedDeliveries({ from: day, to: day }, { receivedInPeriod: true, enabled: settings.deliveries });
  const dayDeliveries = settings.deliveries && !expected.isPlaceholderData ? (expected.data ?? NONE) : NONE;

  // The filter of each kind of items of the workspace, as in the agenda; no chronos in the day.
  const { sections: filterSections, kept, columns } = useCalendarFilters(
    { ...settings, timers: false },
    {
      context: context ?? null,
      events: events.data ?? NONE,
      routines: routinesData.data?.routines ?? NONE,
      routineCategories: routinesData.data?.routineCategories ?? NONE,
      entries: undefined,
      schedules: schedules ?? NONE,
      calendars: calendarsData?.calendars ?? NONE,
      categories: categories ?? NONE,
      perso,
    },
  );

  // Fields chosen under the label of the events, tasks and routines, read from the columns of « Filtrer ».
  const lineReaders = useMemo(() => blockLineReaders(settings.blockFields, columns), [settings.blockFields, columns]);

  const error = storedSettings.isError || events.isError || routinesData.isError || occurrences.isError || entries.isError;
  const loading =
    !context ||
    storedSettings.isPending ||
    events.isPending ||
    events.isPlaceholderData ||
    routinesData.isPending ||
    occurrences.isPending ||
    !schedules ||
    !foreign ||
    !types ||
    !defaultKind ||
    (past && entries.isPending);

  const layout = useMemo(() => {
    if (loading || !context || !schedules || !foreign || !types || !defaultKind) return null;
    const dayOccurrences = events.data ?? NONE;
    const items: MyDayEntry[] = [];
    const hiddenCalendars = new Set(settings.hiddenCalendarIds);
    const hiddenSchedules = new Set(settings.hiddenScheduleIds);
    const calendarColor = new Map((calendarsData?.calendars ?? NONE).map((calendar) => [calendar.id, calendar.color]));
    const routineCategory = mapById(routinesData.data?.routineCategories ?? NONE);
    /**
     * Colour of a routine, as in the agenda (`routineColor`): its first category with one, else its project.
     * @param {Routine} routine Routine.
     * @returns {string | null} Colour.
     */
    const colorOf = (routine: Routine): string | null => routineColor(routine, routineCategory, context.projectById);
    // Events of the workspace, those over several days on each of their days: of a calendar shown, kept by the filter.
    for (const occurrence of dayOccurrences) {
      items.push({
        kind: 'event',
        key: occurrence.key,
        occurrence,
        // Left out by the settings: its hours stay busy all the same.
        hidden: hiddenCalendars.has(occurrence.calendarId) || !kept.event(occurrence.key),
        free: !occurrence.busy,
        startDate: occurrence.startDate,
        endDate: occurrence.endDate,
        allDay: occurrence.allDay,
        time: { start: occurrence.startTime ?? null, end: occurrence.endTime ?? null },
        cancelled: occurrence.calledOff,
        color: calendarColor.get(occurrence.calendarId) ?? null,
        lines: lineReaders.events(eventRow(occurrence)),
      });
    }
    // Éphémérides and the slots of the hours: neither archived nor of an archived kind, in their workspace (another
    // one's too); with « Créneaux et éphémérides », each one shown, kept by the filter of its kind (those of another
    // workspace are not filtered).
    const sources = scheduleSources(schedules, foreign, types, defaultKind, false);
    const slots: MyDayHourSlot[] = [];
    for (const { schedule, rule, color, label, ephemeris } of settings.schedules ? sources : NONE) {
      if (hiddenSchedules.has(schedule.id) || !kept.schedule(schedule.id)) continue;
      const planned = plannedSlots([rule], day, day);
      if (!planned.length) continue;
      if (ephemeris) {
        items.push({ kind: 'ephemeris', key: joinedKey('ephemeris', rule.id), label, color });
        continue;
      }
      slots.push(...planned.map((slot) => ({ scheduleId: slot.scheduleId, start: slot.start, end: slot.end, allDay: slot.allDay, unavailable: Boolean(rule.unavailable), label, color })));
    }
    // Birthdays of the people of the workspace (archived people left out), with « Créneaux et éphémérides ».
    if (settings.schedules) {
      for (const birthday of birthdays ?? NONE) {
        const birth = readBirthDate(birthday.birthDate);
        for (const { age } of birth ? birthdaysBetween(birth, day, day) : []) items.push({ kind: 'birthday', key: joinedKey('birthday', birthday.id), birthday, label: birthdayLabel(birthday.name, age) });
      }
    }
    const rankOf = priorityRanks(context.priorities);
    // Routines: each moment of the day, under its parents (each parent routine above them, never ticked); archived ones
    // left out. Those the settings leave out are placed all the same, hidden.
    const routines = routinesData.data?.routines ?? NONE;
    const routineById = mapById(routines);
    const dayRoutineOccurrences = occurrences.data ?? NONE;
    const groups = routineGroupStatesOn(routines, dayRoutineOccurrences, day, new Date(now));
    /**
     * Whether a routine is shown: routines shown, kept by the filter of the routines (with all its occurrences).
     * @param {Routine} routine Routine.
     * @returns {boolean} Shown.
     */
    const routineShown = (routine: Routine) => settings.routines && kept.routine(routine.id);
    const parentRoutines = new Set<string>();
    /**
     * Key of the parent of a routine, its parents put in the day as heads of their sub-routines (once each).
     * @param {Routine} routine Routine.
     * @returns {string | undefined} Key; none without parent.
     */
    const routineParentKey = (routine: Routine): string | undefined => {
      // An archived parent is never shown: the next one up not archived.
      const parent = unarchivedParent(routineById, routine.id);
      if (!parent) return undefined;
      const key = joinedKey('routineGroup', parent.id);
      if (!parentRoutines.has(parent.id)) {
        parentRoutines.add(parent.id);
        // Its occurrence open that day (`openOn`), the one of that day before the end of a night started the day before.
        const open = unarchived(dayRoutineOccurrences, null, (item) => item.date).filter((item) => item.routineId === parent.id && !item.cancelled && openOn(item, day, new Date(now)));
        const occurrence = open.find((item) => item.startDate <= day && day <= item.dueDate) ?? open[0] ?? null;
        const state = groups.get(parent.id) ?? null;
        items.push({
          kind: 'routineGroup',
          key,
          routine: parent,
          state,
          occurrence,
          parentOnly: true,
          parentKey: routineParentKey(parent),
          color: colorOf(parent),
          lines: lineReaders.routines(parent),
        });
      }
      return key;
    };
    // Each time of the day that day; today, the late ones kept to the hours their condition and the slots
    // « Indisponible » allow today (none: not in the day).
    const routineEntries = routineDayEntries(routines, dayRoutineOccurrences, day, {
      today,
      now: new Date(now),
      allowedToday: (routine) => itemWindowsOn(readSlotCondition(routine.slotCondition), slotsOn, today),
    });
    for (const { routine, occurrence, slot, late, windows } of routineEntries) {
      const done = Boolean(slot.doneAt);
      // « N’importe quand »: no hours of its own, its windows from its condition only (placed in the free zones).
      const anyTime = momentsWithoutHours(routine);
      const slotWindows = Array.isArray(slot.windows) ? (slot.windows as TimeWindow[]) : null;
      items.push({
        kind: 'routine',
        key: joinedKey(routine.id, occurrence.date, slot.index),
        routine,
        occurrence,
        slot,
        hidden: !routineShown(routine),
        // Missed once it is late (`routineLateAt`: its last window ended, a night the next morning), an optional one skipped.
        missed: past && !done && !occurrence.cancelled && routineLateAt(occurrence.lateFrom, false, new Date(now)) && !slot.optional,
        time: anyTime ? null : { start: slot.fromTime ?? null, end: slot.dueTime ?? null },
        windows: windows ?? (anyTime ? slotWindows : routineWindows(slot)),
        duration: slot.duration ?? null,
        priority: rankOf(routine.priorityId),
        dueDate: occurrence.dueDate,
        late,
        done,
        doneAt: parisTime(slot.doneAt),
        cancelled: occurrence.cancelled,
        eventKeys: linkedKeys(dayOccurrences, (event) => event.routineLinks.some((link) => link.routineId === routine.id && link.date === occurrence.date)),
        parentKey: routineParentKey(routine),
        color: colorOf(routine),
        // Its fields as this time of the day shows them (its own hours).
        lines: lineReaders.routines(momentRow(routine, slot)),
      });
    }
    // Tasks: every task of the workspace with a reason that day, under its parents (those not in the day above it only).
    const times = entries.data ?? NONE;
    const taskItems = new Map<string, MyDayTask>();
    /**
     * A task of the day, as its row shows it.
     * @param {Task} task Task.
     * @returns {MyDayTask} Item.
     */
    const taskItem = (task: Task): MyDayTask => {
      // An archived parent is never shown: the next one up not archived.
      const parent = unarchivedParent(context.taskById, task.id);
      return {
        kind: 'task',
        key: joinedKey('task', task.id),
        task,
        hidden: !settings.tasks || !kept.task(task.id),
        parentKey: parent ? joinedKey('task', parent.id) : undefined,
        dayAlert: taskAlerts?.has(task.id) ?? false,
        color: (task.projectId ? context.projectById.get(task.projectId)?.color : null) ?? null,
        lines: lineReaders.tasks(taskRow(task)),
      };
    };
    for (const task of context.tasks) {
      if (task.archived || task.draft) continue;
      const statusCategory = task.statusId ? ((context.statusById.get(task.statusId)?.category as TaskStatusCategory | undefined) ?? null) : null;
      const reasons = taskDayReasons(
        {
          startDate: task.startDate ?? null,
          endDate: task.endDate ?? null,
          dueDay: task.dueDay ?? null,
          effectiveMinDate: task.effectiveMinDate ?? null,
          statusCategory,
          closedAt: task.closed ? (task.closedAt ?? null) : null,
          cancelled: task.cancelled,
          times: past ? times.filter((entry) => entry.taskIds.includes(task.id)) : undefined,
        },
        day,
        today,
        now,
      );
      if (!reasons.length) continue;
      const done = reasons.includes('done');
      const hours = readTaskHours(task.hours);
      taskItems.set(task.id, {
        ...taskItem(task),
        windows: itemWindowsOn(readSlotCondition(task.slotCondition), slotsOn, day, hours),
        // « Horaires »: at fixed hours; else in the free zones.
        ownHours: hours.cases.length > 0,
        duration: task.duration ?? null,
        priority: rankOf(task.priorityId),
        dueDate: task.dueDay ?? null,
        late: reasons.includes('late'),
        done,
        doneAt: done ? parisTime(task.closedAt) : null,
        cancelled: reasons.includes('cancelled'),
        eventKeys: linkedKeys(dayOccurrences, (event) => event.taskIds.includes(task.id)),
      });
    }
    // The parents not archived of the tasks of the day not in it themselves: above them only.
    for (const item of [...taskItems.values()]) {
      for (let parent = unarchivedParent(context.taskById, item.task.id); parent && !taskItems.has(parent.id); parent = unarchivedParent(context.taskById, parent.id)) {
        taskItems.set(parent.id, { ...taskItem(parent), parentOnly: true });
      }
    }
    items.push(...taskItems.values());
    // Deliveries: received, the day they were received; else on the days of their period, late ones today at their hours.
    for (const delivery of dayDeliveries) {
      const onDay = deliveryDay({ windowFrom: delivery.windowFrom, windowTo: delivery.windowTo, receivedAt: delivery.receivedAt }, day, new Date(now));
      if (onDay) items.push({ kind: 'delivery', key: joinedKey('delivery', delivery.id), delivery, ...onDay });
    }
    return myDayRows<MyDayEntry, MyDayHourSlot>(items, { day, now: new Date(now), slots, open: freeWindows(slotsOn, day) });
  }, [
    loading,
    context,
    schedules,
    foreign,
    types,
    defaultKind,
    events.data,
    settings,
    kept,
    birthdays,
    routinesData.data,
    occurrences.data,
    entries.data,
    slotsOn,
    day,
    today,
    past,
    now,
    taskAlerts,
    dayDeliveries,
    calendarsData,
    lineReaders,
  ]);

  return { layout, settings, settingsReady, changeSettings, filterSections, fieldColumns: columns, context: context ?? null, load: dayBlocks?.loads.get(day) ?? null, today, loading: loading && !error, error, deliveriesFailed: settings.deliveries && expected.isError };
}
