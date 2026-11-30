import { Group, Input, Stack, Text } from '@mantine/core';
import { HOURS_START_REQUIRED, hoursCaseNeedsStart, noTaskHours, OWN_CASES_START, taskHoursSchema, type TaskHours } from '@ordo/shared';
import { TrashIcon } from '@phosphor-icons/react';
import { useState, type ReactNode } from 'react';
import { RepetitionField, RepetitionModal } from '../../../components/recurrence/RepetitionField';
import { AddItemButton } from '../../../components/actions/AddItemButton';
import { ActionButton } from '../../../components/actions/ActionButton';
import { parisToday } from '../../../lib/dates';
import { ScheduleCases } from '../../calendar/components/ScheduleRepetition';
import { hoursDayAdding } from '../../calendar/lib/schedule-exceptions';
import { newScheduleCase, scheduleCasesApplicable, scheduleExceptionLines, scheduleExceptionText } from '../../calendar/lib/schedule-text';
import { taskHoursLines } from '../lib/task-hours-text';
import { ExceptionsList, type ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import { LabeledField } from '../../../components/inputs/LabeledField';

/** « Début » required of each case whose rhythm counts from a day (its error shown under it). */
const HOURS_CASE_START = { needed: hoursCaseNeedsStart, message: HOURS_START_REQUIRED };

/**
 * Whether hours edited can be applied (the checks of a créneau, the days rhythms count from, the rules their durations allow, whole days over weeks or months: `scheduleCasesApplicable`).
 * @param {TaskHours} draft Hours edited.
 * @returns {boolean} Valid.
 */
const validHours = (draft: TaskHours) => taskHoursSchema.safeParse(draft).success && scheduleCasesApplicable(draft.cases);

/**
 * Exceptions of the « Horaires » of a task in the list of the modal: each day or period « supprimée » in the words of
 * those of a créneau (`scheduleExceptionText`), restored by « Rétablir ».
 * @param {TaskHours} draft Hours edited.
 * @param {(hours: TaskHours) => void} setDraft Their change.
 * @returns {ExceptionEntry[]} Exceptions.
 */
const hoursExceptionEntries = (draft: TaskHours, setDraft: (hours: TaskHours) => void): ExceptionEntry[] =>
  draft.exceptions.map((exception) => ({
    key: `${exception.date}/${exception.to ?? ''}`,
    day: exception.date,
    text: scheduleExceptionText(exception),
    onRestore: () => setDraft({ ...draft, exceptions: draft.exceptions.filter((other) => other !== exception) }),
  }));

/**
 * Settings of the « Horaires » of a task in the repetition modal: the cases of a créneau (days, hours), its first
 * error (the messages of a créneau), its occurrences « supprimées » (each restored, a day of a case added as those of a
 * créneau: `hoursDayAdding`), « Retirer les horaires »; none: « Ajouter des horaires ».
 * @param {{ draft: TaskHours, setDraft: (hours: TaskHours) => void, start: string }} props Hours edited, their change, the day new cases start from.
 * @returns {JSX.Element} Settings.
 */
function TaskHoursEditor({ draft, setDraft, start }: { draft: TaskHours; setDraft: (hours: TaskHours) => void; start: string }) {
  if (!draft.cases.length)
    return (
      <Stack gap="xs">
        <Text size="sm" c="dimmed">
          Aucun horaire : la tâche est faisable à n’importe quelle heure.
        </Text>
        <AddItemButton onClick={() => setDraft({ cases: [newScheduleCase(start)], exceptions: [] })}>Ajouter des horaires</AddItemButton>
      </Stack>
    );
  // A missing « Début » shows under its field.
  const issue = taskHoursSchema.safeParse(draft).error?.issues.find((item) => item.message !== HOURS_START_REQUIRED)?.message;
  return (
    <Stack gap="sm">
      <ScheduleCases cases={draft.cases} onChange={(cases) => setDraft({ ...draft, cases })} start={start} caseStart={HOURS_CASE_START} />
      {issue && <Input.Error>{issue}</Input.Error>}
      <LabeledField label="Exceptions">
        <ExceptionsList entries={hoursExceptionEntries(draft, setDraft)} add={hoursDayAdding(draft, OWN_CASES_START, (exceptions) => setDraft({ ...draft, exceptions }), start)} />
      </LabeledField>
      <Group>
        <ActionButton priority="tertiary" danger icon={<TrashIcon aria-hidden />} onClick={() => setDraft(noTaskHours())}>
          Retirer les horaires
        </ActionButton>
      </Group>
    </Stack>
  );
}

/**
 * « Horaires » of a task: days and hours it can be done, edited as the cases of a créneau (summary, « Modifier » in the
 * repetition modal); none: any time. With a slot condition, the task is doable only when both allow it; nothing in the
 * agenda.
 * @param {{ value: TaskHours, onChange: (hours: TaskHours) => void, readOnly?: boolean }} props Hours, their change, read only (archived task). Optional `readOnly`. Default = false.
 * @returns {JSX.Element} Field.
 */
export function TaskHoursField({ value, onChange, readOnly = false }: { value: TaskHours; onChange: (hours: TaskHours) => void; readOnly?: boolean }) {
  const start = parisToday();
  return (
    <RepetitionField<TaskHours>
      label="Horaires"
      description="Facultatif : les jours et heures où la tâche est faisable (un cabinet joignable du lundi au vendredi, 9:00–12:00 et 14:00–17:00). Avec une condition de créneaux, quand les deux le permettent."
      emptyText="N’importe quand"
      value={value}
      onChange={onChange}
      editable={!readOnly}
      valid={validHours}
      describe={(hours) => taskHoursLines(hours, start)}
      exceptions={(hours) => scheduleExceptionLines(hours.exceptions)}
      editor={(draft, setDraft) => <TaskHoursEditor draft={draft} setDraft={setDraft} start={start} />}
    />
  );
}

/**
 * Settings of the « Horaires » of a task in the repetition modal, out of its panel (a table cell): applied on
 * « Appliquer » to it, or to every task selected. Mounted when opened: its draft starts from the hours as they are then.
 * @param {{ value: TaskHours, title: string, onClose: () => void, onApply: (hours: TaskHours) => void, header?: ReactNode }} props Hours, title, closing, saving, what it applies to. Optional `header`.
 * @returns {JSX.Element} Modal.
 */
export function TaskHoursModal({ value, title, onClose, onApply, header }: { value: TaskHours; title: string; onClose: () => void; onApply: (hours: TaskHours) => void; header?: ReactNode }) {
  const [draft, setDraft] = useState<TaskHours>(value);
  const start = parisToday();
  return (
    <RepetitionModal<TaskHours>
      opened
      onClose={onClose}
      title={title}
      header={header}
      draft={draft}
      setDraft={setDraft}
      valid={validHours}
      editor={(hours, change) => <TaskHoursEditor draft={hours} setDraft={change} start={start} />}
      onApply={onApply}
    />
  );
}
