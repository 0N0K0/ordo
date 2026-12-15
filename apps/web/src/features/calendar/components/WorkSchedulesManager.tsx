import { itemSelectProps, listSelectProps } from '../../../components/items/item-look';
import { countOf } from '../../../lib/text';
import { ActionButton } from '../../../components/actions/ActionButton';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Group, Stack, Text, Tooltip } from '@mantine/core';
import { StackedLines } from '../../../components/data-table/cells/StackedValues';
import { DEFAULT_SCHEDULE_KIND_LABEL, firstIssue, readReminders, readScheduleCases, readScheduleExceptions, type ReminderFields, type ScheduleCase, type ScheduleException, wholeDaysCase, workScheduleSchema } from '@ordo/shared';
import { CalendarStarIcon, ClockIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { RemindersSelect } from '../../../components/inputs/RemindersSelect';
import { useQueryClient } from '@tanstack/react-query';
import { cachedItem } from '../../../api/mutation';
import type { WorkSchedulesQuery } from '../../../graphql/graphql';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableDate, EditableSelect, EditableText } from '../../../components/data-table/cells/EditableCells';
import { conditionFilter, useDataView } from '../../../components/data-table/views/use-data-view';
import { useEffect, useRef } from 'react';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useFieldSave } from '../../../hooks/use-field-save';
import { notifyError, ON_ERROR } from '../../../components/feedback/notify';

import { openFormPanel } from '../../../components/panels/panels';
import { SectionHeader } from '../../../components/page/SectionHeader';
import { useActiveWorkspace } from '../../workspaces/api';
import { useDeleteSchedules } from '../hooks/use-delete-schedules';
import { calendarQueryKey, useDefaultScheduleKind, useScheduleTypes, useSlotSourceArchiving, useWorkScheduleMutations, useWorkSchedules, type WorkSchedule, type WorkSchedulePatch } from '../api';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { ScheduleRepetition } from './ScheduleRepetition';
import { describeScheduleCase, EPHEMERIDES_TITLE, newScheduleCase, scheduleExceptionText, schedulesAndEphemeridesTitle, schedulesTitle } from '../lib/schedule-text';
import { EPHEMERIS_COLOR } from '../lib/calendar-events';
import { useScheduleConversion } from '../hooks/use-schedule-conversion';
import { Comments } from '../../comments/components/Comments';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { archiveRowsAction, duplicateRowsAction, rowMenuEntry, type DuplicateOptions } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { useScheduleTypeItems } from '../hooks/use-settings-items';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { FormActions } from '../../../components/dialogs/FormActions';
import { followBounds } from '../../../components/inputs/date-range';
import { UnavailableSwitch } from './UnavailableSwitch';
import { NO_KIND, NO_KIND_LABEL, scheduleRows, useScheduleColumns, type ScheduleRow } from '../hooks/use-schedule-columns';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { openScheduleForm } from './open-schedules';

interface ScheduleValues extends Record<string, unknown> {
  label: string;
  startDate: string;
  endDate: string | null;
  cases: ScheduleCase[];
  exceptions: ScheduleException[];
  typeId: string | null;
  ephemeris: boolean;
  /** Without kind: « Indisponible » (with one: that of its kind). */
  unavailable: boolean;
  /** Reminders of an éphéméride; a créneau has none (those kept from an éphéméride stay). */
  reminders: ReminderFields[];
}

/**
 * Input of a schedule as it is saved (its hours and exceptions kept): the values of its form, the base of a change in
 * its cells or of a copy.
 * @param {WorkSchedule} schedule Schedule.
 * @returns {ScheduleValues} Input.
 */
const scheduleInputOf = (schedule: WorkSchedule): ScheduleValues => ({
  label: schedule.label,
  startDate: schedule.startDate,
  endDate: schedule.endDate || null,
  cases: readScheduleCases(schedule.cases, schedule.startDate),
  exceptions: readScheduleExceptions(schedule.exceptions),
  typeId: schedule.typeId ?? null,
  ephemeris: schedule.ephemeris,
  unavailable: schedule.unavailable,
  reminders: readReminders(schedule.reminders),
});

/**
 * Words of the schedules of a nature: créneaux, or éphémérides.
 * @param {boolean} ephemeris Éphémérides.
 * @param {boolean} perso Personal workspace (its créneaux are not « de travail »).
 * @returns {object} Words.
 */
const wordsOf = (ephemeris: boolean, perso: boolean) =>
  ephemeris
    ? { title: EPHEMERIDES_TITLE, one: 'éphéméride', many: 'éphémérides', type: 'Éphéméride', create: 'Nouvelle éphéméride', created: 'Éphéméride créée.', copied: 'Éphéméride dupliquée.', empty: 'Aucune éphéméride.', newType: 'Nouveau type d’éphémérides' }
    : { title: schedulesTitle(perso), one: 'créneau', many: 'créneaux', type: 'Créneau', create: 'Nouveaux créneaux', created: 'Créneaux créés.', copied: 'Créneaux dupliqués.', empty: 'Aucun créneau.', newType: 'Nouveau type de créneau' };

/**
 * Schedule form: label, kind, period, its cases (days and hours), and exceptions (a period with cases of its own,
 * edited the same way, or none: a pause). Rhythms ("every n weeks"…) are offered only when the period is long enough.
 * New schedules are created by its button; an existing one is saved field by field (only the fields changed each
 * time; occurrences of routines a change makes disappear confirmed first, declined: put back), read only once
 * archived. An éphéméride is the same form, its kinds those of éphémérides, with its reminders; a new one
 * lasts today, the whole day. « Indisponible » is set here without kind, on the kind otherwise (shown, read only).
 * Laid out by `DetailLayout`: its label in the header; its period, cases and exceptions in the main column, then its
 * comments; the groups « Classement » (kind, « Indisponible ») and « Alarmes » (reminders of an éphéméride) on the side.
 * @param {{ schedule?: WorkSchedule, ephemeris: boolean, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Form.
 */
export function ScheduleForm({ schedule, ephemeris, onDone }: { schedule?: WorkSchedule; ephemeris: boolean; onDone: () => void }) {
  const { create, update } = useWorkScheduleMutations();
  const typeItems = useScheduleTypeItems({ ephemeris });
  const { data: allTypes } = useScheduleTypes();
  const types = (allTypes ?? []).filter((type) => type.ephemeris === ephemeris);
  const { data: defaultKind } = useDefaultScheduleKind();
  const { perso } = useActiveWorkspace();
  const words = wordsOf(ephemeris, perso);
  const { data: schedules } = useWorkSchedules();
  const current = schedule && (schedules?.find((item) => item.id === schedule.id) ?? schedule);
  const readOnly = Boolean(current?.archived);
  const base = useAppForm<ScheduleValues>({
    initialValues: schedule
      ? scheduleInputOf(schedule)
      : ephemeris
        ? { label: '', startDate: parisToday(), endDate: parisToday(), cases: [wholeDaysCase()], exceptions: [], typeId: null, ephemeris: true, unavailable: false, reminders: [] }
        : { label: 'Semaine type', startDate: parisToday(), endDate: null, cases: [newScheduleCase(parisToday())], exceptions: [], typeId: null, ephemeris: false, unavailable: false, reminders: [] },
    schema: workScheduleSchema,
  });
  const { form, saving } = useFieldSave(base, {
    // The fields changed only (its nature is not one of them: a conversion changes it).
    save: schedule ? (changes) => update.mutateAsync({ id: schedule.id, input: Object.fromEntries(Object.entries(changes).filter(([key]) => key !== 'ephemeris')) as WorkSchedulePatch }) : null,
    schema: workScheduleSchema,
    saved: current && scheduleInputOf(current),
    onBlur: ['label'],
    readOnly,
  });
  const values = form.values;
  // « Indisponible » of a schedule of a kind: that of the kind.
  const kind = types.find((item) => item.id === values.typeId);
  return (
    <form
      noValidate
      // A new schedule only: an existing one is saved field by field (Enter saves the text typed).
      onSubmit={form.onSubmit(
        (input) => create.mutate(input, formCallbacks(form, words.created, onDone)),
        // An error on a field without input (a case, an exception…) is told.
        (errors) => {
          const message = Object.values(errors).find(Boolean);
          if (message) notifyError(String(message));
        },
      )}
    >
      <DetailLayout
        title={{ placeholder: ephemeris ? 'Vacances, Noël, Anniversaire de Léa…' : undefined, ...form.getInputProps('label') }}
        focusTitle
        readOnly={readOnly}
        saving={schedule && !readOnly ? saving : undefined}
        main={
          <ScheduleRepetition
            periodError={(form.errors.startDate ?? form.errors.endDate) as string | undefined}
            error={(form.errors.cases ?? form.errors.exceptions) as string | undefined}
            value={{ startDate: values.startDate, endDate: values.endDate, cases: values.cases, exceptions: values.exceptions }}
            onChange={(repetition) => form.setValues({ ...repetition })}
          />
        }
        comments={
          schedule && (
            <PanelGroup title={PANEL_GROUPS.comments}>
              <Comments target="SCHEDULE" id={schedule.id} title={null} readOnly={schedule.archived} />
            </PanelGroup>
          )
        }
        side={
          <>
            <PanelGroup title={PANEL_GROUPS.ranking}>
              <CreatableSelect
                label="Type"
                placeholder={ephemeris ? NO_KIND_LABEL : (defaultKind?.label ?? DEFAULT_SCHEDULE_KIND_LABEL)}
                clearable
                searchable
                onCreate={itemCreator(words.newType, typeItems)}
                {...itemSelectProps(types, form.values.typeId, undefined, schedule?.typeId)}
                {...form.getInputProps('typeId')}
              />
              <UnavailableSwitch
                checked={kind ? kind.unavailable : values.unavailable}
                disabled={Boolean(kind)}
                description={kind ? `Celui du type « ${kind.label} », réglé sur le type.` : undefined}
                onChange={(unavailable) => form.setFieldValue('unavailable', unavailable)}
              />
            </PanelGroup>
            {ephemeris && (
              <PanelGroup title={PANEL_GROUPS.alarms}>
                <RemindersSelect
                  label="Rappels"
                  description="Comptés depuis le premier jour de chaque suite de jours qu’elle couvre (minuit pour une journée entière) : avant son début, 24 h au plus ; ou à une heure de ce jour ou de quelques jours avant."
                  value={values.reminders}
                  onChange={(reminders) => form.setFieldValue('reminders', reminders)}
                  error={form.errors.reminders as string | undefined}
                />
              </PanelGroup>
            )}
          </>
        }
        footer={!schedule && <FormActions onCancel={onDone} submitLabel="Créer" loading={create.isPending} />}
      />
    </form>
  );
}

/**
 * Hours of a schedule, one line per case.
 * @param {{ schedule: { cases: unknown, startDate: string } }} props Component props.
 * @returns {JSX.Element} Lines.
 */
function ScheduleCasesLines({ schedule }: { schedule: { cases: unknown; startDate: string } }) {
  return <StackedLines size="xs" lines={readScheduleCases(schedule.cases, schedule.startDate).map((item) => describeScheduleCase(item, schedule.startDate))} />;
}

/**
 * Planned time slots: the schedules in a table to search, filter (kind, state) and sort; create, edit, « Dupliquer »,
 * convert, archive, restore, delete. Archived ones (hidden unless the view includes them) are read only,
 * still followed by the routines using them.
 * Their kinds and the subscriptions are in the settings of the calendar. They show in the calendar; in a
 * professional workspace, they are the working hours (compared with the timers, events outside them told). The
 * éphémérides (holidays, birthdays…) are the same table apart, of their own kinds, out of the free time and
 * of the working hours.
 * @param {{ ephemeris?: boolean }} [props] Component props: the éphémérides instead of the créneaux. Optional.
 * @returns {JSX.Element} Manager.
 */
export function WorkSchedulesManager({ ephemeridesOnly = false }: { ephemeridesOnly?: boolean }) {
  const { columns, schedules, types, defaultKind, typeById, defaultLabelOf } = useScheduleColumns();
  // Loading: a skeleton (a failure ends it: its error is told by the request).
  const { isPending: schedulesPending } = useWorkSchedules();
  const convert = useScheduleConversion();
  const { duplicate, update } = useWorkScheduleMutations();
  const queryClient = useQueryClient();
  const setArchived = useSlotSourceArchiving('WORK_SCHEDULE', []);

  /**
   * Saves fields of a schedule changed in their cells (its hours and exceptions kept).
   * @param {WorkSchedule} schedule Schedule.
   * @param {WorkSchedulePatch} change Change.
   * @returns {void}
   */
  const saveSchedule = (schedule: WorkSchedule, change: WorkSchedulePatch) => {
    // Archived: read only (a bulk change skips it).
    if (schedule.archived) return;
    // Checked as the whole schedule, the change alone sent.
    const issue = firstIssue(workScheduleSchema, { ...scheduleInputOf(schedule), ...change });
    if (issue) {
      notifyError(`${issue} Rien n’a été modifié.`);
      return;
    }
    update.mutate({ id: schedule.id, input: change }, ON_ERROR);
  };
  const { perso } = useActiveWorkspace();
  /**
   * Words of a nature of schedules.
   * @param {boolean} ephemeris The éphémérides.
   * @returns {ReturnType<typeof wordsOf>} Words.
   */
  const wordsFor = (ephemeris: boolean) => wordsOf(ephemeris, perso);
  /**
   * Opens the form of a schedule in a side panel: a new one of a nature, or one to edit.
   * @param {{ schedule?: WorkSchedule, ephemeris?: boolean }} [target] Schedule to edit, or the nature of a new one. Optional. Default = new créneaux.
   * @returns {void}
   */
  const openForm = ({ schedule, ephemeris = false }: { schedule?: WorkSchedule; ephemeris?: boolean } = {}) => {
    if (schedule) return openScheduleForm(schedule);
    openFormPanel(wordsFor(ephemeris).create, (close) => <ScheduleForm ephemeris={ephemeris} onDone={close} />, 'lg');
  };
  /**
   * « Dupliquer » a schedule: saved at once with its dates, cases and type, without its exceptions, then its form opens.
   * @param {boolean} ephemeris The nature of the schedule (its toast).
   * @returns {DuplicateOptions<WorkSchedule, string>} Options.
   */
  const duplicateSchedule = (ephemeris: boolean): DuplicateOptions<WorkSchedule, string> => ({
    duplicate: (schedule) => duplicate.mutateAsync({ input: { ...scheduleInputOf(schedule), exceptions: [] }, copyOf: schedule.id }),
    done: wordsFor(ephemeris).copied,
    open: (id) => {
      const copy = cachedItem(queryClient, [...calendarQueryKey, 'work-schedules'], id, (data: WorkSchedulesQuery) => data.workSchedules);
      if (copy) openForm({ schedule: copy });
    },
  });
  /**
   * Words of selected rows: those of their nature when they all have the same, else « élément(s) ».
   * @param {readonly ScheduleRow[]} rows Rows.
   * @returns {{ one: string, many: string, feminine: boolean }} Words.
   */
  const rowsWords = (rows: readonly ScheduleRow[]) => {
    const natures = new Set(rows.map(({ schedule }) => schedule.ephemeris));
    if (natures.size !== 1) return { one: 'élément', many: 'éléments', feminine: false };
    const [ephemeris] = natures;
    return { ...wordsFor(ephemeris), feminine: ephemeris };
  };
  const deleteOf = useDeleteSchedules();
  /**
   * « Supprimer » of schedules, on a row as on a selection (`useDeleteSchedules`).
   * @param {ScheduleRow[]} rows Schedules.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const deleteSchedules = (rows: ScheduleRow[], clear?: () => void) => deleteOf(rows.map((row) => row.schedule), clear);
  /**
   * Colour of the schedules of a nature without kind.
   * @param {boolean} ephemeris The éphémérides.
   * @returns {string | null} Colour.
   */
  const defaultColorOf = (ephemeris: boolean) => (ephemeris ? EPHEMERIS_COLOR : (defaultKind?.color ?? null));
  const today = parisToday();
  const rows = scheduleRows(schedules ?? [], today);
  const title = schedulesAndEphemeridesTitle(perso);
  const view = useDataView({
    tableKey: 'work-schedules',
    getKey: ({ schedule }) => schedule.id,
    columns,
    rows,
    archived: ({ schedule }) => schedule.archived,
    title,
    first: [{ label: 'Toutes', config: { groupBy: 'nature', sorting: [{ id: 'start', desc: true }] } }],
  });
  // Opened from the contexts of the treasury: the éphémérides only, once the view is read (a change of its working copy).
  const filtered = useRef(false);
  const viewRead = view.config !== null;
  const changeView = view.change;
  useEffect(() => {
    if (!ephemeridesOnly || filtered.current || !viewRead) return;
    filtered.current = true;
    changeView((current) => ({ ...current, filter: conditionFilter('nature', 'in', ['EPHEMERIS']) }));
  }, [ephemeridesOnly, viewRead, changeView]);
  const cellLabelOf = bulkCellLabels(view, (row) => row.schedule.label);
  const bulk = bulkSaver<ScheduleRow, WorkSchedulePatch>(view, (row, change) => Object.keys(change).length > 0 && saveSchedule(row.schedule, change));

  return (
    <Stack gap="md">
      <SectionHeader
        description={
          perso
            ? 'Vos créneaux prévus, affichés dans l’agenda. Les éphémérides (vacances, jours fériés, anniversaires…) aussi : elles comptent dans les conditions de créneaux qui les citent, jamais dans le temps libre. Leurs types et leur affichage sont dans les paramètres de l’agenda.'
            : 'Vos créneaux de travail prévus : affichés dans l’agenda, comparés au temps chronométré, et signalés quand un évènement tombe en dehors. Les éphémérides (vacances, jours fériés, anniversaires…) aussi : elles comptent dans les conditions de créneaux qui les citent, jamais dans le temps libre ni les heures de travail. Leurs types (dont les contextes du budget) sont dans les paramètres de l’agenda.'
        }
        actions={
          <ActionButton
            icon={<PlusIcon aria-hidden />}
            menu={[
              { label: wordsFor(false).create, icon: <ClockIcon aria-hidden />, onClick: () => openForm() },
              { label: wordsFor(true).create, icon: <CalendarStarIcon aria-hidden />, onClick: () => openForm({ ephemeris: true }) },
            ]}
          >
            Ajouter
          </ActionButton>
        }
      />
      {schedulesPending ? (
        <TableSkeleton />
      ) : !schedules?.length ? (
        <EmptyState icon={<ClockIcon aria-hidden />} message="Aucun créneau ni aucune éphéméride." />
      ) : (
        <DataTable
          view={view}
          bar={{ searchLabel: 'Rechercher (libellé, type, exception)…' }}
          selectionLabel={(count) => selectedLabel(count, ['élément', 'éléments'], false)}
          isArchived={({ schedule }) => schedule.archived}
          selectionActions={(rows, clear) => {
            const selected = rowsWords(rows);
            return [
            archiveRowsAction({
              archived: rows.every(({ schedule }) => schedule.archived),
              apply: (archived) => setArchived.mutateAsync({ ids: rows.map(({ schedule }) => schedule.id), archived }),
              label: countOf(rows.length, selected.one, selected.many),
              count: rows.length,
              feminine: selected.feminine,
              loading: setArchived.isPending,
              clear,
            }),
            deleteSchedules(rows, clear),
            ];
          }}
          highlightOnHover
          verticalSpacing="xs"
          getKey={({ schedule }) => schedule.id}
          cells={(row) => {
            const { schedule, exceptions } = row;
            const { ephemeris } = schedule;
            const type = schedule.typeId ? typeById.get(schedule.typeId) : undefined;
            const defaultColor = defaultColorOf(ephemeris);
            const color = type?.color ?? defaultColor ?? 'var(--mantine-color-green-6)';
            const defaultLabel = defaultLabelOf(ephemeris);
            const typeLabel = type?.label ?? defaultLabel;
            // Kinds of its nature only.
            const ownTypes = (types ?? []).filter((item) => item.ephemeris === ephemeris);
            // Archived: read only.
            if (schedule.archived) {
              return {
                ...readOnlyCells(columns, row),
                nature: <Text size="sm">{wordsFor(ephemeris).type}</Text>,
                label: (
                  <Group gap="xs" wrap="nowrap">
                    <Text size="sm" fw={600}>
                      {schedule.label}
                    </Text>
                    <ArchivedBadge feminine={ephemeris} size="xs" />
                  </Group>
                ),
                type: (
                  <Group gap="xs" wrap="nowrap">
                    <ItemAvatar name={typeLabel} iconUrl={type?.iconUrl} color={color} />
                    <Text size="sm">{typeLabel}</Text>
                  </Group>
                ),
                hours: <ScheduleCasesLines schedule={schedule} />,
              };
            }
            return {
              nature: <Text size="sm">{wordsFor(ephemeris).type}</Text>,
              label: <EditableText value={schedule.label} label={cellLabelOf('label', row, 'Libellé')} strong onSave={(label) => label && bulk('label')(row, { label })} />,
              type: (
                <EditableSelect
                  value={schedule.typeId ?? NO_KIND}
                  label={cellLabelOf('type', row, 'Type')}
                  leftSection={<ItemAvatar name={typeLabel} iconUrl={type?.iconUrl} color={color} />}
                  {...listSelectProps([{ id: NO_KIND, label: defaultLabel, color: defaultColor, archived: false }, ...ownTypes], undefined, schedule.typeId)}
                  // A type belongs to one nature: only the rows of this one take it (another would change nature).
                  onSave={(typeId) => typeId && bulk('type')(row, (target) => (target.schedule.ephemeris === ephemeris ? { typeId: typeId === NO_KIND ? null : typeId } : {}))}
                />
              ),
              start: (
                <EditableDate
                  value={schedule.startDate}
                  label={cellLabelOf('start', row, 'Début')}
                  // A start set after the end moves the end to it.
                  onSave={(startDate) =>
                    startDate && bulk('start')(row, (target) => ({ startDate, endDate: followBounds([target.schedule.startDate, target.schedule.endDate], 'start', startDate)[1] }))
                  }
                />
              ),
              end: (
                <EditableDate
                  value={schedule.endDate || null}
                  label={cellLabelOf('end', row, 'Fin')}
                  nullable
                  minDate={schedule.startDate}
                  onSave={(endDate) =>
                    bulk('end')(row, (target) => ({ startDate: followBounds([target.schedule.startDate, target.schedule.endDate], 'end', endDate)[0] ?? target.schedule.startDate, endDate }))
                  }
                />
              ),
              hours: (
                <>
                  <Stack gap={0}>
                    <ScheduleCasesLines schedule={schedule} />
                    {exceptions.length > 0 && (
                      <Tooltip
                        multiline
                        w={360}
                        // Each exception, then its cases one under the other.
                        // eslint-disable-next-line no-restricted-syntax -- a tooltip of a table cell, with the cases of each exception.
                        label={exceptions.map((exception, index) => (
                          // eslint-disable-next-line no-restricted-syntax -- lines of a tooltip, read only: its place is its key.
                          <Stack key={index} gap={0}>
                            <Text size="xs">
                              {scheduleExceptionText(exception)}
                            </Text>
                            {exception.cases.map((item, caseIndex) => (
                              <Text key={caseIndex} size="xs" pl="sm">
                                {describeScheduleCase(item, exception.date)}
                              </Text>
                            ))}
                          </Stack>
                        ))}
                      >
                        <Text size="xs" c="dimmed" style={{ cursor: 'help' }} tabIndex={0}>
                          {countOf(exceptions.length, 'exception')}
                        </Text>
                      </Tooltip>
                    )}
                  </Stack>
                </>
              ),
            };
          }}
          actions={(row) => {
            const { schedule } = row;
            const words = wordsFor(schedule.ephemeris);
            return (
              <RowActions
                name={schedule.label}
                primary={!schedule.archived && { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openForm({ schedule }) }}
                items={[
                  !schedule.archived && rowMenuEntry(duplicateRowsAction([schedule], duplicateSchedule(schedule.ephemeris))),
                  !schedule.archived && convert.schedule(schedule, schedule.typeId ? typeById.get(schedule.typeId) : undefined),
                  archiveEntry({ archived: schedule.archived, type: words.type, label: schedule.label, feminine: schedule.ephemeris }, setArchived, schedule.id),
                  rowMenuEntry(deleteSchedules([row])),
                ]}
              />
            );
          }}
        />
      )}
    </Stack>
  );
}
