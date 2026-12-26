import type { z } from 'zod';
import { parseCsvRows } from '../core/csv';
import { firstIssue, markdownSchema } from '../core/rules';
import { nameKey } from '../core/text';
import { LINK_LOOP_MESSAGE, reaches } from '../core/tree';
import { labelTextSchema } from '../core/workspace';
import { effortSchema, milestoneLabelSchema, taskLabelSchema, taskReferenceLink } from './tasks';

/**
 * Columns of a table of tasks to import, found by their header (their place does not matter); the other columns
 * (type of row, durations, « Bloque »…) are not read.
 */
export const TASK_IMPORT_COLUMNS = {
  key: 'ID',
  parent: 'Parente',
  milestone: 'Phase',
  category: 'Domaine',
  label: 'Tâche',
  priority: 'Priorité',
  effort: 'Points',
  blockedBy: 'Dépend de',
  related: 'Relative à',
  description: 'Description',
} as const;

/** Cell separator of a table of tasks. */
export const TASK_IMPORT_SEPARATOR = ';';

/** A row of a table of tasks, read. */
export interface ImportedTask {
  /** Line of the row in a spreadsheet (the headers are line 1, empty lines counted). */
  line: number;
  /** Its ID in the table (« 1.001 », « 1.001.2 »). */
  key: string;
  /** ID of its parent task in the table (none: a top-level task). */
  parentKey: string | null;
  label: string;
  /** Markdown, the IDs of the table not yet replaced (none: empty). */
  description: string | null;
  effort: number | null;
  /** Labels of its priority, milestone and category (none: empty). */
  priority: string | null;
  milestone: string | null;
  category: string | null;
  /** IDs of the tasks that block it (« Dépend de »). */
  blockedBy: string[];
  /** IDs of the tasks it is related to (« Relative à »). */
  related: string[];
}

/** A refusal of a table of tasks: its line and ID (none: the whole table or the destination). */
export interface TaskImportError {
  line: number | null;
  key: string | null;
  message: string;
}

/** A table of tasks, read and checked. */
export interface TaskImportTable {
  /** Rows, in the order of the table. */
  tasks: ImportedTask[];
  /** Links « bloque »: the first task blocks the second. */
  blocks: { blockerKey: string; blockedKey: string }[];
  /** Links « relative à », once per pair. */
  relations: { taskKey: string; otherKey: string }[];
  /** Labels of the priorities, milestones and categories used, each once (same name: `nameKey`), as first written. */
  priorities: string[];
  milestones: string[];
  categories: string[];
  /** IDs of the table found in the descriptions, replaced by a reference to the task once created. */
  references: number;
  errors: TaskImportError[];
}

/** Fields of a task a table of tasks writes, by their column (`TASK_IMPORT_COLUMNS`): the others never change. */
export type TaskImportField = 'label' | 'description' | 'effort' | 'priority' | 'milestone' | 'category' | 'parent';

/**
 * Fields of a task out of the table that the import changes all the same: those a top-level task placed under a parent
 * inherits from it, having no value of its own (as any task moved under a parent).
 */
export type TaskImportInheritedField = 'assignees' | 'beneficiaries' | 'slotCondition' | 'hours' | 'minDate' | 'deadline' | 'location';

/**
 * A field of a task the import changes: its value as it goes, and once imported (labels; the parent: its label; people
 * by their names, days YYYY-MM-DD). `inherited`: a field out of the table, taken from its new parent.
 */
export interface TaskImportChange {
  field: TaskImportField | TaskImportInheritedField;
  before: string | number | null;
  after: string | number | null;
  inherited?: boolean;
}

/**
 * How a row of the table found its task: by the « ID d'import » of a task of the project (`IMPORT_REF`), by its label
 * and its parent (`LABEL`, a single candidate), chosen by hand (`CHOSEN`), a new task (`NEW`: chosen by hand, or under
 * the row of a new task), or none yet (`TO_CHOOSE`: no candidate, several, or a parent still to choose).
 */
export type TaskImportMatch = 'IMPORT_REF' | 'LABEL' | 'CHOSEN' | 'NEW' | 'TO_CHOOSE';

/** A task of the project a row may go to. */
export interface TaskImportCandidate {
  id: string;
  number: number | null;
  label: string;
  archived: boolean;
}

/** A row of the table checked against the tasks of the project. */
export interface TaskImportRow {
  line: number;
  key: string;
  label: string;
  match: TaskImportMatch;
  /** Task of the project it goes to (none: a new task, or still to choose). */
  taskId: string | null;
  /** Tasks of the project of the same label (and parent), for a row to choose. */
  candidates: TaskImportCandidate[];
  /** Fields it changes on its task (none for a new task). */
  changes: TaskImportChange[];
}

/** Choice of the task a row goes to, by its ID in the table: a task of the project, or none (a new task). */
export interface TaskImportChoice {
  key: string;
  taskId: string | null;
}

/** What an import writes (or wrote): tasks created, changed and left as they are, links added. */
export interface TaskImportSummary {
  created: number;
  updated: number;
  unchanged: number;
  blocks: number;
  relations: number;
}

/**
 * A table of tasks checked against its destination project, nothing written (the simulation of an import): what
 * exists, what is created, the task each row goes to with what it changes, and what is refused.
 */
export interface TaskImportCheck {
  project: { id: string; label: string };
  table: TaskImportTable;
  /** Labels of the table with no value of that name yet: created by the import. */
  created: { priorities: string[]; milestones: string[]; categories: string[] };
  /** Sub-tasks with a priority or a milestone of their own (not those of their parent). */
  ownValues: number;
  /** Rows, in the order of the table. */
  rows: TaskImportRow[];
  summary: TaskImportSummary;
  /** Refusals of the table, of the choices and of the destination: nothing is written while there is one. */
  errors: TaskImportError[];
}

/**
 * Parts of a markdown text left as they are, whatever they hold: a code block between fences (« ``` », « ~~~ »; not
 * closed: to the end), inline code, a link or an image (« [texte](adresse) », « [texte][ref] », a definition
 * « [ref]: adresse »), an address (« <https://…> », « https://… », « www.… »).
 */
const KEPT_MARKDOWN = [
  '(?<![^\\n]) {0,3}(?<fence>`{3,}|~{3,})[^\\n]*(?:[\\s\\S]*?\\n {0,3}\\k<fence>[`~]*[ \\t]*(?=\\n|$)|[\\s\\S]*)',
  '(?<ticks>`+)[\\s\\S]*?\\k<ticks>',
  '(?<![^\\n]) {0,3}\\[[^\\]\\n]+\\]:[^\\n]*',
  '!?\\[[^\\]\\n]*\\](?:\\([^)\\n]*\\)|\\[[^\\]\\n]*\\])',
  '<[a-zA-Z][a-zA-Z\\d+.-]*:[^>\\s]*>',
  '\\b(?:[a-zA-Z][a-zA-Z\\d+.-]*:\\/\\/|[wW]{3}\\.)[^\\s<>]*',
].join('|');

/** Characters an ID may not follow: a letter, a digit, « _ », a dot, or a mark of an address or a reference (« / # [ ? & = »). */
const NOT_BEFORE_ID = '(?<![\\p{L}\\p{N}_.\\/#\\[?&=])';

/** What must follow an ID: neither a letter, a digit or « _ », nor « , » or « . » before a digit (« 1.001,5 »). */
const AFTER_ID = '(?![\\p{L}\\p{N}_]|[.,]\\p{N})';

/**
 * Text written as is in a regular expression.
 * @param {string} text Text.
 * @returns {string} Pattern.
 */
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Length of a task id at most (cuid: 25), for the longest a reference can make a description. */
const ID_LENGTH_MAX = 32;

/**
 * IDs of a cell of IDs (« 1.002, 1.003 »).
 * @param {string} cell Cell.
 * @returns {string[]} IDs.
 */
function keysOf(cell: string): string[] {
  return cell
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean);
}

/**
 * Text whose IDs of the table are replaced by the reference of their task: each ID, whatever its form, the longest
 * first, standing alone (not after a letter, a digit, « _ », « . » or « / # [ ? & = »; not before a letter, a digit,
 * « _ », or « , » or « . » followed by a digit). Code blocks, inline code, links and addresses are left as they are.
 * @param {string} text Markdown text.
 * @param {ReadonlyMap<string, string>} references Reference of each ID.
 * @returns {{ text: string, count: number }} Text, and the IDs replaced.
 */
export function withTaskReferences(text: string, references: ReadonlyMap<string, string>): { text: string; count: number } {
  const keys = [...references.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!keys.length) return { text, count: 0 };
  // eslint-disable-next-line no-restricted-syntax -- alternatives of a regular expression, not a key.
  const pattern = new RegExp(`${KEPT_MARKDOWN}|${NOT_BEFORE_ID}(?<key>${keys.map(escaped).join('|')})${AFTER_ID}`, 'gu');
  let count = 0;
  const replaced = text.replace(pattern, (...args) => {
    const key = (args.at(-1) as { key?: string }).key;
    if (key === undefined) return args[0] as string;
    count += 1;
    return references.get(key)!;
  });
  return { text: replaced, count };
}

/**
 * Effort of a « Points » cell (« 3 », « 0,5 »; empty: none), or the message refusing it.
 * @param {string} cell Cell.
 * @returns {{ effort: number | null } | { error: string }} Effort, or refusal.
 */
function effortOf(cell: string): { effort: number | null } | { error: string } {
  const text = cell.trim().replace(',', '.');
  const effort = text === '' ? null : Number(text);
  const error = firstIssue(effortSchema, effort);
  return error ? { error } : { effort };
}

/**
 * Labels of a column, each once (same `nameKey`), as first written.
 * @param {readonly (string | null)[]} labels Labels (none: left out).
 * @returns {string[]} Labels.
 */
function distinctLabels(labels: readonly (string | null)[]): string[] {
  const seen = new Map<string, string>();
  for (const label of labels) if (label !== null && !seen.has(nameKey(label))) seen.set(nameKey(label), label);
  return [...seen.values()];
}

/**
 * Reads a table of tasks (CSV separated by « ; », a BOM accepted, cells between quotes holding line breaks and « ; »)
 * and checks it all, nothing written (a file that is not UTF-8 refused at once): each row refused says why (label, description, effort, priority, milestone or category
 * too long or invalid; ID missing or given twice; parent, dependency or related task absent from the table and from
 * the IDs known, or itself; parent after its sub-task; dependency making a blocking loop). The links « relative à »
 * are kept once per pair.
 * @param {string} text CSV text.
 * @param {ReadonlySet<string>} [knownKeys] IDs of tasks out of the table that a row may name (parent, links, references): the « ID d'import » of the tasks of the project. Optional. Default = none.
 * @returns {TaskImportTable} Table.
 */
export function readTaskImport(text: string, knownKeys: ReadonlySet<string> = new Set()): TaskImportTable {
  const errors: TaskImportError[] = [];
  const empty: TaskImportTable = { tasks: [], blocks: [], relations: [], priorities: [], milestones: [], categories: [], references: 0, errors };
  // A file of another encoding read as UTF-8 (a CSV of Excel in Windows-1252) holds replacement characters.
  if (text.includes('\uFFFD')) return { ...empty, errors: [{ line: null, key: null, message: 'Fichier non UTF-8 : enregistrez-le en « CSV UTF-8 ».' }] };
  const [head, ...rows] = parseCsvRows(text, TASK_IMPORT_SEPARATOR);
  const headers = head?.cells ?? [];
  const columns = Object.fromEntries(Object.entries(TASK_IMPORT_COLUMNS).map(([name, header]) => [name, headers.findIndex((cell) => cell.trim() === header)])) as Record<keyof typeof TASK_IMPORT_COLUMNS, number>;
  for (const [name, index] of Object.entries(columns)) {
    if (index < 0) errors.push({ line: 1, key: null, message: `Colonne « ${TASK_IMPORT_COLUMNS[name as keyof typeof TASK_IMPORT_COLUMNS]} » absente.` });
  }
  if (errors.length) return empty;
  if (!rows.length) return { ...empty, errors: [{ line: null, key: null, message: 'Aucune tâche à importer.' }] };

  const tasks: ImportedTask[] = [];
  const lineOf = new Map<string, number>();
  for (const { line, cells } of rows) {
    const cell = (name: keyof typeof TASK_IMPORT_COLUMNS) => (cells[columns[name]] ?? '').trim();
    const key = cell('key');
    const fail = (message: string) => errors.push({ line, key: key || null, message });
    if (!key) fail('ID manquant.');
    else if (lineOf.has(key)) fail(`ID « ${key} » déjà donné ligne ${lineOf.get(key)}.`);
    else lineOf.set(key, line);
    const label = cell('label');
    const labelError = firstIssue(taskLabelSchema, label);
    if (labelError) fail(`Tâche : ${labelError}`);
    const effort = effortOf(cell('effort'));
    if ('error' in effort) fail(`Points : ${effort.error}`);
    const optional = (name: 'priority' | 'milestone' | 'category', schema: z.ZodType) => {
      const value = cell(name);
      const error = value ? firstIssue(schema, value) : null;
      if (error) fail(`${TASK_IMPORT_COLUMNS[name]} : ${error}`);
      return value || null;
    };
    tasks.push({
      line,
      key,
      parentKey: cell('parent') || null,
      label,
      // Line breaks and spaces of the markdown kept; empty: none.
      description: (cells[columns.description] ?? '').trim() ? (cells[columns.description] ?? '') : null,
      effort: 'effort' in effort ? effort.effort : null,
      priority: optional('priority', labelTextSchema),
      milestone: optional('milestone', milestoneLabelSchema),
      category: optional('category', labelTextSchema),
      blockedBy: keysOf(cell('blockedBy')),
      related: keysOf(cell('related')),
    });
  }

  // References: the longest a task of the table can have (its number, an id of the longest length).
  const longest = taskReferenceLink({ id: 'x'.repeat(ID_LENGTH_MAX), number: tasks.length });
  const longestReferences = new Map([...lineOf.keys(), ...knownKeys].map((key) => [key, longest]));
  const known = (key: string) => lineOf.has(key) || knownKeys.has(key);
  let references = 0;
  const blocks: TaskImportTable['blocks'] = [];
  const blockers = new Map<string, string[]>();
  const pairs = new Map<string, TaskImportTable['relations'][number]>();
  for (const task of tasks) {
    const fail = (message: string) => errors.push({ line: task.line, key: task.key || null, message });
    if (task.description !== null) {
      const replaced = withTaskReferences(task.description, longestReferences);
      references += replaced.count;
      const error = firstIssue(markdownSchema, replaced.text);
      if (error) fail(`Description : ${error}`);
    }
    if (task.parentKey !== null) {
      if (!known(task.parentKey)) fail(`Tâche parente « ${task.parentKey} » absente du tableau.`);
      else if (lineOf.has(task.parentKey) && lineOf.get(task.parentKey)! >= task.line) fail(`La tâche parente « ${task.parentKey} » doit précéder sa sous-tâche dans le tableau.`);
    }
    for (const [column, keys] of [
      [TASK_IMPORT_COLUMNS.blockedBy, task.blockedBy],
      [TASK_IMPORT_COLUMNS.related, task.related],
    ] as const) {
      for (const key of keys) {
        if (!known(key)) fail(`${column} : « ${key} » absente du tableau.`);
        else if (key === task.key) fail(`${column} : une tâche ne peut pas être liée à elle-même.`);
      }
    }
    for (const key of task.blockedBy) {
      if (!known(key) || key === task.key) continue;
      // The same check as the link itself: no blocking path back from the task to its dependency.
      if (reaches((id) => blockers.get(id) ?? [], [task.key], key)) {
        fail(`${TASK_IMPORT_COLUMNS.blockedBy} : « ${key} » : ${LINK_LOOP_MESSAGE}`);
        continue;
      }
      if (blocks.some((block) => block.blockerKey === key && block.blockedKey === task.key)) continue;
      blocks.push({ blockerKey: key, blockedKey: task.key });
      blockers.set(key, [...(blockers.get(key) ?? []), task.key]);
    }
    for (const key of task.related) {
      if (!known(key) || key === task.key) continue;
      const pair = [task.key, key].sort().join('\n');
      if (!pairs.has(pair)) pairs.set(pair, { taskKey: task.key, otherKey: key });
    }
  }
  return {
    tasks,
    blocks,
    relations: [...pairs.values()],
    priorities: distinctLabels(tasks.map((task) => task.priority)),
    milestones: distinctLabels(tasks.map((task) => task.milestone)),
    categories: distinctLabels(tasks.map((task) => task.category)),
    references,
    errors: errors.sort((a, b) => (a.line ?? 0) - (b.line ?? 0)),
  };
}

/**
 * What a sub-task takes from its parent instead of having its own: its priority and its milestone when they are those
 * of its parent (same name), so it follows them; a different one (none included) is its own.
 * @param {ImportedTask} task Sub-task.
 * @param {{ priority: string | null, milestone: string | null }} parent Labels of its parent: its row, or a task of the project out of the table as it goes.
 * @returns {{ priority: boolean, milestone: boolean }} Fields inherited.
 */
export function importedTaskInherits(task: ImportedTask, parent: Pick<ImportedTask, 'priority' | 'milestone'>): { priority: boolean; milestone: boolean } {
  return { priority: nameKey(task.priority) === nameKey(parent.priority), milestone: nameKey(task.milestone) === nameKey(parent.milestone) };
}
