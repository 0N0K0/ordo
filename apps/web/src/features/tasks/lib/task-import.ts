import { countOf, plural, taskNumbered, type TaskImportChange, type TaskImportCheck, type TaskImportChoice, type TaskImportError, type TaskImportMatch, type TaskImportRow, type TaskImportSummary } from '@ordo/shared';

/** Value of « Nouvelle tâche » in the choice of a row (a task id is never this). */
export const NEW_TASK_CHOICE = 'new';

/** Name of each field an import changes, in the before / after of its row: those of the table, and those a task placed under a parent inherits. */
export const TASK_IMPORT_FIELD_LABELS: Record<TaskImportChange['field'], string> = {
  label: 'Libellé',
  description: 'Description',
  effort: 'Effort',
  priority: 'Priorité',
  milestone: 'Jalon',
  category: 'Catégorie',
  parent: 'Tâche parente',
  assignees: 'Assignés',
  beneficiaries: 'Bénéficiaires',
  slotCondition: 'Créneaux',
  hours: 'Horaires',
  minDate: 'Ouverture',
  deadline: 'Échéance',
  location: 'Lieu',
};

/** How each row found its task, in words (the badge of its row). */
export const TASK_IMPORT_MATCH_LABELS: Record<TaskImportMatch, string> = {
  IMPORT_REF: 'Par ID d’import',
  LABEL: 'Par libellé',
  CHOSEN: 'Choisie',
  NEW: 'Nouvelle tâche',
  TO_CHOOSE: 'À choisir',
};

/** A task of the project a row may be given, as the choice of a row reads it. */
export interface ImportableTask {
  id: string;
  number: number | null;
  label: string;
  archived: boolean;
  importRef?: string | null;
}

/** An entry of the choice of a row: a task, or « Nouvelle tâche ». */
interface ChoiceItem {
  value: string;
  label: string;
}

/**
 * Choices with the one of a row changed: a task, a new task (null), or none any more (undefined: the row goes back to
 * the task found by itself, or to choose).
 * @param {readonly TaskImportChoice[]} choices Choices.
 * @param {string} key ID of the row.
 * @param {string | null | undefined} taskId Task chosen, null for a new task, undefined to remove the choice.
 * @returns {TaskImportChoice[]} Choices, in the order they were made.
 */
export function withChoice(choices: readonly TaskImportChoice[], key: string, taskId: string | null | undefined): TaskImportChoice[] {
  const others = choices.filter((choice) => choice.key !== key);
  return taskId === undefined ? others : [...others, { key, taskId }];
}

/**
 * Choices with every row still to choose made a new task (« Toutes les lignes à choisir : nouvelles »).
 * @param {readonly TaskImportChoice[]} choices Choices.
 * @param {readonly TaskImportRow[]} rows Rows of the check.
 * @returns {TaskImportChoice[]} Choices.
 */
export function allToChooseNew(choices: readonly TaskImportChoice[], rows: readonly TaskImportRow[]): TaskImportChoice[] {
  return rows.filter((row) => row.match === 'TO_CHOOSE').reduce<TaskImportChoice[]>((next, row) => withChoice(next, row.key, null), [...choices]);
}

/**
 * Value of the choice of a row in its select: its task (found or chosen), « Nouvelle tâche », or none (to choose).
 * @param {TaskImportRow} row Row.
 * @returns {string | null} Value.
 */
export function rowChoiceValue(row: TaskImportRow): string | null {
  if (row.match === 'NEW') return NEW_TASK_CHOICE;
  return row.taskId;
}

/**
 * Choice made by a value of the select of a row: a task, a new task (null), or none (undefined: the choice removed).
 * @param {string | null} value Value of the select.
 * @returns {string | null | undefined} Choice.
 */
export function choiceOfValue(value: string | null): string | null | undefined {
  if (value === null) return undefined;
  return value === NEW_TASK_CHOICE ? null : value;
}

/**
 * Entries of the choice of a row: « Nouvelle tâche », its candidates (same label and parent), then the other tasks of
 * the project; never a task that has another « ID d'import » nor one another row goes to.
 * @param {TaskImportRow} row Row.
 * @param {readonly TaskImportRow[]} rows Rows of the check.
 * @param {readonly ImportableTask[]} tasks Tasks of the project, in their order.
 * @returns {{ group: string, items: ChoiceItem[] }[]} Groups of entries.
 */
export function rowChoiceGroups(row: TaskImportRow, rows: readonly TaskImportRow[], tasks: readonly ImportableTask[]): { group: string; items: ChoiceItem[] }[] {
  const taken = new Set(rows.flatMap((other) => (other.key !== row.key && other.taskId !== null ? [other.taskId] : [])));
  const item = (task: Pick<ImportableTask, 'id' | 'number' | 'label' | 'archived'>): ChoiceItem => ({ value: task.id, label: `${taskNumbered(task)}${task.archived ? ' (archivée)' : ''}` });
  const candidateIds = new Set(row.candidates.map((task) => task.id));
  // Its task found by its label stays offered (it is the row's).
  const free = (task: ImportableTask) => !taken.has(task.id) && !task.importRef;
  const others = tasks.filter((task) => free(task) && !candidateIds.has(task.id));
  return [
    { group: 'Nouvelle', items: [{ value: NEW_TASK_CHOICE, label: TASK_IMPORT_MATCH_LABELS.NEW }] },
    { group: 'Candidates (même libellé)', items: row.candidates.filter((task) => !taken.has(task.id)).map(item) },
    { group: 'Autres tâches du projet', items: others.map(item) },
  ].filter((group) => group.items.length > 0);
}

/**
 * Refusals of a check: those of each row (by its ID), and the others (of the whole table, of the destination, of a
 * choice of a row absent from the table).
 * @param {TaskImportCheck} check Check.
 * @returns {{ byKey: Map<string, string[]>, general: TaskImportError[] }} Refusals.
 */
export function splitImportErrors(check: Pick<TaskImportCheck, 'rows' | 'errors'>): { byKey: Map<string, string[]>; general: TaskImportError[] } {
  const keys = new Set(check.rows.map((row) => row.key));
  const byKey = new Map<string, string[]>();
  const general: TaskImportError[] = [];
  for (const error of check.errors) {
    if (error.key !== null && keys.has(error.key)) byKey.set(error.key, [...(byKey.get(error.key) ?? []), error.message]);
    else general.push(error);
  }
  return { byKey, general };
}

/**
 * Why « Importer » cannot run yet, or null when it can: refusals to fix first, then rows still to choose.
 * @param {Pick<TaskImportCheck, 'rows' | 'errors'>} check Check.
 * @returns {string | null} Reason.
 */
export function importBlockReason(check: Pick<TaskImportCheck, 'rows' | 'errors'>): string | null {
  if (check.errors.length) return `${countOf(check.errors.length, 'refus', 'refus')} à corriger, dans le fichier ou les choix.`;
  const toChoose = check.rows.filter((row) => row.match === 'TO_CHOOSE').length;
  if (toChoose) return `${countOf(toChoose, 'ligne')} à choisir : une tâche du projet ou « Nouvelle tâche ».`;
  return null;
}

/**
 * Why « Importer » is disabled (its tooltip), or null when it can run: no file yet, a check that failed, a check
 * running, then the refusals and the rows to choose of the check (`importBlockReason`).
 * @param {{ hasFile: boolean, failed: boolean, checking: boolean, check: Pick<TaskImportCheck, 'rows' | 'errors'> | undefined }} state State of the import.
 * @returns {string | null} Reason.
 */
export function importButtonHint({ hasFile, failed, checking, check }: { hasFile: boolean; failed: boolean; checking: boolean; check: Pick<TaskImportCheck, 'rows' | 'errors'> | undefined }): string | null {
  if (!hasFile) return 'Choisissez d’abord un fichier.';
  if (failed) return 'Vérification impossible : voir l’erreur au-dessus.';
  if (checking || !check) return 'Vérification du tableau en cours…';
  return importBlockReason(check);
}

/**
 * Check shown while the next one runs: the one before, of the same file only (another file: none, its skeleton).
 * @param {T | undefined} previous Check before.
 * @param {readonly unknown[] | undefined} previousKey Key of the check before (`['task-import-check', projectId, file, choices]`).
 * @param {number} file Number of the file read now.
 * @returns {T | undefined} Check shown.
 */
export function sameFileCheck<T>(previous: T | undefined, previousKey: readonly unknown[] | undefined, file: number): T | undefined {
  return previousKey?.[2] === file ? previous : undefined;
}

/**
 * What an import writes (or wrote), in words: « 3 tâches créées, 2 modifiées, 5 inchangées ; 4 liens « bloque » et 1 lien
 * « relative à » ajoutés. ».
 * @param {TaskImportSummary} summary Summary.
 * @returns {string} Text.
 */
export function importSummaryText(summary: TaskImportSummary): string {
  const tasks = `${countOf(summary.created, 'tâche')} ${plural(summary.created, 'créée')}, ${summary.updated} ${plural(summary.updated, 'modifiée')}, ${summary.unchanged} ${plural(summary.unchanged, 'inchangée')}`;
  const links = [summary.blocks && `${countOf(summary.blocks, 'lien')} « bloque »`, summary.relations && `${countOf(summary.relations, 'lien')} « relative à »`].filter(Boolean);
  const linked = summary.blocks + summary.relations;
  return links.length ? `${tasks} ; ${links.join(' et ')} ${plural(linked, 'ajouté')}.` : `${tasks}.`;
}
