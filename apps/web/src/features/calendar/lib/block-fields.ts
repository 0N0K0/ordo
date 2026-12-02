import { CALENDAR_BLOCK_LINES_MAX, type CalendarBlockKind, type CalendarViewConfig } from '@ordo/shared';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import type { Routine } from '../../routines/api';
import type { TaskTableRow } from '../../tasks/lib/task-columns';

/**
 * Columns never offered in a block, by kind: the label (always shown), the long texts (« Description »), those without
 * a text in their table (their cell is a button or an icon) and, for a routine, those that tell its state today rather
 * than that of the occurrence shown.
 */
export const BLOCK_EXCLUDED_FIELDS: Record<CalendarBlockKind, readonly string[]> = {
  events: ['label', 'description', 'allDay'],
  routines: ['label', 'description', 'currentDate', 'nextDate', 'state', 'done', 'waiting', 'doableNow', 'comments'],
  tasks: ['label', 'description', 'slots', 'timer', 'alarms', 'shopping'],
};

/** Columns of the table of each kind of items whose block can show fields. */
export interface BlockFieldColumns {
  events: readonly DataColumn<TaskTableRow>[];
  routines: readonly DataColumn<Routine>[];
  tasks: readonly DataColumn<TaskTableRow>[];
}

/** Lines of the block of an item of each kind, under its time and label (the fields chosen by the view). */
export interface BlockLineReaders {
  events: (row: TaskTableRow) => string[];
  routines: (routine: Routine) => string[];
  tasks: (row: TaskTableRow) => string[];
}

/**
 * Columns a block of a kind can show, in the order of its table: those with a text, less those never offered.
 * @param {CalendarBlockKind} kind Kind of items.
 * @param {readonly DataColumn<R>[]} columns Columns of its table.
 * @returns {DataColumn<R>[]} Columns offered.
 */
export function blockFieldColumns<R>(kind: CalendarBlockKind, columns: readonly DataColumn<R>[]): DataColumn<R>[] {
  const excluded = BLOCK_EXCLUDED_FIELDS[kind];
  return columns.filter((column) => (column.text || column.values) && !excluded.includes(column.id));
}

/**
 * Columns of links to other items (« Tâche parente », « Dépend de », « Bloque », « Relative à », « Tâches » of an
 * event…): their values say nothing of the link alone, so they go after the name of the column, like a free text.
 */
const LINK_FIELDS: ReadonlySet<string> = new Set(['parent', 'subtasks', 'blockedBy', 'blocking', 'blocks', 'requires', 'related', 'tasks']);

/**
 * Lines of a column in a block: its values one under the other (else its text); a yes / no by the name of its value
 * (« Occupé(e) », « En retard »…); the value of a choice alone (a project, people, a state); the others (a number, a
 * date, a free text, a link to other items: `LINK_FIELDS`) after the name of the column (« Lieu : Salle 2 », « Dépend
 * de : Devis »). An empty value: no line.
 * @param {DataColumn<R>} column Column.
 * @param {R} row Row.
 * @returns {string[]} Lines.
 */
export function columnLines<R>(column: DataColumn<R>, row: R): string[] {
  const { filter } = column;
  const values = columnValues(column, row);
  if (!values.length) return [];
  const yesNo = yesNoName(column, row);
  if (yesNo !== undefined) return yesNo === null ? [] : [yesNo];
  const named = filter && (filter.kind === 'choice' || filter.kind === 'choices') && !LINK_FIELDS.has(column.id);
  return named ? values : values.map((value) => `${column.label} : ${value}`);
}

/**
 * Values of a column for a row, as its table writes them: its values one under the other (else its text), blank ones
 * left out.
 * @param {DataColumn<R>} column Column.
 * @param {R} row Row.
 * @returns {string[]} Values (none: an empty value).
 */
export function columnValues<R>(column: DataColumn<R>, row: R): string[] {
  return (column.values ? column.values(row) : [column.text?.(row) ?? '']).map((value) => value.trim()).filter(Boolean);
}

/**
 * Name of the value of a yes / no column for a row (« Occupé(e) » / « Libre », « En retard » / « Dans le délai »): null
 * when it has none (neither yes nor no); undefined for a column that is not a named yes / no.
 * @param {DataColumn<R>} column Column.
 * @param {R} row Row.
 * @returns {string | null | undefined} Name of its value.
 */
export function yesNoName<R>(column: DataColumn<R>, row: R): string | null | undefined {
  const yesNo = yesNoValue(column, row);
  return yesNo && yesNo.name;
}

/**
 * Value of a yes / no column for a row, with its name (`yesNoName`): null when it has none; undefined for a column that
 * is not a named yes / no.
 * @param {DataColumn<R>} column Column.
 * @param {R} row Row.
 * @returns {{ value: boolean, name: string } | null | undefined} Value and its name.
 */
export function yesNoValue<R>(column: DataColumn<R>, row: R): { value: boolean; name: string } | null | undefined {
  const { filter } = column;
  if (!filter || filter.kind !== 'boolean' || !column.groupLabels) return undefined;
  const yes = filter.value(row);
  return yes === null ? null : { value: yes, name: yes ? column.groupLabels.yes : column.groupLabels.no };
}

/**
 * Lines of the block of a row: the lines of each field chosen (`columnLines`), in the order of the columns of its table
 * (a field no longer offered is left out), at most `CALENDAR_BLOCK_LINES_MAX`.
 * @param {CalendarBlockKind} kind Kind of items.
 * @param {readonly DataColumn<R>[]} columns Columns of its table.
 * @param {readonly string[]} ids Fields chosen (ids of columns).
 * @returns {(row: R) => string[]} Lines of a row.
 */
export function blockLineReader<R>(kind: CalendarBlockKind, columns: readonly DataColumn<R>[], ids: readonly string[]): (row: R) => string[] {
  const chosen = blockFieldColumns(kind, columns).filter((column) => ids.includes(column.id));
  return (row) => (chosen.length ? chosen.flatMap((column) => columnLines(column, row)).slice(0, CALENDAR_BLOCK_LINES_MAX) : []);
}

/**
 * Lines of the blocks of each kind, from the fields a view chose.
 * @param {CalendarViewConfig['blockFields']} fields Fields chosen, by kind.
 * @param {BlockFieldColumns} columns Columns of the table of each kind.
 * @returns {BlockLineReaders} Lines of a block, by kind.
 */
export function blockLineReaders(fields: CalendarViewConfig['blockFields'], columns: BlockFieldColumns): BlockLineReaders {
  return {
    events: blockLineReader('events', columns.events, fields.events),
    routines: blockLineReader('routines', columns.routines, fields.routines),
    tasks: blockLineReader('tasks', columns.tasks, fields.tasks),
  };
}

/**
 * Lines a block carries (its `extendedProps`): only a block at hours in the week or the day (read only then); the month
 * and the all-day row keep their time and label alone.
 * @param {() => readonly string[]} lines Lines of the item.
 * @param {{ month: boolean, allDay: boolean }} where Month view, item of the all-day row.
 * @returns {{ lines?: string[] }} Props to spread (none without line).
 */
export function blockLinesProps(lines: () => readonly string[], { month, allDay }: { month: boolean; allDay: boolean }): { lines?: string[] } {
  if (month || allDay) return {};
  const read = lines();
  return read.length ? { lines: [...read] } : {};
}

/**
 * Lines of a block read from its `extendedProps` (the screen and the PDF read the same).
 * @param {unknown} lines `extendedProps.lines`.
 * @returns {string[]} Lines (none when absent or invalid).
 */
export const itemLines = (lines: unknown): string[] => (Array.isArray(lines) ? lines.filter((line): line is string => typeof line === 'string') : []);
