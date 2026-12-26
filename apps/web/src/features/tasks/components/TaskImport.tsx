import { Badge, Group, Select, Stack, Text } from '@mantine/core';
import { FileArrowUpIcon, FileCsvIcon, PlusCircleIcon } from '@phosphor-icons/react';
import { taskNumbered, type TaskImportChange, type TaskImportCheck, type TaskImportChoice, type TaskImportError, type TaskImportRow } from '@ordo/shared';
import { useMemo, useRef, useState } from 'react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { FormActions } from '../../../components/dialogs/FormActions';
import { ErrorAlert } from '../../../components/feedback/ErrorAlert';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { Refreshing } from '../../../components/feedback/Refreshing';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';
import { notifyError, notifySuccess, onMutationError } from '../../../components/feedback/notify';
import { CsvFileInput } from '../../../components/files/CsvFileInput';
import { openFormPanel } from '../../../components/panels/panels';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { DataTable } from '../../../components/data-table/table/DataTable';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { readFileText } from '../../../lib/file-text';
import * as fmt from '../../../lib/format';
import { countOf } from '../../../lib/text';
import { useImportTasks, useTaskImportCheck, type TaskImportResult } from '../api/task-import';
import { useAutomationToasts } from '../hooks/use-automation-toasts';
import { useTaskContext } from '../hooks/use-task-context';
import {
  TASK_IMPORT_FIELD_LABELS,
  TASK_IMPORT_MATCH_LABELS,
  allToChooseNew,
  choiceOfValue,
  importButtonHint,
  importSummaryText,
  rowChoiceGroups,
  rowChoiceValue,
  splitImportErrors,
  withChoice,
  type ImportableTask,
} from '../lib/task-import';

/** Colour of the badge of each way a row found its task: to choose orange, a new task blue, a task found gray. */
const MATCH_COLORS: Record<TaskImportRow['match'], string> = {
  IMPORT_REF: 'gray',
  LABEL: 'gray',
  CHOSEN: 'gray',
  NEW: FEEDBACK_COLORS.info,
  TO_CHOOSE: FEEDBACK_COLORS.warning,
};

/** Fields of the import holding a day (YYYY-MM-DD). */
const DAY_FIELDS: readonly TaskImportChange['field'][] = ['minDate', 'deadline'];

/**
 * A value before or after the import, in words: empty « (vide) », a number written the French way, a day in words.
 * @param {string | number | null} value Value.
 * @param {boolean} isDay A day (YYYY-MM-DD).
 * @returns {string} Text.
 */
const changeValue = (value: string | number | null, isDay: boolean): string => {
  if (value === null || value === '') return '(vide)';
  if (typeof value === 'number') return fmt.number(value);
  return isDay ? fmt.day(value) : `« ${value} »`;
};

/**
 * A field the import changes, in words: « Priorité : « Basse » → « Haute » »; one inherited from its new parent marked
 * « (hérité) ».
 * @param {TaskImportChange} change Change.
 * @returns {string} Text.
 */
const changeText = (change: TaskImportChange): string => {
  const isDay = DAY_FIELDS.includes(change.field);
  return `${TASK_IMPORT_FIELD_LABELS[change.field]} : ${changeValue(change.before, isDay)} → ${changeValue(change.after, isDay)}${change.inherited ? ' (hérité)' : ''}`;
};

/**
 * A refusal in words: « Ligne 4, 1.002 : message », the message alone for the whole table.
 * @param {TaskImportError} error Refusal.
 * @returns {string} Text.
 */
const errorText = (error: TaskImportError): string => (error.line === null ? error.message : `Ligne ${error.line}${error.key ? `, ${error.key}` : ''} : ${error.message}`);

/**
 * Preview of a table of tasks: each row with its task (found, chosen, or to choose with its select), the fields it
 * changes before / after, its refusals; « Toutes les lignes à choisir : nouvelles ».
 * Its choices are disabled while the import runs.
 * @param {{ check: TaskImportCheck, tasks: readonly ImportableTask[], onChoose: (key: string, taskId: string | null | undefined) => void, onAllNew: () => void, choices: readonly TaskImportChoice[], disabled: boolean }} props Check, tasks of the project, choice of a row, all new, choices made, import running.
 * @returns {JSX.Element} Preview.
 */
function ImportPreview({
  check,
  tasks,
  choices,
  onChoose,
  onAllNew,
  disabled,
}: {
  check: TaskImportCheck;
  tasks: readonly ImportableTask[];
  choices: readonly TaskImportChoice[];
  onChoose: (key: string, taskId: string | null | undefined) => void;
  onAllNew: () => void;
  disabled: boolean;
}) {
  const { byKey, general } = useMemo(() => splitImportErrors(check), [check]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const chosen = useMemo(() => new Set(choices.map((choice) => choice.key)), [choices]);
  const groups = useMemo(() => new Map(check.rows.map((row) => [row.key, rowChoiceGroups(row, check.rows, tasks)])), [check.rows, tasks]);
  const toChoose = check.rows.filter((row) => row.match === 'TO_CHOOSE').length;
  /**
   * Task a row goes to, « #12 Libellé » (empty: a new task, or to choose).
   * @param {TaskImportRow} row Row.
   * @returns {string} Text.
   */
  const target = useMemo(
    () => (row: TaskImportRow) => {
      const task = row.taskId ? taskById.get(row.taskId) : undefined;
      return task ? taskNumbered(task) : '';
    },
    [taskById],
  );
  const columns = useMemo(
    (): DataColumn<TaskImportRow>[] => [
      { id: 'line', label: 'Ligne', size: 70, numeric: true, required: true, sortValue: (row) => row.line, text: (row) => String(row.line) },
      { id: 'key', label: 'ID', size: 100, required: true, sortValue: (row) => row.key, text: (row) => row.key },
      { id: 'label', label: 'Tâche', size: 240, locked: true, required: true, sortValue: (row) => row.label, text: (row) => row.label },
      { id: 'match', label: 'Correspondance', size: 280, required: true, sortValue: (row) => TASK_IMPORT_MATCH_LABELS[row.match], text: (row) => [TASK_IMPORT_MATCH_LABELS[row.match], target(row)].filter(Boolean).join(' · ') },
      { id: 'changes', label: 'Changements', size: 340, groupable: false, values: (row) => row.changes.map(changeText), text: (row) => row.changes.map(changeText).join('\n') },
      { id: 'errors', label: 'Refus', size: 280, groupable: false, values: (row) => byKey.get(row.key) ?? [], text: (row) => (byKey.get(row.key) ?? []).join('\n') },
    ],
    [byKey, target],
  );
  const view = useDataView({ tableKey: 'task-import-preview', columns, rows: check.rows, title: 'Lignes', getKey: (row) => row.key });
  return (
    <Stack gap="sm">
      {general.length > 0 && (
        <ErrorAlert title={`${countOf(general.length, 'refus', 'refus')} du tableau : rien n’est importé`}>
          <StackedValues fold={false}>
            {general.map((error, index) => (
              // eslint-disable-next-line no-restricted-syntax -- a read-only list (two refusals may say the same).
              <Text key={index} size="sm">
                {errorText(error)}
              </Text>
            ))}
          </StackedValues>
        </ErrorAlert>
      )}
      <Group justify="space-between" gap="sm" wrap="nowrap">
        <Stack gap={0}>
          <Text size="sm">{importSummaryText(check.summary)}</Text>
          {[...check.created.priorities, ...check.created.milestones, ...check.created.categories].length > 0 && (
            <Text size="xs" c="dimmed">
              Créés :{' '}
              {[
                check.created.priorities.length && `priorités ${check.created.priorities.join(', ')}`,
                check.created.milestones.length && `jalons ${check.created.milestones.join(', ')}`,
                check.created.categories.length && `catégories ${check.created.categories.join(', ')}`,
              ]
                .filter(Boolean)
                .join(' ; ')}
              .
            </Text>
          )}
        </Stack>
        {toChoose > 0 && (
          <ActionButton priority="secondary" icon={<PlusCircleIcon aria-hidden />} onClick={onAllNew} disabled={disabled}>
            Toutes les lignes à choisir : nouvelles
          </ActionButton>
        )}
      </Group>
      <DataTable
        view={view}
        getKey={(row) => row.key}
        toolbar={false}
        maxHeight="55vh"
        verticalSpacing={4}
        cells={(row) => ({
          line: row.line,
          key: row.key,
          label: row.label,
          match: (
            <Stack gap={4} align="flex-start">
              <Badge size="xs" variant="light" color={MATCH_COLORS[row.match]}>
                {TASK_IMPORT_MATCH_LABELS[row.match]}
              </Badge>
              {row.match === 'IMPORT_REF' ? (
                <Text size="sm">{target(row)}</Text>
              ) : (
                <Select
                  size="xs"
                  w="100%"
                  aria-label={`Tâche de la ligne ${row.line}`}
                  placeholder="À choisir"
                  data={groups.get(row.key) ?? []}
                  value={rowChoiceValue(row)}
                  onChange={(value) => onChoose(row.key, choiceOfValue(value))}
                  error={row.match === 'TO_CHOOSE'}
                  clearable={chosen.has(row.key)}
                  disabled={disabled}
                  searchable
                  nothingFoundMessage="Aucune tâche"
                />
              )}
            </Stack>
          ),
          changes: (
            <StackedValues>
              {row.changes.map((change) => (
                <Text key={change.field} size="sm" lineClamp={3} title={changeText(change)}>
                  {changeText(change)}
                </Text>
              ))}
            </StackedValues>
          ),
          errors: (
            <StackedValues fold={false}>
              {(byKey.get(row.key) ?? []).map((message, index) => (
                // eslint-disable-next-line no-restricted-syntax -- a read-only list (two refusals may say the same).
                <Text key={index} size="sm" c={FEEDBACK_COLORS.error}>
                  {message}
                </Text>
              ))}
            </StackedValues>
          ),
        })}
        actions={() => null}
        actionsWidth={8}
      />
    </Stack>
  );
}

interface TaskImportProps {
  projectId: string;
  onDone: () => void;
}

/**
 * Import of a table of tasks (CSV UTF-8) into a project: the file, then its preview checked by the API (each row with
 * its task and its changes, its refusals, the counts), the rows to choose chosen by hand (each choice checks it again),
 * then « Importer », all or nothing, and its report.
 * @param {TaskImportProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function TaskImport({ projectId, onDone }: TaskImportProps) {
  const { context } = useTaskContext();
  const [file, setFile] = useState<File | null>(null);
  const [read, setRead] = useState<{ text: string; version: number } | null>(null);
  const [choices, setChoices] = useState<TaskImportChoice[]>([]);
  const [result, setResult] = useState<TaskImportResult | null>(null);
  // Number of each file read, never given twice: the key of its check, and a read finished after another one is left.
  const reads = useRef(0);
  const check = useTaskImportCheck({ projectId, text: read?.text ?? '', choices, file: read?.version ?? 0 }, read !== null && result === null);
  const importTasks = useImportTasks();
  const tellAutomations = useAutomationToasts();
  const tasks = useMemo((): ImportableTask[] => (context?.tasks ?? []).filter((task) => task.projectId === projectId), [context, projectId]);
  const hint = importButtonHint({ hasFile: read !== null, failed: Boolean(check.error), checking: check.isFetching, check: check.data });

  /**
   * Reads the file chosen (UTF-8: a file of another encoding is refused by the check), the preview and the choices of
   * the file before cleared at once; a read finished once another file is chosen (or the field cleared) is left.
   * @param {File | null} chosen File.
   * @returns {Promise<void>}
   */
  const load = async (chosen: File | null) => {
    setFile(chosen);
    reads.current += 1;
    const version = reads.current;
    // The preview of the file before goes at once (nothing imported from it meanwhile).
    setRead(null);
    setChoices([]);
    if (!chosen) return;
    const { text } = await readFileText(chosen, 'utf-8');
    if (version !== reads.current) return;
    setRead({ text, version });
  };

  /**
   * Imports the table with the choices made; refused (the project changed meanwhile), the table checked again.
   * @returns {void}
   */
  const submit = () => {
    if (!read) return;
    importTasks.mutate(
      { projectId, text: read.text, choices },
      {
        onSuccess: (done) => {
          if (!done.imported) {
            notifyError(`Import refusé : rien n’a été importé. ${done.errors.map(errorText).join(' ')}`);
            void check.refetch();
            return;
          }
          notifySuccess(`Import terminé : ${importSummaryText(done.summary)}`);
          tellAutomations(done.automations);
          setResult(done);
        },
        onError: onMutationError,
      },
    );
  };

  if (result) {
    return (
      <Stack gap="sm">
        <NoticeAlert kind="success" title={`Import terminé dans le projet « ${result.project.label} »`}>
          {importSummaryText(result.summary)}
        </NoticeAlert>
        <FormActions submitLabel={null} onCancel={onDone} cancelLabel="Fermer" />
      </Stack>
    );
  }

  return (
    <Stack gap="sm">
      <CsvFileInput
        label="Tableau des tâches (CSV UTF-8)"
        placeholder="Choisir le fichier"
        description="Colonnes ID, Parente, Phase, Domaine, Tâche, Priorité, Points, Dépend de, Relative à, Description, séparées par « ; ». Ajoute et modifie des tâches, n’en supprime aucune."
        value={file}
        onChange={(chosen) => void load(chosen)}
      />
      {check.error && <ErrorAlert>{check.error.message}</ErrorAlert>}
      {read && !check.error && (
        <Refreshing active={check.isFetching && !check.isPending}>
          {check.data ? (
            <ImportPreview
              check={check.data}
              tasks={tasks}
              choices={choices}
              onChoose={(key, taskId) => setChoices((current) => withChoice(current, key, taskId))}
              onAllNew={() => setChoices((current) => (check.data ? allToChooseNew(current, check.data.rows) : current))}
              disabled={importTasks.isPending}
            />
          ) : (
            <TableSkeleton columns={6} />
          )}
        </Refreshing>
      )}
      <FormActions
        onCancel={onDone}
        submitLabel="Importer"
        submitIcon={<FileArrowUpIcon aria-hidden />}
        loading={importTasks.isPending}
        disabled={hint !== null}
        submitHint={hint ?? undefined}
        onSubmit={submit}
      />
    </Stack>
  );
}

/**
 * « Importer un CSV » of the tasks of a project: opens the import in the side panel.
 * @param {{ projectId: string }} props Project the tasks are imported into.
 * @returns {JSX.Element} Button.
 */
export function TaskImportButton({ projectId }: { projectId: string }) {
  return (
    <ActionButton priority="secondary" icon={<FileCsvIcon aria-hidden />} onClick={() => openFormPanel('Importer des tâches (CSV)', (close) => <TaskImport projectId={projectId} onDone={close} />, 'lg')}>
      Importer un CSV
    </ActionButton>
  );
}
