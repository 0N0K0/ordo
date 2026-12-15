import { TextInput } from '@mantine/core';
import { DateTimeField } from '../../../components/inputs/DateTimeField';
import { formDateTime } from '../../../components/inputs/date-fields';
import { durationText, parseDuration, timeEntryFormSchema, type TimeEntryFormValues } from '@ordo/shared';
import { parisInstant, parisParts, parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { formCallbacks } from '../../../components/feedback/form-feedback';

import { ProjectSelect } from '../../tasks/components/task-ui';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { timeQueryKey, useTimeMutations, type TimeEntry, type TimeEntryValues } from '../api';
import { useCachedItem } from '../../../api/mutation';
import { TimeSubjectsFields } from './TimeSubjectsFields';
import { entryEventKeys, parseEventKeys } from '../lib/time-events';
import { FormDescription } from '../../../components/markdown/DescriptionSection';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import * as fmt from '../../../lib/format';
import { Comments } from '../../comments/components/Comments';
import { FormActions } from '../../../components/dialogs/FormActions';

interface TimeEntryFormProps {
  context: TaskContext;
  /** Entry to edit (finished entries only). */
  entry?: TimeEntry;
  /** Project of a new entry. */
  defaultProjectId?: string;
  onDone: () => void;
}

/**
 * Input of the API from the values of the form (day and time in Paris).
 * @param {TimeEntryFormValues} values Values.
 * @returns {TimeEntryValues} Input.
 */
const entryInput = (values: TimeEntryFormValues): TimeEntryValues => ({
  projectId: values.projectId || null,
  routineIds: values.routineIds,
  taskIds: values.taskIds,
  description: values.description,
  startedAt: parisInstant(values.date, values.start).toISOString(),
  duration: parseDuration(values.duration)!,
  events: parseEventKeys(values.events),
});

/**
 * Input of the API for the fields of the form that changed only: the duration and the start of a time stay exact
 * (to the second) while they are not touched.
 * @param {Partial<TimeEntryFormValues>} changes Fields changed.
 * @param {TimeEntryFormValues} previous All the values before the change.
 * @returns {Partial<TimeEntryValues>} Input.
 */
const changedInput = (changes: Partial<TimeEntryFormValues>, previous: TimeEntryFormValues): Partial<TimeEntryValues> => {
  // The duration is read only when it changed (an untouched one may be out of what can be typed).
  const all = entryInput({ ...previous, ...changes });
  const fields: (keyof TimeEntryValues)[] = [
    ...('projectId' in changes ? (['projectId'] as const) : []),
    ...('routineIds' in changes ? (['routineIds'] as const) : []),
    ...('taskIds' in changes ? (['taskIds'] as const) : []),
    ...('description' in changes ? (['description'] as const) : []),
    ...('events' in changes ? (['events'] as const) : []),
    ...('date' in changes || 'start' in changes ? (['startedAt'] as const) : []),
    ...('duration' in changes ? (['duration'] as const) : []),
  ];
  return Object.fromEntries(fields.map((field) => [field, all[field]]));
};

/**
 * Day of a time from the day typed (a Paris day, as the API reads it: the events of that day are offered); today while
 * the day is not typed.
 * @param {string} date Day typed (YYYY-MM-DD).
 * @returns {string} Day in Paris.
 */
const entryDay = (date: string): string => date || parisToday();

/**
 * Values of the form of an existing time (its day and start time in Paris, its duration as « h:mm »).
 * @param {TimeEntry} entry Time.
 * @returns {TimeEntryFormValues} Values.
 */
const timeEntryFormValues = (entry: TimeEntry): TimeEntryFormValues => {
  const { date, time } = parisParts(entry.startedAt);
  // A chrono of a few seconds (or none) shows « 0:00 ».
  const minutes = Math.round((entry.duration ?? 0) / 60);
  return {
    projectId: entry.projectId ?? '',
    routineIds: entry.routines.map((routine) => routine.id),
    taskIds: entry.taskIds,
    events: entryEventKeys(entry),
    description: entry.description ?? '',
    date,
    start: time,
    duration: durationText(minutes),
  };
};

/**
 * Values of the form of a new time: the hour that just ended (start an hour ago in Paris, to the minute, for 1:00), so
 * « Ajouter » with them is accepted (a time is over by now).
 * @param {string} [projectId] Project of the new time. Optional.
 * @returns {TimeEntryFormValues} Values.
 */
const newEntryFormValues = (projectId?: string): TimeEntryFormValues => {
  const hourAgo = Date.now() - 3_600_000;
  let { date, time } = parisParts(new Date(hourAgo));
  // In the hour repeated in autumn, that time read back is the later one: an hour earlier, it still ends by now.
  if (parisInstant(date, time).getTime() > hourAgo) ({ date, time } = parisParts(new Date(hourAgo - 3_600_000)));
  return { projectId: projectId ?? '', routineIds: [], taskIds: [], events: [], description: '', date, start: time, duration: '1:00' };
};

/** Fields of a time saved on leaving them, in its panel. */
const ON_BLUR = ['duration', 'description'] as const;

/**
 * Time added by hand, or edited: project, day, start time, duration, routines, tasks, the calendar events it was spent
 * on (several of each) and description; at least a project, a task, a routine or an event.
 * A new time is a form with « Ajouter »; an existing one, its panel, saves each field as soon as it changes (the
 * duration and the description on leaving them, `useFieldSave`). Laid out by `DetailLayout`: named from its duration and
 * day in the header, its project under it; its start, duration and description in the main column, then its
 * comments; the group « Relations » (routines, tasks, events) on the side.
 * @param {TimeEntryFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function TimeEntryForm({ context, entry, defaultProjectId, onDone }: TimeEntryFormProps) {
  const { create, update } = useTimeMutations();
  const base = useAppForm<TimeEntryFormValues>({
    initialValues: entry ? timeEntryFormValues(entry) : newEntryFormValues(defaultProjectId),
    schema: timeEntryFormSchema,
  });
  // The time of the cache followed (changed in a cell, another tab), whatever list holds it.
  const current = useCachedItem(
    timeQueryKey,
    (entries: TimeEntry[] | TimeEntry | null) => (Array.isArray(entries) ? entries : []),
    (item: TimeEntry) => item.id === entry?.id,
  );
  const { form, saving, fieldProps, commit } = useFieldSave(base, {
    // eslint-disable-next-line no-restricted-syntax -- the fields changed only (`changedInput`); its day and start time are one field of the API (its start), read from both.
    save: entry ? (changes, previous) => update.mutateAsync({ id: entry.id, input: changedInput(changes, previous) }) : null,
    schema: timeEntryFormSchema,
    saved: entry && timeEntryFormValues(current ?? entry),
    onBlur: ON_BLUR,
  });

  // A new time only: an existing one is saved field by field (Enter saves the text typed).
  const handleSubmit = form.onSubmit((values) => create.mutate(entryInput(values), formCallbacks(form, 'Temps ajouté.', onDone)));

  const values = form.values;
  return (
    <form onSubmit={handleSubmit} noValidate>
      <DetailLayout
        // Named from its fields: its duration and its day.
        title={values.duration && values.date ? `${values.duration} le ${fmt.day(values.date)}` : 'Temps'}
        saving={entry ? saving : undefined}
        project={
          <ProjectSelect
            context={context}
            label="Projet"
            description="Facultatif avec une tâche, une routine ou un évènement."
            clearable
            data-autofocus={entry ? undefined : true}
            {...form.getInputProps('projectId')}
            // Tasks and routines go with the project tree (the API's rule): emptied with it, saved together.
            onChange={(projectId) => form.setValues({ projectId: projectId ?? '', taskIds: [], routineIds: [] })}
          />
        }
        main={
          <>
            <DateTimeField label="Début" required maxDate={parisToday()} {...formDateTime(form, 'date', 'start')} />
            <TextInput label="Durée" required placeholder="1:30" description="1:30, 1h30, 90 ou 1,5h" {...form.getInputProps('duration')} />
            <FormDescription
              field={fieldProps('description')}
              commit={() => commit(['description'])}
              targets={context.targetsFor(values.projectId || null)}
              suggestions={context.suggestionsFor(values.projectId || null)}
              placeholder="Ce que vous avez fait…"
            />
          </>
        }
        comments={
          entry && (
            <PanelGroup title={PANEL_GROUPS.comments}>
              <Comments target="TIME_ENTRY" id={entry.id} projectId={entry.projectId ?? null} title={null} />
            </PanelGroup>
          )
        }
        side={
          <PanelGroup title={PANEL_GROUPS.relations}>
            <TimeSubjectsFields
              context={context}
              projectId={values.projectId || null}
              day={entryDay(values.date)}
              entry={entry}
              value={{ routineIds: values.routineIds, taskIds: values.taskIds, events: values.events }}
              onChange={(change) => form.setValues(change)}
              errors={{ routineIds: form.errors.routineIds, taskIds: form.errors.taskIds, events: form.errors.events }}
            />
          </PanelGroup>
        }
        footer={!entry && <FormActions onCancel={onDone} submitLabel="Ajouter" loading={create.isPending} />}
      />
    </form>
  );
}
