import { AddItemButton } from '../../../components/actions/AddItemButton';
import { Divider, Group, Stack, Text, Switch } from '@mantine/core';
import {
  type ScheduleCase,
  type ScheduleException,
  type ScheduleTimes,
  DURATION_UNITS,
  scheduleException,
  exceptionOverlapError,
  SCHEDULE_EXCEPTION_KINDS,
  hoursLimits,
  hoursOverDaysKept,
  lastsWeeksOrMonths,
  nextRange,
  rangeDaysInRule,
  rangeShownDays,
  rangeDayChoices,
  rangeDayLabel,
  rangeOf,
  rangeSpan,
  scheduleCaseLimitError,
  type Recurrence,
  type TimeRange,
} from '@ordo/shared';
import { DayChips } from '../../../components/inputs/DayChips';
import { TimeSlotFields } from '../../../components/inputs/TimeSlotFields';

import { useState, type ReactNode } from 'react';
import { RepetitionEditor, type CaseStart, type RepetitionModeValue, type RepetitionTimes } from '../../../components/recurrence/RepetitionEditor';
import { RepetitionField } from '../../../components/recurrence/RepetitionField';
import { parisToday } from '../../../lib/dates';
import { defaultScheduleTimes, describeScheduleCase, describeScheduleTimes, newScheduleCase, scheduleCasesApplicable, scheduleExceptionLines, scheduleExceptionText } from '../lib/schedule-text';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { PeriodField } from '../../../components/inputs/PeriodField';
import { PeriodExceptions } from '../../../components/recurrence/PeriodExceptions';
import { changedScheduleException, hoursDayAdding } from '../lib/schedule-exceptions';
import { useItemKeys } from '../../../lib/use-item-keys';

/** Period, cases and exceptions of a schedule: everything about how it repeats. */
interface ScheduleRepetitionValue {
  startDate: string;
  endDate: string | null;
  cases: ScheduleCase[];
  exceptions: ScheduleException[];
}

/** Error of hours saved on a case whose occurrences last weeks or months. */
const WHOLE_DAYS_ERROR = 'Une durée en semaines ou en mois dure des journées entières.';

/**
 * Hours of a case: the whole day, or time ranges (each `TimeSlotFields`: its end on its day or a later one), each on the
 * days it chooses among those its rule and duration allow (`rangeDayChoices`: weekdays, or the days of an occurrence of
 * several days, monthly or yearly; none ticked: every day; no choice on a single day). Each occurrence lasting weeks or
 * months is the whole day: « Journée entière » ticked, not changed (hours saved before can still be dropped by ticking it).
 * @param {{ value: ScheduleTimes, onChange: (value: ScheduleTimes) => void, index: number, rule: Recurrence | null }} props Hours, their change, case number, its rule.
 * @returns {JSX.Element} Fields.
 */
function ScheduleTimesFields({ value, onChange, index, rule }: { value: ScheduleTimes; onChange: (value: ScheduleTimes) => void; index: number; rule: Recurrence | null }) {
  const wholeDays = lastsWeeksOrMonths(rule?.duration);
  const choices = rangeDayChoices(rule);
  const rangeKeys = useItemKeys<TimeRange>().keysOf(value.ranges);
  /**
   * Changes a range.
   * @param {number} position Range.
   * @param {TimeRange} next Its new hours.
   * @returns {void}
   */
  // eslint-disable-next-line no-restricted-syntax -- the editor of the hours, each one a TimeSlotFields.
  const setRange = (position: number, next: TimeRange) => onChange({ ...value, ranges: value.ranges.map((range, other) => (other === position ? next : range)) });
  return (
    <Group gap="xs" align="flex-start">
      <Switch
        size="xs"
        mt={6}
        label="Journée entière"
        checked={value.allDay}
        disabled={wholeDays && value.allDay}
        error={wholeDays && !value.allDay ? WHOLE_DAYS_ERROR : undefined}
        onChange={(event) => onChange({ allDay: event.currentTarget.checked, ranges: event.currentTarget.checked ? [] : [{ start: '09:00', end: '17:00' }] })}
      />
      {!value.allDay && (
        <Stack gap={4}>
          {/* eslint-disable-next-line no-restricted-syntax -- the editor of the hours, each one a TimeSlotFields. */}
          {value.ranges.map((range, position) => (
            <Stack key={rangeKeys[position]} gap={4}>
              <Group gap={6} wrap="nowrap" align="flex-end">
                <TimeSlotFields name={`cas ${index + 1}`} value={rangeSpan(range)} onChange={(slot) => setRange(position, rangeOf(slot.start, slot.end, range))} />
                {/* eslint-disable-next-line no-restricted-syntax -- the editor of the hours, each one a TimeSlotFields. */}
                <RemoveButton label="Retirer" aria-label="Retirer ces horaires" size="sm" onClick={() => onChange({ ...value, ranges: value.ranges.filter((_, other) => other !== position) })} />
              </Group>
              {choices && (
                <DayChips
                  days={choices.days}
                  value={[...(rangeShownDays(range, rule) ?? [])]}
                  onChange={(days) => setRange(position, { ...range, [choices.kind === 'DAYS' ? 'onDays' : 'onWeekdays']: days.length ? days : undefined })}
                  label={(day) => rangeDayLabel(choices.kind, day)}
                />
              )}
            </Stack>
          ))}
          <AddItemButton onClick={() => onChange({ ...value, ranges: [...value.ranges, nextRange(value.ranges)] })}>
            Ajouter des horaires
          </AddItemButton>
        </Stack>
      )}
    </Group>
  );
}

/** Hours of the cases of a schedule, for the common repetition editor. */
const SCHEDULE_TIMES: RepetitionTimes<ScheduleTimes> = {
  render: (times, onChange, index, rule) => <ScheduleTimesFields value={times} onChange={onChange} index={index} rule={rule} />,
  describe: describeScheduleTimes,
  empty: defaultScheduleTimes,
  withDuration: (times, duration) => (lastsWeeksOrMonths(duration) ? { allDay: true, ranges: [] } : times),
  // Its duration in days lives in each of its hours: the rule has one for the whole day only (or a case saved with
  // hours each day of a duration that cannot be written otherwise, kept).
  durationUnits: (times, rule) => (times.allDay || hoursOverDaysKept({ start: null, rule, times }) ? DURATION_UNITS : []),
  // Hours instead of the whole day: its days in its hours, the rule back to a single day.
  ruleWith: (times, rule, before) => (before.allDay && !times.allDay && rule?.duration && !lastsWeeksOrMonths(rule.duration) ? { ...rule, duration: null } : rule),
  limits: (times, rule) => hoursLimits(times, rule),
  // The days of its hours kept to those its rule offers, once a field is left (none left: every day).
  settled: (times, rule) => rangeDaysInRule({ start: null, rule, times }).times,
};

/**
 * Cases of a period (the schedule's, an exception's, or the « Horaires » of a task): one rule, or several cases each
 * with its « Début », and their hours, keeping the days their rule offers once a field is left (`rangeDaysInRule`).
 * @param {{ cases: ScheduleCase[], onChange: (cases: ScheduleCase[]) => void, start: string, caseStart?: CaseStart<ScheduleTimes> }} props Cases, their change, first day of their period, the day their rhythm counts from asked of the cases that need one (`RepetitionEditor`). Optional `caseStart`.
 * @returns {JSX.Element} Editor.
 */
export function ScheduleCases({ cases, onChange, start, caseStart }: { cases: ScheduleCase[]; onChange: (cases: ScheduleCase[]) => void; start: string; caseStart?: CaseStart<ScheduleTimes> }) {
  const [mode, setMode] = useState<RepetitionModeValue>(cases.length > 1 || cases.some((item) => item.start && item.start > start && !caseStart?.needed(item)) ? 'CASES' : 'RULE');
  return (
    <RepetitionEditor<ScheduleTimes>
      mode={mode}
      onModeChange={setMode}
      cases={cases.length ? cases : [newScheduleCase(start)]}
      onChange={onChange}
      start={start}
      multiple
      allowNone={false}
      durations={DURATION_UNITS}
      times={SCHEDULE_TIMES}
      endFirst
      caseStart={caseStart}
    />
  );
}

/**
 * Every repetition setting of a schedule, in the common modal: its cases (rule, length, hours), then its exceptions
 * (`PeriodExceptions`, folded): days and periods « supprimées » (no slot) or « modifiées » (cases of their own), each
 * with its reason, restored, a day of a case « supprimée » added as from the calendar (`hoursDayAdding`).
 * @param {{ draft: ScheduleRepetitionValue, setDraft: (value: ScheduleRepetitionValue) => void }} props Draft and its change.
 * @returns {JSX.Element} Settings.
 */
function ScheduleRepetitionEditor({ draft, setDraft }: { draft: ScheduleRepetitionValue; setDraft: (value: ScheduleRepetitionValue) => void }) {
  const start = draft.startDate || parisToday();
  return (
    <Stack gap="md">
      <ScheduleCases cases={draft.cases} onChange={(cases) => setDraft({ ...draft, cases })} start={start} />
      <Divider label="Exceptions (congés, horaires particuliers…)" labelPosition="left" />
      <PeriodExceptions
        header={
          <Text size="xs" c="dimmed">
            Pendant une exception modifiée, ses propres cas remplacent ceux du créneau ; supprimée, il n’y a rien.
          </Text>
        }
        exceptions={draft.exceptions}
        onChange={(exceptions) => setDraft({ ...draft, exceptions })}
        text={scheduleExceptionText}
        kinds={SCHEDULE_EXCEPTION_KINDS}
        changed={changedScheduleException}
        changeFields={(exception, set) => <ScheduleCases cases={exception.cases} start={exception.date} onChange={(cases) => set(scheduleException({ ...exception, cases }))} />}
        add={hoursDayAdding(draft, start, (exceptions) => setDraft({ ...draft, exceptions }))}
      />
    </Stack>
  );
}

/**
 * Period, cases and exceptions of a schedule in its form: the period right in the form, the summary of its cases and,
 * apart, of its exceptions (`ExceptionsSummary`); cases and exceptions changed in the common repetition modal.
 * @param {{ value: ScheduleRepetitionValue, onChange: (value: ScheduleRepetitionValue) => void, periodError?: ReactNode, error?: ReactNode }} props Value, its change, error of the period, error of the cases and exceptions. Optional errors.
 * @returns {JSX.Element} Fields.
 */
export function ScheduleRepetition({ value, onChange, periodError, error }: { value: ScheduleRepetitionValue; onChange: (value: ScheduleRepetitionValue) => void; periodError?: ReactNode; error?: ReactNode }) {
  return (
    <Stack gap="sm">
      <PeriodField
        label="Période"
        required="start"
        placeholder="À choisir"
        error={periodError}
        value={[value.startDate || null, value.endDate]}
        onChange={([startDate, endDate]) => startDate && onChange({ ...value, startDate, endDate })}
      />
      <RepetitionField<ScheduleRepetitionValue>
        label="Horaires"
        required
        // A rule out of the limits of its duration (a copy of an older one): told at once, applied only once fixed.
        error={error ?? [...value.cases, ...value.exceptions.flatMap((exception) => exception.cases)].map(scheduleCaseLimitError).find(Boolean)?.message}
        value={value}
        onChange={onChange}
        valid={(draft) => draft.cases.length > 0 && !exceptionOverlapError(draft.exceptions) && scheduleCasesApplicable([...draft.cases, ...draft.exceptions.flatMap((exception) => exception.cases)])}
        describe={(item) => item.cases.map((other) => describeScheduleCase(other, item.startDate || parisToday()))}
        exceptions={(item) => scheduleExceptionLines(item.exceptions)}
        editor={(draft, setDraft) => <ScheduleRepetitionEditor draft={draft} setDraft={setDraft} />}
      />
    </Stack>
  );
}
