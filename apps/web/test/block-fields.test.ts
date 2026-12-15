import { CALENDAR_BLOCK_LINES_MAX, calendarViewConfig } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { booleanColumn } from '../src/components/data-table/table/boolean-column';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { blockFieldColumns, blockItemKind, blockLineReader, blockLineReaders, blockLinesProps, columnLines, itemLines, type BlockLine } from '../src/features/calendar/lib/block-fields';

/** A row of a test table. */
interface Row {
  label: string;
  project: string | null;
  place: string | null;
  busy: boolean | null;
  effort: number | null;
  people: string[];
  status: string | null;
  categories: string[];
}

const ROW: Row = { label: 'Réunion', project: 'ordo', place: 'Salle 2', busy: true, effort: 3, people: ['alice', 'bob'], status: 'todo', categories: ['c2', 'c1'] };

/**
 * Categories as a tree: their full path as label, their own label in the tree; two of the same own label in two
 * branches, one archived (kept for its label).
 */
const CATEGORIES = [
  { value: 'c1', label: 'Maison', color: '#00aa00' },
  { value: 'c2', label: 'Maison › Jardin', nodeLabel: 'Jardin', color: '#aa0000' },
  { value: 'c3', label: 'Travail', color: '#0000aa' },
  { value: 'c4', label: 'Travail › Jardin', nodeLabel: 'Jardin', color: '#aaaa00' },
  { value: 'c5', label: 'Ancienne', color: '#555555', archived: true },
];

/** People, without colour. */
const PEOPLE = [
  { value: 'alice', label: 'Alice' },
  { value: 'bob', label: 'Bob' },
];

/** Name of a person of a row, as its table writes it (the user: « Prénom (moi) »). */
const personLabel = (id: string) => (id === 'me' ? 'Nicolas (moi)' : (PEOPLE.find((person) => person.value === id)?.label ?? ''));

/** Projects (a sub-project under its parent). */
const PROJECTS = [
  { value: 'ordo', label: 'Ordo', color: '#112233' },
  { value: 'web', label: 'Ordo › Web', nodeLabel: 'Web', color: '#445566' },
];

/** Label of a category of a row, as its table writes it. */
const categoryLabel = (id: string) => CATEGORIES.find((choice) => choice.value === id)?.label ?? '';

/**
 * Lines without colour.
 * @param {string[]} texts Texts.
 * @returns {BlockLine[]} Lines.
 */
const plain = (...texts: string[]): BlockLine[] => texts.map((text) => ({ text, color: null, full: null }));

/** Columns as the tables declare them: a label, a choice, a free text, a yes / no, a number, several values, one without text. */
const COLUMNS: DataColumn<Row>[] = [
  { id: 'label', label: 'Libellé', size: 100, text: (row) => row.label },
  { id: 'project', label: 'Projet', size: 100, text: (row) => row.project ?? '', filter: { kind: 'choice', value: (row) => row.project, options: PROJECTS, none: 'none' } },
  { id: 'location', label: 'Lieu', size: 100, text: (row) => row.place ?? '' },
  booleanColumn<Row>({ id: 'busy', label: 'Occupé(e)', size: 100, groupLabels: { yes: 'Occupé(e)', no: 'Libre' }, value: (row) => row.busy }),
  { id: 'effort', label: 'Effort', size: 100, numeric: true, text: (row) => (row.effort === null ? '' : String(row.effort)), filter: { kind: 'number', value: (row) => row.effort } },
  { id: 'assignees', label: 'Assignés', size: 100, values: (row) => row.people.map(personLabel), text: (row) => row.people.map(personLabel).join(', '), filter: { kind: 'choices', value: (row) => row.people, options: PEOPLE } },
  {
    id: 'status',
    label: 'Statut',
    size: 100,
    text: (row) => (row.status === 'todo' ? 'À faire' : ''),
    filter: { kind: 'choice', value: (row) => row.status, options: [{ value: 'todo', label: 'À faire', color: '#0000ff' }] },
  },
  { id: 'categories', label: 'Catégories', size: 100, values: (row) => row.categories.map(categoryLabel), text: (row) => row.categories.map(categoryLabel).join(', '), filter: { kind: 'choices', value: (row) => row.categories, options: CATEGORIES } },
  { id: 'timer', label: 'Chrono', size: 100 },
  { id: 'description', label: 'Description', size: 100, text: () => 'Long texte' },
];

describe('blockFieldColumns: fields a block can show', () => {
  it('offers the columns with a text, less the label, the long texts and those without a text in their table', () => {
    expect(blockFieldColumns('events', COLUMNS).map((column) => column.id)).toEqual(['project', 'location', 'busy', 'effort', 'assignees', 'status', 'categories']);
    expect(blockFieldColumns('tasks', COLUMNS).map((column) => column.id)).not.toContain('timer');
  });

  it('leaves out, for a routine, what tells its state today rather than that of the occurrence', () => {
    const routine: DataColumn<Row>[] = ['state', 'done', 'currentDate', 'nextDate', 'waiting', 'doableNow', 'comments', 'location'].map((id) => ({ id, label: id, size: 100, text: () => 'x' }));
    expect(blockFieldColumns('routines', routine).map((column) => column.id)).toEqual(['location']);
  });
});

describe('columnLines: lines of a field in a block', () => {
  const column = (id: string) => COLUMNS.find((item) => item.id === id)!;

  it('writes a choice alone, by the label of its choice, one under the other', () => {
    expect(columnLines(column('project'), ROW)).toEqual([{ text: 'Ordo', color: '#112233', full: null }]);
    expect(columnLines(column('assignees'), ROW)).toEqual(plain('Alice', 'Bob'));
    // A link to other items says which link: its values after the name of its column.
    const link = { ...column('assignees'), id: 'blockedBy', label: 'Dépend de', values: () => ['Devis', 'Plan'] };
    expect(columnLines(link, ROW)).toEqual(plain('Dépend de : Devis', 'Dépend de : Plan'));
  });

  it('takes the label and the colour of each choice from its id, in the order of the ids', () => {
    expect(columnLines(column('status'), ROW)).toEqual([{ text: 'À faire', color: '#0000ff', full: null }]);
    expect(columnLines(column('categories'), ROW)).toEqual([
      { text: 'Jardin', color: '#aa0000', full: 'Maison › Jardin' },
      { text: 'Maison', color: '#00aa00', full: null },
    ]);
  });

  it('people (choices without colour): as the table writes them, the user too', () => {
    expect(columnLines(column('assignees'), { ...ROW, people: ['me', 'bob'] })).toEqual(plain('Nicolas (moi)', 'Bob'));
  });

  it('a tree without colours: its own label, its full path, as a coloured one', () => {
    const TREE = [
      { value: 'a', label: 'Lot 1' },
      { value: 'b', label: 'Lot 1 › Sprint 2', nodeLabel: 'Sprint 2' },
    ];
    const sprint: DataColumn<Row> = { id: 'sprint', label: 'Sprint', size: 100, text: () => 'x', filter: { kind: 'choices', value: () => ['b', 'a'], options: TREE } };
    expect(columnLines(sprint, ROW)).toEqual([
      { text: 'Sprint 2', color: null, full: 'Lot 1 › Sprint 2' },
      { text: 'Lot 1', color: null, full: null },
    ]);
  });

  it('the same own label in two branches: each its own colour, its full path on hover', () => {
    expect(columnLines(column('categories'), { ...ROW, categories: ['c4', 'c2'] })).toEqual([
      { text: 'Jardin', color: '#aaaa00', full: 'Travail › Jardin' },
      { text: 'Jardin', color: '#aa0000', full: 'Maison › Jardin' },
    ]);
  });

  it('an archived choice keeps its label and colour; an unknown id has no line', () => {
    expect(columnLines(column('categories'), { ...ROW, categories: ['gone', 'c5', 'c1'] })).toEqual([
      { text: 'Ancienne', color: '#555555', full: null },
      { text: 'Maison', color: '#00aa00', full: null },
    ]);
  });

  it('the ids a row holds itself (`groupValue`), not those its filter adds (parent projects)', () => {
    const withParents = { ...column('project'), filter: { kind: 'choices' as const, value: () => ['ordo', 'web'], options: PROJECTS }, groupValue: () => ['web'] };
    expect(columnLines(withParents, ROW)).toEqual([{ text: 'Web', color: '#445566', full: 'Ordo › Web' }]);
  });

  it('the value « Aucun » of a choice has no line', () => {
    expect(columnLines(column('project'), { ...ROW, project: 'none' })).toEqual([]);
  });

  it('names a yes / no by its value', () => {
    expect(columnLines(column('busy'), ROW)).toEqual(plain('Occupé(e)'));
    expect(columnLines(column('busy'), { ...ROW, busy: false })).toEqual(plain('Libre'));
  });

  it('writes a number or a free text after the name of its column', () => {
    expect(columnLines(column('effort'), ROW)).toEqual(plain('Effort : 3'));
    expect(columnLines(column('location'), ROW)).toEqual(plain('Lieu : Salle 2'));
  });

  it('writes no line for an empty value', () => {
    const empty: Row = { label: 'Vide', project: null, place: '  ', busy: null, effort: null, people: [], status: null, categories: [] };
    for (const id of ['project', 'location', 'busy', 'effort', 'assignees', 'status', 'categories']) expect(columnLines(column(id), empty)).toEqual([]);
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
    expect(blockLineReader('events', COLUMNS, ['status', 'effort', 'project'])(ROW)).toEqual([{ text: 'Ordo', color: '#112233', full: null }, ...plain('Effort : 3'), { text: 'À faire', color: '#0000ff', full: null }]);
  });

  it('leaves out a field no longer offered (the label, a column gone)', () => {
    expect(blockLineReader('events', COLUMNS, ['label', 'description', 'gone', 'project'])(ROW)).toEqual([{ text: 'Ordo', color: '#112233', full: null }]);
  });

  it('keeps at most the lines a block shows', () => {
    const ids = Array.from({ length: CALENDAR_BLOCK_LINES_MAX + 5 }, (_, index) => `P${index}`);
    const many = { ...COLUMNS.find((item) => item.id === 'categories')!, filter: { kind: 'choices' as const, value: () => ids, options: ids.map((value) => ({ value, label: value })) } };
    expect(blockLineReader('events', [many], ['categories'])(ROW)).toHaveLength(CALENDAR_BLOCK_LINES_MAX);
  });
});

describe('blockLinesProps: where the lines show', () => {
  it('only in a block at hours of the week or the day', () => {
    const lines = () => plain('Ordo');
    expect(blockLinesProps(lines, { month: false, allDay: false })).toEqual({ lines: plain('Ordo') });
    expect(blockLinesProps(lines, { month: true, allDay: false })).toEqual({});
    expect(blockLinesProps(lines, { month: false, allDay: true })).toEqual({});
    expect(blockLinesProps(() => [], { month: false, allDay: false })).toEqual({});
  });

  it('are read back the same by the screen and the PDF', () => {
    const read = [{ text: 'Ordo', color: '#00aa00', full: null }, 'Lieu', 3, { text: 2 }, { text: 'Lieu : Salle 2', color: null, full: null }, { text: 'x', color: 4 }];
    expect(itemLines(read)).toEqual([{ text: 'Ordo', color: '#00aa00', full: null }, { text: 'Lieu : Salle 2', color: null, full: null }]);
    expect(itemLines(undefined)).toEqual([]);
  });
});

describe('blockItemKind: icon of the kind of an element of the agenda', () => {
  it('an event (of the workspace or subscribed), a task, a routine; nothing for the others', () => {
    expect(blockItemKind('event')).toBe('event');
    expect(blockItemKind('subscribed')).toBe('event');
    expect(blockItemKind('task')).toBe('task');
    expect(blockItemKind('routine')).toBe('routine');
    for (const kind of ['travel', 'routineTravel', 'timer', 'birthday', 'slot', 'delivery', undefined]) expect(blockItemKind(kind)).toBeNull();
  });
});

