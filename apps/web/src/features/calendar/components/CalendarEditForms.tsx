import { ArrowSquareOutIcon } from '@phosphor-icons/react';
import { OccurrenceButton } from '../../../components/actions/OccurrenceButton';
import { OCCURRENCE_ACTIONS } from '../../../components/actions/occurrence-entries';
import { Fieldset, Stack, Text, Switch } from '@mantine/core';
import { withMovedRuleChoice } from '../../../components/recurrence/ask-moved-rule';
import { changedScheduleSlot, inheritedExceptionRefusal, routineSlotSchema, scheduleSlotTimeSchema, slotOnceChanged, slotWords, type ScheduleSlotTime, type WorkScheduleRule } from '@ordo/shared';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { openRoutineForm } from '../../routines/components/open-routine-form';
import { OccurrenceOpening } from '../../routines/components/OccurrenceOpening';
import { RoutineOccurrenceTick } from './RoutineOccurrenceTick';
import { useCachedOccurrence } from '../hooks/use-cached-occurrence';
import type { FollowedOccurrence } from '../lib/followed-occurrence';
import { occurrenceBoundByParent } from '../../routines/lib/routine-format';
import { parentExceptionAction } from '../../../components/recurrence/exceptions';
import type { RoutineOccurrenceRef } from '../hooks/calendar-edits';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFormClose, type GiveUp } from '../../../hooks/use-group-close';
import { notifySuccess } from '../../../components/feedback/notify';
import { FormActions } from '../../../components/dialogs/FormActions';
import { useRoutineMutations } from '../../routines/api';
import { useScheduleTypes, useWorkScheduleMutations, useWorkSchedules, type CalendarEventScope } from '../api';
import { useScheduleConversion } from '../hooks/use-schedule-conversion';
import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { PeriodField } from '../../../components/inputs/PeriodField';
import { ActionButton } from '../../../components/actions/ActionButton';
import { DetailLayout } from '../../../components/panels/DetailLayout';

/**
 * Note of the panel of a slot opened without choosing which days its changes apply to: read only.
 * @param {boolean | undefined} ephemeris An éphéméride. Optional.
 * @returns {string} Note.
 */
const slotReadingNote = (ephemeris?: boolean): string => `Lecture seule : aucune portée n’a été choisie à l’ouverture. Fermez le panneau et rouvrez-le pour modifier ${slotWords(ephemeris).the}.`;

/**
 * What the changes of the panel of a slot apply to, by the scope chosen when it opened.
 * @param {CalendarEventScope} scope Scope.
 * @param {boolean | undefined} ephemeris An éphéméride. Optional.
 * @returns {string} Note.
 */
const slotScopeNote = (scope: CalendarEventScope, ephemeris?: boolean): string =>
  scope === 'THIS' ? `Ce jour seulement : c’est une exception, les autres jours ${slotWords(ephemeris).of} ne changent pas.` : scope === 'FOLLOWING' ? 'Ce jour et les suivants.' : 'Tous les jours de ces horaires.';

/**
 * Foot of a panel of a day of a schedule or of an occurrence of a routine from the calendar: read only (no scope
 * chosen), what it offers and « Fermer »; else its actions on the item on the left (`danger`, then `secondary`) and
 * « Enregistrer » (its day and times saved together), disabled while nothing changed.
 * @param {object} props Component props.
 * @param {boolean} props.reading Read only.
 * @param {ReactNode} props.secondary What it offers besides (its menu, « Ouvrir la routine »), read only or not.
 * @param {ReactNode} props.danger Actions on the item (cancel, delete), when not read only.
 * @param {boolean} props.saving A save is running.
 * @param {boolean} props.dirty Its day or times changed.
 * @param {() => void} props.onClose Closes the panel.
 * @returns {JSX.Element} Foot.
 */
function PanelFoot({ reading, secondary, danger, saving, dirty, onClose }: { reading: boolean; secondary: ReactNode; danger: ReactNode; saving: boolean; dirty: boolean; onClose: () => void }) {
  if (!reading) return <FormActions loading={saving} disabled={!dirty} danger={danger} secondary={secondary} />;
  return <FormActions submitLabel={null} onCancel={onClose} cancelLabel="Fermer" secondary={secondary} />;
}

/**
 * Panel of a slot of a schedule (a créneau or an éphéméride, in its own words) from the calendar: its day and hours (or the whole day), which only make
 * sense together: saved together by « Enregistrer » (never at each change; its period, cases and exceptions sent, the API writing those that change) for the days chosen when the panel opened (`scope`: this day, an exception; it and the
 * following ones; all; null: none chosen, read only); occurrences of routines a change makes disappear confirmed first
 * (declined: put back); or deleting it (its own question). Its « … » menu converts the schedule into an éphéméride or
 * the reverse (`useScheduleConversion`, the whole schedule whatever the scope; the panel closes once converted).
 * Closed without « Enregistrer », a valid change is saved, an invalid one keeps the panel open (`useFormClose`).
 * Laid out by `DetailLayout`: its label and « … » menu in the header, what the changes apply to under it; its day and
 * hours, then « Journée entière », in the main column (disabled while a save runs); its buttons in the foot.
 * @param {{ label: string, schedule: WorkScheduleRule, slot: ScheduleSlotTime, scope: CalendarEventScope | null, onDelete: (schedule: WorkScheduleRule, slot: ScheduleSlotTime, giveUp: GiveUp) => void, onClose: () => void }} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function SlotEditForm({
  label,
  schedule,
  slot,
  scope,
  onDelete,
  onClose,
}: {
  label: string;
  schedule: WorkScheduleRule;
  slot: ScheduleSlotTime;
  scope: CalendarEventScope | null;
  /** Deletes the slot as it is now, in its schedule as it is now; `giveUp.chosen` drops its change and closes the panel once the deletion is chosen, `giveUp.declined` tells a later question declined. */
  onDelete: (schedule: WorkScheduleRule, slot: ScheduleSlotTime, giveUp: GiveUp) => void;
  onClose: () => void;
}) {
  const { update } = useWorkScheduleMutations();
  // The schedule and the slot as saved: a save changes the slot where the previous one put it.
  const saved = useRef({ schedule, slot });
  const form = useAppForm<ScheduleSlotTime & Record<string, unknown>>({ initialValues: { ...slot }, schema: scheduleSlotTimeSchema });
  const reading = scope === null;
  // Saved by « Enregistrer » or on closing the panel (a valid change; kept open on an invalid one).
  const { submit: save, saving, giveUp } = useFormClose({
    form,
    schema: scheduleSlotTimeSchema,
    active: !reading,
    what: slotWords(schedule.ephemeris).the,
    save: async (values, shown) => {
      if (scope === null) return;
      const change = { date: values.date, start: values.start, end: values.end, allDay: values.allDay };
      // A case on the last day of the month moved to another day: its new rule is asked first.
      const next = await withMovedRuleChoice((movedRule) => changedScheduleSlot(saved.current.schedule, saved.current.slot, change, scope, movedRule));
      const current = saved.current.schedule;
      // Its period, cases and exceptions only (never its label, kind or reminders).
      await update.mutateAsync({ id: current.id, input: next });
      // An occurrence moved to another day keeps telling the day it comes from (`movedFrom`).
      saved.current = { schedule: { ...current, ...next }, slot: slotOnceChanged({ ...current, ...next }, saved.current.slot, change) };
      notifySuccess(scope === 'THIS' ? `Exception ajoutée ${slotWords(schedule.ephemeris).to} pour ce jour.` : slotWords(schedule.ephemeris).changed);
      if (shown()) form.resetDirty({ ...values });
    },
  });
  const values = form.values;
  // « Convertir en éphéméride » / « Convertir en créneau », of the schedule as saved.
  const convert = useScheduleConversion();
  const { data: schedules } = useWorkSchedules();
  const { data: types } = useScheduleTypes();
  const current = schedules?.find((item) => item.id === schedule.id);
  const menu = current && (
    // Not while a save of the slot runs: never two writes of its schedule at once.
    <ActionsMenu name={current.label} disabled={saving} items={[convert.schedule(current, current.typeId ? types?.find((type) => type.id === current.typeId) : undefined, onClose)]} />
  );
  return (
    <form onSubmit={(event: FormEvent<HTMLFormElement>) => form.onSubmit((submitted) => void save(submitted))(event)}>
      <DetailLayout
        title={label}
        menu={menu}
        notes={
          <Text size="sm" c="dimmed">
            {scope === null ? slotReadingNote(schedule.ephemeris) : slotScopeNote(scope, schedule.ephemeris)}
          </Text>
        }
        main={
          // Disabled while a save runs: nothing typed meanwhile is left unsaved.
          <Fieldset variant="unstyled" disabled={reading || saving} p={0} m={0}>
            <Stack gap="md">
              <PeriodField
                label="Jour"
                required
                weekday
                sameDay
                value={[values.date, values.date]}
                times={values.allDay ? undefined : [values.start, values.end]}
                errors={[form.errors.date, form.errors.end ?? form.errors.start]}
                onChange={([date], hours) => date && form.setValues({ date, ...(hours ? { start: hours[0] ?? '', end: hours[1] ?? '' } : {}) })}
                data-autofocus
              />
              <Switch
                label="Journée entière"
                checked={values.allDay}
                onChange={(event) => form.setValues(event.currentTarget.checked ? { allDay: true, start: '00:00', end: '24:00' } : { allDay: false, start: '09:00', end: '17:00' })}
              />
            </Stack>
          </Fieldset>
        }
        footer={
          <PanelFoot
            reading={reading}
            secondary={null}
            danger={
              <OccurrenceButton
                action="delete"
                // Not while a save of the slot runs: never two writes of its schedule at once.
                disabled={saving}
                // Its change given up once the deletion is chosen (the panel closes then), kept while it is declined.
                onClick={() => onDelete(saved.current.schedule, saved.current.slot, giveUp(onClose))}
              />
            }
            saving={saving}
            dirty={form.isDirty()}
            onClose={onClose}
          />
        }
      />
    </form>
  );
}

/** Panel of a routine occurrence opened without choosing which occurrences its changes apply to: read only. */
const READING_NOTE = 'Lecture seule : aucune portée n’a été choisie à l’ouverture. Fermez le panneau et rouvrez-le pour modifier l’occurrence.';

/** What the changes of the panel of a routine occurrence apply to, by the scope chosen when it opened. */
const SCOPE_NOTES: Record<CalendarEventScope, string> = {
  THIS: 'Cette occurrence seulement : c’est une exception, la règle ne change pas.',
  FOLLOWING: 'Cette occurrence et les suivantes.',
  ALL: 'Toutes les occurrences.',
};

/** Day and times of one time of the day of a routine occurrence, as its panel edits them. */
interface OccurrenceValues extends Record<string, unknown> {
  date: string;
  fromTime: string | null;
  dueTime: string | null;
  optional: boolean;
}

/**
 * Panel of an occurrence of a routine from the calendar: its day and the times of one of its times of the day, which
 * only make sense together: saved together by « Enregistrer » (never at each change) for the occurrences chosen when the panel opened (`scope`: this one, an
 * exception; it and the following ones; all; null: none chosen, read only); « Annuler » (struck through, kept) or
 * « Supprimer » it (this one, or it and the following ones); or opening the routine.
 * Its time of the day is ticked there too (`RoutineOccurrenceTick`: « Faite le », its time changed, unticked), from its
 * first day. The occurrence of the cache is followed (moved or changed elsewhere). A cancelled occurrence is only given back
 * (« Rétablir »); one of an archived routine is read only, also when the routine is archived elsewhere while the panel
 * is open. Closed without « Enregistrer », a valid change is saved, an invalid one keeps the panel open (`useFormClose`).
 * Laid out by `DetailLayout`: its tick and the label of its routine in the header, what the changes apply to under it;
 * its opening, day and times in the main column (disabled while a save runs); its buttons in the foot.
 * @param {{ occurrence: RoutineOccurrenceRef, movedFrom: string | null, scope: CalendarEventScope | null, onCancel: (giveUp: GiveUp) => void, onDelete: (giveUp: GiveUp) => void, onRestore: () => void, onClose: () => void }} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function RoutineOccurrenceForm({
  occurrence,
  movedFrom,
  scope,
  onCancel,
  onDelete,
  onRestore,
  onClose,
}: {
  occurrence: RoutineOccurrenceRef;
  /** Day of the rule it was moved from, if any (finds it in the cache once moved). */
  movedFrom: string | null;
  scope: CalendarEventScope | null;
  /** Cancels it; `giveUp.chosen` drops its change and closes the panel once the cancel is confirmed. */
  onCancel: (giveUp: GiveUp) => void;
  /** Deletes it; `giveUp.chosen` drops its change and closes the panel once the occurrences deleted are chosen, `giveUp.declined` tells a later question declined. */
  onDelete: (giveUp: GiveUp) => void;
  onRestore: () => void;
  onClose: () => void;
}) {
  const { changeOccurrence } = useRoutineMutations();
  // The day that identifies it now: a save that moves it moves the occurrence the next one changes.
  const day = useRef(occurrence.date);
  // Its routine as the cache holds it: archived elsewhere while open, it turns read only (a coming occurrence leaves the
  // cache of the occurrences then, the opened copy would stay editable).
  // Where the last save left it (its new day, its rank there): followed from then on, never its day of origin.
  const [followed, setFollowed] = useState<FollowedOccurrence | null>(null);
  const { current, currentSlot, slot, cachedRoutine, routines } = useCachedOccurrence(occurrence, movedFrom, followed);
  const archived = occurrence.archived || Boolean(cachedRoutine?.archived);
  // Following an exception of its parent: changed from its parent only (read only here, the parent opened instead).
  // Its day in the rule: that of the occurrence followed once a save moved it, else the one opened.
  const ruleDay = followed && current ? current.movedFrom || current.date : (movedFrom ?? occurrence.date);
  const boundParent = occurrenceBoundByParent(cachedRoutine ?? occurrence.routine, ruleDay) ? routines?.routines.find((item) => item.id === occurrence.routine.parentId) : undefined;
  const form = useAppForm<OccurrenceValues>({
    initialValues: { date: occurrence.dueDate, fromTime: occurrence.slot.fromTime, dueTime: occurrence.slot.dueTime, optional: false },
    schema: routineSlotSchema,
  });
  const reading = scope === null;
  // Changed elsewhere (dragged in the calendar, another tab): taken while nothing is changed here.
  const saved = current && currentSlot ? { date: current.dueDate, fromTime: currentSlot.fromTime, dueTime: currentSlot.dueTime, optional: false } : null;
  const savedKey = saved && JSON.stringify(saved);
  useEffect(() => {
    if (!saved || form.isDirty()) return;
    form.setValues(saved);
    form.resetDirty(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- followed by its value.
  }, [savedKey]);
  /**
   * Saves its day and times together, for the occurrences chosen when the panel opened (none chosen: nothing saved).
   * @param {OccurrenceValues} values Values.
   * @param {() => boolean} shown The form is still shown (the panel not closed meanwhile).
   * @returns {Promise<void>} Settled once saved; rejected on a failure (told by `useFormClose`).
   */
  const saveOccurrence = async (values: OccurrenceValues, shown: () => boolean) => {
    if (scope === null) return;
    // Followed by its promise: told also once the panel is closed.
    const changed = await changeOccurrence.mutateAsync({
        id: occurrence.routine.id,
        date: day.current,
        scope,
        // Its day kept (its real due day shown): its due day by its rule, never a move to its real one.
        to: values.date === (current?.dueDate ?? occurrence.dueDate) ? (current?.ruleDueDate ?? occurrence.ruleDueDate ?? values.date) : values.date,
        slot,
        fromTime: values.fromTime,
        dueTime: values.dueTime,
      });
    // Settled once the occurrences are reloaded (`changeOccurrence`): the occurrence followed is already in the cache.
    notifySuccess('Occurrence modifiée.');
    if (changed.slot !== null) day.current = changed.date;
    // The panel closed meanwhile: nothing more to show.
    if (!shown()) return;
    form.resetDirty(values);
    // Merged into another occurrence (or not found there): no moment of its own to follow.
    if (changed.slot === null) return onClose();
    setFollowed({ date: changed.date, slot: changed.slot });
  };
  // Saved by « Enregistrer » or on closing the panel (a valid change; kept open on an invalid one); nothing while read
  // only, cancelled, archived or changed from its parent (turned so while changed: told).
  const closing = useFormClose({ form, schema: routineSlotSchema, active: !reading && !archived && !occurrence.cancelled && !boundParent, what: 'l’occurrence', save: saveOccurrence });
  const { saving } = closing;
  // Moved elsewhere (another tab, the calendar): the next save changes it where it is now.
  useEffect(() => {
    if (current && !saving) day.current = current.date;
  }, [current, saving]);
  const openRoutine = (
    <ActionButton
      priority="tertiary"
      icon={<ArrowSquareOutIcon aria-hidden />}
      onClick={async () => {
        // Its change saved first (kept open when invalid): the routine opens on the day the occurrence is now.
        if (!(await closing.leave())) return;
        onClose();
        openRoutineForm({ routine: occurrence.routine, occurrenceDate: day.current });
      }}
    >
      Ouvrir la routine
    </ActionButton>
  );
  if (boundParent && !archived) {
    return (
      <Stack gap="md">
        <Text size="sm">{inheritedExceptionRefusal('routine', boundParent.label)}</Text>
        <FormActions
          submitLabel={null}
          onCancel={onClose}
          cancelLabel="Fermer"
          secondary={
            <ActionButton
              priority="tertiary"
              icon={<ArrowSquareOutIcon aria-hidden />}
              onClick={() => {
                onClose();
                openRoutineForm({ routine: boundParent });
              }}
            >
              {parentExceptionAction('routine')}
            </ActionButton>
          }
        />
      </Stack>
    );
  }
  if (occurrence.cancelled || archived) {
    return (
      <Stack gap="md">
        <Text size="sm">
          {archived
            ? 'La routine est archivée : cette occurrence est en lecture seule. Restaurez la routine pour la modifier.'
            : 'Cette occurrence est annulée : elle reste affichée, barrée, avec ses commentaires.'}
        </Text>
        <FormActions
          onCancel={onClose}
          cancelLabel="Fermer"
          submitLabel={archived ? null : OCCURRENCE_ACTIONS.restore.label}
          submitIcon={OCCURRENCE_ACTIONS.restore.icon}
          onSubmit={onRestore}
          secondary={openRoutine}
        />
      </Stack>
    );
  }
  return (
    <form onSubmit={(event: FormEvent<HTMLFormElement>) => form.onSubmit((values) => void closing.submit(values))(event)}>
      <DetailLayout
        // Ticked (or its time changed, or unticked) here too, whatever the scope chosen: not a change of the occurrence.
        status={<RoutineOccurrenceTick occurrence={occurrence} movedFrom={movedFrom} followed={followed} />}
        title={(cachedRoutine ?? occurrence.routine).label}
        notes={
          <Text size="sm" c="dimmed">
            {scope === null ? READING_NOTE : SCOPE_NOTES[scope]}
          </Text>
        }
        main={
          // Disabled while a save runs: nothing typed meanwhile is left unsaved.
          <Fieldset variant="unstyled" disabled={reading || saving} p={0} m={0}>
            <Stack gap="md">
              <OccurrenceOpening routine={cachedRoutine ?? occurrence.routine} occurrence={current}>
                <PeriodField
                  label="Jour"
                  required
                  weekday
                  sameDay
                  optionalTimes
                  bounds={['À partir de', 'Avant']}
                  min={occurrence.routine.startDate}
                  value={[form.values.date, form.values.date]}
                  times={[form.values.fromTime, form.values.dueTime]}
                  errors={[form.errors.date, form.errors.dueTime ?? form.errors.fromTime]}
                  onChange={([date], hours) => date && form.setValues({ date, fromTime: hours?.[0] ?? null, dueTime: hours?.[1] ?? null })}
                />
              </OccurrenceOpening>
            </Stack>
          </Fieldset>
        }
        footer={
          <PanelFoot
            reading={reading}
            secondary={openRoutine}
            danger={
              <>
                {/* Its change given up once the cancel or the deletion is chosen (the panel closes then), kept while it is declined. */}
                {/* Not while a save of the occurrence runs: never two writes of its routine at once. */}
                <OccurrenceButton action="cancel" disabled={saving} onClick={() => onCancel(closing.giveUp(onClose))} />
                <OccurrenceButton action="delete" disabled={saving} onClick={() => onDelete(closing.giveUp(onClose))} />
              </>
            }
            saving={saving}
            dirty={form.isDirty()}
            onClose={onClose}
          />
        }
      />
    </form>
  );
}
