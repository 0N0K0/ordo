import { CancelledBadge } from '../../../components/feedback/CancelledBadge';
import { relationNoun, teamWords } from '../../../components/people/people-options';
import { LinksField } from '../../../components/inputs/LinksField';
import { countOf, plural } from '../../../lib/text';
import { notifySuccess } from '../../../components/feedback/notify';

import { itemSelectProps } from '../../../components/items/item-look';

import { Anchor, Fieldset, Select, Switch, Text } from '@mantine/core';
import { addDays, eventHoursKept, eventHoursOn, formatDuration, readReminders, mapById, type CalendarEventInput, calendarEventInputSchema, daysBetween, type Recurrence, cutSeries, ruleApart, ruleExceptions, seriesOn, sharePeople, shiftedDates, shiftedSeries, shiftedWeekdayHours, shiftTime, storedRecurrence, withExceptions, withoutExceptions } from '@ordo/shared';
import { Link } from 'react-router';
import { useRef, useState, type ReactNode } from 'react';
import { parisInstant, parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { hasFieldError, nestedErrors } from '../../../lib/form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { ProjectSelect } from '../../tasks/components/task-ui';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { calendarQueryKey, fetchEventExceptions, useCalendarCategories, useCalendarEventMutations, useCalendars, type CalendarEventPatch, type EventOccurrence, type CalendarEventScope, type EventExceptionsChange } from '../api';
import { archivedIds, unarchived, unarchivedOffered } from '../../../lib/archive';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { PostponedBadge } from '../../../components/feedback/PostponedBadge';
import { timeTaskOptions, timeTasks } from '../../time/lib/time-tasks';
import { EventLocation } from '../../geo/components/EventLocation';
import { addressOf } from '../../geo/lib/location';
import { useFormLocation } from '../../geo/hooks/use-location-draft';
import { useActiveWorkspace } from '../../workspaces/api';
import { AvailabilityHint } from './AvailabilityHint';
import { categoryOptions } from '../../../components/tree/category-tree';
import { occurrenceInput, routineLinkKey, routineLinkOf, seriesInput, withDays, withTableExceptions } from '../lib/event-input';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { summaryLabels } from '../../../components/actions/fold-summary';
import { alarmSummary } from '../../../components/inputs/reminder-presets';
import { BeneficiariesSelect } from '../../beneficiaries/components/BeneficiariesSelect';
import { useRoutineOccurrences, useRoutinesData } from '../../routines/api';
import { EventRepetition } from './EventRepetition';
import { Comments } from '../../comments/components/Comments';
import { ListsSection } from '../../lists/components/ListsSection';
import { useListLinks } from '../../lists/api';
import { useCategoryItems } from '../../categories/hooks/use-category-items';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { FormActions } from '../../../components/dialogs/FormActions';
import { EventRemindersField } from '../../../components/inputs/ItemReminders';
import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { DocumentsField } from '../../documents/components/DocumentsField';
import { resourcesInTree } from '../../documents/lib/document-keys';
import { useDocumentOptions } from '../../documents/api';
import { inProjectTree } from '../../tasks/lib/task-links';
import { TrackedTime } from '../../time/components/TrackedTime';
import { TravelTimes } from '../../geo/components/TravelTimes';
import { SavedCountdownsField } from '../../countdowns/components/SavedCountdownsField';
import { calendarPath } from '../../../app/pages';
import { useEventMenu } from '../hooks/use-event-menu';
import { eventTimerInput, onEventOccurrence } from '../lib/event-timer';

type FormValues = CalendarEventInput & Record<string, unknown>;

interface EventFormProps {
  context: TaskContext;
  /** Occurrence edited. */
  occurrence?: EventOccurrence;
  /** Fields of a new event (dates selected in the calendar…). */
  defaults?: Partial<CalendarEventInput>;
  onDone: () => void;
  /** Opens the copy of the event once saved (« Dupliquer »): its id and fields. Optional: no « Dupliquer ». */
  onDuplicated?: (id: string, fields: CalendarEventInput) => void;
  /**
   * Occurrences of a recurring event the changes of its panel apply to, chosen once when it opens; null:
   * the question was dismissed, the panel is read only (its comments can still be written). Optional. Default = 'ALL'
   * (a single event: all of it).
   */
  scope?: CalendarEventScope | null;
}

/** Days, hours and repetition of an event: saved together, once chosen or left (`EventRepetition`'s `onCommit`). */
const TIMING = ['allDay', 'startDate', 'startTime', 'endDate', 'endTime', 'weekdayHours', 'recurrence'] as const;

/**
 * Hours and last day of an event as saved (`eventHoursKept`: its « Horaires » kept to the weekdays of its rule; a line
 * become its first hours gives its last day).
 * @param {Parameters<typeof eventHoursKept>[0]} event Event.
 * @returns {Pick<CalendarEventInput, 'startTime' | 'endTime' | 'endDate' | 'weekdayHours'>} Fields.
 */
function keptTiming(event: Parameters<typeof eventHoursKept>[0]): Pick<CalendarEventInput, 'startTime' | 'endTime' | 'endDate' | 'weekdayHours'> {
  const { endDays, ...hours } = eventHoursKept(event);
  return { ...hours, endDate: addDays(event.startDate, endDays) };
}

/** Value of the form holding the exceptions restored, changed or deleted in the exceptions modal, saved with the repetition. */
const EXCEPTIONS_FIELD = 'pendingExceptions';

/**
 * Fields of an event saved on leaving them, in its panel: texts, travel times, its links and its place; its days,
 * hours and repetition once chosen (a number of its repetition once left).
 */
const ON_BLUR = ['label', 'description', 'links', 'location', 'locationLat', 'locationLon', 'travelBefore', 'travelAfter', ...TIMING] as const;

/** Event and occurrence the panel saves to: the series may be split (« celle-ci et les suivantes ») or moved by a save. */
interface SaveTarget {
  eventId: string;
  /** Occurrence in its series (null: a single event). */
  occurrenceDate: string | null;
  scope: CalendarEventScope;
  /** First day of its series (its rule is edited from there). */
  ruleStart: string;
  /** Rule of its series as saved, its rhythm alone (a cut reduces its number of occurrences from it). */
  rule: Recurrence | null;
}

/**
 * Calendar event, laid out as the task and routine panels (`DetailLayout`): its label and its « … » menu
 * (« Dupliquer », « Annuler » / « Rétablir », « Reporter », « Archiver » / « Restaurer », « Supprimer »,
 * its saved timers), its project, the mentions « Annulé », « Reporté », « Archivé » and « Enregistré »; on the left its
 * description, « Relations » (tasks, routines of its days) and the comments of the occurrence; on the right
 * « Classement » (calendar, categories), « Parties prenantes », « Dates et heures » (its repetition, whole day, period,
 * right in the panel, the warning outside working hours, the time tracked), « Lieu » (travel times, when to leave),
 * « Alarmes » and « Ressources » (links, documents, lists). Postponed: cancelled, and a new event linked to it takes the new date. A new event is
 * a form with « Créer l’évènement »; an existing one saves each field as soon as it changes (texts on leaving them,
 * its days, hours and repetition once chosen, a number of its repetition once left: `useFieldSave`), for the occurrences chosen when it opened (`scope`): one occurrence alone changes only its own
 * fields (label, description, place, links, days and hours, travel times, routines of its days), the others are those
 * of the series. Deleting still asks which occurrences. An archived event (or one of an archived calendar) opens read
 * only: it can be restored or deleted. Opened without a scope (the question dismissed), it is read only too, its
 * comments open.
 * @param {EventFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function EventForm({ context, occurrence, defaults, onDone, onDuplicated, scope = 'ALL' }: EventFormProps) {
  const categoryItems = useCategoryItems('EVENTS', { colorRequired: true });
  const { create, update, patch } = useCalendarEventMutations();
  // The panel does not follow the cache: the saved timers of the event as saved from it.
  const [savedCountdownIds, setSavedCountdownIds] = useState(occurrence?.savedCountdownIds ?? []);

  const { data: categories } = useCalendarCategories();
  const { data: documentOptions } = useDocumentOptions();
  const { data: calendarsData } = useCalendars();
  const calendars = calendarsData?.calendars ?? [];
  // Archived (its series), or in an archived calendar (its container): read only.
  const calendarArchived = occurrence ? archivedIds(calendars).has(occurrence.calendarId) : false;
  const archived = Boolean(occurrence?.archived) || calendarArchived;
  // No scope chosen when it opened: read only, nothing archived.
  const reading = scope === null;
  const readOnly = archived || reading;
  // Without a choice, the event goes into the first calendar not archived.
  const defaultCalendarId = unarchived(calendars)[0]?.id ?? null;
  // Questions are stacked over this form's panel: it must stay mounted to finish the save.
  const today = parisToday();
  // Edited with its series (« Toutes les occurrences », « Celle-ci et les suivantes »): an occurrence changed on its own
  // shows the fields of its series on its date.
  const initial: CalendarEventInput = occurrence
    ? scope === 'THIS'
      ? occurrenceInput(occurrence)
      : seriesInput(occurrence)
    : {
        label: '',
        description: '',
        location: '',
        locationLat: null,
        locationLon: null,
        links: [],
        allDay: false,
        startDate: today,
        startTime: '09:00',
        endDate: today,
        endTime: '10:00',
        recurrence: null,
        reminders: [{ before: 15, at: null }],
        travelBefore: 0,
        travelAfter: 0,
        projectId: null,
        calendarId: null,
        busy: true,
        contributorIds: [],
        relationIds: [],
        beneficiaryIds: [],
        beneficiaryRelationIds: [],
        categoryIds: [],
        taskIds: [],
        libraryDocumentIds: [],
        projectResourceIds: [],
        routineLinks: [],
        ...defaults,
      };
  const base = useAppForm<FormValues>({ initialValues: initial as FormValues, schema: calendarEventInputSchema });
  // Where the saves go: a split (« celle-ci et les suivantes ») makes a new series, then edited as a whole; a series
  // moved whole moves its occurrence; one occurrence alone stays itself.
  const [target, setTarget] = useState<SaveTarget>(() => ({
    eventId: occurrence?.eventId ?? '',
    occurrenceDate: occurrence?.occurrenceDate ?? null,
    scope: occurrence?.occurrenceDate != null ? (scope ?? 'ALL') : 'ALL',
    ruleStart: occurrence?.seriesStartDate ?? occurrence?.startDate ?? '',
    rule: storedRecurrence(occurrence?.recurrence),
  }));
  // The saves run one after the other: each reads where the previous one left the event.
  const saveTarget = useRef(target);
  const { form, saving, commit, fieldProps } = useFieldSave(base, {
    save: occurrence
      ? // eslint-disable-next-line no-restricted-syntax -- a one-off event sends the fields changed only; a repetition given, or a series, is saved whole for its scope (read from the values as saved).
        async (changes, previous) => {
          const now = saveTarget.current;
          // A one-off event staying one: the fields changed only. A repetition given, or a series, is saved whole for its
          // scope.
          if (now.occurrenceDate === null && !('recurrence' in changes) && !(EXCEPTIONS_FIELD in changes)) {
            // Its hours by weekday are those of a weekly series: none on a one-off event.
            await patch.mutateAsync({ id: now.eventId, input: Object.fromEntries(Object.entries(changes).filter(([key]) => key !== 'weekdayHours')) as CalendarEventPatch });
            // Its first day moved: a repetition given later starts from it.
            if (changes.startDate) {
              saveTarget.current = { ...now, ruleStart: changes.startDate };
              setTarget(saveTarget.current);
            }
            return;
          }
          // Exceptions restored or changed in the modal: a value of the form committed with the repetition (taken when
          // committed, never sent with another save), all or nothing; not a field of the event.
          const { [EXCEPTIONS_FIELD]: given, ...input } = { ...previous, ...changes };
          const exceptions = EXCEPTIONS_FIELD in changes ? (given as EventExceptionsChange | null) : null;
          const rule = input.recurrence as Recurrence | null | undefined;
          // The exceptions of the series as they are before the save (its table): the API moves or cuts its rule read
          // with them.
          const rows = now.scope !== 'THIS' && rule && now.rule ? await fetchEventExceptions(now.eventId) : [];
          const { id: eventId, movedRule } = await update.mutateAsync({ id: now.eventId, input, scope: now.scope, occurrenceDate: now.occurrenceDate, ...(exceptions && { exceptions }) });
          if (now.scope === 'THIS') return;
          const split = now.scope === 'FOLLOWING' && eventId !== now.eventId;
          // A series moved keeps its days of the week, of the month or of the year (as the API moves its rule); on the
          // last day of the month, it takes the new rule chosen.
          const shift = daysBetween(now.occurrenceDate ?? input.startDate, input.startDate);
          const read = (stored: Recurrence) => withTableExceptions(stored, rows, exceptions);
          // The new rule chosen on the last day of the month (its rhythm) read with them too, moved as much.
          const chosen = movedRule && now.rule ? withExceptions(movedRule, ruleExceptions(shiftedDates(read(now.rule), shift))) : movedRule;
          // The series the API saved the occurrence in: moved with the series (its weekdays changing week apart from
          // the others make series of their own), and, after a cut, its number of occurrences reduced by those before
          // it; the next saves start from it (its rhythm: its exceptions stay in its table).
          const series = rule
            ? split && now.rule && now.occurrenceDate
              ? cutSeries(read(rule), read(now.rule), now.ruleStart, now.occurrenceDate, shift, chosen)
              : shiftedSeries(read(rule), now.ruleStart, shift, chosen, input.startDate)
            : null;
          const saved = series && seriesOn(series, input.startDate);
          const savedRule = saved && withoutExceptions(saved.rule);
          if (savedRule && rule && JSON.stringify(ruleApart(savedRule).recurrence) !== JSON.stringify(ruleApart(rule).recurrence)) form.setFieldValue('recurrence', savedRule);
          // Its other hours by weekday turned with its rule, kept to its weekdays (as the API saved them).
          const hours = keptTiming({ ...input, recurrence: savedRule ?? null, weekdayHours: shiftedWeekdayHours(input.weekdayHours, shift) });
          if (JSON.stringify(hours.weekdayHours) !== JSON.stringify(input.weekdayHours ?? []) || hours.startTime !== input.startTime || hours.endTime !== input.endTime || hours.endDate !== input.endDate) form.setValues(hours);
          saveTarget.current = {
            eventId,
            occurrenceDate: input.recurrence ? input.startDate : null,
            scope: 'ALL',
            ruleStart: saved?.start ?? input.startDate,
            rule: savedRule ?? null,
          };
          setTarget(saveTarget.current);
        }
      : null,
    schema: calendarEventInputSchema,
    onBlur: ON_BLUR,
    readOnly,
  });
  const values = form.values;

  // Put in the form (and saved, field by field) once chosen, cleared or left.
  const place = useFormLocation(values, (change) => form.setValues(change), commit);
  // One occurrence edited alone: the fields of the series stay as they are (the API keeps them).
  const seriesFields = target.scope === 'THIS' && target.occurrenceDate !== null;
  // Its hours on the day shown: its own for one occurrence alone; else those of the line of its weekday (« Horaires »),
  // else its first ones.
  const dayHours = seriesFields ? { startTime: values.startTime ?? null, endTime: values.endTime ?? null, endDays: null } : eventHoursOn(values, values.startDate);
  // Its last day that day (a night of a line: the next one).
  const dayEnd = dayHours.endDays === null ? values.endDate : addDays(values.startDate, dayHours.endDays);
  const { perso } = useActiveWorkspace();
  // Routines due on the days of the event (an occurrence each, as the agenda shows them: one moved there and kept apart
  // too, told by the day it comes from), with someone in common with it; those chosen stay.
  const { data: routinesData } = useRoutinesData();
  const { data: routineDays } = useRoutineOccurrences(values.startDate && values.endDate ? { from: values.startDate, to: values.endDate } : null);
  const routineById = mapById(routinesData?.routines ?? []);
  const multiDay = values.startDate !== values.endDate;
  const chosenLinks = new Set((values.routineLinks ?? []).map(routineLinkKey));
  const shownDays = new Map((routineDays ?? []).map((item) => [routineLinkKey(item), item.dueDate]));
  // Its day by its rule (or the day it was moved to): another than the one that identifies it once moved.
  const ruleDays = new Map((routineDays ?? []).map((item) => [routineLinkKey(item), item.ruleDueDate]));
  // An occurrence due before the event (the end of a night) only while its window still runs at the event's start.
  const eventStart = values.startDate ? parisInstant(values.startDate, !values.allDay && dayHours.startTime ? dayHours.startTime : '00:00') : null;
  const overlaps = (item: { dueDate: string; lateFrom: string }) => !values.startDate || item.dueDate >= values.startDate || (eventStart !== null && new Date(item.lateFrom) > eventStart);
  const routineOptions = [
    ...new Map([...unarchived(routineDays ?? []).filter((item) => !item.cancelled && overlaps(item)).map((item) => ({ routineId: item.routineId, date: item.date })), ...(values.routineLinks ?? [])].map((link) => [routineLinkKey(link), link])).values(),
  ].flatMap((link) => {
    const routine = routineById.get(link.routineId);
    const key = routineLinkKey(link);
    if (!routine || (!chosenLinks.has(key) && (routine.archived || !sharePeople(routine.assigneeIds, values.contributorIds)))) return [];
    const shown = shownDays.get(key) ?? link.date;
    const details = [...(multiDay ? [fmt.weekday(shown)] : []), ...((ruleDays.get(key) ?? shown) !== link.date ? [`déplacée du ${fmt.weekday(link.date)}`] : [])];
    return [{ value: key, label: details.length ? `${routine.label} (${details.join(', ')})` : routine.label }];
  });
  const recurring = target.occurrenceDate !== null;

  /**
   * Puts the event in another project: its documents of projects out of the new project tree are removed (told).
   * @param {string | null} projectId New project.
   * @returns {void}
   */
  const changeProject = (projectId: string | null) => {
    const linked = values.projectResourceIds ?? [];
    const kept = resourcesInTree(linked, documentOptions ?? [], inProjectTree(context, projectId));
    form.setValues({ projectId, projectResourceIds: kept });
    const removed = linked.length - kept.length;
    if (removed > 0) notifySuccess(`${countOf(removed, 'document')} de projet ${plural(removed, 'retiré')} : hors de l’arborescence du nouveau projet.`);
  };

  // A rule is edited from the start of its series (for the whole series or the following occurrences).
  const ruleStart = recurring ? target.ruleStart : values.startDate;

  // A new event only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((values) => {
    // Its occurrences deleted in the exceptions modal: kept apart from its rule, with its creation.
    const { [EXCEPTIONS_FIELD]: given, ...input } = values;
    create.mutate({ input, written: (given as EventExceptionsChange | null | undefined)?.written ?? [] }, formCallbacks(form, 'Évènement créé.', onDone));
  });

  // The timer of « Temps passé »: its project and its linked tasks, on this occurrence.
  const timer = eventTimerInput(context, values, target);
  // When to leave and when back, an event with hours (told once an outward travel is given).
  const leave =
    !values.allDay && dayHours.startTime
      ? `Partir à ${shiftTime(dayHours.startTime, -(values.travelBefore ?? 0)).replace(':', ' h ')}${(values.travelAfter ?? 0) > 0 && dayHours.endTime ? ` · retour vers ${shiftTime(dayHours.endTime, values.travelAfter ?? 0).replace(':', ' h ')}` : ''}`
      : null;

  /**
   * Fields of the series, read only while one occurrence is edited alone (laid out as the others).
   * @param {ReactNode} children Fields.
   * @returns {JSX.Element} Fieldset.
   */
  const series = (children: ReactNode) => (
    <Fieldset variant="unstyled" disabled={seriesFields} display="contents">
      {children}
    </Fieldset>
  );

  // Its « … » menu: « Dupliquer », « Annuler » / « Rétablir », « Reporter », « Archiver » / « Restaurer »
  // (the whole series), « Supprimer », then « Lancer » its saved timers; archived: restored or deleted only.
  const menu = useEventMenu(occurrence, { fields: values, target, readOnly, savedCountdownIds, onDuplicated, onDone });

  // « Ressources » counted from the query its lists section runs (the same one: loaded once).
  const listOwner = occurrence && !readOnly ? { eventId: target.eventId } : null;
  const { data: listLinks } = useListLinks(listOwner);
  // What each folded group shows after its title.
  const summaries = {
    ranking: [...summaryLabels(calendars, [values.calendarId ?? defaultCalendarId]), ...summaryLabels(categories ?? [], values.categoryIds)],
    people: values.contributorIds.length + (values.relationIds?.length ?? 0) + (values.beneficiaryIds?.length ?? 0) + (values.beneficiaryRelationIds?.length ?? 0),
    dates: [
      values.startDate && `${fmt.day(values.startDate)}${!values.allDay && dayHours.startTime ? ` ${dayHours.startTime}` : ''}`,
      values.recurrence ? 'Répété' : null,
      occurrence && occurrence.trackedSeconds > 0 && formatDuration(occurrence.trackedSeconds),
    ],
    place: [values.location],
    resources: (values.links?.length ?? 0) + (values.libraryDocumentIds?.length ?? 0) + (values.projectResourceIds?.length ?? 0) + (listOwner ? (listLinks?.length ?? 0) : 0),
    alarms: alarmSummary(readReminders(values.reminders), 'event', savedCountdownIds.length),
  };
  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        readOnly={readOnly}
        title={form.getInputProps('label')}
        focusTitle={!occurrence}
        // No scope chosen when it opened: no action.
        menu={occurrence && !reading && <ActionsMenu about="l’évènement" items={menu} variant="light" size="input-xs" />}
        project={series(
          <ProjectSelect
            context={context}
            label="Projet"
            clearable
            placeholder="Aucun"
            // The contributors stay: on saving, they are attached to the new project.
            {...form.getInputProps('projectId')}
            onChange={changeProject}
          />,
        )}
        mentions={
          <>
            {occurrence?.calledOff && <CancelledBadge reason={occurrence.reason} />}
            {occurrence && occurrence.postponedTo.length > 0 && (
              <PostponedBadge />
            )}
            {archived && <ArchivedBadge />}
          </>
        }
        notes={
          <>
            {reading && !archived && (
              <Text size="sm" c="dimmed">
                Lecture seule : aucune portée n’a été choisie à l’ouverture. Fermez le panneau et rouvrez-le pour modifier l’évènement.
              </Text>
            )}
            {archived && (
              <Text size="sm" c="dimmed">
                {calendarArchived ? 'Calendrier archivé : restaurez-le pour modifier l’évènement.' : 'Restaurez-le pour le modifier.'}
              </Text>
            )}
            {occurrence?.calledOff && (
              <Text size="sm" c="dimmed">
                Il reste dans l’agenda, barré.
              </Text>
            )}
            {/* Each postponement on its own line. */}
            {occurrence?.calledOff &&
              occurrence.postponedTo.map((next) => (
                <Text key={next.eventId} size="sm" c="dimmed">
                  Reporté au{' '}
                  <Anchor component={Link} to={calendarPath(next.startDate)} onClick={onDone}>
                    {fmt.dayLong(next.startDate)}
                    {next.startTime && ` à ${next.startTime}`}
                  </Anchor>
                  .
                </Text>
              ))}
            {occurrence?.postponedFrom && (
              <Text size="sm" c="dimmed">
                Report de l’évènement « {occurrence.postponedFrom.label} »
                {occurrence.postponedFrom.date && (
                  <>
                    {' '}
                    du{' '}
                    <Anchor component={Link} to={calendarPath(occurrence.postponedFrom.date)} onClick={onDone}>
                      {fmt.dayLong(occurrence.postponedFrom.date)}
                    </Anchor>
                  </>
                )}
                .
              </Text>
            )}
            {seriesFields && (
              <Text size="xs" c="dimmed">
                Cette occurrence seulement : sa répétition, son calendrier, son projet, ses personnes, « Occupé(e) », ses catégories, ses tâches, ses documents et ses rappels sont ceux de la série.
              </Text>
            )}
            {recurring && !seriesFields && (
              <Text size="xs" c="dimmed">
                Projet, assignés, « Occupé(e) », catégories, tâches, documents et rappels s’appliquent à toute la série.
              </Text>
            )}
          </>
        }
        saving={occurrence && !readOnly ? saving : undefined}
        main={
          <>
            <FormDescription field={fieldProps('description')} commit={() => commit(['description'])} targets={context.targetsFor(values.projectId ?? null)} suggestions={context.suggestionsFor(values.projectId ?? null)} readOnly={readOnly} />
            <PanelGroup
              title={PANEL_GROUPS.relations}
              collapsible
              summary={(values.taskIds?.length ?? 0) + (values.routineLinks?.length ?? 0)}
              invalid={hasFieldError(form.errors, ['taskIds', 'routineLinks'])}
            >
              {series(
                <BatchMultiSelect
                  label="Tâches"
                  placeholder={values.taskIds?.length ? undefined : 'Aucune'}
                  description={
                    [values.projectId ? 'Tâches du projet, de ses sous-projets ou sans projet' : null, values.contributorIds.length ? 'avec un contributeur de l’évènement (ou sans assigné)' : null]
                      .filter(Boolean)
                      .join(', ') || undefined
                  }
                  // Those a time on its project can take (the project, its sub-projects, tasks without project: as its timer), with
                  // someone in common with the event (or nobody on either side); those chosen stay.
                  {...treeSelectProps(
                    timeTaskOptions(
                      context,
                      (values.projectId ? timeTasks(context, values.projectId, values.taskIds ?? []) : unarchived(context.tasks, values.taskIds)).filter(
                        (task) => values.taskIds?.includes(task.id) || sharePeople(task.assigneeIds, values.contributorIds),
                      ),
                    ),
                  )}
                  searchable
                  clearable
                  limit={100}
                  nothingFoundMessage="Aucune tâche"
                  value={values.taskIds ?? []}
                  onChange={(taskIds) => form.setFieldValue('taskIds', taskIds)}
                  error={form.errors.taskIds as string | undefined}
                />,
              )}
              <BatchMultiSelect
                label="Routines"
                placeholder={(values.routineLinks ?? []).length ? undefined : 'Aucune'}
                description="Routines de ces jours faites pendant l’évènement (ce jour-là seulement), avec un contributeur de l’évènement."
                data={routineOptions}
                searchable
                clearable
                nothingFoundMessage="Aucune routine ces jours-là"
                value={(values.routineLinks ?? []).map(routineLinkKey)}
                onChange={(keys) => form.setFieldValue('routineLinks', keys.map(routineLinkOf))}
                error={form.errors.routineLinks as string | undefined}
              />
            </PanelGroup>
          </>
        }
        comments={
          occurrence && (
            <PanelGroup title={target.occurrenceDate ? `${PANEL_GROUPS.comments} du ${fmt.day(target.occurrenceDate)}` : PANEL_GROUPS.comments}>
              <Comments target="EVENT" id={target.eventId} occurrenceDate={target.occurrenceDate} projectId={values.projectId ?? null} title={null} readOnly={archived} />
            </PanelGroup>
          )
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.ranking} collapsible summary={summaries.ranking} invalid={hasFieldError(form.errors, ['calendarId', 'categoryIds'])}>
              {series(
                <>
                  <Select
                    label="Calendrier"
                    description={recurring ? 'Pour toute la série.' : undefined}
                    // Without a choice, the event goes into the first calendar not archived.
                    {...itemSelectProps(calendars, values.calendarId ?? defaultCalendarId, undefined, values.calendarId ?? occurrence?.calendarId)}
                    value={values.calendarId ?? defaultCalendarId}
                    onChange={(calendarId) => form.setFieldValue('calendarId', calendarId)}
                    allowDeselect={false}
                  />
                  <BatchMultiSelect
                    onCreate={itemCreator('Nouvelle catégorie d’agenda', categoryItems, { tree: unarchived(categories ?? []) })}
                    label="Catégories"
                    placeholder={values.categoryIds.length ? undefined : 'Aucune'}
                    // Archived categories are no longer offered, but those of the event stay.
                    {...treeSelectProps(categoryOptions(categories ?? [], undefined, unarchivedOffered(categories ?? [], values.categoryIds)))}
                    searchable
                    clearable
                    nothingFoundMessage="Créez des catégories dans Agenda › Paramètres"
                    {...form.getInputProps('categoryIds')}
                  />
                </>,
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.people} collapsible defaultExpanded={false} summary={summaries.people} invalid={hasFieldError(form.errors, ['contributorIds', 'relationIds', 'beneficiaryIds', 'beneficiaryRelationIds'])}>
              {series(
                <>
                  <BeneficiariesSelect
                    label="Assignés"
                    description={`Contributeurs${values.projectId ? ' du projet' : ''} ou ${relationNoun(perso, true).toLowerCase()} (personnes hors ${teamWords(perso).of}).`}
                    placeholder="Personne"
                    contributors={context.assignableFor([values.projectId ?? null], values.contributorIds)}
                    value={{ beneficiaryIds: values.contributorIds, beneficiaryRelationIds: values.relationIds ?? [] }}
                    onChange={({ beneficiaryIds, beneficiaryRelationIds }) => form.setValues({ contributorIds: beneficiaryIds, relationIds: beneficiaryRelationIds })}
                  />
                  <Switch
                    label="Occupé(e)"
                    description={values.busy === false ? 'Ses assignés restent libres : tâches et routines faisables pendant l’évènement (une livraison à attendre chez soi).' : 'Ses assignés ne font rien d’autre pendant l’évènement.'}
                    {...form.getInputProps('busy', { type: 'checkbox' })}
                  />
                  <BeneficiariesSelect
                    description="Pour qui est l’évènement (l’anniversaire de votre fils) : ni forcément présents, ni contributeurs."
                    value={{ beneficiaryIds: values.beneficiaryIds ?? [], beneficiaryRelationIds: values.beneficiaryRelationIds ?? [] }}
                    onChange={(beneficiaries) => form.setValues({ ...beneficiaries })}
                  />
                </>,
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.dates} collapsible defaultExpanded={false} summary={summaries.dates} invalid={hasFieldError(form.errors, ['startDate', 'endDate', 'startTime', 'endTime', 'weekdayHours', 'recurrence', 'allDay'])}>
              <EventRepetition
                eventId={occurrence ? target.eventId : null}
                ruleStart={ruleStart}
                ruleLocked={seriesFields}
                error={(form.errors.startDate ?? form.errors.endDate ?? form.errors.startTime ?? form.errors.endTime ?? form.errors.recurrence) as string | undefined}
                hoursError={(index) => {
                  const errors = nestedErrors(form.errors, `weekdayHours.${index}`);
                  return errors.weekdays ?? errors.endTime ?? errors.startTime;
                }}
                value={{
                  allDay: values.allDay,
                  startDate: values.startDate,
                  startTime: values.startTime ?? null,
                  endDate: values.endDate,
                  endTime: values.endTime ?? null,
                  weekdayHours: values.weekdayHours ?? [],
                  recurrence: (values.recurrence as Recurrence | null | undefined) ?? null,
                }}
                // One occurrence alone keeps the rule of its series.
                // Its routine links move with it.
                onChange={(timing) =>
                  form.setValues({ ...timing, routineLinks: withDays(values, timing.startDate, timing.endDate).routineLinks, ...(seriesFields && { recurrence: values.recurrence }) })
                }
                onExceptions={(change) => form.setValues({ [EXCEPTIONS_FIELD]: change })}
                // A new event: its exceptions written, created with it.
                pending={occurrence ? undefined : ((values[EXCEPTIONS_FIELD] as EventExceptionsChange | null | undefined)?.written ?? undefined)}
                onCommit={(always) => {
                  // Its other hours by weekday kept to the weekdays of its rule once a field is left or a choice made (never
                  // while typing); one occurrence alone sends those of its series as they are.
                  if (!seriesFields) form.setValues(keptTiming(form.getValues()));
                  commit(always ? [...TIMING, EXCEPTIONS_FIELD] : TIMING, { always });
                }}
              />
              <AvailabilityHint allDay={values.allDay} startDate={values.startDate} startTime={dayHours.startTime} endDate={dayEnd} endTime={dayHours.endTime} />
              {occurrence && (
                <TrackedTime
                  seconds={occurrence.trackedSeconds}
                  on={onEventOccurrence(target)}
                  start={timer}
                  disabled={readOnly}
                />
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.place} collapsible defaultExpanded={false} summary={summaries.place} invalid={hasFieldError(form.errors, ['location', 'locationLat', 'locationLon', 'travelBefore', 'travelAfter'])}>
              <EventLocation value={place.value} error={form.errors.location} onChange={place.onChange} onBlur={place.leave} />
              {!values.allDay && (
                <TravelTimes
                  value={{ travelBefore: values.travelBefore ?? 0, travelAfter: values.travelAfter ?? 0 }}
                  hints={['Avant le début', 'Après la fin']}
                  point={addressOf(values).point}
                  onChange={(changes) => form.setValues(changes)}
                  onCommit={commit}
                  errors={{ travelBefore: form.errors.travelBefore, travelAfter: form.errors.travelAfter }}
                  leave={leave}
                />
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.alarms} collapsible defaultExpanded={false} summary={summaries.alarms} invalid={hasFieldError(form.errors, ['reminders'])}>
              {series(
                <EventRemindersField allDay={values.allDay} value={values.reminders} onChange={(reminders) => form.setFieldValue('reminders', reminders)} />,
              )}
              {occurrence && (
                <SavedCountdownsField
                  target="EVENT"
                  id={target.eventId}
                  value={savedCountdownIds}
                  invalidate={[calendarQueryKey]}
                  readOnly={readOnly}
                  description={recurring ? 'Minuteurs enregistrés lancés depuis son menu « … » ; pour toute la série.' : undefined}
                  onSaved={setSavedCountdownIds}
                />
              )}
            </PanelGroup>
            <PanelGroup title={PANEL_GROUPS.resources} collapsible defaultExpanded={false} summary={summaries.resources} invalid={hasFieldError(form.errors, ['links', 'libraryDocumentIds', 'projectResourceIds'])}>
              <LinksField form={form} onRemoved={() => commit(['links'])} />
              {series(
                <DocumentsField
                  value={{ libraryDocumentIds: values.libraryDocumentIds ?? [], projectResourceIds: values.projectResourceIds ?? [] }}
                  projectId={values.projectId ?? null}
                  inTree={inProjectTree(context, values.projectId ?? null)}
                  readOnly={readOnly || seriesFields}
                  error={form.errors.libraryDocumentIds ?? form.errors.projectResourceIds}
                  onChange={(documents) => form.setValues({ ...documents })}
                />,
              )}
              {occurrence && !readOnly && <ListsSection owner={{ eventId: target.eventId }} occurrenceDate={target.occurrenceDate ?? values.startDate} label={values.label || 'l’évènement'} />}
            </PanelGroup>
          </>
        }
        footer={!occurrence && <FormActions onCancel={onDone} submitLabel="Créer l’évènement" loading={create.isPending} />}
      />
    </form>
  );
}
