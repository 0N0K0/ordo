import { DEFAULT_SCHEDULE_KIND_LABEL, wholeDaysCase, workScheduleSchema } from '@ordo/shared';
import { itemSelectProps } from '../../../components/items/item-look';
// eslint-disable-next-line no-restricted-imports -- the reminders of an éphéméride, a field of their own.
import { RemindersSelect } from '../../../components/inputs/RemindersSelect';
import { parisToday } from '../../../lib/dates';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useFieldSave } from '../../../hooks/use-field-save';
import { notifyError } from '../../../components/feedback/notify';
import { useActiveWorkspace } from '../../workspaces/api';
import { useDefaultScheduleKind, useScheduleTypes, useWorkScheduleMutations, useWorkSchedules, type WorkSchedule, type WorkSchedulePatch } from '../api';
import { ScheduleRepetition } from './ScheduleRepetition';
import { newScheduleCase } from '../lib/schedule-text';
import { Comments } from '../../comments/components/Comments';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { useScheduleTypeItems } from '../hooks/use-settings-items';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { FormActions } from '../../../components/dialogs/FormActions';
import { UnavailableSwitch } from './UnavailableSwitch';
import { NO_KIND_LABEL } from '../hooks/use-schedule-columns';
import { DetailLayout, PanelGroup } from '../../../components/panels/DetailLayout';
import { PANEL_GROUPS } from '../../../components/panels/panel-groups';
import { scheduleInputOf, scheduleWords, type ScheduleValues } from '../lib/schedule-values';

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
  const words = scheduleWords(ephemeris, perso);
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
