import { DEFAULT_RECURRENCE, type RoutineInput } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { patchAlarm } from '../src/services/tasks/alarms';
import { patchCalendarEvent, updateCalendarEvent } from '../src/services/calendar/calendar-events';
import { patchedInput, patchRoutine, patchTouched } from '../src/services/routines/routines';
import { updateSprint } from '../src/services/tasks/sprints';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';
import { relinkRows } from '../src/services/core/relations';

/** A sub-routine going by the project and the « quand » of its parent, with its own beneficiaries. */
const ROUTINE = {
  id: 'routine',
  label: 'Arroser',
  description: null,
  parentId: 'parent',
  projectId: null,
  priorityId: null,
  typeId: null,
  position: 0,
  startDate: new Date('2026-11-02T00:00:00Z'),
  recurrence: DEFAULT_RECURRENCE,
  cases: [],
  moments: [{ fromTime: '08:00', dueTime: '09:00', optional: false }],
  slotCondition: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  opensOn: null,
  fromTime: '08:00',
  dueTime: '09:00',
  reminders: [],
  deadTimes: [],
  location: null,
  locationLat: null,
  locationLon: null,
  links: [],
  travelBefore: 0,
  travelAfter: 0,
  inheritedFields: ['PROJECT', 'START_DATE', 'RECURRENCE', 'CASES', 'MOMENTS', 'EXCEPTIONS', 'SLOT_CONDITION', 'OPENS_ON'],
  exceptions: [],
  archivedAt: null,
  categories: [],
  assignees: [],
  beneficiaries: [{ contributorId: 'ann' }],
  beneficiaryRelations: [],
  requires: [],
  relationsA: [],
  relationsB: [],
  libraryDocuments: [],
  projectResources: [],
};

/** The sub-routine as an input (`inputOf`): its own fields. */
const OWN_INPUT = {
  label: 'Arroser',
  description: null,
  categoryIds: [],
  priorityId: null,
  typeId: null,
  parentId: 'parent',
  startDate: '2026-11-02',
  recurrence: DEFAULT_RECURRENCE,
  fromTime: '08:00',
  dueTime: '09:00',
  slotCondition: null,
  moments: [{ fromTime: '08:00', dueTime: '09:00', optional: false }],
  reminders: [],
  deadTimes: [],
  cases: [],
  opensOn: null,
  location: null,
  locationLat: null,
  locationLon: null,
  links: [],
  travelBefore: 0,
  travelAfter: 0,
  projectId: null,
  assigneeIds: [],
  beneficiaryIds: ['ann'],
  beneficiaryRelationIds: [],
  requiredIds: [],
  relatedIds: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
  inheritedFields: ['RECURRENCE'],
  exceptions: [],
};

const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {
  routine: [ROUTINE, { ...ROUTINE, id: 'parent', label: 'Jardin', parentId: null, inheritedFields: [], beneficiaries: [{ contributorId: 'bob' }] }],
  calendarEvent: {
    id: 'event',
    label: 'Dentiste',
    description: null,
    location: null,
    locationLat: null,
    locationLon: null,
    links: [],
    allDay: false,
    startDate: new Date('2026-12-10T00:00:00Z'),
    startTime: '10:00',
    endDate: new Date('2026-12-10T00:00:00Z'),
    endTime: '11:00',
    recurrence: null,
    weekdayHours: [],
    reminders: [],
    travelBefore: 0,
    travelAfter: 0,
    projectId: null,
    calendarId: 'calendar',
    busy: true,
    archivedAt: null,
    exceptions: [],
    contributors: [],
    relations: [],
    beneficiaries: [],
    beneficiaryRelations: [],
    categories: [],
    savedCountdowns: [],
    tasks: [],
    libraryDocuments: [],
    projectResources: [],
    routineLinks: [],
    postponedFrom: null,
    postponements: [],
    timeEntryLinks: [],
  },
  calendar: { id: 'calendar', label: 'Perso', archivedAt: null },
  category: [
    { id: 'work', archivedAt: null, forEvents: true },
    { id: 'health', archivedAt: null, forEvents: true },
  ],
  alarm: {
    id: 'alarm',
    label: 'Pause',
    note: null,
    type: 'REMINDER',
    startDate: new Date('2026-12-10T00:00:00Z'),
    time: '10:00',
    recurrence: null,
    exceptions: [],
    minutes: null,
    projectId: null,
    taskId: null,
    enabled: true,
  },
  sprint: { id: 'sprint', projectId: 'project', label: 'Sprint 1', goal: null, startDate: new Date('2026-12-01T00:00:00Z'), endDate: new Date('2026-12-14T00:00:00Z'), archivedAt: null },
  project: { id: 'project', archivedAt: null },
  contributor: [
    { id: 'ann', archivedAt: null },
    { id: 'bob', archivedAt: null },
  ],
};

// The client of the services, read on each use: the fake one of the test, set below.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Queries a save sends in a workspace, as « model.operation », and the fields its write of the item sets.
 * @param {string} model Model of the item saved.
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<{ queries: string[], written: string[] }>} Queries and fields written.
 */
async function saveOf(model: string, save: () => Promise<unknown>): Promise<{ queries: string[]; written: string[] }> {
  counter.reset();
  await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, save);
  const write = counter.queries.find((query) => query.model === model && query.operation === 'update');
  const data = ((write?.args as { data?: Record<string, unknown> } | undefined)?.data ?? {}) as Record<string, unknown>;
  return { queries: counter.queries.map((query) => `${query.model}.${query.operation}`), written: Object.keys(data).filter((field) => data[field] !== undefined) };
}

describe('save of one field of an activity: the queries it sends, the fields it writes', () => {
  beforeEach(() => counter.reset());

  it('a sub-routine taking its beneficiaries from its parent again: no routine, project nor inheritance of the workspace read, its list only written', async () => {
    const { queries, written } = await saveOf('routine', () => patchRoutine('routine', {}, { inherit: ['BENEFICIARIES'] }));
    expect(queries).toEqual(['routine.findUnique', 'routine.findUnique', 'routine.findUnique', 'routine.update']);
    expect(written).toEqual(['inheritedFields']);
  });

  it('a label of a sub-routine taking its project from its parent: the label only written', async () => {
    const { queries, written } = await saveOf('routine', () => patchRoutine('routine', { label: 'Arroser le potager' }));
    expect(queries).toEqual(['routine.findUnique', 'routine.findUnique', 'routine.findUnique', 'routine.update']);
    expect(written).toEqual(['label', 'inheritedFields']);
  });

  it('the times of a routine: its « quand » read with the inheritance and its exceptions, its occurrences checked', async () => {
    const { queries, written } = await saveOf('routine', () => patchRoutine('routine', { moments: [{ fromTime: '07:00', dueTime: '08:00', optional: false }] }, { confirmLoss: true }));
    expect(queries).toContain('routine.findMany');
    expect(written).toEqual(expect.arrayContaining(['fromTime', 'dueTime', 'moments', 'inheritedFields', 'exceptions']));
    // Its occurrences checked: the occurrences of the routines and what they hold read.
    expect(queries).toEqual(expect.arrayContaining(['routineCheck.findMany', 'comment.findMany', 'checklist.findMany']));
  });

  it('its own exceptions given alone, or emptied on purpose: computed and written', async () => {
    const given = await saveOf('routine', () => patchRoutine('routine', { exceptions: [{ date: '2026-11-09', kind: 'NONE', times: null }] }, { confirmLoss: true }));
    expect(given.written).toContain('exceptions');
    const emptied = await saveOf('routine', () => patchRoutine('routine', {}, { clear: ['EXCEPTIONS'], confirmLoss: true }));
    expect(emptied.written).toEqual(expect.arrayContaining(['exceptions', 'inheritedFields']));
  });

  it('a repetition of its own given alone: the cases it went by, dropped by the patch, touched with it', () => {
    const current = { ...OWN_INPUT, cases: [{ start: '2026-11-02', recurrence: DEFAULT_RECURRENCE, slots: [] }] } as unknown as RoutineInput;
    const changes = { recurrence: { ...DEFAULT_RECURRENCE, interval: 2 } };
    expect([...patchTouched(changes, {}, current, patchedInput(current, changes))]).toEqual(expect.arrayContaining(['recurrence', 'cases']));
  });

  it('reminders of a sub-routine going by the moments of its parent: their hours read from the inheritance', async () => {
    const { queries, written } = await saveOf('routine', () => patchRoutine('routine', { reminders: [{ before: 15, at: null }] }));
    expect(queries).toContain('routine.findMany');
    expect(written).toEqual(['reminders', 'inheritedFields']);
  });

  it('the title of a one-off event: saved as the whole event, its links to routines not written again, its occurrence given back', async () => {
    let occurrences: unknown[] = [];
    const { queries } = await saveOf('calendarEvent', async () => {
      occurrences = await patchCalendarEvent('event', { label: 'Dentiste (contrôle)' });
    });
    expect(queries).toContain('calendarEvent.update');
    // Its links to routines left as stored.
    expect(queries).not.toContain('calendarEventRoutine.deleteMany');
    expect(occurrences).toEqual([expect.objectContaining({ eventId: 'event' })]);
  });

  it('a one-off event moved to another day without its links: its links to routines move with it, not refused', async () => {
    const oneOff = ROWS.calendarEvent;
    // Linked to the occurrence of « Arroser » of its day, 10 December.
    ROWS.calendarEvent = { ...(oneOff as Record<string, unknown>), routineLinks: [{ routineId: 'routine', date: new Date('2026-12-10T00:00:00Z'), routine: { ...ROUTINE, parent: null } }] };
    try {
      const { queries } = await saveOf('calendarEvent', () => patchCalendarEvent('event', { startDate: '2026-12-12', endDate: '2026-12-12' }));
      expect(queries).toContain('calendarEvent.update');
      // Its links written again, on its new days.
      expect(queries).toContain('calendarEventRoutine.deleteMany');
    } finally {
      ROWS.calendarEvent = oneOff;
    }
  });

  it('a recurring event changed for all its occurrences, its lists as they are: they are not written again, the schedules are not read (no routine linked)', async () => {
    const oneOff = ROWS.calendarEvent;
    const recurrence = { ...DEFAULT_RECURRENCE, weekdays: [4] };
    ROWS.calendarEvent = { ...(oneOff as Record<string, unknown>), recurrence };
    const input = {
      label: 'Yoga',
      description: null,
      location: null,
      locationLat: null,
      locationLon: null,
      links: [],
      allDay: false,
      startDate: '2026-12-10',
      startTime: '10:00',
      endDate: '2026-12-10',
      endTime: '11:00',
      weekdayHours: [],
      recurrence,
      reminders: [],
      travelBefore: 0,
      travelAfter: 0,
      projectId: null,
      calendarId: 'calendar',
      busy: true,
      contributorIds: [],
      relationIds: [],
      beneficiaryIds: [],
      beneficiaryRelationIds: [],
      categoryIds: [],
      taskIds: [],
      libraryDocumentIds: [],
      projectResourceIds: [],
      routineLinks: [],
    };
    try {
      const { queries } = await saveOf('calendarEvent', () => updateCalendarEvent('event', input, 'ALL', '2026-12-10'));
      // The write of the event itself (the one of its label).
      const write = counter.queries.find((query) => query.model === 'calendarEvent' && query.operation === 'update' && (query.args as { data: { label?: string } }).data.label === 'Yoga');
      const written = Object.keys((write?.args as { data: Record<string, unknown> }).data).filter((field) => (write?.args as { data: Record<string, unknown> }).data[field] !== undefined);
      expect(written).toContain('label');
      for (const list of ['contributors', 'relations', 'beneficiaries', 'beneficiaryRelations', 'categories', 'tasks', 'libraryDocuments', 'projectResources']) expect(written).not.toContain(list);
      expect(queries.filter((query) => query.startsWith('workSchedule') || query.startsWith('routineCheck'))).toEqual([]);
    } finally {
      ROWS.calendarEvent = oneOff;
    }
  });

  it('lists changed (an item removed, a list emptied): written again whole (`set`, or the link rows replaced), for all the occurrences of a series and for a one-off event', async () => {
    const oneOff = ROWS.calendarEvent;
    const recurrence = { ...DEFAULT_RECURRENCE, weekdays: [4] };
    const held = { categories: [{ categoryId: 'work' }, { categoryId: 'health' }], tasks: [{ id: 'task' }] };
    /**
     * Lists the write of the event sets (the one of its label).
     * @param {Record<string, unknown>} row Event as stored.
     * @param {() => Promise<unknown>} save Save.
     * @returns {Promise<Record<string, unknown>>} Lists written.
     */
    const listsWritten = async (row: Record<string, unknown>, save: () => Promise<unknown>) => {
      ROWS.calendarEvent = row;
      try {
        await saveOf('calendarEvent', save);
        const write = counter.queries.find((query) => query.model === 'calendarEvent' && query.operation === 'update' && (query.args as { data: { label?: string } }).data.label === 'Yoga');
        const data = (write?.args as { data: Record<string, unknown> }).data;
        return Object.fromEntries(['categories', 'tasks', 'contributors'].filter((list) => data[list] !== undefined).map((list) => [list, data[list]]));
      } finally {
        ROWS.calendarEvent = oneOff;
      }
    };
    const input = {
      label: 'Yoga',
      description: null,
      location: null,
      locationLat: null,
      locationLon: null,
      links: [],
      allDay: false,
      startDate: '2026-12-10',
      startTime: '10:00',
      endDate: '2026-12-10',
      endTime: '11:00',
      weekdayHours: [],
      recurrence,
      reminders: [],
      travelBefore: 0,
      travelAfter: 0,
      projectId: null,
      calendarId: 'calendar',
      busy: true,
      contributorIds: [],
      relationIds: [],
      beneficiaryIds: [],
      beneficiaryRelationIds: [],
      categoryIds: ['work'],
      taskIds: [],
      libraryDocumentIds: [],
      projectResourceIds: [],
      routineLinks: [],
    };
    const expected = { categories: relinkRows('categoryId', ['work']), tasks: relinkRows('taskId', []) };
    expect(await listsWritten({ ...(oneOff as Record<string, unknown>), ...held, recurrence }, () => updateCalendarEvent('event', input, 'ALL', '2026-12-10'))).toEqual(expected);
    expect(await listsWritten({ ...(oneOff as Record<string, unknown>), ...held }, () => patchCalendarEvent('event', { label: 'Yoga', categoryIds: ['work'], taskIds: [] }))).toEqual(expected);
  });

  it('a recurring event: refused (changed for a scope chosen)', async () => {
    // A row of its own: the rule of an event is read once per row.
    const oneOff = ROWS.calendarEvent;
    ROWS.calendarEvent = { ...(oneOff as Record<string, unknown>), recurrence: { ...DEFAULT_RECURRENCE, weekdays: [4] } };
    try {
      await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => patchCalendarEvent('event', { label: 'Yoga' }))).rejects.toThrow('Un évènement répété se modifie pour les occurrences choisies');
    } finally {
      ROWS.calendarEvent = oneOff;
    }
  });

  it('an alarm label: checked as the whole alarm', async () => {
    const { queries } = await saveOf('alarm', () => patchAlarm('alarm', { label: 'Grande pause' }));
    expect(queries).toEqual(['alarm.findUnique', 'alarm.update']);
  });

  it('a sprint label: checked as the whole sprint (its period), the label only written', async () => {
    const { queries, written } = await saveOf('sprint', () => updateSprint('sprint', { label: 'Sprint 2' }));
    expect(queries).toEqual(['taskAutomation.findMany', 'sprint.findUnique', 'project.count', 'sprint.update']);
    expect(written).toEqual(['label']);
  });

  it('a sprint ending before it starts: refused as the whole sprint', async () => {
    await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateSprint('sprint', { endDate: '2026-11-01' }))).rejects.toThrow();
  });
});
