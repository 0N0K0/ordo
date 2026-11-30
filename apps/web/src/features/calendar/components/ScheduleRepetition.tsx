import { AddItemButton } from '../../../components/actions/AddItemButton';
import { Checkbox, Divider, Group, Stack, Text, TextInput, Switch } from '@mantine/core';
import {
  type ScheduleCase,
  type ScheduleException,
  type ScheduleTimes,
  DURATION_UNITS,
  scheduleException,
  scheduleExceptionEnd,
  scheduleExceptionsError,
  withScheduleDay,
  withSkippedOccurrences,
  hoursLimits,
  hoursOverDaysKept,
  lastsWeeksOrMonths,
  nextRange,
  rangeChosenDays,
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
import { defaultScheduleTimes, describeScheduleCase, describeScheduleTimes, newScheduleCase, scheduleCasesApplicable, scheduleExceptionText } from '../lib/schedule-text';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { PeriodField } from '../../../components/inputs/PeriodField';
import { ExceptionsList, type ExceptionEntry, type ExceptionsAdd } from '../../../components/recurrence/ExceptionsList';
import { casesDayAdding, type ExceptionLine } from '../../../components/recurrence/exceptions';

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
            <Stack key={position} gap={4}>
              <Group gap={6} wrap="nowrap" align="flex-end">
                <TimeSlotFields name={`cas ${index + 1}`} value={rangeSpan(range)} onChange={(slot) => setRange(position, rangeOf(slot.start, slot.end, range))} />
                {/* eslint-disable-next-line no-restricted-syntax -- the editor of the hours, each one a TimeSlotFields. */}
                <RemoveButton label="Retirer" aria-label="Retirer ces horaires" size="sm" onClick={() => onChange({ ...value, ranges: value.ranges.filter((_, other) => other !== position) })} />
              </Group>
              {choices && (
                <DayChips
                  days={choices.days}
                  value={(rangeChosenDays(range, rule) ?? []).filter((day) => choices.days.includes(day))}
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
};

/**
 * Cases of a period (the schedule's, an exception's, or the « Horaires » of a task): one rule, or several cases each
 * with its « Début », and their hours.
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
 * Exceptions of a schedule in words, in its summary: each day or period « supprimée » or « modifiée »
 * (`scheduleExceptionText`).
 * @param {Pick<ScheduleRepetitionValue, 'exceptions'>} value Exceptions.
 * @returns {ExceptionLine[]} Lines.
 */
const scheduleExceptionLines = (value: Pick<ScheduleRepetitionValue, 'exceptions'>): ExceptionLine[] =>
  value.exceptions.map((exception, index) => ({ key: `exception-${index}`, day: exception.date, text: scheduleExceptionText(exception) }));

/** Keys given to the exceptions of a schedule in its list, one per exception object (`exceptionKeyOf`). */
interface ExceptionKeys {
  ids: WeakMap<ScheduleException, string>;
  next: number;
}

/**
 * Key of an exception in the list of a schedule: given once to its object, kept when it is replaced by its change
 * (`replaced`), so that a card keeps its place and its fold whatever its days become or the others do.
 * @param {ExceptionKeys} keys Keys given so far.
 * @param {ScheduleException} exception Exception.
 * @param {ScheduleException} [replaced] Exception it replaces. Optional.
 * @returns {string} Key.
 */
function exceptionKeyOf(keys: ExceptionKeys, exception: ScheduleException, replaced?: ScheduleException): string {
  const known = keys.ids.get(exception) ?? (replaced && keys.ids.get(replaced));
  const key = known ?? `exception-${(keys.next += 1)}`;
  keys.ids.set(exception, key);
  return key;
}

/**
 * Adding an occurrence « supprimée » to a schedule in `ExceptionsList`: a day of one of its cases (`casesDayAdding`:
 * each counted from its « Début », else from the first day) that no exception covers (its own cases hold there),
 * for every case that falls there, written as the calendar writes it (`withScheduleDay`).
 * @param {ScheduleRepetitionValue} value Period, cases and exceptions.
 * @param {(exceptions: ScheduleException[], added: ScheduleException) => void} onChange Exceptions with the day « supprimée », and the one added.
 * @returns {ExceptionsAdd} Adding.
 */
function scheduleDayAdding(value: ScheduleRepetitionValue, onChange: (exceptions: ScheduleException[], added: ScheduleException) => void): ExceptionsAdd {
  const start = value.startDate || parisToday();
  // Their days as the schedule counts them: its days « supprimée » take no place in a number of times.
  const ofCases = casesDayAdding(value.cases.map((item) => withSkippedOccurrences(item, value.exceptions)), start, () => undefined);
  return {
    ...ofCases,
    isDay: (day) => ofCases.isDay(day) && !value.exceptions.some((exception) => exception.date <= day && day <= scheduleExceptionEnd(exception)),
    onAdd: (day) => {
      const exceptions = withScheduleDay(value.exceptions, day);
      onChange(exceptions, exceptions.find((exception) => exception.date === day && !exception.to)!);
    },
  };
}

/**
 * Whether an exception is a day « supprimée » alone (no reason): shown as such in the list, without settings.
 * @param {ScheduleException} exception Exception.
 * @returns {boolean} A day deleted alone.
 */
const isDeletedDay = (exception: ScheduleException): boolean => exception.kind === 'NONE' && scheduleExceptionEnd(exception) === exception.date && !exception.label;

/**
 * Every repetition setting of a schedule, in the common modal: its cases (rule, length, hours), then its exceptions
 * (`ExceptionsList`, folded): the periods with cases of their own or without any (« rien »), and the « rien » days of
 * the rules, each restored.
 * @param {{ draft: ScheduleRepetitionValue, setDraft: (value: ScheduleRepetitionValue) => void }} props Draft and its change.
 * @returns {JSX.Element} Settings.
 */
function ScheduleRepetitionEditor({ draft, setDraft }: { draft: ScheduleRepetitionValue; setDraft: (value: ScheduleRepetitionValue) => void }) {
  const start = draft.startDate || parisToday();
  // The period whose start is being edited keeps its place in the list until the field is left.
  const [editing, setEditing] = useState<{ index: number; day: string } | null>(null);
  // Days deleted alone (when the modal opened, or added by « Supprimer une occurrence »): no settings, as the days
  // deleted from the rules showed; any exception changed since (a new object) keeps its settings.
  const [deletedDays, setDeletedDays] = useState<ReadonlySet<ScheduleException>>(() => new Set(draft.exceptions.filter(isDeletedDay)));
  const [keys] = useState<ExceptionKeys>(() => ({ ids: new WeakMap(), next: 0 }));
  const taken = scheduleExceptionsError(draft.exceptions);
  /**
   * Replaces an exception.
   * @param {number} index Exception.
   * @param {ScheduleException} next Exception instead.
   * @returns {void}
   */
  const setException = (index: number, next: ScheduleException) => {
    // The change keeps the key of the exception it replaces.
    exceptionKeyOf(keys, next, draft.exceptions[index]);
    setDraft({
      ...draft,
      exceptions: draft.exceptions.map((other, position) => (position === index ? next : other)),
    });
  };
  const entries: ExceptionEntry[] = draft.exceptions.map((exception, index) => {
      const none = exception.kind === 'NONE';
      const error = taken?.index === index ? taken.message : undefined;
      // A refusal shows the settings of its exception, where it is said.
      const plain = isDeletedDay(exception) && deletedDays.has(exception) && !error;
      return {
        key: exceptionKeyOf(keys, exception),
        day: editing?.index === index ? editing.day : exception.date,
        text: scheduleExceptionText(exception),
        onRestore: () => {
          setEditing(null);
          setDraft({ ...draft, exceptions: draft.exceptions.filter((_, position) => position !== index) });
        },
        body: plain ? undefined : (
          <>
            <Group gap={6} wrap="nowrap" align="flex-end">
              <PeriodField label="Période" size="xs" w={280} required error={error} value={[exception.date, scheduleExceptionEnd(exception)]}
                onChange={([from, to]) => {
                  if (!from || !to) return;
                  if (editing?.index !== index) setEditing({ index, day: exception.date });
                  setException(index, scheduleException({ ...exception, date: from, to }));
                }}
                onBlur={[() => setEditing(null), () => setEditing(null)]}
              />
              <TextInput
                label="Motif"
                size="xs"
                placeholder="Congés, formation…"
                style={{ flex: 1 }}
                value={exception.label}
                onChange={(event) => setException(index, { ...exception, label: event.currentTarget.value })}
              />
            </Group>
            <Checkbox
              size="xs"
              label="Rien (aucun créneau pendant cette période)"
              checked={none}
              onChange={(event) => setException(index, scheduleException({ ...exception, cases: event.currentTarget.checked ? [] : [newScheduleCase(exception.date)] }))}
            />
            {!none && <ScheduleCases cases={exception.cases} start={exception.date} onChange={(cases) => setException(index, scheduleException({ ...exception, cases }))} />}
          </>
        ),
      };
    });
  return (
    <Stack gap="md">
      <ScheduleCases cases={draft.cases} onChange={(cases) => setDraft({ ...draft, cases })} start={start} />
      <Divider label="Exceptions (congés, horaires particuliers…)" labelPosition="left" />
      <Text size="xs" c="dimmed">
        Pendant une période d’exception, ses propres cas remplacent ceux du créneau ; sans cas, il n’y a rien.
      </Text>
      <ExceptionsList
        entries={entries}
        add={scheduleDayAdding(draft, (exceptions, added) => {
          setDeletedDays(new Set([...deletedDays, added]));
          setDraft({ ...draft, exceptions });
        })}
        footer={
          <AddItemButton onClick={() => setDraft({ ...draft, exceptions: [...draft.exceptions, scheduleException({ date: parisToday(), label: 'Congés' })] })}>
            Ajouter une exception
          </AddItemButton>
        }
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
        valid={(draft) => draft.cases.length > 0 && !scheduleExceptionsError(draft.exceptions) && scheduleCasesApplicable([...draft.cases, ...draft.exceptions.flatMap((exception) => exception.cases)])}
        describe={(item) => item.cases.map((other) => describeScheduleCase(other, item.startDate || parisToday()))}
        exceptions={scheduleExceptionLines}
        editor={(draft, setDraft) => <ScheduleRepetitionEditor draft={draft} setDraft={setDraft} />}
      />
    </Stack>
  );
}
