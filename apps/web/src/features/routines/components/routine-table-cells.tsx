import { Badge, Group, Text, Tooltip } from '@mantine/core';
import { entrySeconds, exceptionDay, formatClock, formatDuration, routineSchema } from '@ordo/shared';
import { ArrowBendUpRightIcon } from '@phosphor-icons/react';
import { parisToday, parisParts } from '../../../lib/dates';
import * as fmt from '../../../lib/format';
import { useNow } from '../../../hooks/use-now';
import { TimerToggle } from '../../time/components/TimerToggle';
import { routineTimer, type TimeEntry } from '../../time/api';
import { AddRowField } from '../../../components/data-table/cells/AddRowField';
import { CELL_JUSTIFY } from '../../../components/data-table/cells/cell-field';
import { useRoutineMutations, type Routine } from '../api';
import { DAILY, moveTo, NO_ROUTINE_DUE_DAY, ROUTINE_DUE_SHIFT_REASON, scheduleOf, currentRoutineState, runningUntil, windowOf, windowText } from '../lib/routine-format';
import { RealDueDate } from '../../../components/feedback/RealDueDate';
import classes from './Routines.module.css';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';

/**
 * Badge of a routine to do: during its « Ouverture » (due a later day), the day it is due; due today, past its latest
 * time (late), time to leave (its way there has started), or its time window (grey before it opens). Its hours are
 * those of Paris, compared with the time in Paris.
 * @param {{ routine: Routine }} props Component props.
 * @returns {JSX.Element} Badge.
 */
function DueBadge({ routine }: { routine: Routine }) {
  // Refreshed every minute: it turns late, or time to leave, without a reload.
  const instant = new Date(useNow(true, 60_000));
  const { date: today, time: now } = parisParts(instant);
  const { fromTime, dueTime } = windowOf(routine);
  const { leaveAt } = scheduleOf(routine);
  if (routine.currentDueDate && routine.currentDueDate > today) {
    const window = windowText({ fromTime, dueTime });
    return (
      <Badge variant="light" color="gray">
        D’ici <RealDueDate day={routine.currentDueDate} ruleDay={routine.currentRuleDueDate ?? routine.currentDueDate} reason={ROUTINE_DUE_SHIFT_REASON} noneLabel={NO_ROUTINE_DUE_DAY} />
        {window ? ` ${window}` : ''}
      </Badge>
    );
  }
  // Still running past its due day (the end of a night, a moment of several days): until the end of its last window.
  const until = runningUntil(routine, today, instant);
  if (until) {
    return (
      <Badge variant="light">
        Jusqu’à {until}
      </Badge>
    );
  }
  // Past the end of a window that day (an occurrence ending on its due day; a night or a moment of several days runs on).
  const endsThatDay = !routine.currentLateFrom || parisParts(routine.currentLateFrom).date === routine.currentDueDate;
  if (dueTime && now > dueTime && endsThatDay) {
    return (
      <Badge variant="light" color={LATE_COLOR}>
        Après {dueTime}
      </Badge>
    );
  }
  if (leaveAt && now >= leaveAt) {
    return (
      <Badge variant="filled" color="orange">
        Partir maintenant
      </Badge>
    );
  }
  const window = windowText({ fromTime, dueTime });
  return (
    <Badge variant="light" color={fromTime && now < fromTime ? 'gray' : undefined}>
      Aujourd’hui{window ? ` ${window}` : ''}
    </Badge>
  );
}

/**
 * Where a routine stands today: due, late since a date, done, or its next date.
 * @param {{ routine: Routine, doable: boolean }} props Component props: `doable` when its slots allow now.
 * @returns {JSX.Element} Badge or text.
 */
export function StateCell({ routine, doable }: { routine: Routine; doable: boolean }) {
  const state = currentRoutineState(routine, doable);
  const next = routine.nextDueDate ? `Prochaine fois : ${fmt.weekday(routine.nextDueDate)}` : 'Plus d’occurrence à venir';
  // The occurrence shown comes from another day (an exception).
  const moved = moveTo(routine, state === 'upcoming' ? routine.nextDate : routine.currentDate);
  const later = moved && (exceptionDay(moved) ?? moved.date) > moved.date;
  const label = moved ? `${next} · ${later ? 'reportée' : 'avancée'} (prévue le ${fmt.weekday(moved.date)})` : next;
  return (
    <Tooltip label={label}>
      <span className={classes.nowrap}>
        {moved && <ArrowBendUpRightIcon aria-label={later ? 'Reportée' : 'Avancée'} style={{ verticalAlign: 'middle', marginRight: 4 }} />}
        {state === 'done' && (
          <Badge variant="light" color="green">
            Fait
          </Badge>
        )}
        {state === 'due' && <DueBadge routine={routine} />}
        {state === 'late' && (
          <Badge variant="light" color="orange">
            Depuis <RealDueDate day={routine.currentDueDate ?? null} ruleDay={routine.currentRuleDueDate ?? routine.currentDueDate ?? null} reason={ROUTINE_DUE_SHIFT_REASON} noneLabel={NO_ROUTINE_DUE_DAY} />
          </Badge>
        )}
        {state === 'upcoming' && (
          <Text size="xs" c="dimmed" className={classes.nowrap}>
            {routine.nextDueDate ? <RealDueDate day={routine.nextDueDate} ruleDay={routine.nextRuleDueDate ?? routine.nextDueDate} reason={ROUTINE_DUE_SHIFT_REASON} noneLabel={NO_ROUTINE_DUE_DAY} /> : '—'}
          </Text>
        )}
      </span>
    </Tooltip>
  );
}

/**
 * « Démarrer le chrono » of a routine (or stopping the one running on it), in its table row or in a list of a day;
 * an archived routine starts none.
 * @param {{ routine: Routine, mine: TimeEntry | null }} props Component props.
 * @param {Routine} props.routine Routine.
 * @param {TimeEntry | null} props.mine Timer running on it (`routineTimer`).
 * @returns {JSX.Element} Button.
 */
export function RoutineTimerToggle({ routine, mine }: { routine: Routine; mine: TimeEntry | null }) {
  return <TimerToggle name={routine.label} mine={mine} input={{ routineIds: [routine.id], taskIds: [] }} disabled={routine.archived} size="sm" />;
}

/**
 * Chrono of a routine: its tracked time, and a button starting the timer on it (or stopping it while it runs on it).
 * @param {{ routine: Routine, running: TimeEntry | null | undefined }} props Component props.
 * @returns {JSX.Element} Cell.
 */
export function ChronoCell({ routine, running }: { routine: Routine; running: readonly TimeEntry[] | undefined }) {
  const mine = routineTimer(running, routine);
  const now = useNow(Boolean(mine) && !mine?.pausedAt);
  return (
    <Group gap={4} wrap="nowrap" justify={CELL_JUSTIFY}>
      <RoutineTimerToggle routine={routine} mine={mine} />
      <Text size="xs" c={mine ? undefined : 'dimmed'} className={classes.nowrap}>
        {mine ? formatClock(entrySeconds(mine, now)) : routine.trackedSeconds ? formatDuration(routine.trackedSeconds) : ''}
      </Text>
    </Group>
  );
}

/**
 * Field of the add row at the end of a category (or of the table): a title typed then Enter adds a routine in it, every
 * day from today.
 * @param {{ categoryId: string | null, projectId: string | null, groupName: string }} props Component props (the category
 *   and the project of the routines added, the name of the group).
 * @returns {JSX.Element} Row.
 */
export function AddRoutineRow({ categoryId, projectId, groupName }: { categoryId: string | null; projectId: string | null; groupName: string }) {
  const { create } = useRoutineMutations();
  return (
    <AddRowField
      label="Ajouter une routine"
      where={`dans ${groupName}`}
      hint="tous les jours"
      schema={routineSchema.shape.label}
      onCreate={(label) =>
        create.mutateAsync({
          label,
          description: null,
          categoryIds: categoryId ? [categoryId] : [],
          parentId: null,
          startDate: parisToday(),
          recurrence: DAILY,
          projectId,
          assigneeIds: [],
          requiredIds: [],
          relatedIds: [],
          links: [],
          deadTimes: [],
        })
      }
    />
  );
}
