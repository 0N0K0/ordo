import { describe, expect, it, vi } from 'vitest';
import { booleanColumn } from '../src/components/data-table/table/boolean-column';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { commentsShown, previewLine, shownPreviewGroups, withLines } from '../src/components/dialogs/item-preview';
import { PANEL_GROUPS } from '../src/components/panels/panel-groups';
import type { Routine } from '../src/features/routines/api';
import type { Task } from '../src/features/tasks/api';
import type { TaskTableRow } from '../src/features/tasks/lib/task-columns';
import type { CalendarSubscription, EventOccurrence } from '../src/features/calendar/api';
import type { RoutineOccurrenceRef } from '../src/features/calendar/hooks/calendar-edits';
import { BUSY_ICONS, eventFilterColumns } from '../src/features/calendar/lib/event-filter-columns';
import { columnPreviewLines, eventPreviewGroups, previewTarget, routineCancelReason, routinePreviewGroups, subscribedPreviewGroups, taskPreviewGroups } from '../src/features/calendar/lib/item-preview';

// The columns of the events come with the people options, which read the workspace of the page (its address): not needed here.
vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/**
 * A column of a test table, read from a field of the item of its row.
 * @param {string} id Column.
 * @param {string} label Name.
 * @param {(row: TaskTableRow) => string | string[]} read Value(s) of a row.
 * @param {'choice' | 'text'} [kind] A choice (its values alone in a block) or a free text. Optional. Default = text.
 * @returns {DataColumn<TaskTableRow>} Column.
 */
function column(id: string, label: string, read: (row: TaskTableRow) => string | string[], kind: 'choice' | 'text' = 'text'): DataColumn<TaskTableRow> {
  return {
    id,
    label,
    size: 100,
    text: (row) => [read(row)].flat().join(', '),
    values: (row) => [read(row)].flat(),
    ...(kind === 'choice' && { filter: { kind: 'choices' as const, value: () => [], options: [] } }),
  };
}

/** Item of a row, an event or a task. */
const itemOf = (row: TaskTableRow): Record<string, unknown> => (row.kind === 'event' ? (row.event as unknown as Record<string, unknown>) : (row.task as unknown as Record<string, unknown>));

/** Columns as the task table and the events declare them (a subset). */
const COLUMNS: DataColumn<TaskTableRow>[] = [
  column('project', 'Projet', (row) => String(itemOf(row).projectLabel ?? ''), 'choice'),
  column('assignees', 'Assignés', (row) => (itemOf(row).people as string[]) ?? [], 'choice'),
  column('location', 'Lieu', (row) => String(itemOf(row).location ?? '')),
  column('calendar', 'Calendrier', (row) => String(itemOf(row).calendarLabel ?? ''), 'choice'),
  column('status', 'Statut', (row) => String(itemOf(row).statusLabel ?? ''), 'choice'),
  booleanColumn<TaskTableRow>({ id: 'busy', label: 'Occupé(e)', size: 100, groupLabels: { yes: 'Occupé(e)', no: 'Libre' }, icons: BUSY_ICONS, value: (row) => (itemOf(row).busy as boolean | null | undefined) ?? null }),
];

/** An occurrence of an event, with what the test columns read. */
const EVENT = {
  key: 'e1',
  eventId: 'e1',
  occurrenceDate: null,
  label: 'Réunion',
  description: null,
  location: 'Salle 2',
  links: [{ url: 'https://ordo.test', label: 'Ordre du jour' }],
  allDay: false,
  startDate: '2026-11-03',
  endDate: '2026-11-03',
  start: '2026-11-03T08:00:00.000Z',
  end: '2026-11-03T09:00:00.000Z',
  recurrence: null,
  seriesStartDate: null,
  reminders: [],
  travelBefore: 20,
  travelAfter: 0,
  savedCountdownIds: [],
  routineLinks: [],
  postponedTo: [],
  postponedFrom: null,
  busy: true,
  people: ['Alice', 'Bob'],
  projectLabel: 'Ordo',
  calendarLabel: '',
} as unknown as EventOccurrence;

/**
 * Lines of a group of a preview, once the empty ones are left out: [name, values].
 * @param {ReturnType<typeof shownPreviewGroups>} groups Groups shown.
 * @param {string | null} title Group.
 * @returns {[string | null, readonly string[]][]} Lines.
 */
const linesOf = (groups: ReturnType<typeof shownPreviewGroups>, title: string | null) => groups.find((group) => group.title === title)?.lines.map((line) => [line.label, line.values] as const);

describe('shownPreviewGroups: an empty value shows nothing', () => {
  it('leaves out the blank values, the lines without value and the groups without line', () => {
    expect(previewLine('Lieu', ['  ', null, undefined, false, 'Salle 2'])).toEqual({ label: 'Lieu', values: ['Salle 2'] });
    const groups = shownPreviewGroups([
      { title: 'Lieu', lines: [previewLine('Lieu', ['']), previewLine('Trajet aller', [null])] },
      { title: 'Ressources', lines: [{ label: 'Liens', values: [], links: [] }] },
      { title: 'Classement', lines: [previewLine('Statut', ['À faire']), previewLine('Priorité', [])] },
    ]);
    expect(groups).toEqual([{ title: 'Classement', lines: [{ label: 'Statut', values: ['À faire'] }] }]);
  });

  it('keeps a line of links', () => {
    const links = [{ url: 'https://ordo.test', label: '' }];
    expect(shownPreviewGroups([{ title: 'Ressources', lines: [{ label: 'Liens', values: [], links }] }])).toHaveLength(1);
  });
});

describe('columnPreviewLines: values of the columns of the table of the item', () => {
  const row: TaskTableRow = { kind: 'event', key: 'e1', event: EVENT };

  it('names each field, its values one under the other, in the order given', () => {
    expect(columnPreviewLines(COLUMNS, row, ['location', 'assignees'])).toEqual([
      { label: 'Lieu', values: ['Salle 2'] },
      { label: 'Assignés', values: ['Alice', 'Bob'] },
    ]);
  });

  it('tells a yes / no by its read icon and the name of its value, without the name of the field', () => {
    const [busy] = columnPreviewLines(COLUMNS, row, ['busy']);
    expect(busy).toMatchObject({ label: null, values: ['Occupé(e)'], yesNo: { value: true, labels: { yes: 'Occupé(e)', no: 'Libre' } } });
    // The icons of its column.
    expect(busy.yesNo?.icons).toBe(BUSY_ICONS);
    const free: TaskTableRow = { kind: 'event', key: 'e1', event: { ...EVENT, busy: false } };
    expect(columnPreviewLines(COLUMNS, free, ['busy'])[0]).toMatchObject({ values: ['Libre'], yesNo: { value: false, icons: BUSY_ICONS } });
  });

  it('shows « Occupé(e) » as an orange checked square and « Libre » as a green one, in its column itself', () => {
    expect(BUSY_ICONS.no).toBe('check');
    expect(BUSY_ICONS.check).toBeUndefined();
    expect(BUSY_ICONS.yes).toMatchObject({ tone: 'warning' });
    expect((BUSY_ICONS.yes as { outline?: boolean }).outline).toBeFalsy();
    // The column the agenda filters events by (its « Filtrer » section, the blocks, the preview) carries them.
    const context = { tasks: [], taskOptions: () => [], taskById: new Map() } as never;
    const busy = eventFilterColumns([], context, [], [], 0).find((column) => column.id === 'busy');
    expect(busy?.yesNoIcons).toBe(BUSY_ICONS);
    expect(busy?.groupLabels).toEqual({ yes: 'Occupé(e)', no: 'Libre' });
  });

  it('leaves out an empty value, a yes / no without value and a column not found', () => {
    const empty: TaskTableRow = { kind: 'event', key: 'e1', event: { ...EVENT, location: '', busy: null, people: [] } as unknown as EventOccurrence };
    expect(columnPreviewLines(COLUMNS, empty, ['location', 'busy', 'assignees', 'calendar', 'unknown'])).toEqual([]);
  });
});

describe('previewTarget: what a click opens in its preview', () => {
  const occurrence = { routine: { id: 'r1' } } as unknown as RoutineOccurrenceRef;

  it('opens an event, and its event for a travel leg', () => {
    expect(previewTarget({ kind: 'event', occurrence: EVENT })).toEqual({ kind: 'event', occurrence: EVENT });
    expect(previewTarget({ kind: 'travel', occurrence: EVENT })).toEqual({ kind: 'event', occurrence: EVENT });
  });

  it('opens the occurrence of a routine, from its travel too, with the day it was moved from', () => {
    expect(previewTarget({ kind: 'routine', occurrence, movedFrom: '2026-11-02' })).toEqual({ kind: 'routine', occurrence, movedFrom: '2026-11-02' });
    expect(previewTarget({ kind: 'routineTravel', occurrence })).toEqual({ kind: 'routine', occurrence, movedFrom: null });
  });

  it('opens a task, and an event of another workspace with its calendar', () => {
    const task = { id: 't1' } as Task;
    const subscription = { calendarId: 'c2' } as CalendarSubscription;
    expect(previewTarget({ kind: 'task', task, part: 'deadline' })).toEqual({ kind: 'task', task });
    expect(previewTarget({ kind: 'subscribed', occurrence: EVENT, subscription })).toEqual({ kind: 'subscribed', occurrence: EVENT, subscription });
  });

  it('leaves the chronos, birthdays and slots as they open', () => {
    for (const kind of ['time', 'birthday', 'slot', 'editSlot', undefined]) expect(previewTarget({ kind })).toBeNull();
  });
});

describe('eventPreviewGroups: an event of the workspace', () => {
  const groups = shownPreviewGroups(eventPreviewGroups({ kind: 'event', key: 'e1', event: EVENT }, COLUMNS, () => undefined));

  it('shows its project and its day and hours under its title', () => {
    expect(linesOf(groups, null)).toEqual([
      ['Projet', ['Ordo']],
      [null, ['Mardi 3 novembre 2026, 09:00 – 10:00']],
    ]);
  });

  it('groups its values as its form, each group only with a value', () => {
    expect(groups.map((group) => group.title)).toEqual([null, 'Parties prenantes', 'Lieu', 'Ressources']);
    expect(linesOf(groups, 'Parties prenantes')).toEqual([
      ['Assignés', ['Alice', 'Bob']],
      [null, ['Occupé(e)']],
    ]);
    // « Occupé(e) » with its orange square.
    expect(groups.find((group) => group.title === 'Parties prenantes')?.lines[1].yesNo).toEqual({ value: true, labels: { yes: 'Occupé(e)', no: 'Libre' }, icons: BUSY_ICONS });
    expect(linesOf(groups, 'Lieu')).toEqual([
      ['Lieu', ['Salle 2']],
      ['Trajet aller', ['20 min']],
    ]);
    expect(groups.find((group) => group.title === 'Ressources')?.lines[0].links).toEqual(EVENT.links);
  });

  it('says where it was postponed to and the routines of its days', () => {
    const postponed = {
      ...EVENT,
      postponedTo: [{ eventId: 'e2', label: 'Réunion', startDate: '2026-11-10', startTime: '14:00' }],
      routineLinks: [{ routineId: 'r1', date: '2026-11-03', shownDate: '2026-11-03' }],
    } as unknown as EventOccurrence;
    const shown = shownPreviewGroups(eventPreviewGroups({ kind: 'event', key: 'e1', event: postponed }, COLUMNS, (id) => (id === 'r1' ? 'Café' : undefined)));
    expect(linesOf(shown, null)).toContainEqual(['Reporté au', ['mardi 10 novembre 2026 à 14:00']]);
    expect(linesOf(shown, PANEL_GROUPS.relations)).toEqual([['Routines', ['Café']]]);
  });
});

describe('subscribedPreviewGroups: an event of another workspace', () => {
  it('names its calendar with its workspace, its day and hours, its place and links, nothing of its own workspace', () => {
    const subscription = { calendarId: 'c2', label: 'Famille', workspace: { id: 'w2', label: 'Perso' } } as CalendarSubscription;
    const groups = shownPreviewGroups(subscribedPreviewGroups(EVENT, subscription));
    expect(linesOf(groups, null)).toEqual([
      ['Calendrier', ['Famille · Perso']],
      [null, ['Mardi 3 novembre 2026, 09:00 – 10:00']],
    ]);
    expect(groups.map((group) => group.title)).toEqual([null, 'Lieu', 'Ressources']);
  });
});

describe('routinePreviewGroups and taskPreviewGroups: the groups of their forms', () => {
  it('shows the day and hours of the occurrence of a routine, (facultatif) for an optional one', () => {
    const routine = { id: 'r1', label: 'Café', reminders: [], savedCountdownIds: [], links: [], location: 'Cuisine' } as unknown as Routine;
    const columns: DataColumn<Routine>[] = [{ id: 'location', label: 'Lieu', size: 100, text: (item) => item.location ?? '' }];
    const occurrence = { routine, date: '2026-11-03', dueDate: '2026-11-03', slot: { index: 0, fromTime: '07:00', dueTime: '08:00' } } as RoutineOccurrenceRef;
    const groups = shownPreviewGroups(routinePreviewGroups(occurrence, columns, { optional: true }));
    expect(linesOf(groups, null)).toEqual([[null, ['Mardi 3 novembre 2026, 07:00–08:00 (facultatif)']]]);
    expect(groups.map((group) => group.title)).toEqual([null, 'Lieu']);
  });

  it('groups a task as its panel: its status in « Classement », its duration in « Charge »', () => {
    const task = { id: 't1', label: 'Devis', projectLabel: 'Ordo', statusLabel: 'À faire', duration: 90, reminders: [], savedCountdownIds: [], links: [] } as unknown as Task;
    const groups = shownPreviewGroups(taskPreviewGroups({ kind: 'task', key: 't1', task }, COLUMNS));
    expect(groups.map((group) => group.title)).toEqual([null, 'Classement', 'Charge']);
    expect(linesOf(groups, 'Classement')).toEqual([['Statut', ['À faire']]]);
    expect(linesOf(groups, 'Charge')).toEqual([['Durée', ['1 h 30']]]);
  });
});

describe('routinePreviewGroups: the repetition of the routine in words', () => {
  it('writes its repetition, a line each, in « Planification »', () => {
    const routine = { id: 'r1', label: 'Café', reminders: [], savedCountdownIds: [], links: [] } as unknown as Routine;
    const occurrence = { routine, date: '2026-11-03', dueDate: '2026-11-03', slot: { index: 0, fromTime: null, dueTime: null } } as RoutineOccurrenceRef;
    const groups = shownPreviewGroups(routinePreviewGroups(occurrence, [], { repetition: ['Tous les jours · avant 08:00'] }));
    expect(linesOf(groups, PANEL_GROUPS.planning)).toEqual([['Répétition', ['Tous les jours · avant 08:00']]]);
  });
});

describe('withLines: what reading components draw, in their group', () => {
  it('adds lines at the end of the group, the group when missing, nothing without line', () => {
    const groups = [{ title: 'Ressources', lines: [previewLine('Liens', ['a'])] }];
    const content = { label: 'Fiches', values: [], content: 'fiches' };
    expect(withLines(groups, 'Ressources', [content])[0].lines).toHaveLength(2);
    expect(withLines([], 'Ressources', [content])).toEqual([{ title: 'Ressources', lines: [content] }]);
    expect(withLines(groups, 'Ressources', [])).toEqual(groups);
    // A line drawn by a component is kept.
    expect(shownPreviewGroups([{ title: 'Ressources', lines: [content] }])).toHaveLength(1);
  });
});

describe('commentsShown: no comment, no section', () => {
  it('shows the comments only when there are some', () => {
    expect(commentsShown(undefined)).toBe(false);
    expect(commentsShown([])).toBe(false);
    expect(commentsShown([{ id: 'c1' }])).toBe(true);
  });
});

describe('routineCancelReason: the reason of a cancelled occurrence of a routine', () => {
  const occurrence = { routine: { id: 'r1' }, date: '2026-11-03', dueDate: '2026-11-03', slot: { index: 0, fromTime: null, dueTime: null }, cancelled: true, reason: 'Fermeture' } as unknown as RoutineOccurrenceRef;

  it('reads it from the occurrence of the cache, else from the occurrence clicked', () => {
    expect(routineCancelReason(occurrence)).toBe('Fermeture');
    expect(routineCancelReason(occurrence, { cancelled: true, reason: 'Grève' })).toBe('Grève');
    expect(routineCancelReason(occurrence, { cancelled: true, reason: null })).toBeNull();
  });

  it('has none when the occurrence is not cancelled (given back since)', () => {
    expect(routineCancelReason(occurrence, { cancelled: false, reason: 'Fermeture' })).toBeNull();
    expect(routineCancelReason({ ...occurrence, cancelled: false })).toBeNull();
  });
});
