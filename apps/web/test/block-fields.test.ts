import { CALENDAR_BLOCK_LINES_MAX, calendarViewConfig } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { booleanColumn } from '../src/components/data-table/table/boolean-column';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { blockFieldColumns, blockLineReader, blockLineReaders, blockLinesProps, columnLines, itemLines } from '../src/features/calendar/lib/block-fields';

/** A row of a test table. */
interface Row {
  label: string;
  project: string | null;
  place: string | null;
  busy: boolean | null;
  effort: number | null;
  people: string[];
}

const ROW: Row = { label: 'Réunion', project: 'Ordo', place: 'Salle 2', busy: true, effort: 3, people: ['Alice', 'Bob'] };

/** Columns as the tables declare them: a label, a choice, a free text, a yes / no, a number, several values, one without text. */
const COLUMNS: DataColumn<Row>[] = [
  { id: 'label', label: 'Libellé', size: 100, text: (row) => row.label },
  { id: 'project', label: 'Projet', size: 100, text: (row) => row.project ?? '', filter: { kind: 'choice', value: (row) => row.project, options: [] } },
  { id: 'location', label: 'Lieu', size: 100, text: (row) => row.place ?? '' },
  booleanColumn<Row>({ id: 'busy', label: 'Occupé(e)', size: 100, groupLabels: { yes: 'Occupé(e)', no: 'Libre' }, value: (row) => row.busy }),
  { id: 'effort', label: 'Effort', size: 100, numeric: true, text: (row) => (row.effort === null ? '' : String(row.effort)), filter: { kind: 'number', value: (row) => row.effort } },
  { id: 'assignees', label: 'Assignés', size: 100, values: (row) => row.people, text: (row) => row.people.join(', '), filter: { kind: 'choices', value: (row) => row.people, options: [] } },
  { id: 'timer', label: 'Chrono', size: 100 },
  { id: 'description', label: 'Description', size: 100, text: () => 'Long texte' },
];

describe('blockFieldColumns: fields a block can show', () => {
  it('offers the columns with a text, less the label, the long texts and those without a text in their table', () => {
    expect(blockFieldColumns('events', COLUMNS).map((column) => column.id)).toEqual(['project', 'location', 'busy', 'effort', 'assignees']);
    expect(blockFieldColumns('tasks', COLUMNS).map((column) => column.id)).not.toContain('timer');
  });

  it('leaves out, for a routine, what tells its state today rather than that of the occurrence', () => {
    const routine: DataColumn<Row>[] = ['state', 'done', 'currentDate', 'nextDate', 'waiting', 'doableNow', 'comments', 'location'].map((id) => ({ id, label: id, size: 100, text: () => 'x' }));
    expect(blockFieldColumns('routines', routine).map((column) => column.id)).toEqual(['location']);
  });
});

describe('columnLines: lines of a field in a block', () => {
  const column = (id: string) => COLUMNS.find((item) => item.id === id)!;

  it('writes a choice alone, its values one under the other', () => {
    expect(columnLines(column('project'), ROW)).toEqual(['Ordo']);
    expect(columnLines(column('assignees'), ROW)).toEqual(['Alice', 'Bob']);
    // A link to other items says which link: after the name of its column.
    const link = { ...column('assignees'), id: 'blockedBy', label: 'Dépend de' };
    expect(columnLines(link, ROW)).toEqual(['Dépend de : Alice', 'Dépend de : Bob']);
  });

  it('names a yes / no by its value', () => {
    expect(columnLines(column('busy'), ROW)).toEqual(['Occupé(e)']);
    expect(columnLines(column('busy'), { ...ROW, busy: false })).toEqual(['Libre']);
  });

  it('writes a number or a free text after the name of its column', () => {
    expect(columnLines(column('effort'), ROW)).toEqual(['Effort : 3']);
    expect(columnLines(column('location'), ROW)).toEqual(['Lieu : Salle 2']);
  });

  it('writes no line for an empty value', () => {
    const empty: Row = { label: 'Vide', project: null, place: '  ', busy: null, effort: null, people: [] };
    for (const id of ['project', 'location', 'busy', 'effort', 'assignees']) expect(columnLines(column(id), empty)).toEqual([]);
  });
});

describe('blockLineReader: lines of a block', () => {
  it('shows nothing by default', () => {
    const fields = calendarViewConfig().blockFields;
    const readers = blockLineReaders(fields, { events: [], routines: [], tasks: [] });
    expect(readers.events({ kind: 'task', key: 't', task: {} as never })).toEqual([]);
    expect(blockLineReader('events', COLUMNS, fields.events)(ROW)).toEqual([]);
  });

  it('follows the order of the columns of the table, whatever the order chosen', () => {
    expect(blockLineReader('events', COLUMNS, ['effort', 'project'])(ROW)).toEqual(['Ordo', 'Effort : 3']);
  });

  it('leaves out a field no longer offered (the label, a column gone)', () => {
    expect(blockLineReader('events', COLUMNS, ['label', 'description', 'gone', 'project'])(ROW)).toEqual(['Ordo']);
  });

  it('keeps at most the lines a block shows', () => {
    const many: Row = { ...ROW, people: Array.from({ length: CALENDAR_BLOCK_LINES_MAX + 5 }, (_, index) => `P${index}`) };
    expect(blockLineReader('events', COLUMNS, ['assignees'])(many)).toHaveLength(CALENDAR_BLOCK_LINES_MAX);
  });
});

describe('blockLinesProps: where the lines show', () => {
  it('only in a block at hours of the week or the day', () => {
    const lines = () => ['Ordo'];
    expect(blockLinesProps(lines, { month: false, allDay: false })).toEqual({ lines: ['Ordo'] });
    expect(blockLinesProps(lines, { month: true, allDay: false })).toEqual({});
    expect(blockLinesProps(lines, { month: false, allDay: true })).toEqual({});
    expect(blockLinesProps(() => [], { month: false, allDay: false })).toEqual({});
  });

  it('are read back the same by the screen and the PDF', () => {
    expect(itemLines(['Ordo', 3, 'Lieu : Salle 2'])).toEqual(['Ordo', 'Lieu : Salle 2']);
    expect(itemLines(undefined)).toEqual([]);
  });
});

