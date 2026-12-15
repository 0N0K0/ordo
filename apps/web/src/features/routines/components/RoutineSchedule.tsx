import { bindsHeirs, exceptionKey, exceptionOverlapError, exceptionsOfKind, normalizedExceptions, routineHasHours, withExceptions, writtenFromList, type Reminder, type RoutineException } from '@ordo/shared';
import { InheritedField, type InheritedFieldState } from '../../../components/inheritance/InheritedField';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { AddItemButton } from '../../../components/actions/AddItemButton';
import { useSlotChoices } from '../../calendar/hooks/use-slot-sources';
import { TravelTimes } from '../../geo/components/TravelTimes';
import { Checkbox, Group, Stack, Text } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import {
  momentsInOpening,
  momentWeekdaysOffered,
  rangeDayLabel,
  opensFits,
  OPENS_MISFIT,
  opensLimits,
  readOpens,
  routineCaseMomentsOn,
  routineRuleLimitError,
  readSlotCondition,
  routineSchedule,
  endDayText,
  type RoutineOpens,
  type SlotCondition,
  type Recurrence,
  type RepetitionCase,
  type RoutineCase,
  type RoutineSlot,
} from '@ordo/shared';
import { useState, type ReactNode } from 'react';
import { RepetitionEditor, type RepetitionModeValue, type RepetitionTimes } from '../../../components/recurrence/RepetitionEditor';
import { RepetitionField, RepetitionModal } from '../../../components/recurrence/RepetitionField';
import type { ExceptionsAdd } from '../../../components/recurrence/ExceptionsList';
import { PeriodExceptions, type PeriodExceptionChange } from '../../../components/recurrence/PeriodExceptions';
import { casesDayAdding, changedRuleException, exceptionInWords, inheritedExceptionLine, ruleDayAdding } from '../../../components/recurrence/exceptions';
import { useParentRoutineLink, useRoutineMoveEntries } from '../hooks/use-routine-exceptions';
import { parisToday } from '../../../lib/dates';
import { EventLocation } from '../../geo/components/EventLocation';
import { addressOf } from '../../geo/lib/location';
import { useFormLocation } from '../../geo/hooks/use-location-draft';
import { OpensOnInput } from './OpensOnInput';
import { opensText } from '../lib/opens-format';
import { SlotConditionBuilder } from '../../calendar/components/SlotConditionBuilder';
import { describeSlotCondition } from '../../calendar/lib/slot-condition-text';
import {
  DAILY,
  deletedLines,
  describeMoments,
  inheritedDeletedOf,
  inheritedRoutineExceptionsOf,
  isInheritedException,
  listedOf,
  occurrenceChangesOf,
  occurrenceBoundByParent,
  restoredListed,
  routineExceptionLines,
  routineMoveDetails,
  exceptionMomentTimes,
  routineRepetitionLines,
  ruleOf,
} from '../lib/routine-format';
import type { Routine } from '../api';
import { RoutineRemindersField } from '../../../components/inputs/ItemReminders';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { SlotTimesFields } from './SlotTimesFields';
import { DayChips } from '../../../components/inputs/DayChips';
import { ROUTINE_REPETITION_KEYS } from '../lib/routine-inheritance';
import { useItemKeys } from '../../../hooks/use-item-keys';

/** Time and place fields of a routine. */
interface RoutineScheduleValues {
  startDate: string;
  recurrence: Recurrence;
  cases: RoutineCase[];
  /** Following its rule: on or out of calendar schedules, in groups (none: any time). */
  slotCondition: SlotCondition | null;
  /** Times of the day following its rule. */
  moments: RoutineSlot[];
  opensOn: RoutineOpens | null;
  /** Its exceptions of its list (`listedOf`: « supprimées », « annulées » or with other times, a day or a period), edited with its repetition; those written by the actions on an occurrence apart. */
  exceptions: RoutineException[];
  reminders: Reminder[];
  location: string;
  locationLat: number | null;
  locationLon: number | null;
  travelBefore: number;
  travelAfter: number;
}

/** How a routine repeats, as edited: its first day, its mode, rule, cases, schedules, moments and « Ouverture ». */
type RoutineRepetitionValue = Pick<RoutineScheduleValues, 'startDate' | 'recurrence' | 'cases' | 'slotCondition' | 'moments' | 'opensOn' | 'exceptions'> & {
  mode: RepetitionModeValue;
  /** Keys of the exceptions restored in the draft (`exceptionKey`): removed once it is applied. */
  restoredExceptions?: string[];
};

/** Times of a rule or a case of a routine: its moments, its condition on calendar schedules, its « Ouverture ». */
interface RoutineTimes {
  moments: RoutineSlot[];
  condition: SlotCondition | null;
  opens: RoutineOpens | null;
}

/** A moment from the start to the end of the day. */
const ANY_TIME: RoutineSlot = { fromTime: null, dueTime: null, optional: false };

/**
 * Times of the day of a routine: from when and by when (each optional), optional or not, as many as needed;
 * when its occurrences can fall on several weekdays (`days`: `momentWeekdaysOffered`), the weekdays each one starts on
 * (`DayChips`, as the hours of a case; none ticked: every day). Each change is given at once; `onCommit` follows a
 * choice at once (« Facultatif », a day, a moment added or removed), and an hour once it is left.
 * @param {{ moments: RoutineSlot[], onChange: (moments: RoutineSlot[]) => void, index: number, days?: readonly number[] | null, allowEmpty?: boolean, onCommit?: () => void }} props Moments, their change, case number, weekdays offered (none: a single weekday), none allowed (one per slot of the schedules), commit. Optional `days`, `allowEmpty`, `onCommit`.
 * @returns {JSX.Element} Moments.
 */
function MomentsEditor({
  moments,
  onChange,
  index,
  days = null,
  allowEmpty = false,
  onCommit,
}: {
  moments: RoutineSlot[];
  onChange: (moments: RoutineSlot[]) => void;
  index: number;
  days?: readonly number[] | null;
  allowEmpty?: boolean;
  onCommit?: () => void;
}) {
  const momentKeys = useItemKeys<RoutineSlot>().keysOf(moments);
  /**
   * Changes a moment.
   * @param {number} position Its index.
   * @param {Partial<RoutineSlot>} changes Changes.
   * @returns {void}
   */
  const update = (position: number, changes: Partial<RoutineSlot>) => onChange(moments.map((moment, other) => (other === position ? { ...moment, ...changes } : moment)));
  /**
   * Gives moments changed by a choice, then commits them.
   * @param {RoutineSlot[]} next Moments.
   * @returns {void}
   */
  const choose = (next: RoutineSlot[]) => {
    onChange(next);
    onCommit?.();
  };
  return (
    <LabeledField label="Moments de la journée">
      {moments.map((moment, position) => (
        <Stack key={momentKeys[position]} gap={4}>
          <Group gap={6} wrap="nowrap">
            <SlotTimesFields value={moment} onChange={(times) => update(position, times)} name={`moment ${position + 1}, cas ${index + 1}`} onBlur={onCommit} />
            <Checkbox
              size="xs"
              label="Facultatif"
              checked={moment.optional}
              onChange={(event) => choose(moments.map((other, at) => (at === position ? { ...other, optional: event.currentTarget.checked } : other)))}
            />
            {(allowEmpty || moments.length > 1) && (
              <RemoveButton label="Retirer" size="sm" aria-label={`Retirer le moment ${position + 1}`} onClick={() => choose(moments.filter((_, other) => other !== position))} />
            )}
          </Group>
          {days && (
            <DayChips
              days={days}
              value={(moment.onWeekdays ?? []).filter((day) => days.includes(day))}
              onChange={(chosen) => choose(moments.map((other, at) => (at === position ? { ...other, onWeekdays: chosen.length ? chosen : undefined } : other)))}
              label={(day) => rangeDayLabel('WEEKDAYS', day)}
            />
          )}
        </Stack>
      ))}
      {allowEmpty && !moments.length && (
        <Text size="xs" c="dimmed">
          Aucun : chaque horaire des créneaux choisis est un moment.
        </Text>
      )}
      <AddItemButton onClick={() => choose([...moments, ANY_TIME])}>Ajouter un moment</AddItemButton>
    </LabeledField>
  );
}

/**
 * « Ouverture » while it fits the frequency of its rule (none otherwise): what the moments are kept to (`momentsInOpening`).
 * @param {RoutineOpens | null} opens « Ouverture ».
 * @param {Recurrence | null} rule Rule.
 * @returns {RoutineOpens | null} « Ouverture ».
 */
const fittingOpens = (opens: RoutineOpens | null, rule: Recurrence | null) => (opens && rule && opensFits(opens, rule.frequency) ? opens : null);

/**
 * Moments and condition of the rule or cases of a routine, for the common repetition editor: committed (a panel saved
 * field by field) once chosen, an hour or a number once left, a condition at once.
 * @param {Map<string, string>} names Names of the calendar schedules.
 * @returns {RepetitionTimes<RoutineTimes>} Times.
 */
const routineTimes = (names: Map<string, string>): RepetitionTimes<RoutineTimes> => ({
  // The days of its moments kept to those its occurrences can fall on, once a field is left (none left: every day).
  settled: (times, rule) => ({ ...times, moments: momentsInOpening(times.moments, rule, fittingOpens(times.opens, rule)) }),
  render: (times, onChange, index, rule, onCommit) => (
    <Stack gap="sm">
      <OpensOnInput
        frequency={rule?.frequency ?? 'DAILY'}
        value={times.opens}
        onChange={(opens) => onChange({ ...times, opens })}
        onCommit={onCommit}
        // Kept when the frequency changes, its error said until it is changed (the save refused).
        error={times.opens && rule && !opensFits(times.opens, rule.frequency) ? OPENS_MISFIT : undefined}
      />
      <MomentsEditor moments={times.moments} onChange={(moments) => onChange({ ...times, moments })} index={index} days={momentWeekdaysOffered(rule, times.opens)} onCommit={onCommit} />
      <SlotConditionBuilder
        item="routine"
        value={times.condition}
        onChange={(condition) => {
          onChange({ ...times, condition });
          onCommit?.();
        }}
      />
    </Stack>
  ),
  limits: (times) => opensLimits(times.opens),
  describe: (times, rule) =>
    [describeMoments(times.moments, momentWeekdaysOffered(rule, times.opens)), describeSlotCondition(times.condition, names), times.opens && rule && opensText(times.opens, rule.frequency) && `dès ${opensText(times.opens, rule.frequency)}`]
      .filter(Boolean)
      .join(' · '),
  empty: () => ({ moments: [ANY_TIME], condition: null, opens: null }),
});

/**
 * Cases of the common editor of a routine as edited: its rule and moments (one rule), or its cases.
 * @param {RoutineRepetitionValue} value Repetition.
 * @returns {RepetitionCase<RoutineTimes>[]} Cases.
 */
function editedCases(value: RoutineRepetitionValue): RepetitionCase<RoutineTimes>[] {
  if (value.mode === 'CASES')
    return value.cases.map((item) => ({ start: item.from, rule: item.recurrence, times: { moments: item.slots, condition: item.condition ?? null, opens: readOpens(item.opens) } }));
  return [
    { start: null, rule: value.recurrence, times: { moments: value.moments.length ? value.moments : [ANY_TIME], condition: value.slotCondition, opens: value.opensOn } },
  ];
}

/**
 * Repetition with the cases of the common editor: each « Ouverture » kept while it fits its rule (the days of the
 * moments are kept to their occurrences once a field is left: `settled` of `routineTimes`).
 * @param {RoutineRepetitionValue} value Repetition.
 * @param {RepetitionCase<RoutineTimes>[]} cases Cases edited.
 * @returns {RoutineRepetitionValue} Repetition.
 */
function withEditedCases(value: RoutineRepetitionValue, cases: RepetitionCase<RoutineTimes>[]): RoutineRepetitionValue {
  if (value.mode === 'CASES')
    return {
      ...value,
      cases: cases.map((item) => ({
        from: item.start,
        recurrence: item.rule ?? DAILY,
        slots: item.times.moments,
        condition: item.times.condition,
        opens: item.times.opens,
      })),
    };
  const recurrence = cases[0]?.rule ?? value.recurrence;
  // Kept as chosen, its error said when it no longer fits the frequency (`OPENS_MISFIT`).
  const opensOn = cases[0]?.times.opens ?? null;
  return {
    ...value,
    recurrence,
    moments: cases[0]?.times.moments ?? value.moments,
    slotCondition: cases[0]?.times.condition ?? null,
    opensOn,
  };
}

/**
 * Occurrences « supprimées » some rules hold (read with them to add one, `ruleDayAdding`, `casesDayAdding`), one per
 * day: those the repetition of a routine keeps apart from its rules.
 * @param {readonly (Recurrence | null | undefined)[]} rules Rules.
 * @returns {RoutineException[]} Exceptions « supprimée ».
 */
const deletedExceptions = (rules: readonly (Recurrence | null | undefined)[]): RoutineException[] =>
  normalizedExceptions(rules.flatMap((rule) => exceptionsOfKind(rule, 'NONE'))).map((exception) => ({ ...exception, times: null }));
/** Kinds an exception of a routine takes from its list: « supprimée », « annulée », « modifiée » (other times). */
const ROUTINE_LIST_KINDS = ['NONE', 'CANCELLED', 'MOVED'] as const;

/**
 * Exception of a routine once changed in its list (`changedRuleException`): « modifiée » with its times of the day
 * (those of its moments at first), the others without.
 * @param {RoutineException} exception Exception.
 * @param {PeriodExceptionChange} changes Its period, kind or reason.
 * @param {readonly RoutineSlot[]} moments Moments of its day (of its rule, or of the cases due that day).
 * @returns {RoutineException} Exception.
 */
const changedRoutineException = (exception: RoutineException, changes: PeriodExceptionChange, moments: readonly RoutineSlot[]): RoutineException => {
  const next = changedRuleException(exception, changes);
  return { ...next, times: next.kind === 'MOVED' ? exceptionMomentTimes(exception.times, moments) : null };
};

/**
 * Times of the day of an exception « modifiée » of a routine, one per moment of its day (of its rule, or of the cases
 * due that day: `SlotTimesFields`, within the day).
 * @param {{ exception: RoutineException, moments: readonly RoutineSlot[], onChange: (exception: RoutineException) => void }} props Exception, moments of its day, its change.
 * @returns {JSX.Element} Fields.
 */
function RoutineChangedTimes({ exception, moments, onChange }: { exception: RoutineException; moments: readonly RoutineSlot[]; onChange: (exception: RoutineException) => void }) {
  const times = exceptionMomentTimes(exception.times, moments);
  const timeKeys = useItemKeys<(typeof times)[number]>().keysOf(times);
  return (
    <LabeledField label="Horaires">
      {times.map((item, index) => (
        <SlotTimesFields
          key={timeKeys[index]}
          sameDay
          name={`moment ${index + 1}`}
          value={item ?? { fromTime: null, dueTime: null }}
          onChange={({ fromTime, dueTime }) => onChange({ ...exception, times: times.map((other, position) => (position === index ? { fromTime, dueTime } : other)) })}
        />
      ))}
    </LabeledField>
  );
}

/**
 * Every repetition setting of a routine: its first day (unless its panel shows it apart), then one rule or cases, each
 * with its moments and its condition on calendar schedules; its « Ouverture ». In the common modal (a table cell), or
 * right in the panel with `onCommit` (called once a value is chosen, an hour or a number left).
 * @param {{ draft: RoutineRepetitionValue, setDraft: (value: RoutineRepetitionValue) => void, names: Map<string, string>, withStart?: boolean, onCommit?: () => void }} props Draft, its change, names of the schedules, first day asked (default true), commit. Optional.
 * @returns {JSX.Element} Settings.
 */
function RoutineRepetitionEditor({
  draft,
  setDraft,
  names,
  withStart = true,
  onCommit,
  routine,
  withExceptionsList = true,
}: {
  draft: RoutineRepetitionValue;
  setDraft: (value: RoutineRepetitionValue) => void;
  names: Map<string, string>;
  withStart?: boolean;
  onCommit?: () => void;
  routine?: Routine;
  withExceptionsList?: boolean;
}) {
  const start = draft.startDate || parisToday();
  const moveEntries = useRoutineMoveEntries(routine, {
    restored: draft.restoredExceptions ?? [],
    onRestore: (key) => setDraft({ ...draft, restoredExceptions: [...(draft.restoredExceptions ?? []), key] }),
  });
  // Those it takes from its parent: shown read only, never written on it.
  const inheritedDeleted = routine ? inheritedDeletedOf(routine) : [];
  const parent = useParentRoutineLink(routine);
  // Occurrences « supprimées » of its parent bind it: changed from its parent only.
  const inheritedLines = deletedLines(inheritedDeleted).map((line) => ({ ...inheritedExceptionLine(line), ...(parent && { opens: parent }) }));
  // Its days as its exceptions count them (those « annulées » take no place in a number of times either): those of its
  // list as edited, its other ones as saved.
  const inherited = routine ? inheritedRoutineExceptionsOf(routine) : [];
  const withDeleted = (rule: Recurrence | null) =>
    rule && withExceptions(rule, [...(routine ? occurrenceChangesOf(routine).filter((move) => !writtenFromList(move) || isInheritedException(inherited, move)) : []), ...inheritedDeleted, ...draft.exceptions]);
  /**
   * Times of the day an occurrence « modifiée » changes: those of its rule; with cases, those of each case due on the
   * day of the exception (the first one of a period), in the order of the cases (the ranks of its ticks).
   * @param {RoutineException} exception Exception.
   * @returns {RoutineSlot[]} Moments.
   */
  const momentsOf = (exception: RoutineException): RoutineSlot[] =>
    draft.mode === 'CASES' ? routineCaseMomentsOn(draft.cases, start, exception.date).map((entry) => entry.moment) : draft.moments;
  // A day an exception of its parent binds is never picked: only its parent changes it.
  const unbound = (add: ExceptionsAdd): ExceptionsAdd => (routine ? { ...add, isDay: (day) => add.isDay(day) && !occurrenceBoundByParent(routine, day) } : add);
  // A day added is one of its own (those it inherits stay its parent's), those of its other exceptions left to them.
  const ownDeleted = (rules: readonly (Recurrence | null | undefined)[]) =>
    deletedExceptions(rules).filter((exception) => !isInheritedException(inheritedDeleted, exception) && !draft.exceptions.some((other) => other.kind !== 'NONE' && exceptionKey(other) === exceptionKey(exception)));
  return (
    <Stack gap="md">
      {withStart && <DateField label="Première fois" required value={draft.startDate || null} onChange={(date) => date && setDraft({ ...draft, startDate: date })} />}
      <RepetitionEditor<RoutineTimes>
        mode={draft.mode}
        onModeChange={(mode) =>
          setDraft({
            ...draft,
            mode,
            // Cases start from the rule; back to one rule keeps the first case.
            cases:
              mode === 'CASES'
                ? draft.cases.length
                  ? draft.cases
                  : [{ from: null, recurrence: draft.recurrence, slots: draft.moments.length ? draft.moments : [ANY_TIME], condition: draft.slotCondition, opens: draft.opensOn }]
                : [],
            moments: mode === 'CASES' ? [] : (draft.cases[0]?.slots ?? (draft.moments.length ? draft.moments : [ANY_TIME])),
            slotCondition: mode === 'CASES' ? null : (draft.cases[0]?.condition ?? draft.slotCondition),
            // Its « Ouverture » goes to the first case, and back.
            opensOn: mode === 'CASES' ? null : draft.cases.length ? readOpens(draft.cases[0]?.opens) : draft.opensOn,
          })
        }
        cases={editedCases(draft)}
        onChange={(cases) => setDraft(withEditedCases(draft, cases))}
        start={start}
        multiple
        allowNone={false}
        times={routineTimes(names)}
        onCommit={onCommit}
        endFirst
        overlap="un jour pris par plusieurs cas a les moments de chacun, dans leur ordre"
      />
      {withExceptionsList && (
        <LabeledField label="Exceptions">
          <PeriodExceptions
            exceptions={draft.exceptions}
            onChange={(exceptions) => setDraft({ ...draft, exceptions })}
            text={(exception) => exceptionInWords(exception, routineMoveDetails(exception))}
            kinds={ROUTINE_LIST_KINDS}
            changed={(exception, changes) => changedRoutineException(exception, changes, momentsOf(exception))}
            changeFields={(exception, set) => <RoutineChangedTimes exception={exception} moments={momentsOf(exception)} onChange={set} />}
            others={[...moveEntries, ...inheritedLines]}
            // Days of its other exceptions, and those of its parent that bind it (one changing only the times of a day gives way).
            taken={[...(routine ? occurrenceChangesOf(routine).filter((move) => !writtenFromList(move) && !isInheritedException(inherited, move)) : []), ...inherited.filter(bindsHeirs)]}
            add={unbound(
              draft.mode === 'CASES'
                ? casesDayAdding(
                    editedCases(draft).map((item) => ({ ...item, rule: withDeleted(item.rule) })),
                    start,
                    (cases) => setDraft({ ...draft, exceptions: [...draft.exceptions.filter((exception) => exception.kind !== 'NONE'), ...ownDeleted(cases.map((item) => item.rule))] }),
                  )
                : ruleDayAdding(withDeleted(draft.recurrence)!, start, (recurrence) => setDraft({ ...draft, exceptions: [...draft.exceptions.filter((exception) => exception.kind !== 'NONE'), ...ownDeleted([recurrence])] })),
            )}
          />
        </LabeledField>
      )}
    </Stack>
  );
}

/** Whole repetition of a routine, as saved. */
type RoutineRepetition = Pick<RoutineScheduleValues, 'startDate' | 'recurrence' | 'cases' | 'slotCondition' | 'moments' | 'opensOn' | 'exceptions'>;

/**
 * Repetition of a routine, to edit.
 * @param {Routine} routine Routine.
 * @returns {RoutineRepetitionValue} Repetition.
 */
function routineRepetitionValue(routine: Routine): RoutineRepetitionValue {
  const cases = ((routine.cases as RoutineCase[] | null) ?? []).map((item) => ({ ...item, opens: readOpens(item.opens) }));
  // A routine has no duration of its own (its moments have theirs): one saved before is left out.
  const rule = ruleOf(routine) ?? DAILY;
  return {
    mode: cases.length ? 'CASES' : 'RULE',
    startDate: routine.startDate,
    recurrence: { ...rule, duration: null },
    cases: cases.map((item) => ({ ...item, recurrence: { ...item.recurrence, duration: null } })),
    slotCondition: readSlotCondition(routine.slotCondition),
    moments: (routine.moments as RoutineSlot[] | null)?.length ? (routine.moments as RoutineSlot[]) : [ANY_TIME],
    opensOn: readOpens(routine.opensOn),
    exceptions: listedOf(routine),
  };
}

/**
 * Whether a repetition can be applied: a first day, a case at least in cases, and rules within the limits of their
 * duration and « Ouverture » (`routineRuleLimitError`).
 * @param {RoutineRepetitionValue} draft Repetition.
 * @returns {boolean} Valid.
 */
const validRepetition = (draft: RoutineRepetitionValue) =>
  Boolean(draft.startDate) &&
  !exceptionOverlapError(draft.exceptions) &&
  (draft.mode !== 'CASES' ? !routineRuleLimitError(draft.recurrence, draft.opensOn) : draft.cases.length > 0 && draft.cases.every((item) => !routineRuleLimitError(item.recurrence, readOpens(item.opens))));

/**
 * Repetition as saved from the one edited: the cases in cases, else the rule with its moments, condition and
 * « Ouverture »; the days of the moments kept to those their occurrences can fall on (`momentsInOpening`), as on
 * leaving a field (a click that leaves no field focused, then « Appliquer »).
 * @param {RoutineRepetitionValue} value Repetition edited.
 * @returns {RoutineRepetition} Repetition.
 */
const appliedRepetition = (value: RoutineRepetitionValue): RoutineRepetition => ({
  startDate: value.startDate,
  recurrence: value.recurrence,
  cases: value.mode === 'CASES' ? value.cases.map((item) => ({ ...item, slots: momentsInOpening(item.slots, item.recurrence, fittingOpens(item.opens, item.recurrence)) })) : [],
  slotCondition: value.mode === 'CASES' ? null : value.slotCondition,
  moments: value.mode === 'CASES' ? [] : momentsInOpening(value.moments, value.recurrence, value.opensOn),
  opensOn: value.mode === 'CASES' ? null : value.opensOn,
  exceptions: value.exceptions,
});

/**
 * Every repetition setting of a routine in the common modal, out of its form (a table cell): applied to it, or to every
 * routine selected (then without its exceptions, restored at once on one routine only).
 * @param {{ routine: Routine, opened: boolean, onClose: () => void, onApply: (repetition: RoutineRepetition & { restoredExceptions?: string[] }) => void, header?: ReactNode }} props Routine edited, opened, closing, saving (with the exceptions restored, saved with it all or nothing), what it applies to.
 * @returns {JSX.Element} Modal.
 */
export function RoutineRepetitionModal({
  routine,
  opened,
  onClose,
  onApply,
  header,
}: {
  routine: Routine;
  opened: boolean;
  onClose: () => void;
  onApply: (repetition: Omit<RoutineRepetition, 'exceptions'> & { exceptions?: RoutineException[]; restoredExceptions?: string[] }) => void;
  header?: ReactNode;
}) {
  const { names } = useSlotChoices();
  const [draft, setDraft] = useState<RoutineRepetitionValue>(() => routineRepetitionValue(routine));
  // Its exceptions of its list when the modal opened: those taken out of it are restored with the save.
  const [opening] = useState(() => listedOf(routine));
  return (
    <RepetitionModal<RoutineRepetitionValue>
      opened={opened}
      onClose={onClose}
      title={`Répétition et moments de « ${routine.label} »`}
      header={header}
      draft={draft}
      setDraft={setDraft}
      valid={validRepetition}
      editor={(value, change) => <RoutineRepetitionEditor draft={value} setDraft={change} names={names} routine={header ? undefined : routine} withExceptionsList={!header} />}
      // The exceptions restored with the repetition, all or nothing (one routine only); its occurrences « supprimées » when
      // changed (one routine only: they are its own, a selection takes the repetition alone).
      onApply={(value) => {
        const { exceptions, ...repetition } = appliedRepetition(value);
        const changed = !header && JSON.stringify(exceptions) !== JSON.stringify(listedOf(routine));
        const restoredExceptions = header ? [] : [...(value.restoredExceptions ?? []), ...restoredListed(opening, exceptions)];
        onApply({ ...repetition, ...(changed && { exceptions }), ...(restoredExceptions.length ? { restoredExceptions } : {}) });
      }}
    />
  );
}

interface RoutineFieldsProps {
  values: RoutineScheduleValues;
  errors: Record<string, ReactNode>;
  onChange: (changes: Partial<RoutineScheduleValues>) => void;
  /**
   * Saves fields typed now, in a panel saved field by field (`useFieldSave`): the place once chosen, cleared or left,
   * a travel time once left. Optional.
   */
  onCommit?: (fields: (keyof RoutineScheduleValues & string)[], options?: { always?: boolean }) => void;
  /** A sub-routine: what the field shows of its inheritance, and its parent's name. Optional. */
  inherited?: { from: string; state: InheritedFieldState; readOnly?: boolean };
  /** Routine shown (its exceptions that change occurrences); none: a new one. Optional. */
  routine?: Routine;
  /** Moves restored in the repetition modal, to send with the save of the repetition that follows (all or nothing). Optional. */
  onRestoreExceptions?: (froms: string[]) => void;
}

/**
 * Inheritance of a field of a sub-routine (`InheritedField`), nothing shown for another routine.
 * @param {RoutineFieldsProps['inherited']} inherited Inheritance.
 * @returns {object} Props of `InheritedField`.
 */
const inheritedProps = (inherited: RoutineFieldsProps['inherited']) => ({ ...(inherited?.state ?? { origin: null }), from: inherited?.from ?? '', readOnly: inherited?.readOnly });

/**
 * « Répétition et moments » of a routine in its panel (its first day apart): its summary (one rule or cases, each with
 * its moments and condition) and its exceptions (`ExceptionsSummary`), every setting in the common repetition modal,
 * saved on « Appliquer ». Greyed while inherited.
 * @param {RoutineFieldsProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function RoutineRepetition({ values, errors, onChange, onCommit, inherited, routine, onRestoreExceptions }: RoutineFieldsProps) {
  const { names } = useSlotChoices();
  const value: RoutineRepetitionValue = { ...values, mode: values.cases.length ? 'CASES' : 'RULE' };
  return (
    <InheritedField {...inheritedProps(inherited)}>
      <RepetitionField<RoutineRepetitionValue>
        label="Répétition et moments"
        required
        error={(errors.recurrence ?? errors.cases ?? errors.moments ?? errors.slotCondition ?? errors.opensOn) as ReactNode}
        editable={!inherited?.readOnly}
        value={value}
        valid={validRepetition}
        onChange={(next) => {
          const { recurrence, cases, slotCondition, moments, opensOn, exceptions } = appliedRepetition(next);
          // The exceptions restored are saved with the repetition, all or nothing (those of its list taken out of it too).
          const restoredExceptions = routine ? [...(next.restoredExceptions ?? []), ...restoredListed(values.exceptions, exceptions)] : [];
          const restoring = restoredExceptions.length > 0;
          if (restoring) onRestoreExceptions?.(restoredExceptions);
          onChange({ recurrence, cases, slotCondition, moments, opensOn, exceptions });
          // Saved even unchanged when exceptions are restored: they go with this save.
          onCommit?.([...ROUTINE_REPETITION_KEYS], { always: restoring });
        }}
        describe={(item) => routineRepetitionLines(item, names)}
        exceptions={(item) => routineExceptionLines(routine, item.exceptions)}
        editor={(draft, setDraft) => <RoutineRepetitionEditor draft={draft} setDraft={setDraft} names={names} withStart={false} routine={routine} />}
      />
    </InheritedField>
  );
}

/**
 * Place of a routine: where (greyed while inherited), the travel times there and back (computed from the place), and,
 * once an outward travel is given, when to leave and when back (one moment of its own only).
 * @param {RoutineFieldsProps} props Component props.
 * @returns {JSX.Element} Fields.
 */
export function RoutinePlace({ values, errors, onChange, onCommit, inherited }: RoutineFieldsProps) {
  const single = !values.cases.length && values.moments.length <= 1 ? (values.moments[0] ?? ANY_TIME) : null;
  const { leaveAt, backAt, backDays } = routineSchedule({ moment: single, travelBefore: values.travelBefore, travelAfter: values.travelAfter });
  // Put in the form (and saved, field by field) once chosen, cleared or left.
  const place = useFormLocation(values, onChange, onCommit);
  const leave = leaveAt
    ? `Partir à ${leaveAt.replace(':', ' h ')}${backAt ? ` · retour vers ${backAt.replace(':', ' h ')}${backDays ? ` ${endDayText(backDays)}` : ''}` : ''}`
    : null;
  return (
    <Stack gap="sm">
      <InheritedField {...inheritedProps(inherited)}>
        <EventLocation value={place.value} error={errors.location} onChange={place.onChange} onBlur={place.leave} />
      </InheritedField>
      <TravelTimes value={values} hints={['Pour y aller', 'Pour en revenir']} point={addressOf(values).point} onChange={onChange} onCommit={onCommit} errors={errors} leave={leave} />
    </Stack>
  );
}

/**
 * « Rappels » of a routine: before its moments or at a time of its days (only at a time without any hour).
 * @param {RoutineFieldsProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function RoutineReminders({ values, errors, onChange }: RoutineFieldsProps) {
  return <RoutineRemindersField timed={routineHasHours(values)} value={values.reminders} onChange={(reminders) => onChange({ reminders })} error={errors.reminders} />;
}
