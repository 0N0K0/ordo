import { cancelledTitle } from '../../../components/recurrence/exceptions';
import { FoldButton } from '../../../components/actions/FoldButton';
import { useSettingsTab } from '../../../components/tabs/use-settings-tab';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { PAGES } from '../../../app/pages';
import { PeriodNav } from '../../../components/page/PeriodNav';
import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { openFormPanel } from '../../../components/panels/panels';
import { useSetParams } from '../../../lib/search-params';
import { PageHeader } from '../../../components/page/PageHeader';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { ActionButton } from '../../../components/actions/ActionButton';
import { StateSwitch } from '../../../components/inputs/StateSwitch';

import type { DateSelectArg, DatesSetArg, EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin, { type EventResizeDoneArg } from '@fullcalendar/interaction';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { parisCalendarOptions } from '../lib/paris-calendar';
import { Group, Paper, SegmentedControl, Stack, Switch, Text } from '@mantine/core';
import {
  addDays,
  calendarViewConfig,
  DAY_MINUTES,
  daysBetween,
  dayBlocks,
  type CalendarDisplay,
  type CalendarViewConfig,
  type DayBlock,
  type DayBlockItem,
  type DayInterval,
  entrySeconds,
  formatDuration,
  groupBy,
  mapById,
  momentRange,
  partInterval,
  placedMinute,
  occurrenceKey,
  plannedSlots,
  routineGroupIds,
  type ScheduleSlotTime,
  shiftTime,
  slotWords,
  taskRange,
  timeToMinutes,
  weekLength,
  taskPlacement,
  type TaskSpanKind,
} from '@ordo/shared';
import { CalendarDotsIcon, CalendarPlusIcon, CalendarStarIcon, ClockIcon, FilePdfIcon, PlusIcon } from '@phosphor-icons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { parisMidnight, parisToday, parisParts } from '../../../lib/dates';
import { notifyError, notifyWarning, revertOnError } from '../../../lib/notify';
import { useSlotRules } from '../hooks/use-slot-rules';
import { useRoutineOccurrences, useRoutinesData } from '../../routines/api';
import { useUpdateTask } from '../../tasks/api';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useTaskLink } from '../../tasks/hooks/use-task-link';
import { useTimeEntriesSince } from '../../time/api';
import { useNow } from '../../../lib/use-now';
import { useTimeEntryDialogs } from '../../time/hooks/use-time-dialogs';
import { entryEventKeys } from '../../time/lib/time-events';
import { entrySubject } from '../../time/lib/entry-subject';
import {
  useBirthdayLook,
  useBirthdays,
  useCalendarCategories,
  useCalendarEventMutations,
  useCalendarEvents,
  useCalendars,
  useSubscribedCalendarEvents,
  useScheduleSources,
  type EventOccurrence,
} from '../api';
import { askScope } from '../../../components/recurrence/ask-scope';
import { useCalendarEdits, type RoutineOccurrenceRef } from '../hooks/calendar-edits';
import { EPHEMERIDES_TITLE, schedulesTitle, unavailableWarning } from '../lib/schedule-text';
import classes from './CalendarPage.module.css';
import { downloadCalendarPdf, pdfItems } from '../lib/calendar-pdf';
import { newEventDefaults, scopedInput } from '../lib/event-input';
import { birthdayEvents, followingOffered, isArchivedOccurrence, occurrenceSpan, scheduleSources, type ShownSlots, slotEvents, slotInstant, slotLook } from '../lib/calendar-events';
import { usePersonOpener } from '../hooks/use-person-opener';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { calendarMinute, daysWithin, overflowWords, taskDatesMoved } from '../lib/day-block-items';
import { manualOrder } from '../../routines/lib/routine-format';
import { SubscribedEvent } from '../components/SubscribedEvent';
import { useEventForm } from '../hooks/use-event-form';
import { CalendarCategoriesManager } from '../components/CalendarCategoriesManager';
import { CalendarsManager } from '../components/CalendarsManager';
import { CalendarsIcsButton } from '../components/CalendarsIcsButton';
import { ScheduleSettings } from '../components/ScheduleSettings';
import { WeekSettings } from '../components/WeekSettings';
import { openSchedulesManager } from '../lib/open-schedules';
import { useActiveWorkspace } from '../../workspaces/api';
import { PageSettings } from '../../../app/layout/PageSettings';
import { ScheduleColumnDefaults } from '../components/ScheduleColumnDefaults';
import { SettingsTabPanel, SettingsTabs } from '../../../components/tabs/SettingsTabs';
import { currentWeek, calendarFirstDay } from '../../../lib/week';
import { useAsyncAction } from '../../../lib/use-async-action';
import { CalendarDisplayChoices } from '../components/CalendarDisplayChoices';
import { archivedIds, unarchived } from '../../../lib/archive';
import { calendarChoices, scheduleChoices } from '../lib/layer-label';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { YesNoIcon } from '../../../components/data-table/cells/YesNoIcon';
import { WARNING_YES_ICONS } from '../../../components/data-table/table/data-table';
import { taggedKey } from '../../../lib/tagged-key';
import { ViewTabs, type ViewWords } from '../../../components/data-table/views/ViewTabs';
import { useCalendarViews } from '../hooks/use-calendar-views';
import { useCalendarFilters } from '../hooks/use-calendar-filters';
import { CalendarFilters } from '../components/CalendarFilters';
import { TypicalWeeksPanel } from '../components/TypicalWeeksPanel';

type View = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay';

/** View of FullCalendar of each display of a view of the calendar. */
const FULL_CALENDAR_VIEWS: Record<CalendarDisplay, View> = { MONTH: 'dayGridMonth', WEEK: 'timeGridWeek', DAY: 'timeGridDay' };

const DISPLAYS: { value: CalendarDisplay; label: string }[] = [
  { value: 'MONTH', label: 'Mois' },
  { value: 'WEEK', label: 'Semaine' },
  { value: 'DAY', label: 'Jour' },
];

/** View shown while the views load. */
const LOADING_VIEW = calendarViewConfig();

/** Nothing loaded yet (a stable empty list). */
const NONE: never[] = [];

/** Words of the deletion of a view of the calendar. */
const CALENDAR_VIEW_WORDS: ViewWords = { config: 'affichage, filtres', untouched: 'Les évènements, tâches, routines, temps, créneaux et éphémérides ne sont pas modifiés.' };

/** Tabs of the settings sidebar. */
const SETTINGS_TABS = ['display', 'settings'] as const;

const DEFAULT_COLOR = 'var(--mantine-primary-color-filled)';

/** Border of an overdue task (the lateness colour). */
const LATE_BORDER = `var(--mantine-color-${LATE_COLOR}-6)`;
/** Rows of the collapsed all-day row (week and day views). */
const ALL_DAY_ROWS = 2;

/**
 * Calendar: events and dated tasks by month, week or day;
 * calendars of the workspace, and those of other workspaces it subscribes to (read only), shown or hidden;
 * planned working hours in the background (none on paused days); tracked times (timers) on demand;
 * cancelled events struck through.
 * Events and tasks move and stretch by drag and drop; selecting a period creates an event. In week and
 * day views, the all-day row is collapsed by default and expands across every day.
 * @returns {JSX.Element} Page.
 */
export function CalendarPage() {
  const calendarRef = useRef<FullCalendar>(null);
  const week = currentWeek();
  const { context } = useTaskContext();
  const { data: categories } = useCalendarCategories();
  const { data: calendarsData } = useCalendars();
  // Saved views, as those of the tables: each with its display, what it shows and its filters.
  const views = useCalendarViews();
  const config = views.config ?? LOADING_VIEW;
  const view = FULL_CALENDAR_VIEWS[config.display];
  /**
   * Changes the working copy of the current view.
   * @param {Partial<CalendarViewConfig>} patch Settings changed.
   * @returns {void}
   */
  const change = (patch: Partial<CalendarViewConfig>) => views.change((current) => ({ ...current, ...patch }));
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  // Week and day: the all-day row (tasks…) is collapsed to a few rows, or expanded across every day; collapsed again
  // each time the page opens (not remembered).
  const [allDayExpanded, setAllDayExpanded] = useState(false);
  const [title, setTitle] = useState('');
  // Archived ones too: shown on demand.
  const events = useCalendarEvents(range, true);
  const hidden = useMemo(() => new Set(config.hiddenCalendarIds), [config.hiddenCalendarIds]);
  // Archived events and calendars: hidden until asked, read only.
  const showArchived = config.includeArchived;
  const archivedCalendars = useMemo(() => archivedIds(calendarsData?.calendars), [calendarsData]);
  const ownCalendars = useMemo(() => (showArchived ? (calendarsData?.calendars ?? []) : unarchived(calendarsData?.calendars ?? [])), [calendarsData, showArchived]);
  const subscriptions = useMemo(() => calendarsData?.calendarSubscriptions ?? [], [calendarsData]);
  const shownSubscriptions = subscriptions.filter((subscription) => !hidden.has(subscription.calendarId));
  // Calendars of other workspaces: read in their workspaces, only when one is shown.
  const subscribedEvents = useSubscribedCalendarEvents(shownSubscriptions.length > 0 ? range : null);
  const { update } = useCalendarEventMutations();
  const slotRules = useSlotRules();
  const updateTask = useUpdateTask();
  const openEvent = useEventForm(context);
  const navigate = useNavigate();
  const taskLink = useTaskLink();
  const { schedules, types: scheduleTypes, defaultKind, foreign: foreignSchedules } = useScheduleSources();
  const { data: birthdays } = useBirthdays();
  const { data: birthdayLook } = useBirthdayLook();
  const openPerson = usePersonOpener();
  const { perso } = useActiveWorkspace();
  // Tracked times of the displayed period (from its first day, midnight in Paris).
  const showTimers = config.timers;
  const timeEntries = useTimeEntriesSince(range ? parisMidnight(range.from) : null, showTimers && range !== null);
  const timerRunning = (timeEntries.data ?? []).some((entry) => entry.endedAt === null && entry.pausedAt === null);
  // A running timer grows every minute in the calendar.
  const now = useNow(showTimers && timerRunning);
  const minute = Math.floor(now / 60_000);
  const { openForm: openTimeEntry } = useTimeEntryDialogs(context);
  // Routines: at their times of the day, or in the all-day row with the tasks.
  const showRoutines = config.routines;
  const { data: routinesData } = useRoutinesData();
  const routineOccurrences = useRoutineOccurrences(range, showRoutines);
  // Slots of the schedules and routines changed in the calendar (an exception, the following ones, or all).
  const edits = useCalendarEdits();
  // Slots of the schedules (créneaux and éphémérides) of the workspace shown as events, to move, stretch, change or delete.
  const [editingSlots, setEditingSlots] = useState(false);
  // A date to show (link to a postponed event…).
  const [params] = useSearchParams();
  const setParams = useSetParams();
  const requestedDate = params.get('date');
  useEffect(() => {
    if (!requestedDate) return;
    calendarRef.current?.getApi().gotoDate(requestedDate);
    setParams({ date: null });
  }, [requestedDate, setParams]);

  useEffect(() => {
    calendarRef.current?.getApi().changeView(view);
  }, [view]);

  const categoryById = useMemo(() => mapById(categories ?? []), [categories]);
  // Filters of the view, by kind of items of the workspace (those of other workspaces are not filtered).
  const { sections: filterSections, kept } = useCalendarFilters(config, {
    context: context ?? null,
    events: events.data ?? NONE,
    routines: routinesData?.routines ?? NONE,
    routineCategories: routinesData?.routineCategories ?? NONE,
    entries: timeEntries.data,
    schedules: schedules ?? NONE,
    calendars: calendarsData?.calendars ?? NONE,
    categories: categories ?? NONE,
    perso,
  });

  const items = useMemo<EventInput[]>(() => {
    if (!context) return [];
    const result: EventInput[] = [];
    const calendarColor = new Map(ownCalendars.map((calendar) => [calendar.id, calendar.color]));
    // Several calendars: each event shows the color of its own on its left.
    const striped = ownCalendars.length + subscriptions.length > 1;
    for (const occurrence of events.data ?? []) {
      if (hidden.has(occurrence.calendarId) || !kept.event(occurrence.key)) continue;
      const archived = isArchivedOccurrence(occurrence, archivedCalendars);
      if (archived && !showArchived) continue;
      const category = occurrence.categoryIds.map((id) => categoryById.get(id)).find(Boolean);
      const ofCalendar = calendarColor.get(occurrence.calendarId) ?? DEFAULT_COLOR;
      const color = category?.color ?? (occurrence.projectId ? context.projectById.get(occurrence.projectId)?.color : null) ?? ofCalendar;
      result.push({
        id: occurrence.key,
        title: cancelledTitle(occurrence.label, occurrence.calledOff, occurrence.reason),
        ...occurrenceSpan(occurrence),
        backgroundColor: color,
        borderColor: striped ? ofCalendar : color,
        // Not « Occupé(e) »: its outline alone, in its color, nobody kept busy.
        ...(!occurrence.busy && { backgroundColor: 'transparent', borderColor: color, textColor: 'var(--mantine-color-text)' }),
        // Archived: read only, faded.
        ...(archived && { editable: false }),
        extendedProps: { kind: 'event', occurrence },
        classNames: [
          ...(striped ? [classes.calendarStripe] : []),
          ...(occurrence.occurrenceDate ? [classes.recurring] : []),
          ...(occurrence.busy ? [] : [classes.free]),
          ...(occurrence.calledOff ? [classes.closed] : []),
          ...(archived ? [classes.archived] : []),
        ],
      });
      // Travel to the event and back, in the week and the day: hatched blocks in its color, against it, opening it.
      if (!occurrence.allDay && view !== 'dayGridMonth') {
        const start = new Date(occurrence.start).getTime();
        const end = new Date(occurrence.end).getTime();
        const legs = [
          {
            key: 'before',
            minutes: occurrence.travelBefore,
            from: start - occurrence.travelBefore * 60_000,
            to: start,
            title: 'Trajet aller',
          },
          {
            key: 'after',
            minutes: occurrence.travelAfter,
            from: end,
            to: end + occurrence.travelAfter * 60_000,
            title: 'Trajet retour',
          },
        ];
        for (const leg of legs) {
          if (leg.minutes <= 0) continue;
          result.push({
            id: `travel:${leg.key}:${occurrence.key}`,
            title: `${leg.title} · ${formatDuration(leg.minutes * 60)}`,
            start: new Date(leg.from).toISOString(),
            end: new Date(leg.to).toISOString(),
            editable: false,
            backgroundColor: 'transparent',
            borderColor: color,
            textColor: 'var(--mantine-color-dimmed)',
            extendedProps: { kind: 'travel', occurrence },
            classNames: [classes.travel, ...(occurrence.calledOff ? [classes.closed] : []), ...(archived ? [classes.archived] : [])],
          });
        }
      }
    }
    // Calendars of other workspaces, read only.
    const subscriptionOf = new Map(subscriptions.map((subscription) => [subscription.calendarId, subscription]));
    for (const occurrence of subscribedEvents.data ?? []) {
      const subscription = subscriptionOf.get(occurrence.calendarId);
      if (!subscription || hidden.has(occurrence.calendarId)) continue;
      result.push({
        id: taggedKey('subscribed', occurrence.key),
        title: occurrence.label,
        ...occurrenceSpan(occurrence),
        editable: false,
        backgroundColor: subscription.color,
        borderColor: subscription.color,
        extendedProps: { kind: 'subscribed', occurrence, subscription },
        classNames: [classes.subscribed, ...(occurrence.calledOff ? [classes.closed] : [])],
      });
    }
    // Tracked times: blocks from their start to their end (now while running), in the color of their project.
    // A time spent on an event only shows its part outside the event.
    if (showTimers && range) {
      const occurrenceByKey = new Map((events.data ?? []).map((occurrence) => [occurrenceKey(occurrence.eventId, occurrence.occurrenceDate), occurrence]));
      for (const entry of timeEntries.data ?? []) {
        const start = new Date(entry.startedAt);
        if (parisParts(start).date > range.to || !kept.timer(entry.id)) continue;
        const running = entry.endedAt === null;
        const end = entry.endedAt ? new Date(entry.endedAt) : entry.pausedAt ? new Date(entry.pausedAt) : new Date(minute * 60_000 + 60_000);
        const project = entry.projectId ? context.projectById.get(entry.projectId) : undefined;
        const color = project?.color ?? 'var(--mantine-color-gray-6)';
        const stop = end > start ? end : new Date(start.getTime() + 60_000);
        let parts: [Date, Date][] = [[start, stop]];
        // Its events (several): the time shows outside each of them, nothing of it beside an all-day one.
        const occurrences = entryEventKeys(entry)
          .map((key) => occurrenceByKey.get(key))
          .filter((occurrence) => occurrence !== undefined);
        for (const occurrence of occurrences) {
          if (occurrence.allDay) {
            parts = [];
            break;
          }
          const eventStart = new Date(occurrence.start);
          const eventEnd = new Date(occurrence.end);
          parts = parts.flatMap(
            ([from, to]) =>
              [
                [from, new Date(Math.min(to.getTime(), eventStart.getTime()))],
                [new Date(Math.max(from.getTime(), eventEnd.getTime())), to],
              ].filter(([partStart, partEnd]) => partEnd.getTime() - partStart.getTime() >= 60_000) as [Date, Date][],
          );
        }
        const outside = occurrences.length ? `Hors ${occurrences.map((occurrence) => `« ${occurrence.label} »`).join(', ')} · ` : '';
        parts.forEach(([partStart, partEnd], index) =>
          result.push({
            id: `time:${entry.id}:${index}`,
            title: `${running ? '● ' : ''}${outside}${entrySubject(entry, context)}${entry.description ? ` — ${entry.description}` : ''} (${formatDuration(entrySeconds(entry, minute * 60_000))})`,
            start: partStart,
            end: partEnd,
            editable: false,
            backgroundColor: 'transparent',
            borderColor: color,
            textColor: 'var(--mantine-color-text)',
            extendedProps: { kind: 'time', entry },
            classNames: [classes.timer],
          }),
        );
      }
    }
    // Planned slots, placed and drawn as the display of their kind (or of the subscription to it) asks (`slotEvents`):
    // paused days simply have none; each carries how it prints (the PDF draws it the same).
    if (range && (config.schedules || editingSlots)) {
      const shown: ShownSlots[] = [];
      // Those archived, or of an archived kind, in their workspace too: in the background with « Afficher les archivés »,
      // and those of the workspace of an archived kind (not archived themselves) changed like the others.
      for (const source of schedules ? scheduleSources(schedules, foreignSchedules ?? [], scheduleTypes ?? [], defaultKind, true) : []) {
        const { schedule, rule, archived, label, foreign } = source;
        // An archived schedule (read only) stays in the background.
        if (!foreign && editingSlots && !('archived' in schedule && schedule.archived)) {
          // Being changed: each slot an event (an éphéméride dotted), moved to another day or hour, stretched, or opened.
          const look = slotLook(source, 'edit');
          for (const slot of plannedSlots([rule], range.from, range.to)) {
            const time: ScheduleSlotTime = { date: slot.date, start: slot.start, end: slot.end, allDay: slot.allDay, ...(slot.movedFrom && { movedFrom: slot.movedFrom }) };
            result.push({
              // An occurrence moved there apart from the own slots of that day, even with the same hours.
              id: `edit-slot:${rule.id}:${slot.date}:${slot.start}:${slot.end}${slot.movedFrom ? `:${slot.movedFrom}` : ''}`,
              title: label,
              allDay: slot.allDay,
              start: slot.allDay ? slot.date : slotInstant(slot.date, slot.start),
              end: slot.allDay ? addDays(slot.date, 1) : slotInstant(slot.date, slot.end),
              ...look.event,
              durationEditable: !slot.allDay,
              // A day of hours over several days: neither moved nor opened alone, changed as a whole from the panel of its
              // schedule (its « Horaires »).
              ...(slot.partOf && { editable: false, startEditable: false, durationEditable: false }),
              extendedProps: slot.partOf ? { kind: 'slot', print: look.print } : { kind: 'editSlot', schedule: rule, label, slot: time, print: look.print },
            });
          }
          continue;
        }
        if (!config.schedules || (archived && !showArchived) || config.hiddenScheduleIds.includes(rule.id) || !kept.schedule(schedule.id)) continue;
        shown.push({ ...source, slots: plannedSlots([rule], range.from, range.to) });
      }
      result.push(...slotEvents(shown, view === 'dayGridMonth'));
    }
    // Birthdays of the people: read-only all-day events opening the person, hidden with the créneaux and éphémérides.
    if (range && birthdays && config.schedules) result.push(...birthdayEvents(birthdays, birthdayLook, range.from, range.to));
    // Blocks of the days (week and day) for « Moi »: routines and tasks with a « Durée » or a range, one after the other
    // in their range (`dayBlocks`); the others as before (their window, or the all-day row).
    const blocksShown = view !== 'dayGridMonth' && range !== null;
    const blockItems: { day: string; item: DayBlockItem }[] = [];
    const priorityRank = new Map(context.priorities.map((priority, index) => [priority.id, index]));
    /**
     * Rank of a priority in the list of the priorities (common to routines and tasks).
     * @param {string | null} id Priority.
     * @returns {number | null} Rank; null: none.
     */
    const rankOf = (id: string | null) => (id ? (priorityRank.get(id) ?? null) : null);
    // Tasks shown, with what places them (their span, their latest acceptable date): an event each, or a block a day.
    type TaskShown = { task: (typeof context.tasks)[number]; label: string; color: string; spans: { start: string; end: string; part: TaskSpanKind | 'deadline'; late: boolean }[] };
    const tasksShown: TaskShown[] = [];
    /**
     * Key of the block of a task on a day.
     * @param {string} taskId Task.
     * @param {string} day Day.
     * @param {TaskSpanKind | 'deadline'} part What places it that day.
     * @returns {string} Key.
     */
    const taskBlockKey = (taskId: string, day: string, part: TaskSpanKind | 'deadline') => `task:${taskId}:${day}:${part === 'deadline' ? part : 'span'}`;
    if (config.tasks) {
      const today = parisToday();
      for (const task of context.tasks) {
        if (task.archived || !kept.task(task.id)) continue;
        // Its dates, from start to end or to today; its latest acceptable date apart, today when late.
        const { span, deadline, overdue } = taskPlacement(task, today);
        const color = (task.projectId ? context.projectById.get(task.projectId)?.color : null) ?? 'var(--mantine-color-gray-6)';
        const spans = [
          ...(span ? [{ start: span.start, end: span.end, part: span.kind as TaskSpanKind | 'deadline', late: overdue && !deadline }] : []),
          ...(deadline ? [{ start: deadline, end: deadline, part: 'deadline' as const, late: overdue }] : []),
        ];
        // Its number is only unique in its project: its full path (a task of no project: its title alone).
        tasksShown.push({ task, label: context.taskLabel(task), color, spans });
        // Open, with a « Durée » or a range: a block on each day shown it shows on.
        if (!blocksShown || task.closed) continue;
        for (const { start, end, part } of spans)
          for (const day of daysWithin(start, end, range)) {
            // One block a day: its latest acceptable date within its span keeps it that day.
            if (part !== 'deadline' && deadline === day) continue;
            const windows = taskRange(task, slotRules.slotsOn, day);
            if (!task.duration && !windows) continue;
            blockItems.push({
              day,
              item: {
                key: taskBlockKey(task.id, day, part),
                kind: 'task',
                itemId: task.id,
                assigneeIds: task.assigneeIds,
                duration: task.duration ?? null,
                windows,
                priority: rankOf(task.priorityId ?? null),
                position: task.position,
                after: task.blockedByIds,
              },
            });
          }
      }
    }
    // Routines: each time of the day of an occurrence, on each day its window runs to, and its block.
    type RoutinePart = { blockKey: string | null; first: boolean; day: string; range: DayInterval | null; interval: DayInterval | null; travelBefore: number; travelAfter: number; event: EventInput };
    const routineParts: RoutinePart[] = [];
    if (showRoutines) {
      const routineById = mapById(routinesData?.routines ?? []);
      const routineCategory = mapById(routinesData?.routineCategories ?? []);
      // Manual order of the routines: those of a same range follow it.
      const order = manualOrder(routinesData?.routines ?? []);
      // A parent routine (a group of sub-routines not archived) is never done itself: only its sub-routines show.
      const parents = routineGroupIds(routinesData?.routines ?? []);
      for (const occurrence of routineOccurrences.data ?? []) {
        const routine = routineById.get(occurrence.routineId);
        // An archived routine: its occurrences before its archiving, with the archived items.
        if (!routine || (occurrence.archived && !showArchived) || parents.has(routine.id) || !kept.routine(routine.id)) continue;
        // Cancelled or archived: struck through or dimmed, read only.
        const locked = occurrence.cancelled || occurrence.archived;
        const category = routine.categoryIds.map((id) => routineCategory.get(id)).find((item) => item?.color);
        const color = category?.color ?? (routine.projectId ? context.projectById.get(routine.projectId)?.color : null) ?? 'var(--mantine-color-gray-6)';
        const slots = occurrence.slots.length
          ? occurrence.slots
          : [{ index: 0, fromTime: null, dueTime: null, optional: false, done: false, doneAt: null, windows: [], endDays: null, endTime: null, duration: null, at: null }];
        // Shown on its due day once past, today while it runs, its first day before.
        const day = occurrence.shownDate;
        // On or out of calendar schedules: its travel stays within the hours they allow.
        const travelWithin = Boolean(routine.slotCondition) || ((routine.cases as { condition?: unknown }[] | null) ?? []).some((item) => Boolean(item.condition));
        for (const slot of slots) {
          // Its first window starting that day (free time cut by slots: the first part); one running past midnight (a
          // night « 22:00–06:00 », `endDays`) until midnight, then the end of its window on each day after (`part` 1,
          // 2…), not dragged.
          const windows = Array.isArray(slot.windows) ? (slot.windows as { fromTime: string | null; dueTime: string | null; carried?: boolean }[]) : [];
          const own = windows.find((window) => !window.carried) ?? windows[0] ?? { fromTime: slot.fromTime, dueTime: slot.dueTime };
          // Its end on the days after, kept to the windows they allow (its last day, the end of its last window allowed).
          const limit = parisParts(occurrence.lateFrom);
          const after = own.dueTime === null ? Math.min(slot.endDays ?? 0, Math.max(0, daysBetween(day, occurrence.lastDate))) : 0;
          const endOn = (on: string, end: string | null) => (limit.date === on && limit.time !== '00:00' && (end === null || limit.time < end) ? limit.time : end);
          // Going on past midnight: its window that day from its start (00:00 at the latest).
          const first = after ? { fromTime: own.fromTime ?? '00:00', dueTime: null } : own;
          const parts = [
            { on: day, window: first, part: 0, last: after === 0, whole: after > 0 },
            ...Array.from({ length: after }, (_, index) => ({
              on: addDays(day, index + 1),
              window: { fromTime: '00:00', dueTime: endOn(addDays(day, index + 1), index + 1 === after && after === slot.endDays ? (slot.endTime ?? null) : null) },
              part: index + 1,
              last: index + 1 === after,
              whole: true,
            })),
          ];
          // Its range from its first day (a night: up to its end the day after), its block in it.
          const momentWindow = momentRange(parts);
          const blockKey = `routine:${routine.id}:${occurrence.date}:${slot.index}`;
          const blockable = blocksShown && !locked && Boolean(slot.duration || momentWindow);
          if (blockable)
            blockItems.push({
              day,
              item: {
                key: blockKey,
                kind: 'routine',
                itemId: routine.id,
                assigneeIds: routine.assigneeIds,
                duration: slot.duration ?? null,
                windows: momentWindow ? [momentWindow] : null,
                priority: rankOf(routine.priorityId ?? null),
                position: order.get(routine.id) ?? routine.position,
                after: routine.requiredIds,
                travelBefore: routine.travelBefore,
                travelAfter: routine.travelAfter,
                travelWithin,
                at: slot.at ? placedMinute(slot.at, momentWindow) : null,
              },
            });
          for (const { on, window, part, last, whole } of parts) {
            const interval = partInterval(window, whole);
            routineParts.push({
              blockKey: blockable ? blockKey : null,
              first: part === 0,
              day: on,
              range: momentWindow,
              interval,
              travelBefore: part === 0 ? routine.travelBefore : 0,
              travelAfter: last ? routine.travelAfter : 0,
              event: {
                id: `${blockKey}${part ? `:${part}` : ''}`,
                title: cancelledTitle(`${routine.label}${slot.optional ? ' (facultatif)' : ''}`, occurrence.cancelled, occurrence.reason),
                allDay: interval === null,
                start: interval ? calendarMinute(on, interval.start) : on,
                end: interval ? calendarMinute(on, interval.end) : addDays(on, 1),
                backgroundColor: 'transparent',
                borderColor: color,
                textColor: 'var(--mantine-color-text)',
                classNames: [
                  classes.task,
                  classes.routine,
                  ...(slot.done || occurrence.cancelled ? [classes.closed] : []),
                  ...(occurrence.movedFrom ? [classes.moved] : []),
                  ...(occurrence.archived ? [classes.archived] : []),
                ],
                // Dragged to another day or hour: asks which occurrences change (its window moves by as much); its block
                // dragged within its range: its start, for this occurrence only. Its length is the time it takes, not
                // its window: not stretched.
                startEditable: part === 0 && !locked && !occurrence.slots.some((other) => other.done),
                durationEditable: false,
                extendedProps: {
                  kind: 'routine',
                  occurrence: {
                    routine,
                    date: occurrence.date,
                    dueDate: occurrence.dueDate,
                    ruleDueDate: occurrence.ruleDueDate,
                    shownDate: day,
                    slot: { index: slot.index, fromTime: slot.fromTime, dueTime: slot.dueTime },
                    cancelled: occurrence.cancelled,
                    archived: occurrence.archived,
                  } satisfies RoutineOccurrenceRef,
                  movedFrom: occurrence.movedFrom || null,
                },
              },
            });
          }
        }
      }
    }
    // One after the other, day by day, skipping the events « Occupé(e) » keeping me busy.
    const blocks = new Map<string, DayBlock>();
    const busyEvents = (events.data ?? []).filter((occurrence) => !isArchivedOccurrence(occurrence, archivedCalendars));
    // In order of the days: a night running past midnight is skipped by the blocks of the day after.
    let carried: { day: string; intervals: DayInterval[] } = { day: '', intervals: [] };
    for (const [day, entries] of [...groupBy(blockItems, (entry) => entry.day)].sort(([a], [b]) => a.localeCompare(b))) {
      const placed = dayBlocks(
        entries.map((entry) => entry.item),
        { day, meId: context.meId, events: busyEvents, slotsOn: slotRules.slotsOn, carried: carried.day === addDays(day, -1) ? carried.intervals : [] },
      );
      for (const [key, block] of placed) blocks.set(key, block);
      carried = { day, intervals: [...placed.values()].filter((block) => block.back > DAY_MINUTES).map((block) => ({ start: block.leave - DAY_MINUTES, end: block.back - DAY_MINUTES })) };
    }

    for (const { task, label, color, spans } of tasksShown) {
      const look = {
        backgroundColor: 'transparent',
        borderColor: color,
        textColor: 'var(--mantine-color-text)',
        classNames: [classes.task, ...(task.closed ? [classes.closed] : [])],
      };
      for (const { start, end, part, late } of spans) {
        const id = part === 'deadline' ? taggedKey('task-deadline', task.id) : taggedKey('task', task.id);
        const borderColor = late ? LATE_BORDER : color;
        const classNames = [...look.classNames, ...(part === 'deadline' ? [classes.deadline] : [])];
        // The day of its latest acceptable date within its span: that block alone.
        const dueOn = part === 'deadline' ? null : spans.find((other) => other.part === 'deadline')?.start;
        const dayBlocksOf = blocksShown ? daysWithin(start, end, range).filter((day) => day !== dueOn).map((day) => ({ day, block: blocks.get(taskBlockKey(task.id, day, part)) })) : [];
        if (!dayBlocksOf.some(({ block }) => block)) {
          result.push({
            ...look,
            id,
            title: label,
            allDay: true,
            start,
            end: addDays(end, 1),
            // Up to a date the task does not hold (today, its latest date): moving it moves its start only.
            durationEditable: part === 'dates',
            // Late: in the lateness colour.
            borderColor,
            classNames,
            extendedProps: { kind: 'task', task, part },
          });
          continue;
        }
        // A block on each day it has one (its place comes from the chaining: moved to another day only), that day in
        // the all-day row otherwise.
        for (const { day, block } of dayBlocksOf)
          result.push({
            ...look,
            id: `${id}:${day}`,
            title: label,
            borderColor,
            classNames,
            durationEditable: false,
            ...(block
              ? { allDay: false, start: calendarMinute(day, block.start), end: calendarMinute(day, block.end) }
              : { allDay: true, start: day, end: addDays(day, 1) }),
            extendedProps: { kind: 'task', task, part, blockDay: day, ...(block?.overflow && block.range && { overflow: overflowWords(block.range) }) },
          });
      }
    }

    for (const part of routineParts) {
      const block = part.blockKey ? blocks.get(part.blockKey) : undefined;
      // Its block draws it whole (past midnight too): the days after of its window are left out.
      if (block && !part.first) continue;
      const { event } = part;
      const at = block ? { start: block.start, end: block.end, leave: block.leave, back: block.back } : part.interval && { ...part.interval, leave: part.interval.start - part.travelBefore, back: part.interval.end + part.travelAfter };
      if (!at) {
        result.push(event);
        continue;
      }
      result.push({
        ...event,
        start: calendarMinute(part.day, at.start),
        end: calendarMinute(part.day, at.end),
        extendedProps: {
          ...event.extendedProps,
          ...(block && { blockDay: part.day, range: part.range, ...(block.overflow && block.range && { overflow: overflowWords(block.range) }) }),
        },
      });
      // Travel there and back, in the week and the day: hatched blocks against it, as those of the events, opening it.
      if (view === 'dayGridMonth') continue;
      const legs = [
        { key: 'before', minutes: at.start - at.leave, from: at.leave, to: at.start, title: 'Trajet aller' },
        { key: 'after', minutes: at.back - at.end, from: at.end, to: at.back, title: 'Trajet retour' },
      ];
      for (const leg of legs) {
        if (leg.minutes <= 0) continue;
        result.push({
          id: `${event.id}:travel-${leg.key}`,
          title: `${leg.title} · ${formatDuration(leg.minutes * 60)}`,
          start: calendarMinute(part.day, leg.from),
          end: calendarMinute(part.day, leg.to),
          editable: false,
          backgroundColor: 'transparent',
          borderColor: event.borderColor,
          textColor: 'var(--mantine-color-dimmed)',
          extendedProps: { kind: 'routineTravel', occurrence: event.extendedProps?.occurrence, movedFrom: event.extendedProps?.movedFrom },
          classNames: [classes.travel],
        });
      }
    }
    return result;
  }, [
    editingSlots,
    showRoutines,
    routinesData,
    routineOccurrences.data,
    context,
    events.data,
    subscribedEvents.data,
    ownCalendars,
    archivedCalendars,
    showArchived,
    subscriptions,
    hidden,
    config,
    kept,
    categoryById,
    range,
    schedules,
    scheduleTypes,
    defaultKind,
    foreignSchedules,
    birthdays,
    birthdayLook,
    view,
    showTimers,
    timeEntries.data,
    minute,
    slotRules.slotsOn,
  ]);

  /**
   * Saves an event or a task moved or stretched in the calendar (cancelled: back in place).
   * @param {EventDropArg | EventResizeDoneArg} info Change.
   * @returns {Promise<void>}
   */
  const handleChange = async (info: EventDropArg | EventResizeDoneArg) => {
    const { event, revert } = info;
    if (!event.start) return revert();
    const allDay = event.allDay;
    const startParts = parisParts(event.start);
    // FullCalendar ends are exclusive; all-day dates here are inclusive.
    const endDate = event.end ?? new Date(event.start.getTime() + (allDay ? 86_400_000 : 3_600_000));
    const endParts = allDay ? { date: addDays(parisParts(endDate).date, -1), time: '' } : parisParts(endDate);

    if (event.extendedProps.kind === 'editSlot') {
      const slot: ScheduleSlotTime = event.extendedProps.slot;
      // Up to midnight: the end of its day.
      const end = endParts.date === addDays(startParts.date, 1) && endParts.time === '00:00' ? '23:59' : endParts.time;
      if (!allDay && endParts.date !== startParts.date && end !== '23:59') {
        revert();
        notifyError(slotWords(event.extendedProps.schedule.ephemeris).sameDay);
        return;
      }
      const change: ScheduleSlotTime = allDay ? { date: startParts.date, start: '00:00', end: '24:00', allDay: true } : { date: startParts.date, start: startParts.time, end, allDay: false };
      void edits.changeSlot(event.extendedProps.schedule, slot, change, revert);
      return;
    }

    if (event.extendedProps.kind === 'routine') {
      const occurrence: RoutineOccurrenceRef = event.extendedProps.occurrence;
      const { fromTime, dueTime } = occurrence.slot;
      // Kept on its day: its due day by its rule (never its real one: that would move it).
      const kept = occurrence.ruleDueDate ?? occurrence.dueDate;
      // Its block dropped within its range (a night: past midnight too): its start for this occurrence only, its range kept.
      const blockRange = event.extendedProps.range as DayInterval | null | undefined;
      const blockDay = event.extendedProps.blockDay as string | undefined;
      const dropped = blockDay ? daysBetween(blockDay, startParts.date) * DAY_MINUTES + timeToMinutes(startParts.time) : -1;
      if (!allDay && blockRange && blockDay && blockRange.start <= dropped && dropped < blockRange.end && dropped < blockRange.start + DAY_MINUTES) {
        edits.placeRoutineBlock(occurrence, kept, startParts.time, revert);
        return;
      }
      let times: { fromTime: string | null; dueTime: string | null };
      if (allDay) times = { fromTime: null, dueTime: null };
      else if (info.oldEvent.allDay) times = { fromTime: startParts.time, dueTime: endParts.date === startParts.date ? endParts.time : null };
      else if ('endDelta' in info && !('delta' in info)) times = { fromTime, dueTime: endParts.date === startParts.date ? endParts.time : null };
      else {
        // Its times move by as much as the event within the day.
        const shift = timeToMinutes(startParts.time) - timeToMinutes(parisParts((info.oldEvent.start ?? event.start)!).time);
        const moved = (time: string | null) => (time === null ? null : timeToMinutes(time) + shift);
        const [from, due] = [moved(fromTime), moved(dueTime)];
        if ((from !== null && (from < 0 || from >= 1440)) || (due !== null && (due < 0 || due >= 1440))) {
          revert();
          notifyError('Une routine reste dans sa journée.');
          return;
        }
        times = { fromTime: from === null ? null : shiftTime('00:00', from), dueTime: due === null ? null : shiftTime('00:00', due) };
      }
      // Dropped on another day: the day it is shown on moved by as many days becomes its due day (as for a task's
      // « Échéance »; a block of a night shown after midnight counts from its day too).
      const shown = occurrence.shownDate ?? occurrence.dueDate;
      const target = addDays(shown, daysBetween(parisParts((info.oldEvent.start ?? event.start)!).date, startParts.date));
      const to = target === shown ? kept : target;
      if (to === kept && times.fromTime === fromTime && times.dueTime === dueTime) return revert();
      void edits.changeRoutine(occurrence, to, times, revert, (event.extendedProps.movedFrom as string | null | undefined) ?? null);
      return;
    }

    if (event.extendedProps.kind === 'task') {
      const task = event.extendedProps.task;
      const part: TaskSpanKind | 'deadline' = event.extendedProps.part;
      // A block (or a day of one): its place that day comes from the chaining; to another day, its dates move by as much.
      const blockDay = event.extendedProps.blockDay as string | undefined;
      if (blockDay) {
        if (startParts.date === blockDay) return revert();
        updateTask.mutate({ id: task.id, input: taskDatesMoved(task, part, blockDay, startParts.date) }, { onError: revertOnError(revert) });
        return;
      }
      // Its latest acceptable date, a span up to a date it does not hold (its start only), or its dates.
      const input =
        part === 'deadline'
          ? { deadline: startParts.date }
          : part === 'open' || !task.endDate
            ? task.startDate
              ? { startDate: startParts.date }
              : { endDate: endParts.date }
            : task.startDate
              ? { startDate: startParts.date, endDate: endParts.date }
              : { endDate: endParts.date };
      updateTask.mutate({ id: task.id, input }, { onError: revertOnError(revert) });
      return;
    }

    const occurrence = event.extendedProps.occurrence as EventOccurrence;
    // Saved all the same; during slots « Indisponible »: told (as in its form).
    const warning = allDay ? null : unavailableWarning(slotRules.unavailable(event.start, endDate));
    let scope: 'THIS' | 'FOLLOWING' | 'ALL' = 'ALL';
    if (occurrence.occurrenceDate) {
      const chosen = await askScope({ action: 'update', allowFollowing: followingOffered(occurrence) });
      if (!chosen) return revert();
      scope = chosen;
    }
    // With its series: an occurrence changed on its own moves the series from its day in it, by as many days as it was
    // dragged; its routine links move with it.
    update.mutate(
      {
        id: occurrence.eventId,
        scope,
        occurrenceDate: occurrence.occurrenceDate,
        input: scopedInput(occurrence, scope, {
          allDay,
          startDate: startParts.date,
          startTime: allDay ? null : startParts.time,
          endDate: endParts.date < startParts.date ? startParts.date : endParts.date,
          endTime: allDay ? null : endParts.time,
        }),
      },
      { onSuccess: () => warning && notifyWarning('Évènement enregistré', warning), onError: revertOnError(revert) },
    );
  };

  const api = () => calendarRef.current?.getApi();
  const [settingsTab, setSettingsTab] = useSettingsTab(SETTINGS_TABS);
  // Calendars that can be shown: those of the workspace, and those of other workspaces it subscribes to; then the
  // slots, of the workspace and of the workspaces it subscribes to.
  const shownCalendars = calendarChoices(ownCalendars, subscriptions);
  // The archived ones (or of an archived kind) offered with « Afficher les archivés » only.
  const shownSchedules = scheduleChoices(scheduleSources(schedules ?? [], foreignSchedules ?? [], scheduleTypes ?? [], defaultKind, showArchived));
  // Downloads the displayed view as a PDF (calendars shown, tasks, slots and timers as displayed), to print.
  const { run: exportPdf, loading: exporting } = useAsyncAction(
    async () => {
      if (!range) return;
      await downloadCalendarPdf({
        title,
        view: view === 'dayGridMonth' ? 'month' : view === 'timeGridWeek' ? 'week' : 'day',
        from: range.from,
        to: range.to,
        today: parisParts(new Date()).date,
        items: pdfItems(items, { closed: classes.closed, archived: classes.archived }),
      });
    },
    { success: 'Agenda exporté.', fallback: 'Export PDF impossible.' },
  );

  // The week and the day fill the window (scrolling in place); the month grows with its days.
  const fill = view !== 'dayGridMonth';
  return (
    <Stack gap="md" className={fill ? classes.fill : undefined}>
      <PageHeader title={PAGES.calendar.label} />
      {/* In a row, as in the tables: the tabs grow in width, not in the height the week and the day fill. */}
      <Group wrap="nowrap">
        <ViewTabs state={views} about={CALENDAR_VIEW_WORDS} />
      </Group>
      {/* The view and the period on the left, the edition of the slots and « Ajouter » on the right. */}
      <Group justify="space-between" wrap="wrap" gap="sm">
        <Group gap="xs" wrap="wrap">
          <SegmentedControl data={DISPLAYS} value={config.display} onChange={(value) => change({ display: value as CalendarDisplay })} aria-label="Affichage" />
          <PeriodNav onToday={() => api()?.today()} onPrevious={() => api()?.prev()} onNext={() => api()?.next()}>
            <Text fw={600} miw={180} ta="center" tt="capitalize" aria-live="polite">
              {title}
            </Text>
          </PeriodNav>
          <CalendarFilters sections={filterSections} onChange={(kind, filter) => change({ filters: { ...config.filters, [kind]: filter } })} />
        </Group>
        <Group gap="xs" wrap="wrap">
          {/* A mode, not a button. */}
          <StateSwitch
            label="Modifier les créneaux et éphémérides"
            showLabel
            hint={editingSlots ? 'Revenir à l’affichage des créneaux et éphémérides' : 'Déplacer, étirer, changer ou supprimer les créneaux et éphémérides dans l’agenda'}
            checked={editingSlots}
            onChange={setEditingSlots}
          />
          {/* A new event, or the managers of the créneaux and the éphémérides. */}
          <ActionButton
            icon={<PlusIcon aria-hidden />}
            menu={[
              { label: 'Évènement', icon: <CalendarPlusIcon aria-hidden />, onClick: () => openEvent(), disabled: !context },
              { label: schedulesTitle(perso), icon: <ClockIcon aria-hidden />, onClick: () => openSchedulesManager(false, perso) },
              { label: EPHEMERIDES_TITLE, icon: <CalendarStarIcon aria-hidden />, onClick: () => openSchedulesManager(true, perso) },
            ]}
          >
            Ajouter
          </ActionButton>
        </Group>
      </Group>

      {(events.error ?? subscribedEvents.error) && <ErrorAlert title="Agenda incomplet">{(events.error ?? subscribedEvents.error)?.message}</ErrorAlert>}
      {/*
       * In the settings sidebar (?settings=1): first what the agenda shows and its export; then
       * the calendars, subscriptions, categories, kinds of slots and places.
       */}
      <PageSettings title="Paramètres de l’agenda">
        <SettingsTabs
          value={settingsTab}
          onChange={setSettingsTab}
          tabs={[
            { value: 'display', label: 'Affichage et export' },
            { value: 'settings', label: 'Paramètres' },
          ]}
        >
          <SettingsTabPanel value="display">
            <Stack gap="md">
              <SettingsSection
                title={views.current ? `Affichage de la vue « ${views.current.label} »` : 'Affichage'}
                description="Propres à la vue : enregistrez-les avec elle (menu de son onglet, « Enregistrer les modifications »)."
              >
                <CalendarDisplayChoices shown={config} calendars={shownCalendars} schedules={shownSchedules} alsoLabel="Aussi dans l’agenda" onChange={change}>
                  <ShowArchivedSwitch checked={showArchived} onChange={(includeArchived) => change({ includeArchived })} />
                </CalendarDisplayChoices>
                <LabeledField label="Heures (semaine, jour)" gap="xs">
                  <Switch
                    label="Par 5 minutes"
                    description="Sinon par 30 minutes : les routines courtes se lisent mieux par 5 minutes."
                    checked={config.fineSlots}
                    onChange={(event) => change({ fineSlots: event.currentTarget.checked })}
                  />
                </LabeledField>
              </SettingsSection>
              <SettingsSection title="Exporter">
                <Group gap="sm" wrap="wrap">
                  <ActionButton priority="secondary" icon={<FilePdfIcon aria-hidden />} hint="La vue affichée, pour l’imprimer" loading={exporting} disabled={!range} onClick={() => void exportPdf()}>
                    Vue en PDF
                  </ActionButton>
                  <ActionButton
                    priority="secondary"
                    icon={<CalendarDotsIcon aria-hidden />}
                    hint="Les semaines différentes d’une période, d’après les créneaux et éphémérides"
                    disabled={!range}
                    onClick={() => range && openFormPanel('Semaines types', (close) => <TypicalWeeksPanel period={range} hidden={config.hiddenScheduleIds} onClose={close} />)}
                  >
                    Semaines types
                  </ActionButton>
                  <CalendarsIcsButton />
                </Group>
              </SettingsSection>
            </Stack>
          </SettingsTabPanel>
          <SettingsTabPanel value="settings">
            <Stack gap="md">
              <WeekSettings />
              <CalendarsManager />
              <CalendarCategoriesManager />
              <ScheduleSettings />
              {/* Last: the columns of new views of the tables of the créneaux and the éphémérides (long lists). */}
              <ScheduleColumnDefaults />
            </Stack>
          </SettingsTabPanel>
        </SettingsTabs>
      </PageSettings>
      <Paper withBorder radius="md" p="xs" className={classes.calendar}>
        <FullCalendar
          ref={calendarRef}
          // Days and hours of the app are those of Paris: shown and read so, whatever the zone of the browser.
          {...parisCalendarOptions([dayGridPlugin, timeGridPlugin, interactionPlugin])}
          // Lane of a line of planned slots, beside (or above) those of the other schedules that day.
          eventDidMount={(info) => {
            const lane: unknown = info.event.extendedProps.slotLane;
            if (typeof lane === 'number') info.el.style.setProperty('--slot-lane', String(lane));
            // Column of a slot beside those at the same time.
            const { slotColumn, slotColumns: count } = info.event.extendedProps as { slotColumn?: unknown; slotColumns?: unknown };
            if (typeof slotColumn === 'number' && typeof count === 'number') {
              info.el.style.setProperty('--slot-column', String(slotColumn));
              info.el.style.setProperty('--slot-columns', String(count));
            }
          }}
          // The block of a task keeps its place in its day (the chaining gives it): dragged to another day only.
          eventAllow={(span, moving) => !(moving?.extendedProps.kind === 'task' && moving.extendedProps.blockDay && parisParts(span.start).date === moving.extendedProps.blockDay)}
          // A block past the end of its range: the warning triangle before its title, named.
          eventContent={(info) =>
            typeof info.event.extendedProps.overflow === 'string' ? (
              <div className={classes.overflow}>
                <YesNoIcon value labels={{ yes: info.event.extendedProps.overflow, no: '' }} icons={WARNING_YES_ICONS} size={14} />
                <span>
                  {info.timeText} {info.event.title}
                </span>
              </div>
            ) : (
              true
            )
          }
          initialView={view}
          // Hours by 30 minutes, or by 5 (labelled each hour either way); a drag moves by as much.
          slotDuration={config.fineSlots ? '00:05:00' : '00:30:00'}
          slotLabelInterval="01:00:00"
          initialDate={requestedDate ?? undefined}
          headerToolbar={false}
          // The month grows with its days (every task shown); week and day take the height left to the page.
          height={fill ? '100%' : 'auto'}
          views={{
            timeGrid: {
              dayMaxEventRows: allDayExpanded ? false : ALL_DAY_ROWS,
            },
            // The weeks of the workspace: from its first day, as many days as they last (8 overlapping ones from a
            // day to the same day), one week further each time.
            timeGridWeek: { duration: { days: weekLength(week) }, dateAlignment: 'week', dateIncrement: { weeks: 1 } },
          }}
          allDayContent={() => <FoldButton expanded={allDayExpanded} about="la ligne journée entière" onToggle={() => setAllDayExpanded(!allDayExpanded)} />}
          // "+N": expands the whole all-day row instead of opening a popover (same view and period: no move).
          moreLinkClick={(info) => {
            setAllDayExpanded(true);
            return info.view.type;
          }}
          firstDay={calendarFirstDay(week)}
          nowIndicator
          weekNumbers
          editable
          selectable
          selectMirror
          scrollTime="08:00:00"
          events={items}
          datesSet={(info: DatesSetArg) => {
            setTitle(info.view.title);
            const next = {
              from: parisParts(info.start).date,
              to: addDays(parisParts(info.end).date, -1),
            };
            setRange((current) => (current && current.from === next.from && current.to === next.to ? current : next));
          }}
          select={(info: DateSelectArg) => {
            const start = parisParts(info.start);
            const end = parisParts(info.end);
            // A new event goes into the first calendar shown; a day picked, all day.
            openEvent({
              defaults: newEventDefaults(
                ownCalendars,
                hidden,
                info.allDay ? { startDate: start.date, endDate: addDays(end.date, -1) } : { startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time },
              ),
            });
            info.view.calendar.unselect();
          }}
          eventClick={(info: EventClickArg) => {
            info.jsEvent.preventDefault();
            // A bar of planned slots opens nothing.
            if (info.event.extendedProps.kind === 'slot') return;
            // A birthday opens its person.
            if (info.event.extendedProps.kind === 'birthday') return openPerson(info.event.extendedProps.birthday);
            if (info.event.extendedProps.kind === 'editSlot') edits.openSlot(info.event.extendedProps.schedule, info.event.extendedProps.label, info.event.extendedProps.slot);
            else if (info.event.extendedProps.kind === 'task') navigate(taskLink.to(info.event.extendedProps.task.id));
            else if (info.event.extendedProps.kind === 'routine' || info.event.extendedProps.kind === 'routineTravel')
              edits.openRoutine(info.event.extendedProps.occurrence, info.event.extendedProps.movedFrom);
            else if (info.event.extendedProps.kind === 'time') openTimeEntry(info.event.extendedProps.entry);
            else if (info.event.extendedProps.kind === 'subscribed')
              openFormPanel(info.event.extendedProps.occurrence.label, (close) => (
                <SubscribedEvent occurrence={info.event.extendedProps.occurrence} subscription={info.event.extendedProps.subscription} onClose={close} />
              ));
            else openEvent({ occurrence: info.event.extendedProps.occurrence });
          }}
          eventDrop={(info) => void handleChange(info)}
          eventResize={(info) => void handleChange(info)}
        />
      </Paper>
    </Stack>
  );
}
