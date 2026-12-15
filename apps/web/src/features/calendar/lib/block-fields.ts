import { CALENDAR_BLOCK_LINES_MAX, type CalendarBlockKind, type CalendarViewConfig } from '@ordo/shared';
import type { ColumnFilter, DataColumn } from '../../../components/data-table/table/data-table';
import type { ItemKind } from '../../../components/items/ItemKindIcon';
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

/**
 * A line of a field under the label of an item (a block of the agenda, a row of « Ma journée »): its text, and the
 * colour of its value when it has one (a status, a priority, a category, a calendar, a project…: the colour of its
 * badge in its table), shown as a dot before it.
 */
export interface BlockLine {
  text: string;
  /** Colour of its value; null: none. */
  color: string | null;
  /** Full path of a value of a tree, its own label being the text (shown on hover); null: none. */
  full: string | null;
}

/** Lines of the block of an item of each kind, under its time and label (the fields chosen by the view). */
export interface BlockLineReaders {
  events: (row: TaskTableRow) => BlockLine[];
  routines: (routine: Routine) => BlockLine[];
  tasks: (row: TaskTableRow) => BlockLine[];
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

/** Columns of people (« Assignés », « Bénéficiaires »): written as their table writes them, the user « Prénom (moi) ». */
const PEOPLE_FIELDS: ReadonlySet<string> = new Set(['assignees', 'beneficiaries']);

/**
 * Choices of the row a column of choices holds itself, one per value, by their ids: those it is grouped by
 * (`groupValue`: not « Moi », the parent projects nor the relative sprints its filter adds), else those of its filter.
 * @param {Extract<ColumnFilter<R>, { kind: 'choice' | 'choices' }>} filter Filter of the column.
 * @param {DataColumn<R>['groupValue']} groupValue Values it is grouped by. Optional.
 * @returns {(row: R) => readonly string[]} Ids of a row.
 */
function choiceIdsOf<R>(filter: Extract<ColumnFilter<R>, { kind: 'choice' | 'choices' }>, groupValue: DataColumn<R>['groupValue']): (row: R) => readonly string[] {
  if (groupValue) return groupValue;
  if (filter.kind === 'choices') return filter.value;
  return (row) => {
    const id = filter.value(row);
    return id && id !== filter.none ? [id] : [];
  };
}

/**
 * Reader of the lines of a column in a block, its choices read once (one map of its choices by id, not per row): a yes /
 * no by the name of its value (« Occupé(e) », « En retard »…); a choice (a project, a state, a category, a sprint) by
 * each of the ids the row holds (`choiceIdsOf`), the label and the colour of its choice, in the order of the ids (in a
 * tree its own label, its full path in `full`; an id with no choice: no line); people (`PEOPLE_FIELDS`) by their values,
 * as their table writes them; the others (a number, a date, a free text, a link to other items: `LINK_FIELDS`) its values one under the
 * other (else its text), after the name of the column (« Lieu : Salle 2 », « Dépend de : Devis »). An empty value: no
 * line.
 * @param {DataColumn<R>} column Column.
 * @returns {(row: R) => BlockLine[]} Lines of a row.
 */
export function columnLineReader<R>(column: DataColumn<R>): (row: R) => BlockLine[] {
  const { filter } = column;
  if (filter && filter.kind === 'boolean' && column.groupLabels) {
    return (row) => {
      // A blank cell (an event among the tasks): no line.
      const name = columnValues(column, row).length ? yesNoName(column, row) : null;
      return name ? [{ text: name, color: null, full: null }] : [];
    };
  }
  if (!filter || (filter.kind !== 'choice' && filter.kind !== 'choices') || LINK_FIELDS.has(column.id)) {
    return (row) => columnValues(column, row).map((value) => ({ text: `${column.label} : ${value}`, color: null, full: null }));
  }
  // People: written as the table writes them (« Prénom (moi) », the relations of an event).
  if (PEOPLE_FIELDS.has(column.id)) return (row) => columnValues(column, row).map((value) => ({ text: value, color: null, full: null }));
  const choices = new Map(
    filter.options.map((option): [string, BlockLine] => [
      option.value,
      option.nodeLabel && option.nodeLabel !== option.label ? { text: option.nodeLabel, color: option.color ?? null, full: option.label } : { text: option.label, color: option.color ?? null, full: null },
    ]),
  );
  const ids = choiceIdsOf(filter, column.groupValue);
  return (row) =>
    ids(row).flatMap((id) => {
      const line = choices.get(id);
      return line ? [line] : [];
    });
}

/**
 * Lines of a column in a block (`columnLineReader`).
 * @param {DataColumn<R>} column Column.
 * @param {R} row Row.
 * @returns {BlockLine[]} Lines.
 */
export const columnLines = <R>(column: DataColumn<R>, row: R): BlockLine[] => columnLineReader(column)(row);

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
 * Lines of the block of a row: the lines of each field chosen (`columnLineReader`, each read once), in the order of the columns of its table
 * (a field no longer offered is left out), at most `CALENDAR_BLOCK_LINES_MAX`.
 * @param {CalendarBlockKind} kind Kind of items.
 * @param {readonly DataColumn<R>[]} columns Columns of its table.
 * @param {readonly string[]} ids Fields chosen (ids of columns).
 * @returns {(row: R) => BlockLine[]} Lines of a row.
 */
export function blockLineReader<R>(kind: CalendarBlockKind, columns: readonly DataColumn<R>[], ids: readonly string[]): (row: R) => BlockLine[] {
  const readers = blockFieldColumns(kind, columns)
    .filter((column) => ids.includes(column.id))
    .map((column) => columnLineReader(column));
  return (row) => (readers.length ? readers.flatMap((read) => read(row)).slice(0, CALENDAR_BLOCK_LINES_MAX) : []);
}

/**
 * Lines of the blocks of each kind, from the fields chosen (by a view of the agenda, or by « Ma journée »).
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
 * @param {() => readonly BlockLine[]} lines Lines of the item.
 * @param {{ month: boolean, allDay: boolean }} where Month view, item of the all-day row.
 * @returns {{ lines?: BlockLine[] }} Props to spread (none without line).
 */
export function blockLinesProps(lines: () => readonly BlockLine[], { month, allDay }: { month: boolean; allDay: boolean }): { lines?: BlockLine[] } {
  if (month || allDay) return {};
  const read = lines();
  return read.length ? { lines: [...read] } : {};
}

/**
 * Whether a value read back is a line of a block.
 * @param {unknown} line Value.
 * @returns {boolean} A line.
 */
const isBlockLine = (line: unknown): line is BlockLine => {
  if (typeof line !== 'object' || line === null) return false;
  const { text, color, full } = line as BlockLine;
  return typeof text === 'string' && (color === null || typeof color === 'string') && (full === null || typeof full === 'string');
};

/**
 * Lines of a block read from its `extendedProps` (the screen and the PDF read the same).
 * @param {unknown} lines `extendedProps.lines`.
 * @returns {BlockLine[]} Lines (none when absent or invalid).
 */
export const itemLines = (lines: unknown): BlockLine[] => (Array.isArray(lines) ? lines.filter(isBlockLine) : []);

/**
 * Kind of the item of an element of the agenda, from its `extendedProps.kind`: an event (of the workspace or of a
 * calendar it subscribes to), a task, an occurrence of a routine; null for the others (travel, chronos, birthdays,
 * slots, deliveries).
 * @param {unknown} kind `extendedProps.kind`.
 * @returns {ItemKind | null} Kind.
 */
export function blockItemKind(kind: unknown): ItemKind | null {
  if (kind === 'event' || kind === 'subscribed') return 'event';
  return kind === 'task' || kind === 'routine' ? kind : null;
}
