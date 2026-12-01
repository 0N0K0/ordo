import { Group, Input, Stack, Switch, Text } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { TimeSlotFields } from '../../../components/inputs/TimeSlotFields';
import { LabelField } from '../../../components/inputs/LabelField';
import { useEffect, useRef } from 'react';
import { addDays, DAY_MINUTES, eventHoursOffered, eventHoursOn, lineEndDays, weekdayHoursOverlaps, weekdayHoursOverlapWarning, weekdayLineAt, eventRowKind, daysBetween, type WeekdayHours, exceptionOn, exceptionOverlapError, postponedRestoreRefusal, spanEnd, timeToMinutes, type Recurrence, DURATION_UNITS } from '@ordo/shared';
import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import { RuleEditor } from '../../../components/recurrence/RepetitionEditor';
import { PeriodField } from '../../../components/inputs/PeriodField';
import { ExceptionsSummary } from '../../../components/recurrence/ExceptionsSummary';
import { PeriodExceptions, type PeriodExceptionChange } from '../../../components/recurrence/PeriodExceptions';
import { ReasonField } from '../../../components/recurrence/ReasonField';
import { openRepetitionModal } from '../../../components/recurrence/open-repetition-modal';
import { useEventExceptions, type EventException, type EventExceptionChange, type EventExceptionsChange, type EventExceptionWritten } from '../api';
import { withTableExceptions } from '../lib/event-input';
import { eventExceptionLines } from '../lib/event-exceptions';
import { exceptionInWords, ruleDayAdding } from '../../../components/recurrence/exceptions';
import { EventWeekdayHours } from './EventWeekdayHours';

/** When an event takes place, and how it repeats. */
interface EventTiming {
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
  /** Other hours on some weekdays (« Horaires »). */
  weekdayHours: WeekdayHours[];
  recurrence: Recurrence | null;
}

/** Days and hours of an event or of one of its occurrences. */
interface EventDaysValue {
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
}

/**
 * Minutes an event with hours lasts, from its start to its end (over several days too).
 * @param {EventDaysValue} value Days and hours.
 * @returns {number} Minutes.
 */
const eventMinutes = (value: EventDaysValue) =>
  daysBetween(value.startDate, value.endDate) * DAY_MINUTES + timeToMinutes(value.endTime ?? '10:00') - timeToMinutes(value.startTime ?? '09:00');

/**
 * « Journée entière » and « Période » (days with their hours) of an event, or of one of its occurrences in the list of
 * its exceptions: each change given with whether the length of the days changed. With hours: its day and its time slot
 * (`TimeSlotFields`: start, duration, end and its day); the whole day: its period of days.
 * The time slot gives its changes without committing them (`commit` false), and commits once a field is left (`onCommit`).
 * @param {{ value: EventDaysValue, onChange: (changes: Partial<EventDaysValue>, length: boolean, commit?: boolean) => void, onCommit?: () => void, error?: string, size?: 'xs', maxMinutes?: number, hoursElsewhere?: boolean }} props Days, their change (committed unless `commit` is false), commit once a field of the time slot is left (optional), error (optional), smaller fields (optional), longest time slot (optional: none), hours read only, edited in « Horaires » (optional: false).
 * @returns {JSX.Element} Fields.
 */
function EventDays({
  value,
  onChange,
  onCommit,
  error,
  size,
  maxMinutes,
  hoursElsewhere = false,
}: {
  value: EventDaysValue;
  onChange: (changes: Partial<EventDaysValue>, length: boolean, commit?: boolean) => void;
  onCommit?: () => void;
  error?: string;
  size?: 'xs';
  maxMinutes?: number;
  hoursElsewhere?: boolean;
}) {
  return (
    <Stack gap="sm">
      <Switch
        label="Journée entière"
        size={size}
        checked={value.allDay}
        onChange={(event) => {
          const allDay = event.currentTarget.checked;
          onChange({ allDay, startTime: allDay ? null : '09:00', endTime: allDay ? null : '10:00' }, false);
        }}
      />
      {value.allDay ? (
        <PeriodField
          label="Période"
          required
          weekday
          keepLength
          size={size}
          value={[value.startDate, value.endDate]}
          error={error}
          onChange={([startDate, endDate]) => {
            if (!startDate || !endDate) return;
            onChange({ startDate, endDate }, daysBetween(startDate, endDate) !== daysBetween(value.startDate, value.endDate));
          }}
        />
      ) : (
        <Stack gap={4}>
          <Group gap="sm" align="flex-start" wrap="wrap">
            <DateField
              label="Jour"
              required
              size={size ?? 'xs'}
              w={150}
              value={value.startDate}
              // Another day keeps its length: the end moves as much.
              onChange={(startDate) => startDate && onChange({ startDate, endDate: addDays(startDate, daysBetween(value.startDate, value.endDate)) }, false)}
            />
            {hoursElsewhere ? (
              <Text size="sm" mt={24}>
                {value.startTime}–{value.endTime} · à modifier dans « Horaires »
              </Text>
            ) : (
              <TimeSlotFields
                name="évènement"
                maxMinutes={maxMinutes}
                value={{ start: value.startTime ?? '09:00', minutes: eventMinutes(value) }}
                onChange={(slot) => {
                  const endDate = addDays(value.startDate, slot.end.days);
                  onChange({ startTime: slot.start, endTime: slot.end.time, endDate }, endDate !== value.endDate, false);
                }}
                onCommit={onCommit}
              />
            )}
          </Group>
          {error && <Input.Error>{error}</Input.Error>}
        </Stack>
      )}
    </Stack>
  );
}

/** Kinds an exception of an event may take from the list: « supprimée », « annulée », « modifiée » (other hours). */
const EVENT_EXCEPTION_KINDS = ['NONE', 'CANCELLED', 'MOVED'] as const;

/**
 * Exceptions of a series edited in their modal: its rule (its rhythm, the days offered), its occurrences restored,
 * changed alone, and those written from the list (a day or a period, kept apart from its rule in its table once saved).
 */
interface ExceptionsDraft {
  rule: Recurrence;
  restored: string[];
  changed: Record<string, EventExceptionChange>;
  written: EventExceptionWritten[];
}

/**
 * An exception of the table of a series as the list writes it (a period, or a day written from the list): its days,
 * kind, reason and, « modifiée », its hours.
 * @param {EventException} exception Exception.
 * @returns {EventExceptionWritten} Exception.
 */
const writtenOf = (exception: EventException): EventExceptionWritten => ({
  date: exception.date,
  to: exception.to,
  kind: eventRowKind(exception),
  reason: exception.reason,
  allDay: exception.allDay,
  startTime: exception.startTime,
  endTime: exception.endTime,
});

/** Days and hours of a series: its first hours and its other hours by weekday (« Horaires »). */
type SeriesDays = EventDaysValue & { weekdayHours?: readonly WeekdayHours[] };

/**
 * An exception written from the list once changed in its card: its period, kind or reason; « modifiée », its hours
 * (those of the series on its first day at first, `eventHoursOn`).
 * @param {EventExceptionWritten} exception Exception.
 * @param {PeriodExceptionChange} changes Changes.
 * @param {SeriesDays} series Days and hours of the series.
 * @returns {EventExceptionWritten} Exception.
 */
function changedWritten(exception: EventExceptionWritten, changes: PeriodExceptionChange, series: SeriesDays): EventExceptionWritten {
  const next = { ...exception, ...changes };
  const moved = next.kind === 'MOVED';
  const hours = eventHoursOn(series, next.date);
  return {
    ...next,
    to: next.to && next.to > next.date ? next.to : null,
    allDay: moved ? (exception.allDay ?? series.allDay) : null,
    startTime: moved ? (exception.startTime ?? hours.startTime) : null,
    endTime: moved ? (exception.endTime ?? hours.endTime) : null,
  };
}

/**
 * Hours of an exception « modifiée » written from the list: « Journée entière », or its time slot (`TimeSlotFields`,
 * its start and end; a period never moves its days).
 * @param {{ value: EventExceptionWritten, onChange: (value: EventExceptionWritten) => void }} props Exception, its change.
 * @returns {JSX.Element} Fields.
 */
function WrittenHours({ value, onChange }: { value: EventExceptionWritten; onChange: (value: EventExceptionWritten) => void }) {
  const start = value.startTime ?? '09:00';
  const end = value.endTime ?? '10:00';
  return (
    <Group gap="sm" align="flex-end">
      <Switch size="xs" mb={6} label="Journée entière" checked={Boolean(value.allDay)} onChange={(event) => onChange({ ...value, allDay: event.currentTarget.checked, startTime: event.currentTarget.checked ? null : start, endTime: event.currentTarget.checked ? null : end })} />
      {!value.allDay && (
        <TimeSlotFields
          name="exception"
          value={{ start, minutes: (timeToMinutes(end) - timeToMinutes(start) + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES }}
          onChange={(slot) => onChange({ ...value, startTime: slot.start, endTime: slot.end.time })}
        />
      )}
    </Group>
  );
}

/**
 * Exceptions of a recurring event in its modal: its occurrences deleted, cancelled or changed alone
 * (`useEventExceptions`, its table): a day each restored by « Rétablir », or changed in its card (label, days and
 * hours, reason); the periods, and the exceptions added (« Ajouter une exception » over a period, « Supprimer une
 * occurrence » a day of its rule read with its exceptions: `withTableExceptions`), in the common list
 * (`PeriodExceptions`: « supprimée », « annulée », « modifiée » with other hours, a reason); all saved on « Appliquer »,
 * with the repetition, all or nothing. A postponed one is not restored (`postponedRestoreRefusal`).
 * @param {{ eventId: string | null, draft: ExceptionsDraft, setDraft: (draft: ExceptionsDraft) => void, start: string, series: SeriesDays }} props Event (none: a new one), draft, its change, first day of the series, days and hours of the series.
 * @returns {JSX.Element} List.
 */
function EventExceptions({ eventId, draft, setDraft, start, series }: { eventId: string | null; draft: ExceptionsDraft; setDraft: (draft: ExceptionsDraft) => void; start: string; series: SeriesDays }) {
  const { data: exceptions } = useEventExceptions(eventId);
  // Days of the table edited in their cards; its periods (and those written here) in the common list.
  const days = (exceptions ?? []).filter((exception) => !exception.to && !draft.restored.includes(exception.date) && !draft.written.some((item) => item.date === exception.date));
  const others = days.map((exception): ExceptionEntry => {
    const change = draft.changed[exception.date];
    // Changed in its card: its line says so before it is saved (other hours as soon as they differ from those it had).
    const hoursChanged = change !== undefined && (change.allDay !== exception.allDay || (change.startTime ?? null) !== exception.startTime || (change.endTime ?? null) !== exception.endTime || daysBetween(change.startDate, change.endDate) !== daysBetween(exception.startDate, exception.endDate));
    const shown = change ? { ...exception, ...change, reason: change.reason ?? exception.reason, otherHours: exception.otherHours || hoursChanged, changed: exception.changed || change.label !== exception.label } : exception;
    const [line] = eventExceptionLines([shown]);
    // Changed alone: its label, days and hours, as « Cette occurrence » changes them, and its reason.
    const own: EventExceptionChange = change ?? { date: exception.date, reason: exception.reason, label: exception.label, allDay: exception.allDay, startDate: exception.startDate, startTime: exception.startTime, endDate: exception.endDate, endTime: exception.endTime };
    const edit = (changes: Partial<EventExceptionChange>) => setDraft({ ...draft, changed: { ...draft.changed, [exception.date]: { ...own, ...changes } } });
    return {
      ...line,
      onRestore: exception.postponedTo
        ? undefined
        : () => {
            const changed = Object.fromEntries(Object.entries(draft.changed).filter(([day]) => day !== exception.date));
            setDraft({ ...draft, restored: [...draft.restored, exception.date], changed });
          },
      body: exception.cancelled ? undefined : exception.postponedTo ? (
        <Text size="xs" c="dimmed">
          {postponedRestoreRefusal(exception.postponedTo)}
        </Text>
      ) : (
        <Stack gap="xs">
          <Group gap={6} wrap="nowrap" align="flex-end">
            <LabelField size="xs" sticky={false} value={own.label} onChange={(event) => edit({ label: event.currentTarget.value })} />
            <ReasonField value={own.reason} onChange={(reason) => edit({ reason })} />
          </Group>
          <EventDays size="xs" value={{ ...own, startTime: own.startTime ?? null, endTime: own.endTime ?? null }} onChange={(changes) => edit(changes)} />
        </Stack>
      ),
    };
  });
  // Its rule read with its exceptions as they will be: the days offered up to the real end of a series « N fois ».
  const rule = withTableExceptions(draft.rule, exceptions ?? [], { restored: draft.restored, changed: [], written: draft.written });
  const adding = ruleDayAdding(rule, start, () => undefined);
  const written = draft.written;
  return (
    <PeriodExceptions
      exceptions={written}
      onChange={(next) => setDraft({ ...draft, written: next })}
      text={(item) => exceptionInWords(item, item.kind === 'MOVED' ? ['autres horaires'] : [])}
      kinds={EVENT_EXCEPTION_KINDS}
      changed={(item, changes) => changedWritten(item, changes, series)}
      changeFields={(item, set) => <WrittenHours value={item} onChange={set} />}
      onRestore={(item) => {
        // One of its table goes on « Appliquer »; one written here only is dropped.
        const stored = (exceptions ?? []).some((exception) => exception.date === item.date);
        setDraft({ ...draft, written: written.filter((other) => other !== item), restored: stored ? [...draft.restored, item.date] : draft.restored });
      }}
      others={others}
      taken={days.map((exception) => ({ date: exception.date }))}
      add={{
        ...adding,
        isDay: (day) => adding.isDay(day) && !exceptionOn(rule, day),
        onAdd: (day) => setDraft({ ...draft, written: [...written, { date: day, kind: 'NONE' }] }),
      }}
    />
  );
}

/**
 * Days, hours and repetition of an event, right in its panel (no modal): the whole day, the start and the end, then
 * the rule (its end) and the length of each occurrence of an all-day event, then its exceptions (`ExceptionsSummary`:
 * its occurrences deleted, cancelled or changed alone (its table, a day or a period), restored, changed or written in
 * their modal, on « Appliquer » (refused while two share a day): given to `onExceptions`, saved with the repetition,
 * all or nothing). Each change is given at once
 * (`onChange`); `onCommit` follows a choice at once (a frequency, a weekday, the period…) and a number once it is left
 * (the interval, the count…): the event panel saves then. A weekly event on several weekdays, with hours, on a single
 * day (`eventHoursOffered`), has its « Horaires » after its rule (`EventWeekdayHours`: other hours on some weekdays).
 * With `ruleLocked` (one occurrence of a series edited alone), only its days and hours: the rule is the one of the
 * series.
 * @param {{ value: EventTiming, onChange: (value: EventTiming) => void, onCommit?: () => void, ruleStart: string, error?: string, hoursError?: (index: number) => string | undefined, ruleLocked?: boolean, eventId?: string | null, onExceptions?: (change: EventExceptionsChange) => void, pending?: readonly EventExceptionWritten[] }} props Timing, its change, its commit (`always`: saved even unchanged), first day of the series, error, error of a line of its « Horaires », rule not editable, event saved (its exceptions), exceptions restored, changed and written to send with the save of the repetition, exceptions written not saved yet (a new event, created with them). Optional.
 * @returns {JSX.Element} Fields.
 */
export function EventRepetition({
  value,
  onChange,
  onCommit,
  ruleStart,
  error,
  hoursError,
  ruleLocked = false,
  eventId = null,
  onExceptions,
  pending = [],
}: {
  value: EventTiming;
  onChange: (value: EventTiming) => void;
  onCommit?: (always?: boolean) => void;
  ruleStart: string;
  error?: string;
  hoursError?: (index: number) => string | undefined;
  ruleLocked?: boolean;
  eventId?: string | null;
  onExceptions?: (change: EventExceptionsChange) => void;
  pending?: readonly EventExceptionWritten[];
}) {
  const { data: exceptions } = useEventExceptions(ruleLocked || !value.recurrence ? null : eventId);
  /**
   * Changes the days, keeping the end after the start (and the length of an occurrence of the rule).
   * @param {Partial<EventTiming>} changes Changes.
   * @returns {void}
   */
  const set = (changes: Partial<EventTiming>) => onChange({ ...value, ...changes });
  // The timing as it is now, read when the exceptions modal applies (saves may have come back meanwhile).
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  /**
   * Changes the days or hours from a choice: given, then committed.
   * @param {Partial<EventTiming>} changes Changes.
   * @returns {void}
   */
  const choose = (changes: Partial<EventTiming>) => {
    set(changes);
    onCommit?.();
  };
  const offered = ruleLocked ? null : eventHoursOffered(value);
  const span = daysBetween(value.startDate, value.endDate);
  // A day of a line of its « Horaires » (as dragging it): its day and hours are those of the line of its weekday.
  const lineAt = offered && !value.allDay ? weekdayLineAt(value, value.startDate) : -1;
  const line = lineAt >= 0 ? value.weekdayHours[lineAt] : null;
  const shown = line ? { ...value, startTime: line.startTime, endTime: line.endTime, endDate: addDays(value.startDate, lineEndDays(line)) } : value;
  /**
   * Changes of its day and hours, a day of a line: its hours go to the line (a night when the end is not after the
   * start), its days keep the length of the event; the whole day, the event's own.
   * @param {Partial<EventDaysValue>} changes Changes.
   * @returns {Partial<EventTiming>} Changes of the event.
   */
  const ofDay = (changes: Partial<EventDaysValue>): Partial<EventTiming> => {
    if (!line || changes.allDay !== undefined) return changes;
    const { startTime, endTime, ...rest } = changes;
    const lines = startTime && endTime ? value.weekdayHours.map((item, index) => (index === lineAt ? { ...item, startTime, endTime } : item)) : value.weekdayHours;
    // The end of the line is told by its hours: the days of the event keep their length.
    return { ...rest, endDate: addDays(rest.startDate ?? value.startDate, span), weekdayHours: lines };
  };
  const days = (
    <EventDays
      value={shown}
      error={error}
      // With « Horaires », each line 24 hours at most (a night ends the next day).
      maxMinutes={offered && value.weekdayHours.length ? DAY_MINUTES : undefined}
      // A day of the first hours: they are edited in « Horaires » only (one place).
      hoursElsewhere={Boolean(offered) && !value.allDay && value.weekdayHours.length > 0 && !line}
      onChange={(dayChanges, dayLength, commit = true) => {
        const changes = ofDay(dayChanges);
        const length = dayLength && !line;
        // Hours of its own, or other days of its own: the length of the rule follows them.
        const next = { ...changes, ...(value.recurrence && (changes.allDay === false || (length && value.recurrence.duration)) ? { recurrence: { ...value.recurrence, duration: null } } : {}) };
        // The time slot commits once a field is left (a number typed is not saved at each digit).
        if (commit) choose(next);
        else set(next);
      }}
      onCommit={onCommit}
    />
  );
  if (ruleLocked) return days;
  const rule = value.recurrence;
  return (
    <Stack gap="sm">
      {days}
      <RuleEditor
        rule={rule}
        onChange={(next) => {
          // A length of the rule sets the end of the event (its first occurrence).
          const duration = next?.duration;
          set({ recurrence: next, ...(duration && value.allDay ? { endDate: spanEnd(duration, value.startDate) } : {}) });
        }}
        onCommit={onCommit}
        start={ruleStart}
        durations={value.allDay && rule ? DURATION_UNITS : undefined}
      />
      {offered && value.startTime && value.endTime && (
        <EventWeekdayHours
          days={offered}
          first={{ startTime: value.startTime, endTime: value.endTime, minutes: eventMinutes(value) }}
          onFirstChange={(slot) => set({ startTime: slot.start, endTime: slot.end.time, endDate: addDays(value.startDate, slot.end.days) })}
          warning={weekdayHoursOverlapWarning(weekdayHoursOverlaps(value))}
          value={value.weekdayHours}
          onChange={(weekdayHours) => set({ weekdayHours })}
          onChoose={(weekdayHours) => choose({ weekdayHours })}
          onCommit={onCommit}
          errorOf={hoursError}
        />
      )}
      {rule && (
        <ExceptionsSummary
          lines={[
            ...pending.map((item) => ({ key: `pending-${item.date}`, day: item.date, to: item.to, text: exceptionInWords(item, item.kind === 'MOVED' ? ['autres horaires'] : []) })),
            ...eventExceptionLines(exceptions ?? []),
          ]}
          showEmpty
          onEdit={() => {
            // Its periods (and those not saved yet) in the common list; its days in their cards.
            const initial = (exceptions ?? []).filter((exception) => exception.to).map(writtenOf);
            openRepetitionModal<ExceptionsDraft>({
              title: 'Exceptions de la répétition',
              value: { rule, restored: [], changed: {}, written: [...initial, ...pending] },
              editor: (draft, setDraft) => <EventExceptions eventId={eventId} draft={draft} setDraft={setDraft} start={ruleStart} series={value} />,
              valid: (draft) =>
                Object.values(draft.changed).every((change) => change.label.trim() !== '') &&
                !exceptionOverlapError([...(exceptions ?? []).filter((exception) => !exception.to && !draft.restored.includes(exception.date) && !draft.written.some((item) => item.date === exception.date)), ...draft.written]),
              onApply: ({ restored, changed, written }) => {
                // Those of its table changed or moved to other days: the first ones written anew, the others restored.
                const kept = new Set(initial.filter((item) => written.some((other) => JSON.stringify(other) === JSON.stringify(item))).map((item) => item.date));
                const moved = initial.filter((item) => !kept.has(item.date) && !restored.includes(item.date) && !written.some((other) => other.date === item.date)).map((item) => item.date);
                const fresh = eventId ? written.filter((item) => !kept.has(item.date)) : written;
                const given = { restored: [...restored, ...moved], changed: Object.values(changed), written: fresh };
                const carried = given.restored.length > 0 || given.changed.length > 0 || fresh.length > 0;
                // Those of a new event not saved yet are replaced, none left too.
                if (carried || pending.length) onExceptions?.(given);
                onChange({ ...latest.current });
                // Saved even without another change when exceptions go with it.
                onCommit?.(carried);
              },
            });
          }}
        />
      )}
    </Stack>
  );
}
